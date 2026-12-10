import { AnnotationCameraRect, AnnotationChipInstance, AnnotationData, AnnotationMask } from "../data/Annotation";
import { ChipContent } from "../data/Chip";
import { Drawable } from "../editable/Drawable";
import { createMaskPolyline, DrawablePolyline, Point } from "../editable/DrawablePolyline";
import { DrawableText } from "../editable/DrawableText";
import {
    cloneWorldRect,
    isValidWorldRect,
    normalizeWorldRect,
    worldRectsEqual,
    worldRectToAABB,
} from "../editors/RectGeometry";
import { DEFAULT_RENDER_OPTIONS, Renderer, RenderOptions } from "../Renderer";
import { AABB } from "../util/AABB";
import { BoardViewport } from "./BoardViewport";
import { ChipNode } from "./ChipNode";
import { reorderByIds } from "./ChipOrder";
import { CHIP_SCALE_EPSILON, ChipTransform, normalizeChipScale, normalizeQuarterTurns, QuarterTurn } from "./ChipTransform";
import { prepareMaskPolygons } from "./MaskGeometry";
import { Projection2D } from "./Projection2D";

export interface ChipTransformSnapshot {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly scale: number;
    readonly rotation: QuarterTurn;
    readonly flipX: boolean;
    readonly fixed: boolean;
    readonly listed: boolean;
}

export interface ChipNodeSnapshot {
    readonly id: string;
    readonly index: number;
    readonly chip: ChipContent;
    readonly x: number;
    readonly y: number;
    readonly scale: number;
    readonly rotation: QuarterTurn;
    readonly flipX: boolean;
    readonly fixed: boolean;
    readonly listed: boolean;
    readonly masks: AnnotationMask[];
}

/**
 * Owns the active board's chip nodes, world-space annotations, viewport bounds, projections, and render options.
 */
export class BoardScene {
    public readonly viewport: BoardViewport;
    private readonly onTileLoaded: () => void;

    private nodes: ChipNode[] = [];
    private activeNode: ChipNode = null;
    public data: AnnotationData = null;
    public camera: AnnotationCameraRect = null;
    public exportView: AnnotationCameraRect = null;
    public polylines: DrawablePolyline[] = [];
    public texts: DrawableText[] = [];
    private renderOptions: RenderOptions = { ...DEFAULT_RENDER_OPTIONS };

    public constructor(viewport: BoardViewport, onTileLoaded?: () => void) {
        this.viewport = viewport;
        this.onTileLoaded = onTileLoaded || (() => {});
    }

    public getNodes(): readonly ChipNode[] {
        return this.nodes;
    }

    public getActiveNode(): ChipNode {
        return this.activeNode;
    }

    public setActiveNode(node: ChipNode): void {
        if (node === null || this.nodes.indexOf(node) >= 0) {
            this.activeNode = node;
        }
    }

    public findNodeById(id: string): ChipNode {
        if (!id) return null;
        return this.nodes.find(node => node.id === id) || null;
    }

    public getActiveProjection(): Projection2D {
        if (this.renderOptions.maskDisplayMode === "edit") {
            const focused = this.getFocusedMaskNode() || this.activeNode;
            if (focused) return focused.projection;
        }
        return this.viewport.worldProjection;
    }

    public getFocusedMaskNode(): ChipNode | null {
        if (this.renderOptions.maskDisplayMode !== "edit" || !this.renderOptions.focusedMaskNodeId) {
            return null;
        }
        return this.findNodeById(this.renderOptions.focusedMaskNodeId);
    }

    public getMasksForFocusedNode(): DrawablePolyline[] {
        const focused = this.getFocusedMaskNode();
        return focused ? focused.masks : [];
    }

    public getAllMasks(): DrawablePolyline[] {
        const all: DrawablePolyline[] = [];
        for (const node of this.nodes) {
            for (const mask of node.masks) {
                all.push(mask);
            }
        }
        return all;
    }

    public getRenderOptions(): RenderOptions {
        return this.renderOptions;
    }

