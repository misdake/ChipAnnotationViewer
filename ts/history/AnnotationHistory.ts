import { Canvas } from "../Canvas";
import { AnnotationCameraRect, AnnotationMask } from "../data/Annotation";
import { Drawable } from "../editable/Drawable";
import { createMaskPolyline, DrawablePolyline, DrawablePolylinePack, Point } from "../editable/DrawablePolyline";
import { DrawableText, DrawableTextPack } from "../editable/DrawableText";
import { EditableRectTarget } from "../editors/EditorRectEdit";
import { cloneWorldRect } from "../editors/RectGeometry";
import { ChipContent } from "../data/Chip";
import { ChipNodeSnapshot, ChipTransformSnapshot } from "../scene/BoardScene";
import { ChipNode } from "../scene/ChipNode";
import { ChipTransform, QuarterTurn } from "../scene/ChipTransform";
import { Selection, SelectType } from "../scene/Selection";
import { HistoryTimeline } from "./HistoryTimeline";
import { reconcileEntities } from "./EntityReconciler";

type EntityKind = "polyline" | "text" | "mask";
export type HistoryDrawable = DrawablePolyline | DrawableText;

export interface EntitySnapshot {
    kind: EntityKind;
    id: number;
    index: number;
    ownerId?: string;
    value: DrawablePolylinePack | DrawableTextPack | AnnotationMask;
}

export interface SelectionSnapshotItem {
    kind: EntityKind;
    id: number;
}

export interface SelectionSnapshot {
    type: SelectType;
    items: SelectionSnapshotItem[];
    chipId?: string;
}

export interface EntityChangeSet {
    entities: EntitySnapshot[];
    chips?: ChipTransformSnapshot[];
    chipMembership?: ChipNodeSnapshot[];
    chipOrder?: string[];
    camera?: AnnotationCameraRect | null;
    exportView?: AnnotationCameraRect | null;
    selection: SelectionSnapshot;
}

export interface HistoryTransaction {
    readonly kind: string;
    readonly mergeKey?: string;
    readonly before: EntityChangeSet;
    readonly keys: Set<string>;
    active: boolean;
}

export interface CameraHistoryTransaction {
    readonly kind: string;
    readonly mergeKey?: string;
    readonly before: EntityChangeSet;
    active: boolean;
}

export interface ChipHistoryTransaction {
    readonly kind: string;
    readonly mergeKey?: string;
    readonly node: ChipNode;
    readonly before: EntityChangeSet;
    active: boolean;
}

type HistoryListener = () => void;

const MERGE_WINDOW_MS = 600;

export class AnnotationHistory {
    private listeners: HistoryListener[] = [];
    private readonly timeline: HistoryTimeline<EntityChangeSet>;
    private activeTransaction: HistoryTransaction = null;
    private activeCameraTransaction: CameraHistoryTransaction = null;
    private activeExportViewTransaction: CameraHistoryTransaction = null;
    private activeChipTransaction: ChipHistoryTransaction = null;
    private cameraSelectionTargetProvider: () => EditableRectTarget = null;
    private exportViewSelectionTargetProvider: () => EditableRectTarget = null;

    public constructor(limit: number = 100) {
        this.timeline = new HistoryTimeline(limit, MERGE_WINDOW_MS, sameChangeSet);
    }

    public setCameraSelectionTarget(provider: (() => EditableRectTarget) | null): void {
        this.cameraSelectionTargetProvider = provider;
    }

    public setExportViewSelectionTarget(provider: (() => EditableRectTarget) | null): void {
        this.exportViewSelectionTargetProvider = provider;
    }

    public reset(): void {
        if (this.activeTransaction) this.activeTransaction.active = false;
        this.activeTransaction = null;
        if (this.activeCameraTransaction) this.activeCameraTransaction.active = false;
        this.activeCameraTransaction = null;
        if (this.activeExportViewTransaction) this.activeExportViewTransaction.active = false;
        this.activeExportViewTransaction = null;
        if (this.activeChipTransaction) this.activeChipTransaction.active = false;
        this.activeChipTransaction = null;
        this.timeline.reset();
        this.notify();
    }

    public canUndo(): boolean {
        return this.timeline.canUndo();
    }

    public canRedo(): boolean {
        return this.timeline.canRedo();
    }

    public subscribe(listener: HistoryListener): () => void {
        this.listeners.push(listener);
        return () => {
            this.listeners = this.listeners.filter(item => item !== listener);
        };
    }

