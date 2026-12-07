import { Container, Graphics, Text, TextStyle, TextStyleAlign } from 'pixi.js';
import { DrawablePolyline } from '../editable/DrawablePolyline';
import { DrawableText } from '../editable/DrawableText';
import type { RenderOptions, Renderer } from '../Renderer';
import { ChipNode } from '../scene/ChipNode';
import { Projection2D } from '../scene/Projection2D';
import {
    computeEffectiveMaskBounds,
    ensureClockwisePolygon,
    prepareMaskPolygons,
} from '../scene/MaskGeometry';
import type { TileRenderOptions } from '../tile/ChipTileMap';
import { computeChipScreenRect } from '../tile/TileGeometry';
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

function traceDashedPolyline(
    g: Graphics,
    points: readonly { x: number; y: number }[],
    closed: boolean,
    dashLen: number,
    gapLen: number,
): void {
    const count = points.length;
    if (count < 2) return;
    const step = dashLen + gapLen;
    if (!(step > 0) || !(dashLen > 0)) return;
    const edgeCount = closed && count >= 3 ? count : count - 1;
    for (let i = 0; i < edgeCount; i++) {
        const a = points[i];
        const b = points[(i + 1) % count];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len <= 1e-6) continue;
        const ux = dx / len;
        const uy = dy / len;
        for (let t = 0; t < len; t += step) {
            const tEnd = Math.min(len, t + dashLen);
            g.moveTo(a.x + ux * t, a.y + uy * t);
            g.lineTo(a.x + ux * tEnd, a.y + uy * tEnd);
        }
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
    private readonly baseTileLayer: PixiLayerPool = new PixiLayerPool();
    private readonly veilGraphics: Graphics = new Graphics();
    private readonly maskedTileLayer: PixiLayerPool = new PixiLayerPool();
    private readonly maskGraphics: Graphics = new Graphics();

    public constructor() {
        this.veilGraphics.visible = false;
        this.maskedTileLayer.root.visible = false;
        this.maskGraphics.visible = false;
        this.root.addChild(this.baseTileLayer.root);
        this.root.addChild(this.veilGraphics);
        this.root.addChild(this.maskedTileLayer.root);
        this.root.addChild(this.maskGraphics);
    }

    public resetTiles(): void {
        this.baseTileLayer.reset();
        this.maskedTileLayer.reset();
    }

    public sync(
        node: ChipNode,
        worldProjection: Projection2D,
        renderer: Renderer,
        backend: SceneRenderBackend,
        showEditMask: boolean,
    ): void {
        const preparedLocalMasks = prepareMaskPolygons(node.getEnabledMaskPolygons());
        const hasActiveMasks = preparedLocalMasks.length > 0;
        const tileMap = node.getTileMap();

        if (!hasActiveMasks) {
            this.baseTileLayer.root.mask = null;
            this.baseTileLayer.root.alpha = 1;
            this.veilGraphics.visible = false;
            this.maskedTileLayer.root.visible = false;
            this.maskedTileLayer.root.mask = null;
            this.maskGraphics.visible = false;

            const visible = worldProjection.localAABBInScreen(node.getWorldAABB());
            this.root.visible = visible;
            if (visible && tileMap) {
                backend.setActiveLayer(this.baseTileLayer);
                tileMap.render(renderer, node.tileProjection, { manageLoading: true });
            } else {
                tileMap?.cancelPendingLoads();
            }
            return;
        }

        // Build screen-space stencil mask normalized to CW winding so even Flip-X chips union cleanly on WebGL & Canvas2D.
        const mg = this.maskGraphics;
        mg.clear();
        mg.position.set(0, 0);
        mg.scale.set(1, 1);
        mg.rotation = 0;
        for (const poly of preparedLocalMasks) {
            const screenPts = poly.points.map(pt => node.projection.toScreen(pt.x, pt.y));
            const cwScreenPts = ensureClockwisePolygon(screenPts);
            if (cwScreenPts.length >= 3) {
                tracePolylinePath(mg, cwScreenPts, true);
            }
        }
        mg.fill({ color: 0xffffff, alpha: 1 });
        mg.visible = true;

        const effectiveLocalBounds = computeEffectiveMaskBounds(node.getLocalAABB(), preparedLocalMasks);

        if (!showEditMask) {
            this.baseTileLayer.root.mask = mg;
            this.baseTileLayer.root.alpha = 1;
            this.veilGraphics.visible = false;
            this.maskedTileLayer.root.visible = false;
            this.maskedTileLayer.root.mask = null;

            const effectiveWorldAABB = effectiveLocalBounds
                ? node.transform.localAABBToWorld(effectiveLocalBounds)
                : null;
            const visible = !!(effectiveWorldAABB && worldProjection.localAABBInScreen(effectiveWorldAABB));
            this.root.visible = visible;
            if (visible && tileMap) {
                backend.setActiveLayer(this.baseTileLayer);
                tileMap.render(renderer, node.tileProjection, {
                    chipScale: node.chipScale,
                    coveragePolygons: preparedLocalMasks,
                    effectiveLocalBounds,
                    manageLoading: true,
                });
            } else {
                tileMap?.cancelPendingLoads();
            }
            return;
        }

        // Edit mode (focused chip): dimmed full chip beneath + bright masked interior on top.
        this.baseTileLayer.root.mask = null;
        this.baseTileLayer.root.alpha = 0.9;
        const visible = worldProjection.localAABBInScreen(node.getWorldAABB());
        this.root.visible = visible;
        if (!visible) {
            this.veilGraphics.visible = false;
            this.maskedTileLayer.root.visible = false;
            this.maskedTileLayer.root.mask = null;
            tileMap?.cancelPendingLoads();
            return;
        }

        if (tileMap) {
            backend.setActiveLayer(this.baseTileLayer);
            tileMap.render(renderer, node.tileProjection, { manageLoading: true });
        }

        const chipRect = computeChipScreenRect(node.tileProjection, node.chip.width, node.chip.height);
        const veil = this.veilGraphics;
        veil.clear();
        if (chipRect.width > 0 && chipRect.height > 0) {
            veil.rect(chipRect.left, chipRect.top, chipRect.width, chipRect.height);
            veil.fill({ color: 0x000000, alpha: 0.62 });
            veil.visible = true;
        } else {
            veil.visible = false;
        }

        this.maskedTileLayer.root.visible = true;
        this.maskedTileLayer.root.mask = mg;
        if (effectiveLocalBounds && tileMap) {
            backend.setActiveLayer(this.maskedTileLayer);
            tileMap.render(renderer, node.tileProjection, {
                chipScale: node.chipScale,
                coveragePolygons: preparedLocalMasks,
                effectiveLocalBounds,
                manageLoading: false,
            });
        }
    }

    public destroy(): void {
        this.baseTileLayer.root.mask = null;
        this.maskedTileLayer.root.mask = null;
        this.baseTileLayer.destroy();
        this.maskedTileLayer.destroy();
        if (!this.veilGraphics.destroyed) this.veilGraphics.destroy();
        if (!this.maskGraphics.destroyed) this.maskGraphics.destroy();
        this.root.removeFromParent();
        if (!this.root.destroyed) this.root.destroy({ children: true });
    }
}

