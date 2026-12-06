import { Container, Graphics, Text, TextStyle, TextStyleAlign } from 'pixi.js';
import { DrawablePolyline } from '../editable/DrawablePolyline';
import { DrawableText } from '../editable/DrawableText';
import type { RenderOptions, Renderer } from '../Renderer';
import { ChipNode } from '../scene/ChipNode';
import { Projection2D } from '../scene/Projection2D';
import { Rgba, unpackRgba } from '../util/Color';
import { Size } from '../util/Size';
import { PixiLayerPool } from './PixiLayerPool';
import {
    needsStrokeRebuild,
    quantizeStrokeAlpha,
    selectTextFontBucket,
    splitTextLines,
} from './RenderMetrics';

export interface SceneRenderBackend {
    readonly dpr: number;
    setActiveLayer(layer: PixiLayerPool): void;
    flushRetiredTileTextures(): void;
    calculateLineWidth(projection: Projection2D, lineWidth?: Size): number;
    getOrCreateTextStyle(
        qSize: number,
        color: string,
        qAlpha: number,
        dpr: number,
        align: TextStyleAlign,
    ): { style: TextStyle; styleKey: string };
}

interface PolylineView {
    readonly container: Container;
    readonly fillGraphics: Graphics;
    readonly strokeGraphics: Graphics;
    epoch: number;
    fillGeometryVersion: number;
    fillClosed: boolean;
    fillEnabled: boolean;
    fillColor: Rgba;
    strokeGeometryVersion: number;
    strokeClosed: boolean;
    strokeEnabled: boolean;
    strokeColor: Rgba;
    localLineWidth: number;
}

interface TextView {
    readonly node: Text;
    underline: Graphics | null;
    epoch: number;
    qSize: number;
    text: string;
    styleKey: string;
}

const STROKE_REBUILD_TOLERANCE = 0.35;

function tracePolylinePath(g: Graphics, points: readonly { x: number; y: number }[], closed: boolean): void {
    g.moveTo(points[0].x, points[0].y);
    for (let p = 1; p < points.length; p++) {
        g.lineTo(points[p].x, points[p].y);
    }
    if (closed) {
        g.closePath();
    }
}

function destroyPolylineView(view: PolylineView): void {
    view.container.removeFromParent();
    if (!view.fillGraphics.destroyed) view.fillGraphics.destroy();
    if (!view.strokeGraphics.destroyed) view.strokeGraphics.destroy();
    if (!view.container.destroyed) view.container.destroy({ children: false });
}

function destroyTextView(view: TextView): void {
    view.node.removeFromParent();
    if (!view.node.destroyed) view.node.destroy();
    if (view.underline) {
        view.underline.removeFromParent();
        if (!view.underline.destroyed) view.underline.destroy();
    }
}

function ensureChildOrder(parent: Container, child: Container, index: number): void {
    if (parent.children[index] !== child) {
        parent.addChildAt(child, index);
    }
}

class ChipNodeView {
    public readonly root: Container = new Container();
    public epoch: number = 0;
    private readonly tileLayer: PixiLayerPool = new PixiLayerPool();

    public constructor() {
        this.root.addChild(this.tileLayer.root);
    }

    public resetTiles(): void {
        this.tileLayer.reset();
    }

    public sync(node: ChipNode, renderer: Renderer, backend: SceneRenderBackend): void {
        const tileMap = node.getTileMap();
        if (tileMap) {
            backend.setActiveLayer(this.tileLayer);
            tileMap.render(renderer, node.tileProjection);
        }
    }

    public destroy(): void {
        this.tileLayer.destroy();
        this.root.removeFromParent();
        if (!this.root.destroyed) this.root.destroy({ children: true });
    }
}

export class RetainedScenePresenter {
    public readonly root: Container = new Container();
    private readonly chipsContainer: Container = new Container();
    private readonly annotationsContainer: Container = new Container();
    private readonly polylineLayer: Container = new Container();
    private readonly textLayer: Container = new Container();
    private readonly underlineLayer: Container = new Container();
    private readonly labelLayer: Container = new Container();

    private readonly nodeViews: Map<ChipNode, ChipNodeView> = new Map();
    private readonly polylineViews: Map<DrawablePolyline, PolylineView> = new Map();
    private readonly textViews: Map<DrawableText, TextView> = new Map();
    private syncEpoch: number = 0;
    private polylineEpoch: number = 0;
    private textEpoch: number = 0;

    public constructor() {
        this.textLayer.addChild(this.underlineLayer);
        this.textLayer.addChild(this.labelLayer);
        this.annotationsContainer.addChild(this.polylineLayer);
        this.annotationsContainer.addChild(this.textLayer);
        this.root.addChild(this.chipsContainer);
        this.root.addChild(this.annotationsContainer);
    }

