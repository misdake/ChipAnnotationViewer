import { Editor, Usage } from "./Editor";
import { MouseIn, MouseListener } from "../MouseListener";
import { EditorName } from "./EditorName";
import { Canvas } from "../Canvas";
import { DrawablePolyline, Point } from "../editable/DrawablePolyline";
import { Selection, SelectType } from "../scene/Selection";
import { Env } from "../Env";
import { Renderer } from "../Renderer";
import { DrawableText } from "../editable/DrawableText";
import { Drawable } from "../editable/Drawable";
import { EditablePick, EditableMove, EditableDeleteClone, EditableColor, editableMultiple } from "../editable/Editable";
import { Projection2D } from "../scene/Projection2D";
import { annotationHistory, HistoryTransaction } from "../history/AnnotationHistory";

export class EditorSelect extends Editor {

    public measurementOnly = false;
    public targetMode: "annotations" | "masks" = "annotations";
    public onBeforeUnselectedMouseDown?: (env: Env, event: MouseIn) => boolean;
    public onTryBeginChipDrag?: (env: Env, event: MouseIn, allowOnMask?: boolean) => boolean;
    public onChipDragMove?: (env: Env, event: MouseIn) => boolean;
    public onChipDragUp?: (env: Env, event: MouseIn) => "dragged" | "clicked" | false;
    public onEmptyClick?: (env: Env, event: MouseIn) => void;
    public onHoverEmpty?: (env: Env, event: MouseIn) => string;

    private dragging = false;
    private dragStartX = 0;
    private dragStartY = 0;
    private dragStartScreenX = 0;
    private dragStartScreenY = 0;
    private dragCurrentX = 0;
    private dragCurrentY = 0;
    private previewSelection: (Drawable & EditablePick)[] = [];
    private isDraggingSelected = false;
    private isBoxSelecting = false;
    private dragMoveStartX = 0;
    private dragMoveStartY = 0;
    private selectedEditable: EditableMove & EditableDeleteClone & EditableColor;
    private moveTransaction: HistoryTransaction = null;
    private selectedDragMoved = false;
    private rightClickStartX = 0;
    private rightClickStartY = 0;
    private isRightClickDragging = false;
    private boxSelectAdditive = false;
    private pickCycle: {
        items: (Drawable & EditablePick)[];
        x: number;
        y: number;
        zoom: number;
        index: number;
    } = null;
    private static readonly BOX_SELECT_MIN_DRAG_PX = 6;
    private static readonly PICK_CYCLE_NEAR_PX = 6;
    private static readonly PICK_CYCLE_ZOOM_EPSILON = 0.001;

    constructor(canvas: Canvas) {
        super(EditorName.SELECT, canvas);
    }

    usages(): Usage[] {
        if (this.measurementOnly) {
            return [
                Editor.usage("left click a polygon; click again nearby to cycle overlaps"),
                Editor.usage("hold ctrl while clicking or box selecting to add polygons"),
                Editor.usage("drag empty space to box select polygons"),
                Editor.usage("use Focus beside the measurement to fit selected polygons"),
                Editor.usage("right click to clear the selection"),
            ];
        }
        if (this.targetMode === "masks") {
            return [
                Editor.usage("left click a mask (or click chip / initial view border)"),
                Editor.usage("hold ctrl while clicking to select multiple masks"),
                Editor.usage("drag selected mask to move it"),
                Editor.usage("right click to clear selection"),
            ];
        }
        return [
            Editor.usage("left click an item; click again nearby to cycle overlaps"),
            Editor.usage("hold ctrl while clicking or box selecting to add items"),
            Editor.usage("drag empty space to box select"),
            Editor.usage("drag selected items to move them"),
            Editor.usage("use Focus in the selection panel to fit selected items"),
            Editor.usage("right click to clear the selection"),
        ];
    }

    private isPointOnSelectedDrawable(x: number, y: number): boolean {
        const drawables = this.getSelectedDrawables();
        if (drawables.length === 0) return false;
        const radius = this.canvas.getActiveProjection().sizeToLocal(Renderer.cssPx(5));
        for (const item of drawables) {
            if (item.pick(x, y, radius)) return true;
        }
        return false;
    }