    public setRenderOptions(patch: Partial<RenderOptions>): boolean {
        const next: RenderOptions = {
            annotationAlpha: patch.annotationAlpha !== undefined
                ? Math.max(0, Math.min(1, patch.annotationAlpha))
                : this.renderOptions.annotationAlpha,
            showAnnotations: patch.showAnnotations !== undefined
                ? !!patch.showAnnotations
                : this.renderOptions.showAnnotations,
            maskDisplayMode: patch.maskDisplayMode !== undefined
                ? patch.maskDisplayMode
                : this.renderOptions.maskDisplayMode,
            focusedMaskNodeId: patch.focusedMaskNodeId !== undefined
                ? patch.focusedMaskNodeId
                : this.renderOptions.focusedMaskNodeId,
            maskOutsideAlpha: patch.maskOutsideAlpha !== undefined
                ? Math.max(0, Math.min(1, patch.maskOutsideAlpha))
                : this.renderOptions.maskOutsideAlpha,
        };
        if (next.annotationAlpha === this.renderOptions.annotationAlpha
            && next.showAnnotations === this.renderOptions.showAnnotations
            && next.maskDisplayMode === this.renderOptions.maskDisplayMode
            && next.focusedMaskNodeId === this.renderOptions.focusedMaskNodeId
            && next.maskOutsideAlpha === this.renderOptions.maskOutsideAlpha) {
            return false;
        }
        const maskBoundsChanged = next.maskDisplayMode !== this.renderOptions.maskDisplayMode
            || next.focusedMaskNodeId !== this.renderOptions.focusedMaskNodeId;
        this.renderOptions = next;
        if (maskBoundsChanged) {
            this.syncMaskFitBounds();
            this.viewport.sync();
        }
        return true;
    }

    public replaceWithChip(chip: ChipContent): boolean {
        if (this.activeNode && this.activeNode.chip.name === chip.name && this.nodes.length === 1) {
            return false;
        }
        this.dispose();
        const node = new ChipNode(chip);
        node.ensureTileMap(this.onTileLoaded);
        this.nodes = [node];
        this.activeNode = node;
        this.camera = null;
        this.viewport.setExtraBounds(null);
        this.viewport.setFitBounds(null);
        this.viewport.setPanBounds(null);
        this.viewport.updateBounds(this.nodes);
        this.viewport.fitAll();
        return true;
    }

    public addChipNode(
        chip: ChipContent,
        transform: ChipTransform = new ChipTransform(),
        index: number = this.nodes.length,
        id?: string,
    ): ChipNode {
        const node = new ChipNode(chip, transform, id);
        node.ensureTileMap(this.onTileLoaded);
        const bounded = Math.max(0, Math.min(index, this.nodes.length));
        this.nodes.splice(bounded, 0, node);
        if (!this.activeNode) this.activeNode = node;
        this.viewport.updateBounds(this.nodes);
        this.syncMaskFitBounds();
        return node;
    }

    public restoreChipNode(snapshot: ChipNodeSnapshot): ChipNode {
        const transform = new ChipTransform(
            snapshot.x,
            snapshot.y,
            snapshot.scale,
            snapshot.rotation,
            !!snapshot.flipX,
        );
        const node = new ChipNode(snapshot.chip, transform, snapshot.id);
        node.fixed = !!snapshot.fixed;
        node.listed = snapshot.listed !== false;
        node.masks = (snapshot.masks || []).map(mask =>
            createMaskPolyline(
                (mask.points || []).map(pt => new Point(pt.x, pt.y)),
                snapshot.id,
            ));
        node.ensureTileMap(this.onTileLoaded);
        const bounded = Math.max(0, Math.min(snapshot.index, this.nodes.length));
        this.nodes.splice(bounded, 0, node);
        if (!this.activeNode) this.activeNode = node;
        this.viewport.updateBounds(this.nodes);
        this.syncMaskFitBounds();
        return node;
    }

    public computeNextChipPosition(): { x: number; y: number } {
        if (this.nodes.length === 0) return { x: 0, y: 0 };
        const effectiveBoxes = this.nodes
            .map(node => node.getEffectiveWorldAABB())
            .filter((box): box is AABB => !!box);
        const union = AABB.combineAll(
            effectiveBoxes.length > 0
                ? effectiveBoxes
                : this.nodes.map(node => node.getWorldAABB()),
        );
        const unionWidth = union.x2 - union.x1;
        const gap = Math.round(Math.max(0.5, Math.min(2, unionWidth * 0.05)) * 100) / 100;
        return {
            x: Math.round((union.x2 + gap) * 100) / 100,
            y: Math.round(union.y1 * 100) / 100,
        };
    }