    public change(
        canvas: Canvas,
        drawables: Drawable[],
        kind: string,
        mutate: () => void,
        mergeKey?: string,
    ): boolean {
        this.commitActive(canvas);
        const targets = requireHistoryDrawables(drawables);
        const before = this.capture(canvas, targets);
        try {
            mutate();
        } catch (error) {
            this.restore(canvas, before, before.entities.map(entityKey));
            throw error;
        }
        const after = this.captureByKeys(canvas, before.entities.map(entityKey), this.captureSelection());
        canvas.env.scene?.syncMaskFitBounds();
        canvas.requestRender();
        return this.record(kind, before, after, mergeKey);
    }

    public begin(canvas: Canvas, drawables: Drawable[], kind: string, mergeKey?: string): HistoryTransaction {
        if (this.activeTransaction) throw new Error("A history transaction is already active");
        this.commitActive(canvas);
        const before = this.capture(canvas, requireHistoryDrawables(drawables));
        this.activeTransaction = {
            kind,
            mergeKey,
            before,
            keys: new Set(before.entities.map(entityKey)),
            active: true,
        };
        return this.activeTransaction;
    }

    public trackAdded(transaction: HistoryTransaction, drawables: Drawable[]): void {
        this.assertActive(transaction);
        for (const drawable of requireHistoryDrawables(drawables)) {
            transaction.keys.add(drawableKey(drawable));
        }
    }

    public commit(canvas: Canvas, transaction: HistoryTransaction): boolean {
        this.assertActive(transaction);
        const after = this.captureByKeys(canvas, Array.from(transaction.keys), this.captureSelection());
        transaction.active = false;
        this.activeTransaction = null;
        canvas.env.scene?.syncMaskFitBounds();
        return this.record(transaction.kind, transaction.before, after, transaction.mergeKey);
    }

    public cancel(canvas: Canvas, transaction: HistoryTransaction): void {
        this.assertActive(transaction);
        transaction.active = false;
        this.activeTransaction = null;
        this.restore(canvas, transaction.before, Array.from(transaction.keys));
    }

    public commitActive(canvas: Canvas): boolean {
        const committedEntities = this.activeTransaction ? this.commit(canvas, this.activeTransaction) : false;
        const committedCamera = this.activeCameraTransaction ? this.commitCamera(canvas, this.activeCameraTransaction) : false;
        const committedChip = this.activeChipTransaction ? this.commitChipMove(canvas, this.activeChipTransaction) : false;
        const committedExport = this.activeExportViewTransaction ? this.commitExportView(canvas, this.activeExportViewTransaction) : false;
        return committedEntities || committedCamera || committedChip || committedExport;
    }

    public isActive(transaction: HistoryTransaction): boolean {
        return !!transaction && transaction.active && this.activeTransaction === transaction;
    }

    public undo(canvas: Canvas): void {
        this.commitActive(canvas);
        const entry = this.timeline.peekUndo();
        if (!entry) return;
        this.restore(canvas, entry.before, changedKeys(entry.before, entry.after), changedChipNodeIds(entry.before, entry.after));
        this.timeline.completeUndo(entry);
        this.notify();
    }

    public redo(canvas: Canvas): void {
        this.commitActive(canvas);
        const entry = this.timeline.peekRedo();
        if (!entry) return;
        this.restore(canvas, entry.after, changedKeys(entry.before, entry.after), changedChipNodeIds(entry.before, entry.after));
        this.timeline.completeRedo(entry);
        this.notify();
    }

    public mutatePolyline(canvas: Canvas, polyline: DrawablePolyline, kind: string, mutate: (polyline: DrawablePolyline) => void, mergeKey?: string): void {
        this.change(canvas, [polyline], kind, () => mutate(polyline), mergeKey);
    }

    public mutateText(canvas: Canvas, text: DrawableText, kind: string, mutate: (text: DrawableText) => void, mergeKey?: string): void {
        this.change(canvas, [text], kind, () => mutate(text), mergeKey);
    }

    public mutateDrawables(canvas: Canvas, drawables: Drawable[], kind: string, mutate: (drawables: HistoryDrawable[]) => void, mergeKey?: string): void {
        const supported = requireHistoryDrawables(drawables);
        this.change(canvas, supported, kind, () => mutate(supported), mergeKey);
    }