    private getSelectedDrawables(): (Drawable & EditablePick)[] {
        const selected = Selection.getSelected();
        if (!selected.type || !selected.item) return [];
        const matchesMode = (item: Drawable & EditablePick) => {
            if (this.targetMode === "masks") {
                return item instanceof DrawablePolyline && item.isMask;
            }
            if (item instanceof DrawablePolyline) return !item.isMask;
            return item instanceof DrawableText;
        };
        if (selected.type === SelectType.MULTIPLE) {
            return (<(Drawable & EditablePick)[]>selected.item).filter(matchesMode);
        }
        if (selected.type === SelectType.POLYLINE || selected.type === SelectType.TEXT) {
            const single = <Drawable & EditablePick>selected.item;
            return matchesMode(single) ? [single] : [];
        }
        return [];
    }

    enter(env: Env): void {
        let self = this;

        this._mouseListener = new class extends MouseListener {
            onmousedown(event: MouseIn): boolean {
                if (event.button === 0) {
                    let canvasXY = self.canvas.getActiveProjection().toLocal(event.offsetX, event.offsetY);
                    let x = canvasXY.x, y = canvasXY.y;

                    if (!self.measurementOnly && self.isPointOnSelectedDrawable(x, y)) {
                        self.isDraggingSelected = true;
                        self.isBoxSelecting = false;
                        self.selectedDragMoved = false;
                        self.dragMoveStartX = x;
                        self.dragMoveStartY = y;
                        self.dragStartScreenX = event.offsetX;
                        self.dragStartScreenY = event.offsetY;
                        let selected = self.getSelectedDrawables();
                        self.selectedEditable = editableMultiple(selected);
                        self.moveTransaction = annotationHistory.begin(self.canvas, selected, event.ctrlKey ? "selection.clone.drag" : "selection.move");

                        if (event.ctrlKey) {
                            const clones = self.selectedEditable.cloneOnCanvas(self.canvas, 0, 0);
                            if (Array.isArray(clones)) annotationHistory.trackAdded(self.moveTransaction, clones);
                            let newSelected = self.getSelectedDrawables();
                            self.selectedEditable = editableMultiple(newSelected);
                        }

                        self.canvas.getElement().style.cursor = "grabbing";
                    } else {
                        if (self.onBeforeUnselectedMouseDown && self.onBeforeUnselectedMouseDown(env, event)) {
                            return true;
                        }
                        if (self.targetMode === "masks" && self.onTryBeginChipDrag && !event.ctrlKey) {
                            const hitMask = self.pickAll(x, y, env).length > 0;
                            if (self.onTryBeginChipDrag(env, event, hitMask)) {
                                return true;
                            }
                        }
                        self.isDraggingSelected = false;
                        self.isBoxSelecting = true;
                        self.dragging = false;
                        self.dragStartX = x;
                        self.dragStartY = y;
                        self.dragStartScreenX = event.offsetX;
                        self.dragStartScreenY = event.offsetY;
                        self.dragCurrentX = x;
                        self.dragCurrentY = y;
                    }
                    return true;
                }
                if (event.button === 2) {
                    self.rightClickStartX = event.offsetX;
                    self.rightClickStartY = event.offsetY;
                    return false;
                }
                return false;
            }
            onmouseup(event: MouseIn): boolean {
                if (event.button === 0 && self.onChipDragUp) {
                    const chipDragResult = self.onChipDragUp(env, event);
                    if (chipDragResult === "dragged") {
                        return true;
                    }
                    if (chipDragResult === "clicked") {
                        const canvasXY = self.canvas.getActiveProjection().toLocal(event.offsetX, event.offsetY);
                        if (self.pickAll(canvasXY.x, canvasXY.y, env).length > 0) {
                            self.selectAtPoint(canvasXY.x, canvasXY.y, env, event.ctrlKey);
                            self.canvas.requestOverlayRender();
                        }
                        if (!self.measurementOnly && self.getSelectedDrawables().length > 0 && self.isPointOnSelectedDrawable(canvasXY.x, canvasXY.y)) {
                            self.canvas.getElement().style.cursor = "grab";
                        } else if (self.onHoverEmpty) {
                            self.canvas.getElement().style.cursor = self.onHoverEmpty(env, event);
                        }
                        return true;
                    }
                }
                if (event.button === 2) {
                    if (!self.isRightClickDragging && Selection.getSelected().type) {
                        Selection.deselectAny();
                    }
                    self.resetPickCycle();
                    self.isRightClickDragging = false;
                    return false;
                }
                if (event.button === 0) {
                    let canvasXY = self.canvas.getActiveProjection().toLocal(event.offsetX, event.offsetY);
                    let x = canvasXY.x, y = canvasXY.y;

                    if (self.isDraggingSelected) {
                        const selectInsteadOfDrag = !self.selectedDragMoved && !event.ctrlKey;
                        self.isDraggingSelected = false;
                        self.selectedEditable = null;
                        if (annotationHistory.isActive(self.moveTransaction)) {
                            annotationHistory.commit(self.canvas, self.moveTransaction);
                        }
                        self.moveTransaction = null;
                        self.canvas.getElement().style.cursor = "";
                        if (selectInsteadOfDrag) {
                            self.selectAtPoint(x, y, env, false);
                            self.canvas.requestOverlayRender();
                        } else {
                            self.resetPickCycle();
                            self.canvas.requestRender();
                        }
                        return true;
                    }

                    if (self.isBoxSelecting) {
                        if (self.targetMode === "masks") {
                            const moved = Math.hypot(
                                event.offsetX - self.dragStartScreenX,
                                event.offsetY - self.dragStartScreenY,
                            ) >= Renderer.cssPx(EditorSelect.BOX_SELECT_MIN_DRAG_PX);
                            if (!moved) {
                                let candidates = self.measurementOnly ? env.polylines : undefined;
                                self.selectAtPoint(x, y, env, event.ctrlKey, candidates);
                                if (!Selection.getSelected().type && !event.ctrlKey && self.onEmptyClick) {
                                    self.onEmptyClick(env, event);
                                }
                            }
                        } else if (self.dragging) {
                            self.resetPickCycle();
                            let selected = self.previewSelection;
                            if (selected.length > 0) {
                                if (!event.ctrlKey) {
                                    if (selected.length === 1) {
                                        Selection.select(selected[0].pickType, selected[0]);
                                    } else {
                                        Selection.select(SelectType.MULTIPLE, selected);
                                    }
                                } else {
                                    let current = Selection.getSelected();
                                    let currentType = current.type;
                                    const isDrawableCurrent = currentType === SelectType.POLYLINE
                                        || currentType === SelectType.TEXT
                                        || currentType === SelectType.MULTIPLE;
                                    if (!currentType || !isDrawableCurrent) {
                                        if (selected.length === 1) {
                                            Selection.select(selected[0].pickType, selected[0]);
                                        } else {
                                            Selection.select(SelectType.MULTIPLE, selected);
                                        }
                                    } else if (currentType === SelectType.MULTIPLE) {
                                        let array = <(Drawable & EditablePick)[]>current.item;
                                        for (let item of selected) {
                                            if (array.indexOf(item) < 0) {
                                                array.push(item);
                                            }
                                        }
                                        Selection.select(SelectType.MULTIPLE, array);
                                    } else {
                                        let newArray: (Drawable & EditablePick)[] = [<Drawable & EditablePick>current.item];
                                        for (let item of selected) {
                                            if (newArray.indexOf(item) < 0) {
                                                newArray.push(item);
                                            }
                                        }
                                        Selection.select(SelectType.MULTIPLE, newArray);
                                    }
                                }
                            } else if (!event.ctrlKey) {
                                Selection.deselectAny();
                            }
                        } else {
                            let candidates = self.measurementOnly ? env.polylines : undefined;
                            self.selectAtPoint(x, y, env, event.ctrlKey, candidates);
                            if (!Selection.getSelected().type && !event.ctrlKey && self.onEmptyClick) {
                                self.onEmptyClick(env, event);
                            }
                        }
                        self.isBoxSelecting = false;
                        self.dragging = false;
                        self.boxSelectAdditive = false;
                        self.previewSelection = [];
                        self.canvas.requestOverlayRender();
                        if (!self.measurementOnly && self.getSelectedDrawables().length > 0 && self.isPointOnSelectedDrawable(x, y)) {
                            self.canvas.getElement().style.cursor = "grab";
                        } else if (self.onHoverEmpty) {
                            self.canvas.getElement().style.cursor = self.onHoverEmpty(env, event);
                        } else {
                            self.canvas.getElement().style.cursor = "";
                        }
                        return true;
                    }
                }
                return false;
            }
            onmousemove(event: MouseIn): boolean {
                if (self.onChipDragMove && self.onChipDragMove(env, event)) {
                    return true;
                }
                let canvasXY = self.canvas.getActiveProjection().toLocal(event.offsetX, event.offsetY);
                let x = canvasXY.x, y = canvasXY.y;

                if ((event.buttons & 2) && !self.isRightClickDragging) {
                    let dx = Math.abs(event.offsetX - self.rightClickStartX);
                    let dy = Math.abs(event.offsetY - self.rightClickStartY);
                    const threshold = Renderer.cssPx(5);
                    if (dx > threshold || dy > threshold) {
                        self.isRightClickDragging = true;
                    }
                }

                if (self.isDraggingSelected && (event.buttons & 1)) {
                    if (!annotationHistory.isActive(self.moveTransaction)) {
                        self.isDraggingSelected = false;
                        self.selectedEditable = null;
                        self.moveTransaction = null;
                        self.canvas.getElement().style.cursor = "";
                        return false;
                    }
                    let dx = x - self.dragMoveStartX;
                    let dy = y - self.dragMoveStartY;
                    if (dx || dy) self.selectedDragMoved = true;
                    self.selectedEditable.move(dx, dy);
                    self.canvas.requestRender();
                    self.dragMoveStartX = x;
                    self.dragMoveStartY = y;
                    return true;
                }

                if (self.isBoxSelecting && self.targetMode !== "masks" && (event.buttons & 1)) {
                    let dx = event.offsetX - self.dragStartScreenX;
                    let dy = event.offsetY - self.dragStartScreenY;
                    if (Math.hypot(dx, dy) >= Renderer.cssPx(EditorSelect.BOX_SELECT_MIN_DRAG_PX)) {
                        self.dragging = true;
                    }

                    if (self.dragging) {
                        self.boxSelectAdditive = event.ctrlKey;
                        self.dragCurrentX = x;
                        self.dragCurrentY = y;

                        let startX = self.dragStartX;
                        let startY = self.dragStartY;
                        let endX = self.dragCurrentX;
                        let endY = self.dragCurrentY;

                        let minX = Math.min(startX, endX);
                        let maxX = Math.max(startX, endX);
                        let minY = Math.min(startY, endY);
                        let maxY = Math.max(startY, endY);

                        self.previewSelection = [];

                        if (!self.measurementOnly) {
                            for (let text of env.texts) {
                                let aabb = self.getAABB(text);
                                if (aabb) {
                                    let partiallyContained = !(aabb.x2 < minX || aabb.x1 > maxX || aabb.y2 < minY || aabb.y1 > maxY);
                                    if (partiallyContained) {
                                        self.previewSelection.push(text);
                                    }
                                }
                            }
                        }

                        for (let polyline of env.polylines) {
                            if (polyline.calculator.intersectsAABB(minX, minY, maxX, maxY)) {
                                self.previewSelection.push(polyline);
                            }
                        }

                        self.canvas.requestOverlayRender();
                        return true;
                    }
                }

                if (!self.isBoxSelecting) {
                    let selected = self.getSelectedDrawables();
                    if (!self.measurementOnly && selected.length > 0 && self.isPointOnSelectedDrawable(x, y)) {
                        self.canvas.getElement().style.cursor = "grab";
                    } else if (self.onHoverEmpty) {
                        self.canvas.getElement().style.cursor = self.onHoverEmpty(env, event);
                    } else {
                        self.canvas.getElement().style.cursor = "";
                    }
                }

                return false;
            }
            ondblclick(event: MouseIn): boolean {
                if (event.button === 0) {
                    let canvasXY = self.canvas.getActiveProjection().toLocal(event.offsetX, event.offsetY);
                    let x = canvasXY.x, y = canvasXY.y;
                    let { item, type } = self.pickAny(x, y, env);
                    if (type === SelectType.TEXT) {
                        let text = <DrawableText>item;
                        if (text.link) {
                            window.open(text.link, "_blank");
                            return false;
                        }
                    }
                }
                return true;
            }
        };
    }