    public canRemoveChipNode(node: ChipNode): boolean {
        return !!node && this.nodes.length > 1 && this.nodes.indexOf(node) >= 0;
    }

    public removeChipNode(node: ChipNode): boolean {
        const index = this.nodes.indexOf(node);
        if (index < 0) return false;
        this.nodes.splice(index, 1);
        node.dispose();
        if (this.activeNode === node) {
            this.activeNode = this.nodes[0] || null;
        }
        if (this.nodes.length > 0 && !this.nodes.some(n => n.listed)) {
            this.nodes[0].listed = true;
        }
        this.viewport.updateBounds(this.nodes);
        this.syncMaskFitBounds();
        return true;
    }

    public reorderChipNode(node: ChipNode, targetIndex: number): boolean {
        const fromIndex = this.nodes.indexOf(node);
        if (fromIndex < 0) return false;
        const clamped = Math.max(0, Math.min(this.nodes.length - 1, Math.round(targetIndex)));
        if (fromIndex === clamped) return false;
        this.nodes.splice(fromIndex, 1);
        this.nodes.splice(clamped, 0, node);
        return true;
    }

    public setChipOrder(ids: readonly string[]): boolean {
        if (!ids || ids.length === 0 || this.nodes.length <= 1) return false;
        const reordered = reorderByIds(this.nodes, ids);
        let changed = false;
        for (let i = 0; i < reordered.length; i++) {
            if (reordered[i] !== this.nodes[i]) {
                changed = true;
                break;
            }
        }
        if (!changed) return false;
        this.nodes = reordered;
        return true;
    }

    public setChipTransform(
        node: ChipNode,
        x: number,
        y: number,
        scale?: number,
        rotation?: number,
        flipX?: boolean,
    ): void {
        node.transform.setPosition(x, y);
        if (scale !== undefined) node.transform.setScale(scale);
        if (rotation !== undefined) node.transform.setRotation(rotation);
        if (flipX !== undefined) node.transform.setFlipX(flipX);
        this.viewport.updateBounds(this.nodes);
    }

    private reorientChipNode(node: ChipNode, mutate: () => void): boolean {
        if (!node || node.fixed) return false;

        this.viewport.sync();
        const fitScale = this.viewport.getFitScale();
        const wasFit = this.nodes.length === 1
            && Math.abs(this.viewport.getScale() - fitScale) / Math.max(1e-6, fitScale) <= 1e-4;
        const centerScreenX = this.viewport.getViewportWidth() / 2;
        const centerScreenY = this.viewport.getViewportHeight() / 2;
        node.syncProjection(this.viewport);
        const anchorLocal = this.viewport.worldProjection.toLocal(centerScreenX, centerScreenY);
        const anchorChipLocal = node.projection.toLocal(centerScreenX, centerScreenY);

        const oldWorldAABB = node.getWorldAABB();
        const wasAtOrigin = this.nodes.length === 1
            && Math.abs(oldWorldAABB.x1) <= 1e-6
            && Math.abs(oldWorldAABB.y1) <= 1e-6;
        const localCenterX = node.chipScale.widthMm / 2;
        const localCenterY = node.chipScale.heightMm / 2;
        const oldWorldCenter = node.transform.localToWorld(localCenterX, localCenterY);

        mutate();
        if (wasAtOrigin) {
            node.transform.alignLocalAABBTopLeftTo(node.getLocalAABB(), 0, 0);
        } else {
            node.transform.setPosition(0, 0);
            const orientedCenterOffset = node.transform.localToWorld(localCenterX, localCenterY);
            node.transform.setPosition(
                oldWorldCenter.x - orientedCenterOffset.x,
                oldWorldCenter.y - orientedCenterOffset.y,
            );
        }

        this.viewport.updateBounds(this.nodes);
        this.syncMaskFitBounds();
        if (wasFit) {
            this.viewport.fitAll();
        } else if (node === this.activeNode) {
            const newWorldAnchor = node.transform.localToWorld(anchorChipLocal.x, anchorChipLocal.y);
            this.viewport.setCenterWorld(newWorldAnchor.x, newWorldAnchor.y);
        } else {
            this.viewport.setCenterWorld(anchorLocal.x, anchorLocal.y);
        }
        return true;
    }