    public sync(
        nodes: readonly ChipNode[],
        polylines: readonly DrawablePolyline[],
        texts: readonly DrawableText[],
        worldProjection: Projection2D,
        renderer: Renderer,
        backend: SceneRenderBackend,
        options: RenderOptions,
    ): void {
        const epoch = ++this.syncEpoch;

        for (const view of this.nodeViews.values()) {
            view.resetTiles();
        }
        backend.flushRetiredTileTextures();

        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            let view = this.nodeViews.get(node);
            if (!view) {
                view = new ChipNodeView();
                this.nodeViews.set(node, view);
            }
            view.epoch = epoch;
            ensureChildOrder(this.chipsContainer, view.root, i);

            const visible = worldProjection.localAABBInScreen(node.getWorldAABB());
            view.root.visible = visible;
            if (visible) {
                view.sync(node, renderer, backend);
            }
        }

        if (this.nodeViews.size !== nodes.length) {
            for (const [node, view] of this.nodeViews) {
                if (view.epoch !== epoch) {
                    view.destroy();
                    this.nodeViews.delete(node);
                }
            }
        }

        const alpha = options && typeof options.annotationAlpha === 'number'
            ? Math.max(0, Math.min(1, options.annotationAlpha))
            : 1;
        const showAnnotations = !options || options.showAnnotations !== false;
        const visible = showAnnotations && alpha > 0;
        this.annotationsContainer.visible = visible;
        this.annotationsContainer.alpha = alpha;