    public interruptDrag(env: Env): void {
        if (annotationHistory.isActive(this.moveTransaction)) annotationHistory.commit(env.canvas, this.moveTransaction);
        this.clearDrag();
    }

    private clearDrag(): void {
        this.dragging = this.isDraggingSelected = this.isBoxSelecting = false;
        this.isRightClickDragging = this.selectedDragMoved = false;
        this.boxSelectAdditive = false;
        this.selectedEditable = null;
        this.moveTransaction = null;
        this.previewSelection = [];
    }

    public resetRuntimeState(): void {
        super.resetRuntimeState();
        this.clearDrag();
    }

    exit(env: Env): void {
        annotationHistory.commitActive(env.canvas);
    }

    public resetPickCycle() {
        this.pickCycle = null;
    }

    private pickForClick(x: number, y: number, env: Env, candidates?: EditablePick[]): { item: Drawable & EditablePick, type: SelectType } {
        const hits = this.pickAll(x, y, env, candidates);
        const ordered = [
            ...hits.filter(item => item.pickType === SelectType.TEXT).reverse(),
            ...hits.filter(item => item.pickType === SelectType.POLYLINE).reverse(),
        ];
        if (!ordered.length) {
            this.resetPickCycle();
            return {item: undefined, type: undefined};
        }

        let index = 0;
        const proj = this.canvas.getActiveProjection();
        const zoom = proj.getZoom();
        if (ordered.length > 1 && this.pickCycle) {
            const sameItems = ordered.length === this.pickCycle.items.length
                && ordered.every((item, itemIndex) => item === this.pickCycle.items[itemIndex]);
            const nearby = proj.sizeToScreen(Math.hypot(x - this.pickCycle.x, y - this.pickCycle.y))
                <= Renderer.cssPx(EditorSelect.PICK_CYCLE_NEAR_PX);
            const sameZoom = Math.abs(zoom - this.pickCycle.zoom) <= EditorSelect.PICK_CYCLE_ZOOM_EPSILON;
            if (sameItems && nearby && sameZoom) index = (this.pickCycle.index + 1) % ordered.length;
        }

        if (ordered.length > 1) {
            this.pickCycle = {items: ordered, x, y, zoom, index};
        } else {
            this.resetPickCycle();
        }
        const item = ordered[index];
        return {item, type: item.pickType};
    }

