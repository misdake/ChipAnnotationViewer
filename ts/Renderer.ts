import {
    autoDetectRenderer,
    CanvasTextMetrics,
    Color,
    Container,
    Rectangle,
    Renderer as PixiCoreRenderer,
    RendererPreference,
    TextStyle,
    TextStyleAlign,
    Texture,
} from 'pixi.js';
import { Point } from './editable/DrawablePolyline';
import { DrawablePolyline } from './editable/DrawablePolyline';
import { DrawableText } from './editable/DrawableText';
import {
    CanvasViewSettings,
    createDefaultCanvasViewSettings,
    parseHexColorNumber,
} from './render/CanvasViewSettings';
import { PhysicalGridLayer } from './render/PhysicalGridLayer';
import { PixiLayerPool } from './render/PixiLayerPool';
import { computeTextStrokeWidth, quantizeFontSize, quantizeStrokeAlpha, splitTextLines } from './render/RenderMetrics';
import { RetainedScenePresenter, SceneRenderBackend } from './render/RetainedScenePresenter';
import { TileTextureCache } from './render/TileTextureCache';
import { ChipNode } from './scene/ChipNode';
import { QuarterTurn } from './scene/ChipTransform';
import { Projection2D } from './scene/Projection2D';
import { ScreenRect } from './util/ScreenRect';

export interface RenderOptions {
    readonly annotationAlpha: number;
    readonly showAnnotations: boolean;
    readonly maskDisplayMode: 'clip' | 'edit';
    readonly focusedMaskNodeId: string | null;
    readonly maskOutsideAlpha: number;
}

export const DEFAULT_RENDER_OPTIONS: RenderOptions = {
    annotationAlpha: 1,
    showAnnotations: true,
    maskDisplayMode: 'clip',
    focusedMaskNodeId: null,
    maskOutsideAlpha: 0.35,
};

export type RendererBackendPreference = RendererPreference | RendererPreference[];

interface ParsedColor {
    color: number;
    alpha: number;
}

export class Renderer implements SceneRenderBackend {
    private readonly canvasElement: HTMLCanvasElement;
    private readonly onContextLost?: () => void;
    private readonly contextLostListener: (event: Event) => void;

    private pixiRenderer: PixiCoreRenderer | null = null;
    private readonly stage: Container = new Container();
    private readonly backgroundGridLayer: PhysicalGridLayer = new PhysicalGridLayer();
    private readonly scenePresenter: RetainedScenePresenter = new RetainedScenePresenter();
    private readonly foregroundGridLayer: PhysicalGridLayer = new PhysicalGridLayer();
    private readonly overlayLayer: PixiLayerPool = new PixiLayerPool();
    private activeLayer: PixiLayerPool = this.overlayLayer;
    private viewSettings: CanvasViewSettings = createDefaultCanvasViewSettings();

    private readonly tileTextures: TileTextureCache = new TileTextureCache();
    private readonly measureStyle: TextStyle = new TextStyle({ fontFamily: 'Arial', fontSize: 16 });
    private readonly textWidthCache: Map<string, number> = new Map();
    private readonly textStyleCache: Map<string, TextStyle> = new Map();

    private readonly colorScratch: Color = new Color();
    private readonly colorCache: Map<string, ParsedColor> = new Map();
    private currentFillColor: string = '#ffffff';
    private currentStrokeColor: string = '#ffffff';
    private disposed: boolean = false;

    public constructor(canvasElement: HTMLCanvasElement, onContextLost?: () => void) {
        this.canvasElement = canvasElement;
        this.onContextLost = onContextLost;

        this.stage.addChild(this.backgroundGridLayer.root);
        this.stage.addChild(this.scenePresenter.root);
        this.stage.addChild(this.foregroundGridLayer.root);
        this.stage.addChild(this.overlayLayer.root);

        this.contextLostListener = (event: Event) => {
            event.preventDefault();
            this.onContextLost?.();
        };
        this.canvasElement.addEventListener('webglcontextlost', this.contextLostListener);
    }

    public async init(preference: RendererBackendPreference = ['webgl', 'canvas']): Promise<void> {
        if (this.disposed) return;
        const width = Math.max(1, this.canvasElement.width || Math.round(this.canvasElement.clientWidth * Renderer.dpr()) || 1);
        const height = Math.max(1, this.canvasElement.height || Math.round(this.canvasElement.clientHeight * Renderer.dpr()) || 1);
        const pixiRenderer = await autoDetectRenderer({
            canvas: this.canvasElement,
            width,
            height,
            resolution: 1,
            autoDensity: false,
            backgroundColor: parseHexColorNumber(this.viewSettings.backgroundColor, 0x000000),
            backgroundAlpha: 1,
            antialias: true,
            clearBeforeRender: true,
            preference,
        });
        if (this.disposed) {
            pixiRenderer.destroy(false);
            return;
        }
        this.pixiRenderer = pixiRenderer;
    }