    public addDrawables(canvas: Canvas, drawables: Drawable[], kind: string = "selection.add"): void {
        this.commitActive(canvas);
        const supported = requireHistoryDrawables(drawables);
        const before: EntityChangeSet = { entities: [], selection: this.captureSelection() };
        for (const drawable of supported) {
            if (drawable instanceof DrawablePolyline) {
                if (drawable.isMask) canvas.env.addMask(drawable);
                else canvas.env.addPolyline(drawable);
            } else {
                canvas.env.addText(drawable);
            }
        }
        this.selectDrawables(supported);
        const after = this.capture(canvas, supported);
        canvas.env.scene?.syncMaskFitBounds();
        canvas.requestRender();
        this.record(kind, before, after);
    }

    public removeDrawables(canvas: Canvas, drawables: Drawable[], kind: string = "selection.remove"): void {
        this.commitActive(canvas);
        const supported = requireHistoryDrawables(drawables);
        const before = this.capture(canvas, supported);
        Selection.deselectAny();
        for (const drawable of supported) {
            if (drawable instanceof DrawablePolyline) {
                if (drawable.isMask) canvas.env.removeMask(drawable);
                else canvas.env.removePolyline(drawable);
            } else {
                canvas.env.removeText(drawable);
            }
        }
        const after: EntityChangeSet = { entities: [], selection: this.captureSelection() };
        canvas.env.scene?.syncMaskFitBounds();
        canvas.requestRender();
        this.record(kind, before, after);
    }

    public cloneDrawables(canvas: Canvas, drawables: Drawable[], offsetX: number, offsetY: number, kind: string = "selection.clone"): void {
        const originals = requireHistoryDrawables(drawables);
        const transaction = this.begin(canvas, [], kind);
        try {
            const clones: HistoryDrawable[] = [];
            for (const drawable of originals) {
                const clone = drawable.cloneOnCanvas(canvas, offsetX, offsetY);
                if (clone instanceof DrawablePolyline || clone instanceof DrawableText) clones.push(clone);
            }
            if (clones.length === 0) {
                this.cancel(canvas, transaction);
                return;
            }
            this.trackAdded(transaction, clones);
            this.selectDrawables(clones);
            // Selection callbacks can synchronously exit the current editor,
            // which commits the active transaction before selectDrawables returns.
            if (this.isActive(transaction)) this.commit(canvas, transaction);
        } catch (error) {
            if (this.isActive(transaction)) this.cancel(canvas, transaction);
            throw error;
        }
    }

    public recordCreated(canvas: Canvas, drawables: HistoryDrawable[], kind: string): void {
        this.commitActive(canvas);
        const mask = drawables[0];
        const ownerId = mask instanceof DrawablePolyline && mask.isMask ? mask.maskOwnerId : null;
        const before: EntityChangeSet = {
            entities: [],
            selection: ownerId ? { type: SelectType.CHIP, chipId: ownerId, items: [] } : emptySelection(),
        };
        const after = this.capture(canvas, drawables);
        canvas.env.scene?.syncMaskFitBounds();
        this.record(kind, before, after);
    }

    public addChipNode(canvas: Canvas, chip: ChipContent, transform: ChipTransform): ChipNode {
        this.commitActive(canvas);
        const before: EntityChangeSet = {
            entities: [],
            chipMembership: [],
            selection: this.captureSelection(),
        };
        const node = canvas.addChipNode(chip, transform);
        canvas.setActiveNode(node);
        Selection.select(SelectType.CHIP, node);
        const after: EntityChangeSet = {
            entities: [],
            chipMembership: [captureChipNode(canvas, node)],
            selection: this.captureSelection(),
        };
        this.record("chip.add", before, after);
        return node;
    }

    public reorderChipNode(canvas: Canvas, node: ChipNode, targetIndex: number, kind: string = "chip.reorder"): boolean {
        if (!canvas || !node) return false;
        this.commitActive(canvas);
        const before: EntityChangeSet = {
            entities: [],
            chipOrder: canvas.getNodes().map(n => n.id),
            selection: this.captureSelection(),
        };
        if (!canvas.reorderChipNode(node, targetIndex)) return false;
        const after: EntityChangeSet = {
            entities: [],
            chipOrder: canvas.getNodes().map(n => n.id),
            selection: this.captureSelection(),
        };
        return this.record(kind, before, after);
    }

    public removeChipNode(canvas: Canvas, node: ChipNode, kind: string = "chip.remove"): boolean {
        if (!canvas || !node || !canvas.canRemoveChipNode(node)) return false;
        this.commitActive(canvas);
        const remainingBefore = canvas.getNodes().filter(item => item !== node);
        const before: EntityChangeSet = {
            entities: [],
            chipMembership: [captureChipNode(canvas, node)],
            chips: remainingBefore.map(captureChip),
            selection: this.captureSelection(),
        };
        if (!canvas.removeChipNode(node)) return false;
        const nextActive = canvas.getActiveNode();
        if (nextActive) {
            Selection.select(SelectType.CHIP, nextActive);
        } else {
            Selection.deselectAny();
        }
        const after: EntityChangeSet = {
            entities: [],
            chipMembership: [],
            chips: canvas.getNodes().map(captureChip),
            selection: this.captureSelection(),
        };
        return this.record(kind, before, after);
    }