    public setChipPosition(node: ChipNode, x: number, y: number, updateViewportBounds: boolean = true): boolean {
        if (!node || node.fixed || !Number.isFinite(x) || !Number.isFinite(y)) return false;
        if (Math.abs(node.transform.x - x) <= 1e-9 && Math.abs(node.transform.y - y) <= 1e-9) {
            return false;
        }
        node.transform.setPosition(x, y);
        if (updateViewportBounds) {
            this.viewport.updateBounds(this.nodes);
        }
        this.syncMaskFitBounds();
        return true;
    }

    public moveChipNode(node: ChipNode, dx: number, dy: number, updateViewportBounds: boolean = true): boolean {
        if (!node || node.fixed) return false;
        return this.setChipPosition(node, node.transform.x + dx, node.transform.y + dy, updateViewportBounds);
    }

    public resetChipPosition(node: ChipNode): boolean {
        if (!node || node.fixed) return false;
        const oldX = node.transform.x;
        const oldY = node.transform.y;
        node.transform.alignLocalAABBTopLeftTo(node.getLocalAABB(), 0, 0);
        if (Math.abs(node.transform.x - oldX) <= 1e-9 && Math.abs(node.transform.y - oldY) <= 1e-9) {
            return false;
        }
        this.viewport.updateBounds(this.nodes);
        this.syncMaskFitBounds();
        return true;
    }

    public setChipScale(node: ChipNode, nextScale: number): boolean {
        if (!node || node.fixed || !Number.isFinite(nextScale) || !(nextScale > 0)) return false;
        const clamped = normalizeChipScale(nextScale);
        if (Math.abs(node.transform.scale - clamped) <= CHIP_SCALE_EPSILON) {
            return false;
        }
        const anchorBefore = node.getEffectiveWorldAABB() || node.getWorldAABB();
        node.transform.setScale(clamped);
        const anchorAfter = node.getEffectiveWorldAABB() || node.getWorldAABB();
        const dx = anchorBefore.x1 - anchorAfter.x1;
        const dy = anchorBefore.y1 - anchorAfter.y1;
        node.transform.moveWorld(
            Math.abs(dx) <= 1e-12 ? 0 : dx,
            Math.abs(dy) <= 1e-12 ? 0 : dy,
        );
        this.viewport.updateBounds(this.nodes);
        this.syncMaskFitBounds();
        this.viewport.sync();
        return true;
    }

    public resetChipScale(node: ChipNode): boolean {
        return this.setChipScale(node, 1);
    }

    public setChipFixed(node: ChipNode, fixed: boolean): boolean {
        if (!node) return false;
        const next = !!fixed;
        if (node.fixed === next) return false;
        node.fixed = next;
        return true;
    }

    public canSetChipListed(node: ChipNode, listed: boolean): boolean {
        if (!node) return false;
        if (listed) return true;
        return this.nodes.some(other => other !== node && other.listed);
    }

    public setChipListed(node: ChipNode, listed: boolean): boolean {
        if (!node) return false;
        const next = !!listed;
        if (node.listed === next) return false;
        if (!next && !this.canSetChipListed(node, false)) return false;
        node.listed = next;
        return true;
    }

    public finishChipDrag(): void {
        this.viewport.updateBounds(this.nodes);
        this.syncMaskFitBounds();
        this.viewport.sync();
    }

    public rotateChipNode(node: ChipNode, deltaQuarterTurns: number): boolean {
        if (!node || node.fixed) return false;
        const turns = normalizeQuarterTurns(deltaQuarterTurns);
        if (turns === 0) return false;
        return this.reorientChipNode(node, () => node.transform.rotateBy(turns));
    }

    public flipChipNode(node: ChipNode, axis: "x" | "y"): boolean {
        if (!node || node.fixed) return false;
        return this.reorientChipNode(node, () => {
            if (axis === "x") node.transform.flipWorldX();
            else node.transform.flipWorldY();
        });
    }

    public resetChipOrientation(node: ChipNode): boolean {
        if (!node || node.fixed) return false;
        if (node.transform.rotation === 0 && !node.transform.flipX) return false;
        return this.reorientChipNode(node, () => {
            node.transform.setRotation(0);
            node.transform.setFlipX(false);
        });
    }