    public getWidth(): number {
        return this.canvasElement.width;
    }

    public getHeight(): number {
        return this.canvasElement.height;
    }

    public isReady(): boolean {
        return !this.disposed && this.pixiRenderer !== null;
    }

    public getBackendName(): string {
        if (!this.pixiRenderer) return 'pending';
        return `pixi-${this.pixiRenderer.name || 'unknown'}`;
    }

    public get dpr(): number {
        return Renderer.dpr();
    }

    public setActiveLayer(layer: PixiLayerPool): void {
        this.activeLayer = layer;
    }

    public flushRetiredTileTextures(): void {
        this.tileTextures.flushRetired();
    }

    public setViewSettings(settings: CanvasViewSettings): void {
        this.viewSettings = settings;
        if (this.isReady()) {
            this.pixiRenderer.background.color = parseHexColorNumber(settings.backgroundColor, 0x000000);
        }
    }

    public renderScene(
        nodes: readonly ChipNode[],
        polylines: readonly DrawablePolyline[],
        texts: readonly DrawableText[],
        worldProjection: Projection2D,
        options: RenderOptions,
    ): void {
        if (this.disposed) return;
        this.clear();
        const width = this.getWidth();
        const height = this.getHeight();
        const dpr = Renderer.dpr();
        this.backgroundGridLayer.sync(worldProjection, width, height, dpr, this.viewSettings.grid, 'background');
        this.scenePresenter.sync(nodes, polylines, texts, worldProjection, this, this, options);
        this.foregroundGridLayer.sync(worldProjection, width, height, dpr, this.viewSettings.grid, 'foreground');
        this.activeLayer = this.overlayLayer;
    }

    public beginOverlay(): void {
        if (this.disposed) return;
        this.overlayLayer.reset();
        this.activeLayer = this.overlayLayer;
    }

    public present(): void {
        if (!this.isReady()) return;
        this.pixiRenderer.render({ container: this.stage });
    }

    public resize(width: number, height: number): void {
        if (!this.isReady()) return;
        const safeW = Math.max(1, Math.round(width));
        const safeH = Math.max(1, Math.round(height));
        if (this.pixiRenderer.width !== safeW || this.pixiRenderer.height !== safeH) {
            this.pixiRenderer.resize(safeW, safeH, 1);
        }
    }

    public clear(): void {
        if (!this.isReady()) return;
        this.pixiRenderer.background.color = parseHexColorNumber(this.viewSettings.backgroundColor, 0x000000);
        this.pixiRenderer.background.alpha = 1;
    }

    public withClipRect(rect: ScreenRect, draw: () => void): void {
        if (this.disposed) return;
        this.activeLayer.withClipRect(rect, draw);
    }

    public setColor(color: string): void {
        this.currentFillColor = color;
        this.currentStrokeColor = color;
    }

    public setFillColor(color: string): void {
        this.currentFillColor = color;
    }

    public setStrokeColor(color: string): void {
        this.currentStrokeColor = color;
    }

    public calculateLineWidth(_projection: Projection2D, lineWidth?: number): number {
        if (lineWidth === undefined) return Renderer.cssPx(1);
        return Renderer.cssPx(Math.max(0, lineWidth));
    }

    public static dpr(): number {
        return Math.max(1, window.devicePixelRatio || 1);
    }

    public static cssPx(px: number): number {
        return px * Renderer.dpr();
    }

    // a crisp 1 CSS pixel stroke, expressed in device pixels (the canvas is dpr-scaled)
    public static cssLineWidth(): number {
        return Renderer.dpr();
    }

    //---------------------------------------------
    //polyline