    public rotateChip(canvas: Canvas, node: ChipNode, deltaQuarterTurns: number, kind: string = "chip.rotate"): boolean {
        return this.mutateChipOrientation(canvas, node, kind, () => canvas.rotateChipNode(node, deltaQuarterTurns));
    }

    public flipChip(canvas: Canvas, node: ChipNode, axis: "x" | "y", kind: string = axis === "x" ? "chip.flipX" : "chip.flipY"): boolean {
        return this.mutateChipOrientation(canvas, node, kind, () => canvas.flipChipNode(node, axis));
    }

    public resetChipOrientation(canvas: Canvas, node: ChipNode, kind: string = "chip.orientation.reset"): boolean {
        return this.mutateChipOrientation(canvas, node, kind, () => canvas.resetChipOrientation(node));
    }

    public setChipRotation(canvas: Canvas, node: ChipNode, targetRotation: QuarterTurn, kind: string = "chip.rotate.reset"): boolean {
        return this.mutateChipOrientation(canvas, node, kind, () => canvas.setChipRotation(node, targetRotation));
    }

    public resetChipPosition(canvas: Canvas, node: ChipNode, kind: string = "chip.position.reset"): boolean {
        return this.mutateChipOrientation(canvas, node, kind, () => canvas.resetChipPosition(node));
    }

    public setChipFixed(canvas: Canvas, node: ChipNode, fixed: boolean, kind: string = "chip.fixed"): boolean {
        return this.mutateChipOrientation(canvas, node, kind, () => canvas.setChipFixed(node, fixed));
    }

    public setChipListed(canvas: Canvas, node: ChipNode, listed: boolean, kind: string = "chip.listed"): boolean {
        return this.mutateChipOrientation(canvas, node, kind, () => canvas.setChipListed(node, listed));
    }

    public setChipScale(canvas: Canvas, node: ChipNode, scale: number): boolean {
        return this.mutateChipOrientation(
            canvas,
            node,
            "chip.scale",
            () => canvas.setChipScale(node, scale),
            `chip.scale:${node.id}`,
        );
    }

    public resetChipScale(canvas: Canvas, node: ChipNode): boolean {
        return this.mutateChipOrientation(canvas, node, "chip.scale.reset", () => canvas.resetChipScale(node));
    }

    public moveChipKeyboard(canvas: Canvas, node: ChipNode, dx: number, dy: number): boolean {
        if (!node || node.fixed) return false;
        return this.mutateChipOrientation(
            canvas,
            node,
            "chip.move.keyboard",
            () => canvas.moveChipNode(node, dx, dy, true),
            `chip.move.keyboard:${node.id}`,
        );
    }

    public beginChipMove(canvas: Canvas, node: ChipNode, kind: string = "chip.move", mergeKey?: string): ChipHistoryTransaction {
        if (!node || node.fixed) return null;
        this.commitActive(canvas);
        const tx: ChipHistoryTransaction = {
            kind,
            mergeKey,
            node,
            before: this.captureChipState(node),
            active: true,
        };
        this.activeChipTransaction = tx;
        return tx;
    }

    public commitChipMove(canvas: Canvas, transaction: ChipHistoryTransaction): boolean {
        if (!transaction || !transaction.active || this.activeChipTransaction !== transaction) return false;
        const after = this.captureChipState(transaction.node);
        transaction.active = false;
        this.activeChipTransaction = null;
        return this.record(transaction.kind, transaction.before, after, transaction.mergeKey);
    }

    public cancelChipMove(canvas: Canvas, transaction: ChipHistoryTransaction): void {
        if (!transaction || !transaction.active || this.activeChipTransaction !== transaction) return;
        transaction.active = false;
        this.activeChipTransaction = null;
        this.restore(canvas, transaction.before, []);
    }

    private mutateChipOrientation(canvas: Canvas, node: ChipNode, kind: string, mutate: () => boolean, mergeKey?: string): boolean {
        if (!node) return false;
        this.commitActive(canvas);
        const before = this.captureChipState(node);
        if (!mutate()) return false;
        const after = this.captureChipState(node);
        return this.record(kind, before, after, mergeKey);
    }