    public setChipRotation(node: ChipNode, targetRotation: QuarterTurn): boolean {
        if (!node || node.fixed) return false;
        const delta = normalizeQuarterTurns(targetRotation - node.transform.rotation);
        return this.rotateChipNode(node, delta);
    }

    public rotateActiveChip(deltaQuarterTurns: number): boolean {
        if (!this.activeNode || this.activeNode.fixed) return false;
        return this.rotateChipNode(this.activeNode, deltaQuarterTurns);
    }

    public applyChipTransformSnapshot(node: ChipNode, snapshot: ChipTransformSnapshot): boolean {
        if (!node || !snapshot) return false;
        this.viewport.sync();
        const fitScale = this.viewport.getFitScale();
        const wasFit = this.nodes.length === 1
            && Math.abs(this.viewport.getScale() - fitScale) / Math.max(1e-6, fitScale) <= 1e-4;

        node.transform.setRotation(snapshot.rotation);
        node.transform.setFlipX(!!snapshot.flipX);
        node.transform.setScale(snapshot.scale);
        node.transform.setPosition(snapshot.x, snapshot.y);
        node.fixed = !!snapshot.fixed;
        node.listed = snapshot.listed !== false;
        if (this.nodes.length > 0 && !this.nodes.some(n => n.listed)) {
            node.listed = true;
        }
        this.viewport.updateBounds(this.nodes);
        this.syncMaskFitBounds();
        if (wasFit) {
            this.viewport.fitAll();
        } else {
            this.viewport.sync();
        }
        return true;
    }

    public getCameraRect(): AnnotationCameraRect | null {
        return cloneWorldRect(this.camera);
    }

    public setCameraRect(rect: AnnotationCameraRect | null): boolean {
        const normalized = rect && isValidWorldRect(rect) ? normalizeWorldRect(rect) : null;
        if (worldRectsEqual(this.camera, normalized)) return false;
        this.camera = normalized;
        this.syncViewportExtraBounds();
        return true;
    }

    public focusCamera(): boolean {
        if (!this.camera) return false;
        return this.viewport.fitToWorldAABB(worldRectToAABB(this.camera), 0);
    }

    public getExportRect(): AnnotationCameraRect | null {
        return cloneWorldRect(this.exportView);
    }

    public setExportRect(rect: AnnotationCameraRect | null): boolean {
        const normalized = rect && isValidWorldRect(rect) ? normalizeWorldRect(rect) : null;
        if (worldRectsEqual(this.exportView, normalized)) return false;
        this.exportView = normalized;
        this.syncViewportExtraBounds();
        return true;
    }

    public focusExportRect(): boolean {
        if (!this.exportView) return false;
        return this.viewport.fitToWorldAABB(worldRectToAABB(this.exportView), 0);
    }

    private syncViewportExtraBounds(): void {
        const extras: AABB[] = [];
        if (this.camera) extras.push(worldRectToAABB(this.camera));
        if (this.exportView) extras.push(worldRectToAABB(this.exportView));
        this.viewport.setExtraBounds(extras.length > 0 ? AABB.combineAll(extras) : null);
        this.viewport.sync();
    }

    public fitAll(): void {
        this.viewport.fitAll();
    }

    public syncMaskFitBounds(): void {
        if (this.nodes.length === 0) {
            this.viewport.setFitBounds(null);
            this.viewport.setPanBounds(null);
            return;
        }
        let anyHasMask = false;
        let anyPanCropped = false;
        const fitBoxes: AABB[] = [];
        const panBoxes: AABB[] = [];
        for (const node of this.nodes) {
            const hasMask = prepareMaskPolygons(node.getMaskPolygons()).length > 0;
            if (hasMask) {
                anyHasMask = true;
            }
            const effectiveBox = node.getEffectiveWorldAABB();
            if (effectiveBox) {
                fitBoxes.push(effectiveBox);
            }
            const showExterior = this.renderOptions.maskDisplayMode === "edit"
                && node.id === this.renderOptions.focusedMaskNodeId;
            if (showExterior) {
                panBoxes.push(node.getWorldAABB());
            } else if (effectiveBox) {
                panBoxes.push(effectiveBox);
                if (hasMask) {
                    anyPanCropped = true;
                }
            }
        }
        this.viewport.setFitBounds(anyHasMask && fitBoxes.length > 0 ? AABB.combineAll(fitBoxes) : null);
        this.viewport.setPanBounds(anyPanCropped && panBoxes.length > 0 ? AABB.combineAll(panBoxes) : null);
    }