    private selectAtPoint(x: number, y: number, env: Env, ctrlKey: boolean, candidates?: EditablePick[]) {
        let {item, type} = this.pickForClick(x, y, env, candidates);
        if (!item) {
            if (!ctrlKey) Selection.deselectAny();
            return;
        }
        if (!ctrlKey) {
            Selection.select(type, item);
            return;
        }

        let current = Selection.getSelected();
        let currentType = current.type;
        const isDrawableCurrent = currentType === SelectType.POLYLINE
            || currentType === SelectType.TEXT
            || currentType === SelectType.MULTIPLE;
        if (!currentType || !isDrawableCurrent) {
            Selection.select(type, item);
        } else if (currentType === SelectType.MULTIPLE) {
            let array = <(Drawable & EditablePick)[]>current.item;
            let index = array.indexOf(item);
            if (index >= 0) {
                array.splice(index, 1);
                if (array.length === 0) {
                    Selection.deselectAny();
                } else if (array.length === 1) {
                    Selection.select(array[0].pickType, array[0]);
                } else {
                    Selection.select(SelectType.MULTIPLE, array);
                }
            } else {
                array.push(item);
                Selection.select(SelectType.MULTIPLE, array);
            }
        } else if (current.item !== item) {
            Selection.select(SelectType.MULTIPLE, [<Drawable>current.item, item]);
        } else {
            Selection.deselectAny();
        }
    }