    public setCamera(
        canvas: Canvas,
        nextRect: AnnotationCameraRect | null,
        kind: string = "camera.set",
        mergeKey?: string,
    ): boolean {
        this.commitActive(canvas);
        const before = this.captureCameraState(canvas);
        if (!canvas.setCameraRect(nextRect)) return false;
        const after = this.captureCameraState(canvas);
        return this.record(kind, before, after, mergeKey);
    }

    public beginCamera(canvas: Canvas, kind: string, mergeKey?: string): CameraHistoryTransaction {
        this.commitActive(canvas);
        const tx: CameraHistoryTransaction = {
            kind,
            mergeKey,
            before: this.captureCameraState(canvas),
            active: true,
        };
        this.activeCameraTransaction = tx;
        return tx;
    }

    public commitCamera(canvas: Canvas, transaction: CameraHistoryTransaction): boolean {
        if (!transaction || !transaction.active || this.activeCameraTransaction !== transaction) return false;
        const after = this.captureCameraState(canvas);
        transaction.active = false;
        this.activeCameraTransaction = null;
        return this.record(transaction.kind, transaction.before, after, transaction.mergeKey);
    }

    public cancelCamera(canvas: Canvas, transaction: CameraHistoryTransaction): void {
        if (!transaction || !transaction.active || this.activeCameraTransaction !== transaction) return;
        transaction.active = false;
        this.activeCameraTransaction = null;
        this.restore(canvas, transaction.before, []);
    }

    public setExportView(
        canvas: Canvas,
        nextRect: AnnotationCameraRect | null,
        kind: string = "exportView.set",
        mergeKey?: string,
    ): boolean {
        this.commitActive(canvas);
        const before = this.captureExportViewState(canvas);
        if (!canvas.setExportRect(nextRect)) return false;
        const after = this.captureExportViewState(canvas);
        return this.record(kind, before, after, mergeKey);
    }

    public beginExportView(canvas: Canvas, kind: string, mergeKey?: string): CameraHistoryTransaction {
        this.commitActive(canvas);
        const tx: CameraHistoryTransaction = {
            kind,
            mergeKey,
            before: this.captureExportViewState(canvas),
            active: true,
        };
        this.activeExportViewTransaction = tx;
        return tx;
    }

    public commitExportView(canvas: Canvas, transaction: CameraHistoryTransaction): boolean {
        if (!transaction || !transaction.active || this.activeExportViewTransaction !== transaction) return false;
        const after = this.captureExportViewState(canvas);
        transaction.active = false;
        this.activeExportViewTransaction = null;
        return this.record(transaction.kind, transaction.before, after, transaction.mergeKey);
    }

    public cancelExportView(canvas: Canvas, transaction: CameraHistoryTransaction): void {
        if (!transaction || !transaction.active || this.activeExportViewTransaction !== transaction) return;
        transaction.active = false;
        this.activeExportViewTransaction = null;
        this.restore(canvas, transaction.before, []);
    }

    public mergeKey(kind: string, drawables: Drawable[]): string {
        const ids = requireHistoryDrawables(drawables).map(drawableKey).sort().join(",");
        return `${kind}:${ids}`;
    }

    private captureCameraState(canvas: Canvas): EntityChangeSet {
        return {
            entities: [],
            camera: cloneWorldRect(canvas.getCameraRect()),
            selection: this.captureSelection(),
        };
    }

    private captureExportViewState(canvas: Canvas): EntityChangeSet {
        return {
            entities: [],
            exportView: cloneWorldRect(canvas.getExportRect()),
            selection: this.captureSelection(),
        };
    }

    private captureChipState(node: ChipNode): EntityChangeSet {
        return {
            entities: [],
            chips: [captureChip(node)],
            selection: this.captureSelection(),
        };
    }

    private capture(canvas: Canvas, drawables: HistoryDrawable[]): EntityChangeSet {
        return {
            entities: drawables.map(drawable => captureEntity(canvas, drawable)),
            selection: this.captureSelection(),
        };
    }

    private captureByKeys(canvas: Canvas, keys: string[], selection: SelectionSnapshot): EntityChangeSet {
        const entities: EntitySnapshot[] = [];
        for (const key of keys) {
            const drawable = findDrawable(canvas, key);
            if (drawable) entities.push(captureEntity(canvas, drawable));
        }
        return { entities, selection };
    }