    private applyChipEntryToNode(
        node: ChipNode,
        chipEntry: AnnotationChipInstance | undefined,
        singleChipMode: boolean,
    ): void {
        const targetRotation = chipEntry ? normalizeQuarterTurns(chipEntry.rotation) : 0;
        const targetFlipX = !!(chipEntry && chipEntry.flipX);
        const targetScale = chipEntry ? normalizeChipScale(chipEntry.scale) : 1;
        const hasStoredPos = !!chipEntry
            && typeof chipEntry.x === "number" && Number.isFinite(chipEntry.x)
            && typeof chipEntry.y === "number" && Number.isFinite(chipEntry.y);
        const isLegacyZeroOrigin = !!chipEntry
            && chipEntry.x === 0 && chipEntry.y === 0
            && (targetRotation !== 0 || targetFlipX);
        node.fixed = !!(chipEntry && chipEntry.fixed);
        node.listed = chipEntry ? chipEntry.listed !== false : true;
        node.transform.setRotation(targetRotation);
        node.transform.setFlipX(targetFlipX);
        node.transform.setScale(targetScale);
        if (singleChipMode && (!hasStoredPos || isLegacyZeroOrigin)) {
            node.transform.alignLocalAABBTopLeftTo(node.getLocalAABB(), 0, 0);
        } else if (!hasStoredPos) {
            node.transform.alignLocalAABBTopLeftTo(node.getLocalAABB(), 0, 0);
        } else {
            node.transform.setPosition(chipEntry.x, chipEntry.y);
        }
        node.masks = [];
        if (chipEntry && Array.isArray(chipEntry.masks)) {
            for (const entry of chipEntry.masks) {
                if (!entry || !Array.isArray(entry.points) || entry.points.length < 3) continue;
                const points = entry.points.map(pt => new Point(pt.x, pt.y));
                node.masks.push(createMaskPolyline(points, node.id));
            }
        }
    }

    public loadActiveData(
        data: AnnotationData,
        chipContents?: ReadonlyMap<string, ChipContent>,
        preferredChipName?: string,
        forceReload: boolean = false,
    ): boolean {
        if (!forceReload && this.data === data) return false;
        if (this.nodes.length === 0 && (!chipContents || chipContents.size === 0)) return false;
        this.data = data;
        this.polylines = [];
        this.texts = [];
        for (const node of this.nodes) {
            node.masks = [];
        }

        if (data && data.polylines) {
            for (const pack of data.polylines) {
                this.polylines.push(new DrawablePolyline(pack));
            }
        }
        if (data && data.texts) {
            for (const pack of data.texts) {
                this.texts.push(new DrawableText(pack));
            }
        }

        this.camera = data && isValidWorldRect(data.camera) ? normalizeWorldRect(data.camera) : null;
        this.exportView = data && isValidWorldRect(data.exportView) ? normalizeWorldRect(data.exportView) : null;
        this.syncViewportExtraBounds();

        const chips = data && Array.isArray(data.chips) ? data.chips : [];
        const reusableNodes = this.nodes.slice();
        const usedNodes = new Set<ChipNode>();
        const resolveContent = (chipName: string): ChipContent | null => {
            if (chipContents) {
                const provided = chipContents.get(chipName);
                if (provided) return provided;
            }
            const existing = this.nodes.find(node => node.chip.name === chipName);
            return existing ? existing.chip : null;
        };

        if (chips.length > 0) {
            const nextNodes: ChipNode[] = [];
            const singleChipMode = chips.length === 1;
            for (const entry of chips) {
                if (!entry || !entry.chip) continue;
                const resolved = resolveContent(entry.chip);
                if (!resolved) continue;
                let node = reusableNodes.find(candidate => !usedNodes.has(candidate) && candidate.chip.name === entry.chip) || null;
                if (node) {
                    usedNodes.add(node);
                } else {
                    node = new ChipNode(resolved);
                    node.ensureTileMap(this.onTileLoaded);
                }
                this.applyChipEntryToNode(node, entry, singleChipMode);
                nextNodes.push(node);
            }
            if (nextNodes.length > 0) {
                for (const oldNode of reusableNodes) {
                    if (!usedNodes.has(oldNode)) {
                        oldNode.dispose();
                    }
                }
                this.nodes = nextNodes;
                if (!this.nodes.some(n => n.listed)) {
                    this.nodes[0].listed = true;
                }
                this.activeNode = (preferredChipName ? this.nodes.find(n => n.chip.name === preferredChipName) : null) || this.nodes[0];
                this.viewport.updateBounds(this.nodes);
                this.syncMaskFitBounds();
                return true;
            }
        }

        if (this.nodes.length > 1) {
            const kept = (preferredChipName ? this.nodes.find(n => n.chip.name === preferredChipName) : null) || this.nodes[0];
            for (const oldNode of this.nodes) {
                if (oldNode !== kept) oldNode.dispose();
            }
            this.nodes = [kept];
            this.activeNode = kept;
        }
        if (this.activeNode) {
            const chipEntry = chips.find(entry => entry && entry.chip === this.activeNode.chip.name) || chips[0];
            this.applyChipEntryToNode(this.activeNode, chipEntry, true);
            if (this.nodes.length > 0 && !this.nodes.some(n => n.listed)) {
                this.nodes[0].listed = true;
            }
            this.viewport.updateBounds(this.nodes);
        }
        this.syncMaskFitBounds();
        return true;
    }