export class RetainedScenePresenter {
    public readonly root: Container = new Container();
    private readonly chipsContainer: Container = new Container();
    private readonly maskOutlineLayer: Graphics = new Graphics();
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
        this.maskOutlineLayer.visible = false;
        this.root.addChild(this.chipsContainer);
        this.root.addChild(this.maskOutlineLayer);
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

        const isMaskEditMode = !!options && options.maskDisplayMode === 'edit';
        const focusedId = isMaskEditMode ? options.focusedMaskNodeId : null;
        const focusedNode = focusedId ? (nodes.find(n => n.id === focusedId) || null) : null;

        // Bring the focused chip (including its dimmed outer area) temporarily to the front.
        const orderedNodes = focusedNode
            ? [...nodes.filter(n => n !== focusedNode), focusedNode]
            : nodes;

        for (let i = 0; i < orderedNodes.length; i++) {
            const node = orderedNodes[i];
            const view = this.getOrCreateNodeView(this.nodeViews, node, this.chipsContainer, i, epoch);
            view.sync(node, worldProjection, renderer, backend, node === focusedNode);
        }

        this.pruneStaleNodeViews(this.nodeViews, nodes.length, epoch);
        this.syncMaskOutlines(focusedNode, backend.dpr);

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

    private getOrCreateNodeView(
        map: Map<ChipNode, ChipNodeView>,
        node: ChipNode,
        parent: Container,
        index: number,
        epoch: number,
    ): ChipNodeView {
        let view = map.get(node);
        if (!view) {
            view = new ChipNodeView();
            map.set(node, view);
        }
        view.epoch = epoch;
        ensureChildOrder(parent, view.root, index);
        return view;
    }

    private pruneStaleNodeViews(map: Map<ChipNode, ChipNodeView>, expectedLength: number, epoch: number): void {
        if (map.size !== expectedLength) {
            for (const [node, view] of map) {
                if (view.epoch !== epoch) {
                    view.destroy();
                    map.delete(node);
                }
            }
        }
    }

    private syncMaskOutlines(focusedNode: ChipNode | null, dpr: number): void {
        const g = this.maskOutlineLayer;
        g.clear();
        if (!focusedNode || focusedNode.masks.length === 0) {
            g.visible = false;
            return;
        }
        g.visible = true;
        const proj = focusedNode.projection;
        for (const mask of focusedNode.masks) {
            const pts = mask.getPoints();
            if (pts.length < 2) continue;
            const screenPts = pts.map(pt => proj.toScreen(pt.x, pt.y));
            const closed = pts.length >= 3;
            if (mask.maskEnabled) {
                if (closed) {
                    tracePolylinePath(g, screenPts, true);
                    g.fill({ color: 0x34d399, alpha: 0.05 });
                }
                tracePolylinePath(g, screenPts, closed);
                g.stroke({ width: 3.5 * dpr, color: 0x000000, alpha: 0.55, cap: 'round', join: 'round' });
                tracePolylinePath(g, screenPts, closed);
                g.stroke({ width: 2 * dpr, color: 0x34d399, alpha: 0.95, cap: 'round', join: 'round' });
            } else {
                if (closed) {
                    tracePolylinePath(g, screenPts, true);
                    g.fill({ color: 0x94a3b8, alpha: 0.05 });
                }
                traceDashedPolyline(g, screenPts, closed, 6 * dpr, 4 * dpr);
                g.stroke({ width: 3 * dpr, color: 0x000000, alpha: 0.45, cap: 'round', join: 'round' });
                traceDashedPolyline(g, screenPts, closed, 6 * dpr, 4 * dpr);
                g.stroke({ width: 1.75 * dpr, color: 0x94a3b8, alpha: 0.9, cap: 'round', join: 'round' });
            }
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
        if (!this.maskOutlineLayer.destroyed) this.maskOutlineLayer.destroy();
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