        if (visible) {
            this.syncPolylines(polylines, worldProjection, backend);
            this.syncTexts(texts, worldProjection, renderer, backend);
        } else {
            this.pruneHiddenAnnotationViews(polylines, texts);
        }
    }

    private pruneHiddenAnnotationViews(
        polylines: readonly DrawablePolyline[],
        texts: readonly DrawableText[],
    ): void {
        if (this.polylineViews.size > 0) {
            const livePolylines = new Set(polylines);
            for (const [polyline, view] of this.polylineViews) {
                if (!livePolylines.has(polyline)) {
                    destroyPolylineView(view);
                    this.polylineViews.delete(polyline);
                }
            }
        }
        if (this.textViews.size > 0) {
            const liveTexts = new Set(texts);
            for (const [text, view] of this.textViews) {
                if (!liveTexts.has(text)) {
                    destroyTextView(view);
                    this.textViews.delete(text);
                }
            }
        }
    }

    private syncPolylines(
        polylines: readonly DrawablePolyline[],
        proj: Projection2D,
        backend: SceneRenderBackend,
    ): void {
        const scale = proj.getScale();
        this.polylineLayer.position.set(proj.tx, proj.ty);
        this.polylineLayer.scale.set(scale, scale);
        this.polylineLayer.rotation = 0;

        const epoch = ++this.polylineEpoch;

        for (let i = 0; i < polylines.length; i++) {
            const polyline = polylines[i];
            let view = this.polylineViews.get(polyline);
            if (!view) {
                const container = new Container();
                const fillGraphics = new Graphics();
                const strokeGraphics = new Graphics();
                container.addChild(fillGraphics);
                container.addChild(strokeGraphics);
                view = {
                    container,
                    fillGraphics,
                    strokeGraphics,
                    epoch,
                    fillGeometryVersion: -1,
                    fillClosed: false,
                    fillEnabled: false,
                    fillColor: 0,
                    strokeGeometryVersion: -1,
                    strokeClosed: false,
                    strokeEnabled: false,
                    strokeColor: 0,
                    localLineWidth: -1,
                };
                this.polylineViews.set(polyline, view);
            } else {
                view.epoch = epoch;
            }
            ensureChildOrder(this.polylineLayer, view.container, i);

            const inScreen = proj.localAABBInScreen(polyline.getLocalAABB());
            view.container.visible = inScreen;
            if (!inScreen) continue;

            const style = polyline.style;
            const geomVersion = polyline.geometryVersion;

            const needFillRebuild =
                view.fillGeometryVersion !== geomVersion
                || view.fillClosed !== style.closed
                || view.fillEnabled !== style.fill
                || view.fillColor !== style.fillColor;

            const nextLocalLineWidth = style.stroke && scale > 0
                ? backend.calculateLineWidth(proj, style.lineWidth) / scale
                : 0;

            const needStrokeRebuild =
                view.strokeGeometryVersion !== geomVersion
                || view.strokeClosed !== style.closed
                || view.strokeEnabled !== style.stroke
                || view.strokeColor !== style.strokeColor
                || (style.stroke && needsStrokeRebuild(view.localLineWidth, nextLocalLineWidth, STROKE_REBUILD_TOLERANCE));

            if (!needFillRebuild && !needStrokeRebuild) continue;

            const points = polyline.getPoints();

            if (needFillRebuild) {
                const fg = view.fillGraphics;
                fg.clear();
                const f = style.fill && points.length > 0 ? unpackRgba(style.fillColor) : null;
                if (f && f.alpha > 0) {
                    tracePolylinePath(fg, points, style.closed);
                    fg.fill({ color: f.color, alpha: f.alpha });
                    fg.visible = true;
                } else {
                    fg.visible = false;
                }
                view.fillGeometryVersion = geomVersion;
                view.fillClosed = style.closed;
                view.fillEnabled = style.fill;
                view.fillColor = style.fillColor;
            }

            if (needStrokeRebuild) {
                const sg = view.strokeGraphics;
                sg.clear();
                const s = style.stroke && points.length > 0 && nextLocalLineWidth > 0
                    ? unpackRgba(style.strokeColor)
                    : null;
                if (s && s.alpha > 0) {
                    tracePolylinePath(sg, points, style.closed);
                    sg.stroke({
                        width: nextLocalLineWidth,
                        color: s.color,
                        alpha: s.alpha,
                        cap: 'round',
                        join: 'round',
                    });
                    sg.visible = true;
                } else {
                    sg.visible = false;
                }
                view.strokeGeometryVersion = geomVersion;
                view.strokeClosed = style.closed;
                view.strokeEnabled = style.stroke;
                view.strokeColor = style.strokeColor;
                view.localLineWidth = nextLocalLineWidth;
            }
        }

        if (this.polylineViews.size !== polylines.length) {
            for (const [polyline, view] of this.polylineViews) {
                if (view.epoch !== epoch) {
                    destroyPolylineView(view);
                    this.polylineViews.delete(polyline);
                }
            }
        }
    }

    private syncTexts(
        texts: readonly DrawableText[],
        proj: Projection2D,
        renderer: Renderer,
        backend: SceneRenderBackend,
    ): void {
        const epoch = ++this.textEpoch;
        const dpr = backend.dpr;

        for (let i = 0; i < texts.length; i++) {
            const item = texts[i];
            let view = this.textViews.get(item);
            if (!view) {
                view = {
                    node: new Text({ text: '', resolution: 1, autoGenerateMipmaps: true }),
                    underline: null,
                    epoch,
                    qSize: 0,
                    text: '',
                    styleKey: '',
                };
                this.textViews.set(item, view);
            } else {
                view.epoch = epoch;
            }
            ensureChildOrder(this.labelLayer, view.node, i);

            const state = item.syncRenderState(proj, renderer);
            const visible = state.screenFontSize >= 3 && state.alpha > 0 && proj.localAABBInScreen(state.aabb);
            view.node.visible = visible;
            if (!visible) {
                if (view.underline) view.underline.visible = false;
                continue;
            }

            const qSize = selectTextFontBucket(state.screenFontSize, view.qSize);
            view.qSize = qSize;
            const qAlpha = quantizeStrokeAlpha(state.alpha);
            const content = splitTextLines(state.displayText).join('\n');
            const { style, styleKey } = backend.getOrCreateTextStyle(qSize, item.colorString, qAlpha, dpr, 'center');

            if (view.text !== content) {
                view.node.text = content;
                view.text = content;
            }
            if (view.styleKey !== styleKey) {
                view.node.style = style;
                view.styleKey = styleKey;
            }

            const screenPos = proj.toScreen(item.x, item.y);
            view.node.anchor.set(0.5, 0.5);
            view.node.position.set(screenPos.x, screenPos.y);
            view.node.rotation = 0;
            const ratio = state.screenFontSize / qSize;
            view.node.scale.set(ratio, ratio);

            if (item.link) {
                if (!view.underline) {
                    view.underline = new Graphics();
                    this.underlineLayer.addChild(view.underline);
                }
                const ul = view.underline;
                ul.visible = true;
                ul.clear();

                const p1 = proj.toScreen(state.aabb.x1, state.aabb.y1);
                const p2 = proj.toScreen(state.aabb.x2, state.aabb.y2);
                const ux1 = Math.min(p1.x, p2.x);
                const ux2 = Math.max(p1.x, p2.x);
                const uy = Math.max(p1.y, p2.y);

                const parsed = unpackRgba(item.color);
                if (parsed.alpha > 0) {
                    ul.moveTo(ux1, uy).lineTo(ux2, uy).stroke({
                        width: 2 * dpr,
                        color: parsed.color,
                        alpha: parsed.alpha,
                    });
                }
            } else if (view.underline) {
                view.underline.removeFromParent();
                if (!view.underline.destroyed) view.underline.destroy();
                view.underline = null;
            }
        }

        if (this.textViews.size !== texts.length) {
            for (const [text, view] of this.textViews) {
                if (view.epoch !== epoch) {
                    destroyTextView(view);
                    this.textViews.delete(text);
                }
            }
        }
    }

    public dispose(): void {
        for (const view of this.nodeViews.values()) {
            view.destroy();
        }
        this.nodeViews.clear();
        for (const view of this.polylineViews.values()) {
            destroyPolylineView(view);
        }
        this.polylineViews.clear();
        for (const view of this.textViews.values()) {
            destroyTextView(view);
        }
        this.textViews.clear();
        this.root.removeFromParent();
        if (!this.root.destroyed) this.root.destroy({ children: true });
    }
}