    //pick

    private static pickPolyline(x: number, y: number, projection: Projection2D, polylines: DrawablePolyline[]): DrawablePolyline {
        let radius = projection.sizeToLocal(Renderer.cssPx(5));
        let picked: DrawablePolyline = null;
        for (let polyline of polylines) {
            let pickPointIndex = polyline.picker.pickPoint(x, y, radius);
            let pickLine = polyline.picker.pickLine(x, y, radius);
            let pickShape = polyline.picker.pickShape(x, y, radius);
            if ((pickPointIndex !== null && pickPointIndex !== undefined) || pickLine || pickShape) {
                picked = polyline;
            }
        }
        return picked;
    }

    private static pickText(x: number, y: number, projection: Projection2D, texts: DrawableText[]): DrawableText {
        let radius = projection.sizeToLocal(Renderer.cssPx(5));
        let picked: DrawableText = null;
        for (let text of texts) {
            let pick = text.pick(x, y, radius);
            if (pick) picked = text;
        }
        return picked;
    }

    private getCandidatePool(env: Env, candidates?: EditablePick[]): { polylines: DrawablePolyline[]; texts: DrawableText[] } {
        const maskMode = this.targetMode === "masks";
        if (candidates) {
            const polylines: DrawablePolyline[] = [];
            const texts: DrawableText[] = [];
            for (const d of candidates) {
                if (d.pickType === SelectType.POLYLINE) {
                    const p = d as DrawablePolyline;
                    if (maskMode ? p.isMask : !p.isMask) polylines.push(p);
                } else if (!maskMode && d.pickType === SelectType.TEXT) {
                    texts.push(d as DrawableText);
                }
            }
            return { polylines, texts };
        }
        if (maskMode) {
            return { polylines: env.masks, texts: [] };
        }
        return { polylines: env.polylines, texts: env.texts };
    }