    public renderPolyline(
        projection: Projection2D,
        points: Point[],
        closed: boolean,
        fill: boolean,
        stroke: boolean,
        lineWidth?: number,
    ): void {
        if (this.disposed || points.length === 0) return;
        const g = this.activeLayer.borrowGraphics();
        g.clear();

        const start = projection.toScreen(points[0].x, points[0].y);
        g.moveTo(start.x, start.y);
        for (let i = 1; i < points.length; i++) {
            const pt = projection.toScreen(points[i].x, points[i].y);
            g.lineTo(pt.x, pt.y);
        }
        if (closed) {
            g.closePath();
        }

        if (fill) {
            const f = this.parseColor(this.currentFillColor);
            if (f.alpha > 0) {
                g.fill({ color: f.color, alpha: f.alpha });
            }
        }
        if (stroke) {
            const s = this.parseColor(this.currentStrokeColor);
            if (s.alpha > 0) {
                g.stroke({
                    width: this.calculateLineWidth(projection, lineWidth),
                    color: s.color,
                    alpha: s.alpha,
                    cap: 'round',
                    join: 'round',
                });
            }
        }
        this.activeLayer.currentContainer.addChild(g);
    }

    //polyline
    //---------------------------------------------

    //---------------------------------------------
    //image

    public drawImage(
        image: HTMLImageElement,
        rect: ScreenRect,
        rotation: QuarterTurn = 0,
        flipX: boolean = false,
    ): void {
        if (this.disposed || !rect || rect.width <= 0 || rect.height <= 0) return;
        const cached = this.tileTextures.getOrCreate(image);
        if (!cached) return;
        this.addRotatedSprite(cached.fullTexture, rect.left, rect.top, rect.width, rect.height, rotation, flipX);
    }

    public drawCroppedImage(
        image: HTMLImageElement,
        sx: number,
        sy: number,
        sw: number,
        sh: number,
        dx: number,
        dy: number,
        dw: number,
        dh: number,
        rotation: QuarterTurn = 0,
        flipX: boolean = false,
    ): void {
        if (this.disposed || dw <= 0 || dh <= 0 || sw <= 0 || sh <= 0) return;
        const cached = this.tileTextures.getOrCreate(image);
        if (!cached) return;

        const imgW = image.naturalWidth;
        const imgH = image.naturalHeight;
        const cx = Math.max(0, Math.min(imgW, sx));
        const cy = Math.max(0, Math.min(imgH, sy));
        const cw = Math.max(0, Math.min(imgW - cx, sw));
        const ch = Math.max(0, Math.min(imgH - cy, sh));
        if (cw <= 0 || ch <= 0) return;

        const tex = new Texture({
            source: cached.source,
            frame: new Rectangle(cx, cy, cw, ch),
        });
        this.activeLayer.trackTempTexture(tex);
        this.addRotatedSprite(tex, dx, dy, dw, dh, rotation, flipX);
    }

    //image
    //---------------------------------------------

    //---------------------------------------------
    //shape

    public renderCircle(
        projection: Projection2D,
        x: number,
        y: number,
        radius: number,
        fill: boolean,
        stroke: boolean,
        lineWidth?: number,
    ): void {
        const position = projection.toScreen(x, y);
        const size = projection.sizeToScreen(radius);
        this.drawCircle(position.x, position.y, size, fill, stroke, this.calculateLineWidth(projection, lineWidth));
    }

    public drawCircle(
        x: number,
        y: number,
        radius: number,
        fill: boolean,
        stroke: boolean,
        lineWidth?: number,
    ): void {
        if (this.disposed || radius <= 0) return;
        const g = this.activeLayer.borrowGraphics();
        g.clear();
        g.circle(x, y, radius);
        if (fill) {
            const f = this.parseColor(this.currentFillColor);
            if (f.alpha > 0) {
                g.fill({ color: f.color, alpha: f.alpha });
            }
        }
        if (stroke) {
            const s = this.parseColor(this.currentStrokeColor);
            if (s.alpha > 0) {
                g.stroke({
                    width: lineWidth || 1,
                    color: s.color,
                    alpha: s.alpha,
                });
            }
        }
        this.activeLayer.currentContainer.addChild(g);
    }

    public drawRect(
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        fill: boolean,
        stroke: boolean,
        lineWidth?: number,
    ): void {
        if (this.disposed) return;
        const dx = Math.abs(x2 - x1);
        const dy = Math.abs(y2 - y1);
        const isLine = dx < 1e-6 || dy < 1e-6;
        if (isLine && dx < 1e-6 && dy < 1e-6) return;

        const g = this.activeLayer.borrowGraphics();
        g.clear();
        if (isLine) {
            g.moveTo(x1, y1);
            g.lineTo(x2, y2);
        } else {
            g.moveTo(x1, y1);
            g.lineTo(x1, y2);
            g.lineTo(x2, y2);
            g.lineTo(x2, y1);
            g.closePath();
            if (fill) {
                const f = this.parseColor(this.currentFillColor);
                if (f.alpha > 0) {
                    g.fill({ color: f.color, alpha: f.alpha });
                }
            }
        }
        if (stroke) {
            const s = this.parseColor(this.currentStrokeColor);
            if (s.alpha > 0) {
                g.stroke({
                    width: lineWidth || 1,
                    color: s.color,
                    alpha: s.alpha,
                });
            }
        }
        this.activeLayer.currentContainer.addChild(g);
    }