    private restore(canvas: Canvas, target: EntityChangeSet, keys: string[], changedChipIds: string[] = []): void {
        if (changedChipIds.length > 0 && target.chipMembership) {
            const targetMap = new Map(target.chipMembership.map(snap => [snap.id, snap]));
            for (const chipId of changedChipIds) {
                if (!targetMap.has(chipId)) {
                    const liveNode = canvas.findNodeById(chipId);
                    if (liveNode) canvas.removeChipNode(liveNode);
                }
            }
            const sorted = target.chipMembership.slice().sort((a, b) => a.index - b.index);
            for (const snap of sorted) {
                if (changedChipIds.indexOf(snap.id) >= 0 && !canvas.findNodeById(snap.id)) {
                    canvas.restoreChipNode(snap);
                }
            }
        }
        if (target.chipOrder && target.chipOrder.length > 0) {
            canvas.setChipOrder(target.chipOrder);
        }
        restoreKind(canvas.env.polylines, target.entities, "polyline", keys, snapshot =>
            new DrawablePolyline(clonePolylinePack(snapshot.value as DrawablePolylinePack), snapshot.id));
        restoreKind(canvas.env.texts, target.entities, "text", keys, snapshot =>
            new DrawableText(cloneTextPack(snapshot.value as DrawableTextPack), snapshot.id));
        for (const node of canvas.getNodes()) {
            const nodeSnaps = target.entities.filter(s => s.kind === "mask" && s.ownerId === node.id);
            const nodeIds = new Set<number>();
            for (const m of node.masks) nodeIds.add(m.historyId);
            for (const s of nodeSnaps) nodeIds.add(s.id);
            const nodeKeys = keys.filter(k => k.startsWith("mask:") && nodeIds.has(Number(k.slice(5))));
            if (nodeKeys.length > 0 || nodeSnaps.length > 0) {
                restoreKind(node.masks, nodeSnaps, "mask", nodeKeys, snapshot => {
                    const mask = snapshot.value as AnnotationMask;
                    return createMaskPolyline(
                        (mask.points || []).map(pt => new Point(pt.x, pt.y)),
                        snapshot.ownerId || node.id,
                        snapshot.id,
                    );
                });
            }
        }
        if (target.chips && target.chips.length > 0) {
            for (const snap of target.chips) {
                const node = canvas.findNodeById(snap.id);
                if (node) {
                    canvas.applyChipTransformSnapshot(node, snap);
                }
            }
        }
        if ("camera" in target) {
            canvas.setCameraRect(target.camera ? cloneWorldRect(target.camera) : null);
        }
        if ("exportView" in target) {
            canvas.setExportRect(target.exportView ? cloneWorldRect(target.exportView) : null);
        }
        canvas.env.scene?.syncMaskFitBounds();
        this.restoreSelection(canvas, target.selection);
        canvas.requestRender();
    }

    private captureSelection(): SelectionSnapshot {
        const selected = Selection.getSelected();
        if (!selected.type || !selected.item) return emptySelection();
        if (selected.type === SelectType.CAMERA || selected.type === SelectType.EXPORT_VIEW) {
            return { type: selected.type, items: [] };
        }
        if (selected.type === SelectType.CHIP) {
            return { type: SelectType.CHIP, items: [], chipId: (selected.item as ChipNode).id };
        }
        if (selected.type === SelectType.POLYLINE || selected.type === SelectType.POLYLINE_CREATE) {
            const poly = selected.item as DrawablePolyline;
            return selectionForSingle(poly.isMask ? "mask" : "polyline", poly.historyId);
        }
        if (selected.type === SelectType.TEXT || selected.type === SelectType.TEXT_CREATE) {
            return selectionForSingle("text", (selected.item as DrawableText).historyId);
        }
        return {
            type: SelectType.MULTIPLE,
            items: (selected.item as Drawable[]).map(selectionItem).filter(item => !!item),
        };
    }