    public saveActiveData(): AnnotationData {
        const hasListed = this.nodes.some(node => node.listed !== false);
        const chips: AnnotationChipInstance[] = this.nodes.map((node, index) => {
            const instance: AnnotationChipInstance = {
                chip: node.chip.name,
                x: node.transform.x === 0 ? 0 : node.transform.x,
                y: node.transform.y === 0 ? 0 : node.transform.y,
                rotation: node.transform.rotation,
                w: node.chipScale.widthMm,
                h: node.chipScale.heightMm,
            };
            if (Math.abs(node.transform.scale - 1) > CHIP_SCALE_EPSILON) instance.scale = node.transform.scale;
            if (node.transform.flipX) instance.flipX = true;
            if (node.fixed) instance.fixed = true;
            const effectiveListed = node.listed !== false || (!hasListed && index === 0);
            if (!effectiveListed) instance.listed = false;
            if (node.masks.length > 0) {
                instance.masks = node.masks.map(mask => ({
                    points: mask.getPoints().map(p => ({ x: p.x, y: p.y })),
                }));
            }
            return instance;
        });
        const data = AnnotationData.dummy(chips);
        if (this.camera) {
            data.camera = { ...this.camera };
        }
        if (this.exportView) {
            data.exportView = { ...this.exportView };
        }
        for (const polyline of this.polylines) {
            data.polylines.push(polyline.pack());
        }
        for (const text of this.texts) {
            data.texts.push(text.pack());
        }
        return data;
    }

    public addPolyline(polyline: DrawablePolyline, index: number = this.polylines.length): void {
        const bounded = Math.max(0, Math.min(index, this.polylines.length));
        this.polylines.splice(bounded, 0, polyline);
    }

    public removePolyline(polyline: DrawablePolyline): boolean {
        const index = this.polylines.indexOf(polyline);
        if (index < 0) return false;
        this.polylines.splice(index, 1);
        return true;
    }

    public addText(text: DrawableText, index: number = this.texts.length): void {
        const bounded = Math.max(0, Math.min(index, this.texts.length));
        this.texts.splice(bounded, 0, text);
    }

    public removeText(text: DrawableText): boolean {
        const index = this.texts.indexOf(text);
        if (index < 0) return false;
        this.texts.splice(index, 1);
        return true;
    }

    public findMaskOwner(mask: DrawablePolyline): ChipNode | null {
        if (!mask) return null;
        if (mask.maskOwnerId) {
            const byId = this.findNodeById(mask.maskOwnerId);
            if (byId && byId.masks.indexOf(mask) >= 0) return byId;
        }
        for (const node of this.nodes) {
            if (node.masks.indexOf(mask) >= 0) return node;
        }
        return null;
    }