    //shape
    //---------------------------------------------

    //---------------------------------------------
    //text

    private measureTextPx(content: string, size: number): number {
        if (!(size > 0)) return 0;
        const qSize = quantizeFontSize(size);
        const key = `${content}\0${qSize}`;
        let baseWidth = this.textWidthCache.get(key);
        if (baseWidth === undefined) {
            this.measureStyle.fontSize = qSize;
            baseWidth = CanvasTextMetrics.measureText(content, this.measureStyle).maxLineWidth;
            if (this.textWidthCache.size >= 1024) {
                this.textWidthCache.clear();
            }
            this.textWidthCache.set(key, baseWidth);
        }
        return baseWidth * (size / qSize);
    }

    public measureText(projection: Projection2D, text: string, fontSize: number) {
        const lines = splitTextLines(text);
        const size = projection.sizeToScreen(Math.max(0, fontSize));
        if (!(size > 0)) {
            return { width: 0, totalHeight: 0, fontSize: size };
        }
        const width = this.measureTextPx(lines.join('\n'), size);
        return { width, totalHeight: size * lines.length, fontSize: size };
    }

    public measureTextWorldMm(text: string, fontSizeMm: number): { widthMm: number; heightMm: number } {
        if (!Number.isFinite(fontSizeMm) || !(fontSizeMm > 0)) {
            return { widthMm: 0, heightMm: 0 };
        }
        const lines = splitTextLines(text);
        const refPx = 64;
        const widthPx = this.measureTextPx(lines.join('\n'), refPx);
        return {
            widthMm: widthPx * (fontSizeMm / refPx),
            heightMm: fontSizeMm * lines.length,
        };
    }

    public renderText(
        projection: Projection2D,
        text: string,
        fontSize: number,
        x: number,
        y: number,
        anchorX: CanvasTextAlign,
        anchorY: CanvasTextBaseline,
        alpha: number = 1,
    ): void {
        if (this.disposed || alpha <= 0) return;
        const position = projection.toScreen(x, y);
        const content = splitTextLines(text).join('\n');
        this.drawTextBlock(content, fontSize, position.x, position.y, anchorX, anchorY, alpha, 0);
    }

    public drawText(
        text: string,
        fontSize: number,
        x: number,
        y: number,
        anchorX: CanvasTextAlign,
        anchorY: CanvasTextBaseline,
        alpha: number = 1,
    ): void {
        this.drawTextBlock(text, fontSize, x, y, anchorX, anchorY, alpha, 0);
    }

    //text
    //---------------------------------------------

    public getOrCreateTextStyle(
        qSize: number,
        color: string,
        qAlpha: number,
        dpr: number,
        align: TextStyleAlign,
    ): { style: TextStyle; styleKey: string } {
        const qDpr = Math.round(dpr * 100) / 100;
        const styleKey = `${qSize}\0${color}\0${qAlpha}\0${qDpr}\0${align}`;
        let style = this.textStyleCache.get(styleKey);
        if (!style) {
            const strokeAlpha = 0.92 * Math.pow(qAlpha, 1.5);
            const strokeWidth = computeTextStrokeWidth(qSize, dpr);
            style = new TextStyle({
                fontFamily: 'Arial',
                fontSize: qSize,
                lineHeight: qSize,
                align,
                fill: color,
                stroke: strokeAlpha > 0.001
                    ? {
                        color: 0x000000,
                        alpha: strokeAlpha,
                        width: strokeWidth,
                        join: 'round',
                        miterLimit: 2,
                    }
                    : undefined,
            });
            if (this.textStyleCache.size >= 256) {
                this.textStyleCache.clear();
            }
            this.textStyleCache.set(styleKey, style);
        }
        return { style, styleKey };
    }