    private restoreSelection(canvas: Canvas, snapshot: SelectionSnapshot): void {
        if (snapshot.type === SelectType.CAMERA) {
            const target = this.cameraSelectionTargetProvider ? this.cameraSelectionTargetProvider() : null;
            if (target) Selection.select(SelectType.CAMERA, target);
            else Selection.deselectAny();
            return;
        }
        if (snapshot.type === SelectType.EXPORT_VIEW) {
            const target = this.exportViewSelectionTargetProvider ? this.exportViewSelectionTargetProvider() : null;
            if (target) Selection.select(SelectType.EXPORT_VIEW, target);
            else Selection.deselectAny();
            return;
        }
        if (snapshot.type === SelectType.CHIP) {
            const node = snapshot.chipId ? canvas.findNodeById(snapshot.chipId) : canvas.getActiveNode();
            if (node) Selection.select(SelectType.CHIP, node);
            else Selection.deselectAny();
            return;
        }
        const items = snapshot.items.map(item => findDrawable(canvas, `${item.kind}:${item.id}`)).filter(item => !!item);
        if (items.length > 0 && items[0] instanceof DrawablePolyline && items[0].isMask) {
            const owner = findMaskOwnerNode(canvas, items[0]);
            if (owner) canvas.setActiveNode(owner);
        }
        if (snapshot.type === SelectType.MULTIPLE && items.length > 1) Selection.select(SelectType.MULTIPLE, items);
        else if (items.length === 1 && items[0] instanceof DrawablePolyline) Selection.select(SelectType.POLYLINE, items[0]);
        else if (items.length === 1 && items[0] instanceof DrawableText) Selection.select(SelectType.TEXT, items[0]);
        else Selection.deselectAny();
    }

    private selectDrawables(drawables: HistoryDrawable[]): void {
        if (drawables.length === 1 && drawables[0] instanceof DrawablePolyline) Selection.select(SelectType.POLYLINE, drawables[0]);
        else if (drawables.length === 1 && drawables[0] instanceof DrawableText) Selection.select(SelectType.TEXT, drawables[0]);
        else if (drawables.length > 1) Selection.select(SelectType.MULTIPLE, drawables);
    }

    private assertActive(transaction: HistoryTransaction): void {
        if (!transaction.active || this.activeTransaction !== transaction) throw new Error("History transaction is already closed");
    }

    private record(kind: string, before: EntityChangeSet, after: EntityChangeSet, mergeKey?: string): boolean {
        if (sameChangeSet(before, after)) return false;
        this.timeline.record({ kind, before, after, mergeKey, timestamp: Date.now() });
        this.notify();
        return true;
    }

    private notify(): void {
        for (const listener of this.listeners.slice()) listener();
    }
}

export const annotationHistory = new AnnotationHistory();

export function clonePolylinePack(pack: DrawablePolylinePack): DrawablePolylinePack {
    return new DrawablePolylinePack(
        (pack.points || []).map(point => new Point(point.x, point.y)),
        pack.closed,
        pack.lineWidth,
        pack.fill,
        pack.fillColor,
        pack.stroke,
        pack.strokeColor,
    );
}

export function cloneTextPack(pack: DrawableTextPack): DrawableTextPack {
    return new DrawableTextPack(pack.text, pack.color, pack.fontSize, pack.x, pack.y, !!pack.multiline, pack.rotation, pack.anchor);
}

function captureChip(node: ChipNode): ChipTransformSnapshot {
    return {
        id: node.id,
        x: node.transform.x,
        y: node.transform.y,
        scale: node.transform.scale,
        rotation: node.transform.rotation,
        flipX: node.transform.flipX,
        fixed: !!node.fixed,
        listed: node.listed !== false,
    };
}

function captureChipNode(canvas: Canvas, node: ChipNode): ChipNodeSnapshot {
    return {
        id: node.id,
        index: canvas.getNodes().indexOf(node),
        chip: node.chip,
        x: node.transform.x,
        y: node.transform.y,
        scale: node.transform.scale,
        rotation: node.transform.rotation,
        flipX: node.transform.flipX,
        fixed: !!node.fixed,
        listed: node.listed !== false,
        masks: node.masks.map(mask => ({ historyId: mask.historyId, ...cloneMaskSnapshot(mask) })),
    };
}

function cloneMaskSnapshot(mask: DrawablePolyline): AnnotationMask {
    return {
        points: mask.getPoints().map(pt => ({ x: pt.x, y: pt.y })),
    };
}

function findMaskOwnerNode(canvas: Canvas, mask: DrawablePolyline): ChipNode | null {
    if (!canvas || !mask) return null;
    if (mask.maskOwnerId) {
        const byId = canvas.findNodeById(mask.maskOwnerId);
        if (byId && byId.masks.indexOf(mask) >= 0) return byId;
    }
    for (const node of canvas.getNodes()) {
        if (node.masks.indexOf(mask) >= 0) return node;
    }
    return null;
}