    public pickAll(x: number, y: number, env: Env, candidates?: EditablePick[], exclude?: EditablePick[]): (Drawable & EditablePick)[] {
        const { texts, polylines } = this.getCandidatePool(env, candidates);

        let result = [];
        let radius = env.activeProjection.sizeToLocal(Renderer.cssPx(5));

        for (let text of texts) if (text.pick(x, y, radius)) result.push(text);
        for (let polyline of polylines) if (polyline.pick(x, y, radius)) result.push(polyline);

        if (exclude) {
            result = result.filter(value => exclude.indexOf(value) < 0);
        }

        return result;
    };

    public pickAny(x: number, y: number, env: Env, candidates?: EditablePick[]): { item: Drawable & EditablePick, type: SelectType } {
        const { texts, polylines } = this.getCandidatePool(env, candidates);

        const projection = env.activeProjection;

        //text first
        let text = EditorSelect.pickText(x, y, projection, texts);
        if (text) {
            return { item: text, type: SelectType.TEXT };
        }

        //polyline next
        let polyline = EditorSelect.pickPolyline(x, y, projection, polylines);
        if (polyline) {
            return { item: polyline, type: SelectType.POLYLINE };
        }

        return { item: undefined, type: undefined };
    };

    public getAABB(item: Drawable & EditablePick): { x1: number, y1: number, x2: number, y2: number } {
        switch (item.pickType) {
            case SelectType.TEXT:
                let text = <DrawableText>item;
                return text.validateCanvasAABB(this.canvas.getActiveProjection(), this.canvas.env.renderer);
            case SelectType.POLYLINE:
                let polyline = <DrawablePolyline>item;
                let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
                polyline.editor.forEachPoint((x: number, y: number) => {
                    if (x < x1) x1 = x;
                    if (y < y1) y1 = y;
                    if (x > x2) x2 = x;
                    if (y > y2) y2 = y;
                });
                return { x1, y1, x2, y2 };
        }
        return null;
    }


    //render