    private drawTextBlock(
        content: string,
        fontSize: number,
        x: number,
        y: number,
        anchorX: CanvasTextAlign,
        anchorY: CanvasTextBaseline,
        alpha: number,
        rotationRad: number,
    ): void {
        if (this.disposed) return;
        const clampedAlpha = Math.max(0, Math.min(1, alpha));
        if (fontSize < 3 || clampedAlpha <= 0 || !content) return;

        const qSize = quantizeFontSize(fontSize);
        const qAlpha = quantizeStrokeAlpha(clampedAlpha);

        let align: TextStyleAlign = 'center';
        let ax = 0.5;
        if (anchorX === 'left' || anchorX === 'start') {
            align = 'left';
            ax = 0;
        } else if (anchorX === 'right' || anchorX === 'end') {
            align = 'right';
            ax = 1;
        }

        let ay = 0.5;
        if (anchorY === 'top' || anchorY === 'hanging') ay = 0;
        else if (anchorY === 'bottom' || anchorY === 'ideographic' || anchorY === 'alphabetic') ay = 1;

        const { style, styleKey } = this.getOrCreateTextStyle(qSize, this.currentFillColor, qAlpha, Renderer.dpr(), align);

        const pooled = this.activeLayer.borrowText();
        if (pooled.text !== content) {
            pooled.node.text = content;
            pooled.text = content;
        }
        if (pooled.styleKey !== styleKey) {
            pooled.node.style = style;
            pooled.styleKey = styleKey;
        }
        pooled.node.anchor.set(ax, ay);
        pooled.node.position.set(x, y);
        pooled.node.rotation = rotationRad;
        const ratio = fontSize / qSize;
        pooled.node.scale.set(ratio, ratio);
        this.activeLayer.currentContainer.addChild(pooled.node);
    }

    private addRotatedSprite(
        texture: Texture,
        dx: number,
        dy: number,
        dw: number,
        dh: number,
        rotation: QuarterTurn,
        flipX: boolean = false,
    ): void {
        const texW = texture.width;
        const texH = texture.height;
        if (texW <= 0 || texH <= 0) return;

        const sprite = this.activeLayer.borrowSprite();
        sprite.texture = texture;
        sprite.anchor.set(0, 0);

        if (flipX) {
            switch (rotation) {
                case 1:
                    sprite.rotation = Math.PI / 2;
                    sprite.position.set(dx + dw, dy + dh);
                    sprite.scale.set(-dh / texW, dw / texH);
                    break;
                case 2:
                    sprite.rotation = Math.PI;
                    sprite.position.set(dx, dy + dh);
                    sprite.scale.set(-dw / texW, dh / texH);
                    break;
                case 3:
                    sprite.rotation = -Math.PI / 2;
                    sprite.position.set(dx, dy);
                    sprite.scale.set(-dh / texW, dw / texH);
                    break;
                default:
                    sprite.rotation = 0;
                    sprite.position.set(dx + dw, dy);
                    sprite.scale.set(-dw / texW, dh / texH);
                    break;
            }
        } else {
            switch (rotation) {
                case 1:
                    sprite.rotation = Math.PI / 2;
                    sprite.position.set(dx + dw, dy);
                    sprite.scale.set(dh / texW, dw / texH);
                    break;
                case 2:
                    sprite.rotation = Math.PI;
                    sprite.position.set(dx + dw, dy + dh);
                    sprite.scale.set(dw / texW, dh / texH);
                    break;
                case 3:
                    sprite.rotation = -Math.PI / 2;
                    sprite.position.set(dx, dy + dh);
                    sprite.scale.set(dh / texW, dw / texH);
                    break;
                default:
                    sprite.rotation = 0;
                    sprite.position.set(dx, dy);
                    sprite.scale.set(dw / texW, dh / texH);
                    break;
            }
        }
        this.activeLayer.currentContainer.addChild(sprite);
    }

    public parseColor(colorStr: string): ParsedColor {
        if (!colorStr) return { color: 0xffffff, alpha: 1 };
        const cached = this.colorCache.get(colorStr);
        if (cached) return cached;
        try {
            this.colorScratch.setValue(colorStr);
            const parsed: ParsedColor = {
                color: this.colorScratch.toNumber(),
                alpha: this.colorScratch.alpha,
            };
            if (this.colorCache.size > 512) {
                this.colorCache.clear();
            }
            this.colorCache.set(colorStr, parsed);
            return parsed;
        } catch {
            return { color: 0xffffff, alpha: 1 };
        }
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.canvasElement.removeEventListener('webglcontextlost', this.contextLostListener);

        this.backgroundGridLayer.dispose();
        this.scenePresenter.dispose();
        this.foregroundGridLayer.dispose();
        this.overlayLayer.destroy();
        this.tileTextures.dispose();
        this.textWidthCache.clear();
        this.textStyleCache.clear();

        if (!this.stage.destroyed) this.stage.destroy({ children: false });
        if (this.pixiRenderer) {
            this.pixiRenderer.destroy(false);
            this.pixiRenderer = null;
        }
    }
}