    public addMask(mask: DrawablePolyline, index?: number, ownerNode?: ChipNode): void {
        const target = ownerNode
            || (mask.maskOwnerId ? this.findNodeById(mask.maskOwnerId) : null)
            || this.getFocusedMaskNode()
            || this.activeNode;
        if (!target) return;
        mask.isMask = true;
        mask.maskOwnerId = target.id;
        const pos = index !== undefined ? index : target.masks.length;
        const bounded = Math.max(0, Math.min(pos, target.masks.length));
        target.masks.splice(bounded, 0, mask);
        this.syncMaskFitBounds();
    }

    public removeMask(mask: DrawablePolyline): boolean {
        const owner = this.findMaskOwner(mask);
        if (!owner) return false;
        const index = owner.masks.indexOf(mask);
        if (index < 0) return false;
        owner.masks.splice(index, 1);
        this.syncMaskFitBounds();
        return true;
    }

    public tryAlignPoint(point: Point, fromPolyline: DrawablePolyline, radius: number): Point | undefined {
        let bestDistance = radius;
        let aligned: Point | undefined;
        let pool: readonly DrawablePolyline[] = this.polylines;
        if (fromPolyline && fromPolyline.isMask) {
            const owner = this.findMaskOwner(fromPolyline) || this.getFocusedMaskNode() || this.activeNode;
            pool = owner ? owner.masks : [];
        }
        for (const polyline of pool) {
            if (polyline === fromPolyline) continue;
            polyline.editor.forEachPoint((x, y) => {
                const distance = Math.hypot(x - point.x, y - point.y);
                if (distance < bestDistance) {
                    aligned = new Point(x, y);
                    bestDistance = distance;
                }
            });
        }
        return aligned;
    }

    public syncProjections(): void {
        this.syncMaskFitBounds();
        this.viewport.sync();
        for (const node of this.nodes) {
            node.syncProjection(this.viewport);
        }
    }

    public getDrawablesWorldAABB(drawables: Drawable[], renderer: Renderer): AABB {
        this.viewport.sync();
        const included = new Set(drawables || []);
        const bounds: AABB[] = [];
        for (const polyline of this.polylines) {
            if (included.has(polyline)) bounds.push(polyline.aabb());
        }
        for (const node of this.nodes) {
            for (const mask of node.masks) {
                if (included.has(mask)) {
                    bounds.push(node.transform.localAABBToWorld(mask.aabb()));
                }
            }
        }
        for (const text of this.texts) {
            if (included.has(text)) bounds.push(text.validateCanvasAABB(this.viewport.worldProjection, renderer));
        }
        return bounds.length ? AABB.combineAll(bounds) : null;
    }

    public getExportContentWorldAABB(renderer: Renderer | null): AABB | null {
        this.viewport.sync();
        const bounds: AABB[] = [];
        for (const node of this.nodes) {
            const box = node.getEffectiveWorldAABB();
            if (box) bounds.push(box);
        }
        for (const polyline of this.polylines) {
            if (polyline.getPoints().length === 0) continue;
            bounds.push(polyline.aabb());
        }
        for (const text of this.texts) {
            if (renderer) {
                const { widthMm, heightMm } = renderer.measureTextWorldMm(text.displayText, text.fontSize);
                bounds.push(new AABB(
                    text.x - widthMm * 0.5,
                    text.y - heightMm * 0.5,
                    text.x + widthMm * 0.5,
                    text.y + heightMm * 0.5,
                ));
            } else {
                bounds.push(text.aabb());
            }
        }
        return bounds.length ? AABB.combineAll(bounds) : null;
    }

    public focusWorldAABB(bounds: AABB, paddingPx: number): boolean {
        return this.viewport.fitToWorldAABB(bounds, paddingPx);
    }

    public getVisibleWorldAABB(): AABB {
        return this.viewport.getVisibleWorldAABB();
    }

    public dispose(): void {
        for (const node of this.nodes) {
            node.dispose();
        }
        this.nodes = [];
        this.activeNode = null;
        this.data = null;
        this.camera = null;
        this.polylines = [];
        this.texts = [];
        this.viewport.setExtraBounds(null);
        this.viewport.setFitBounds(null);
        this.viewport.setPanBounds(null);
        this.viewport.updateBounds([]);
    }
}