    render(env: Env, renderer: Renderer): void {
        const proj = this.canvas.getActiveProjection();
        if (!this.dragging || this.boxSelectAdditive) {
            let { item: item, type: type } = Selection.getSelected();
            switch (type) {
                case SelectType.POLYLINE:
                case SelectType.POLYLINE_CREATE:
                    this.drawPolylineHandles(<DrawablePolyline>item, renderer, proj);
                    break;
                case SelectType.TEXT:
                    this.drawTextBounds(<DrawableText>item, renderer, proj);
                    break;
                case SelectType.MULTIPLE:
                    for (let drawable of (<EditablePick[]><unknown>item)) {
                        switch (drawable.pickType) {
                            case SelectType.POLYLINE:
                                this.drawPolylineHandles(<DrawablePolyline>drawable, renderer, proj);
                                break;
                            case SelectType.TEXT:
                                this.drawTextBounds(<DrawableText>drawable, renderer, proj);
                                break;
                        }
                    }
                    break;
            }
        }

        if (this.dragging) {
            let p1 = proj.toScreen(this.dragStartX, this.dragStartY);
            let p2 = proj.toScreen(this.dragCurrentX, this.dragCurrentY);
            let x1 = Math.min(p1.x, p2.x);
            let y1 = Math.min(p1.y, p2.y);
            let x2 = Math.max(p1.x, p2.x);
            let y2 = Math.max(p1.y, p2.y);
            renderer.setColor("rgba(100, 149, 237, 0.2)");
            renderer.drawRect(x1, y1, x2, y2, true, false);
            renderer.setColor("rgba(100, 149, 237, 1)");
            renderer.drawRect(x1, y1, x2, y2, false, true, Renderer.cssLineWidth());

            for (let drawable of this.previewSelection) {
                switch (drawable.pickType) {
                    case SelectType.POLYLINE:
                        this.drawPolylineHandles(<DrawablePolyline>drawable, renderer, proj);
                        break;
                    case SelectType.TEXT:
                        this.drawTextBounds(<DrawableText>drawable, renderer, proj);
                        break;
                }
            }
        }
    }

    private drawPolylineHandles(polyline: DrawablePolyline, renderer: Renderer, proj: Projection2D) {
        if (polyline.isMask && polyline.getPoints().length >= 3) {
            renderer.setFillColor("rgba(52, 211, 153, 0.12)");
            renderer.renderPolyline(proj, polyline.getPoints() as Point[], true, true, false);
        }
        const outerRadius = Renderer.cssPx(5);
        const innerRadius = Renderer.cssPx(4);
        const strokeWidth = Renderer.cssLineWidth();
        polyline.editor.forEachPoint((x, y) => {
            let position = proj.toScreen(x, y);
            renderer.setColor("rgba(255,255,255,1)");
            renderer.drawCircle(position.x, position.y, outerRadius, false, true, strokeWidth);
            renderer.setColor("rgba(0,0,0,0.5)");
            renderer.drawCircle(position.x, position.y, innerRadius, true, false);
        });
    }

    private drawTextBounds(text: DrawableText, renderer: Renderer, proj: Projection2D) {
        renderer.setColor(text.colorString);
        let aabb = text.validateCanvasAABB(proj, renderer);
        let p1 = proj.toScreen(aabb.x1, aabb.y1);
        let p2 = proj.toScreen(aabb.x2, aabb.y2);
        const minX = Math.min(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const maxX = Math.max(p1.x, p2.x);
        const maxY = Math.max(p1.y, p2.y);
        const pad = Renderer.cssPx(5);
        renderer.drawRect(
            minX - pad, minY - pad, maxX + pad, maxY + pad,
            false, true, Renderer.cssPx(2)
        );
        if (text.anchor !== "center") {
            const anchorPos = proj.toScreen(text.x, text.y);
            renderer.setColor("rgba(15, 23, 42, 0.9)");
            renderer.drawCircle(anchorPos.x, anchorPos.y, Renderer.cssPx(3.8), true, false);
            renderer.setColor("#22d3ee");
            renderer.drawCircle(anchorPos.x, anchorPos.y, Renderer.cssPx(2.4), true, false);
        }
    }

}