function captureEntity(canvas: Canvas, drawable: HistoryDrawable): EntitySnapshot {
    if (drawable instanceof DrawablePolyline) {
        if (drawable.isMask) {
            const owner = findMaskOwnerNode(canvas, drawable);
            const index = owner ? owner.masks.indexOf(drawable) : -1;
            if (!owner || index < 0) throw new Error("Cannot capture a mask outside the canvas");
            return { kind: "mask", id: drawable.historyId, index, ownerId: owner.id, value: cloneMaskSnapshot(drawable) };
        }
        const index = canvas.env.polylines.indexOf(drawable);
        if (index < 0) throw new Error("Cannot capture a polyline outside the canvas");
        return { kind: "polyline", id: drawable.historyId, index, value: clonePolylinePack(drawable.pack()) };
    }
    const index = canvas.env.texts.indexOf(drawable);
    if (index < 0) throw new Error("Cannot capture text outside the canvas");
    return { kind: "text", id: drawable.historyId, index, value: cloneTextPack(drawable.pack()) };
}

function restoreKind<T extends HistoryDrawable>(
    target: T[], snapshots: EntitySnapshot[], kind: EntityKind, keys: string[], create: (snapshot: EntitySnapshot) => T,
): void {
    const affectedIds = new Set(keys.filter(key => key.startsWith(`${kind}:`)).map(key => Number(key.slice(kind.length + 1))));
    const relevant = snapshots.filter(snapshot => snapshot.kind === kind).sort((a, b) => a.index - b.index);
    reconcileEntities(
        target,
        relevant,
        affectedIds,
        item => item.historyId,
        create,
        (item, snapshot) => {
            if (item instanceof DrawablePolyline) {
                if (item.isMask) {
                    const mask = snapshot.value as AnnotationMask;
                    const nextPack = item.pack();
                    nextPack.points = (mask.points || []).map(pt => new Point(pt.x, pt.y));
                    item.applyPack(nextPack);
                } else {
                    item.applyPack(clonePolylinePack(snapshot.value as DrawablePolylinePack));
                }
            } else {
                item.applyPack(cloneTextPack(snapshot.value as DrawableTextPack));
            }
        },
    );
}

function changedKeys(before: EntityChangeSet, after: EntityChangeSet): string[] {
    return Array.from(new Set([...before.entities.map(entityKey), ...after.entities.map(entityKey)]));
}

function changedChipNodeIds(before: EntityChangeSet, after: EntityChangeSet): string[] {
    const ids = new Set<string>();
    for (const snap of before.chipMembership || []) ids.add(snap.id);
    for (const snap of after.chipMembership || []) ids.add(snap.id);
    return Array.from(ids);
}

function emptySelection(): SelectionSnapshot {
    return { type: null, items: [] };
}

function selectionForSingle(kind: EntityKind, id: number): SelectionSnapshot {
    return { type: kind === "text" ? SelectType.TEXT : SelectType.POLYLINE, items: [{ kind, id }] };
}

function selectionItem(drawable: Drawable): SelectionSnapshotItem {
    if (drawable instanceof DrawablePolyline) {
        return { kind: drawable.isMask ? "mask" : "polyline", id: drawable.historyId };
    }
    if (drawable instanceof DrawableText) return { kind: "text", id: drawable.historyId };
    return null;
}

function requireHistoryDrawables(drawables: Drawable[]): HistoryDrawable[] {
    return drawables.map(drawable => {
        if (drawable instanceof DrawablePolyline || drawable instanceof DrawableText) return drawable;
        throw new Error("Unsupported drawable in annotation history");
    });
}

function drawableKey(drawable: HistoryDrawable): string {
    if (drawable instanceof DrawablePolyline) {
        return `${drawable.isMask ? "mask" : "polyline"}:${drawable.historyId}`;
    }
    return `text:${drawable.historyId}`;
}

function entityKey(snapshot: EntitySnapshot): string {
    return `${snapshot.kind}:${snapshot.id}`;
}

function findDrawable(canvas: Canvas, key: string): HistoryDrawable {
    const separator = key.indexOf(":");
    const kind = key.slice(0, separator);
    const id = Number(key.slice(separator + 1));
    if (kind === "mask") {
        for (const node of canvas.getNodes()) {
            const found = node.masks.find(item => item.historyId === id);
            if (found) return found;
        }
        return undefined;
    }
    if (kind === "polyline") {
        return canvas.env.polylines.find(item => item.historyId === id);
    }
    return canvas.env.texts.find(item => item.historyId === id);
}

function sameChangeSet(a: EntityChangeSet, b: EntityChangeSet): boolean {
    // Membership snapshots retain immutable chip metadata. Node identity is enough for equality.
    if ((a.chipMembership?.length || 0) !== (b.chipMembership?.length || 0)) return false;
    return JSON.stringify(a) === JSON.stringify(b);
}
