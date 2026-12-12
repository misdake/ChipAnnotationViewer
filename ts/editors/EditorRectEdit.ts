import { Editor, Usage, UsageType } from "./Editor";
import { MouseIn, MouseListener } from "../MouseListener";
import { KeyboardIn, KeyboardListener } from "../KeyboardListener";
import { EditorName } from "./EditorName";
import { Canvas } from "../Canvas";
import { Env } from "../Env";
import { Renderer } from "../Renderer";
import { Ui } from "../util/Ui";
import {
    applyRectResize,
    cloneWorldRect,
    cursorForRectHandle,
    hitTestRectHandle,
    isValidWorldRect,
    normalizeWorldRect,
    RectHandle,
    WorldRect,
} from "./RectGeometry";

export interface EditableRectStyle {
    readonly strokeColor: string;
    readonly fillColor: string;
    readonly handleFillColor: string;
    readonly handleStrokeColor: string;
    readonly label?: string;
}

export const DEFAULT_EDITABLE_RECT_STYLE: EditableRectStyle = {
    strokeColor: "rgba(245, 158, 11, 0.95)",
    fillColor: "rgba(245, 158, 11, 0.07)",
    handleFillColor: "rgba(245, 158, 11, 1)",
    handleStrokeColor: "rgba(15, 23, 42, 0.95)",
};

export interface EditableRectTarget {
    getRect(): WorldRect | null;
    setRect(rect: WorldRect | null): void;
    onInteractionStart?(kind: "rect.create" | "rect.move" | "rect.resize"): void;
    onInteractionCommit?(): void;
    onInteractionCancel?(): void;
    onKeyboardMove?(dx: number, dy: number): void;
    onDelete?(): void;
    onDeselect?(): void;
    getStyle?(): EditableRectStyle;
}

export class EditorRectEdit extends Editor {
    private static readonly MIN_DRAG_CREATE_PX = 6;
    private static readonly CLICK_THRESHOLD_PX = 5;
    private static readonly HANDLE_HIT_RADIUS_PX = 10;
    private static readonly BORDER_HIT_RADIUS_PX = 12;

    private target: EditableRectTarget = null;

    private creating = false;
    private createMoved = false;
    private createStartScreenX = 0;
    private createStartScreenY = 0;
    private createStartWorldX = 0;
    private createStartWorldY = 0;
    private previewRect: WorldRect = null;

    private editing = false;
    private editMoved = false;
    private activeHandle: RectHandle = null;
    private editStartRect: WorldRect = null;
    private editStartScreenX = 0;
    private editStartScreenY = 0;
    private editStartWorldX = 0;
    private editStartWorldY = 0;

    private clickingOutside = false;
    private outsideMoved = false;
    private outsideStartScreenX = 0;
    private outsideStartScreenY = 0;

    private rightStartScreenX = 0;
    private rightStartScreenY = 0;
    private rightMoved = false;

    public constructor(canvas: Canvas) {
        super(EditorName.RECT_EDIT, canvas);
    }

    public setTarget(target: EditableRectTarget | null): void {
        if (this.editing) this.exit(this.canvas.env);
        this.target = target;
        this.clearTransientState();
    }

    public getTarget(): EditableRectTarget {
        return this.target;
    }

    public usages(): Usage[] {
        const hasRect = !!(this.target && this.target.getRect());
        if (!hasRect) {
            return [
                Editor.usage("drag left button to draw frame (hold shift for square)", UsageType.MOUSE),
                Editor.usage("right click to exit frame edit", UsageType.MOUSE),
            ];
        }
        return [
            Editor.usage("drag corner/edge handles to resize (hold shift to keep aspect)", UsageType.MOUSE),
            Editor.usage("drag border or inside frame to move", UsageType.MOUSE),
            Editor.usage("click outside or right click to deselect", UsageType.MOUSE),
            Editor.usage("WSAD / arrows to nudge, Delete to clear", UsageType.KEYBOARD),
        ];
    }

    private clearTransientState(): void {
        this.creating = false;
        this.createMoved = false;
        this.previewRect = null;
        this.editing = false;
        this.editMoved = false;
        this.activeHandle = null;
        this.editStartRect = null;
        this.clickingOutside = false;
        this.outsideMoved = false;
        this.rightMoved = false;
    }

    public resetRuntimeState(): void {
        super.resetRuntimeState();
        this.clearTransientState();
    }

    private isPointOnLabel(env: Env, rect: WorldRect, screenX: number, screenY: number): boolean {
        const style = this.target && this.target.getStyle ? this.target.getStyle() : DEFAULT_EDITABLE_RECT_STYLE;
        if (!style.label) return false;
        const proj = env.viewport.worldProjection;
        const p1 = proj.toScreen(rect.x1, rect.y1);
        const p2 = proj.toScreen(rect.x2, rect.y2);
        const minX = Math.min(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const labelCenterY = minY >= Renderer.cssPx(18) ? minY - Renderer.cssPx(9) : minY + Renderer.cssPx(11);
        const approxWidth = Math.max(56, style.label.length * 8 + 16);
        return screenX >= minX
            && screenX <= minX + Renderer.cssPx(approxWidth)
            && Math.abs(screenY - labelCenterY) <= Renderer.cssPx(14);
    }

    private hitTest(env: Env, rect: WorldRect, screenX: number, screenY: number): RectHandle | null {
        const proj = env.viewport.worldProjection;
        const worldPos = proj.toLocal(screenX, screenY);
        const handleRadius = proj.sizeToLocal(Renderer.cssPx(EditorRectEdit.HANDLE_HIT_RADIUS_PX));
        const borderRadius = proj.sizeToLocal(Renderer.cssPx(EditorRectEdit.BORDER_HIT_RADIUS_PX));
        const handle = hitTestRectHandle(rect, worldPos.x, worldPos.y, handleRadius, borderRadius, true, "move");
        if (handle) return handle;
        return this.isPointOnLabel(env, rect, screenX, screenY) ? "move" : null;
    }

    public beginExternalMove(env: Env, screenX: number, screenY: number): boolean {
        if (!this.target) return false;
        const rect = this.target.getRect();
        if (!rect) return false;
        const worldPos = env.viewport.worldProjection.toLocal(screenX, screenY);
        this.clearTransientState();
        this.editing = true;
        this.editMoved = false;
        this.activeHandle = "move";
        this.editStartRect = cloneWorldRect(rect);
        this.editStartScreenX = screenX;
        this.editStartScreenY = screenY;
        this.editStartWorldX = worldPos.x;
        this.editStartWorldY = worldPos.y;
        this.target.onInteractionStart?.("rect.move");
        this.canvas.getElement().style.cursor = "move";
        this.canvas.requestOverlayRender();
        return true;
    }

    public enter(env: Env): void {
        const self = this;

        this._mouseListener = new class extends MouseListener {
            onmousedown(event: MouseIn): boolean {
                if (!self.target) return false;

                if (event.button === 0) {
                    const proj = env.viewport.worldProjection;
                    const worldPos = proj.toLocal(event.offsetX, event.offsetY);
                    const rect = self.target.getRect();

                    if (!rect) {
                        self.creating = true;
                        self.createMoved = false;
                        self.createStartScreenX = event.offsetX;
                        self.createStartScreenY = event.offsetY;
                        self.createStartWorldX = worldPos.x;
                        self.createStartWorldY = worldPos.y;
                        self.previewRect = null;
                        self.canvas.getElement().style.cursor = "crosshair";
                        return true;
                    }

                    const handle = self.hitTest(env, rect, event.offsetX, event.offsetY);
                    if (handle) {
                        self.editing = true;
                        self.editMoved = false;
                        self.activeHandle = handle;
                        self.editStartRect = cloneWorldRect(rect);
                        self.editStartScreenX = event.offsetX;
                        self.editStartScreenY = event.offsetY;
                        self.editStartWorldX = worldPos.x;
                        self.editStartWorldY = worldPos.y;
                        self.target.onInteractionStart?.(handle === "move" ? "rect.move" : "rect.resize");
                        self.canvas.getElement().style.cursor = cursorForRectHandle(handle);
                        return true;
                    }

                    self.clickingOutside = true;
                    self.outsideMoved = false;
                    self.outsideStartScreenX = event.offsetX;
                    self.outsideStartScreenY = event.offsetY;
                    return true;
                }

                if (event.button === 2) {
                    self.rightStartScreenX = event.offsetX;
                    self.rightStartScreenY = event.offsetY;
                    self.rightMoved = false;
                    return false;
                }
                return false;
            }

            onmousemove(event: MouseIn): boolean {
                if (!self.target) return false;
                const proj = env.viewport.worldProjection;
                const worldPos = proj.toLocal(event.offsetX, event.offsetY);
                const threshold = Renderer.cssPx(EditorRectEdit.CLICK_THRESHOLD_PX);

                if ((event.buttons & 2) && !self.rightMoved) {
                    if (Math.hypot(event.offsetX - self.rightStartScreenX, event.offsetY - self.rightStartScreenY) > threshold) {
                        self.rightMoved = true;
                    }
                    return false;
                }

                if (self.creating && (event.buttons & 1)) {
                    if (Math.hypot(event.offsetX - self.createStartScreenX, event.offsetY - self.createStartScreenY)
                        >= Renderer.cssPx(EditorRectEdit.MIN_DRAG_CREATE_PX)) {
                        self.createMoved = true;
                    }
                    if (self.createMoved) {
                        let x2 = worldPos.x;
                        let y2 = worldPos.y;
                        if (event.shiftKey) {
                            const dx = x2 - self.createStartWorldX;
                            const dy = y2 - self.createStartWorldY;
                            const size = Math.max(Math.abs(dx), Math.abs(dy));
                            x2 = self.createStartWorldX + (dx >= 0 ? size : -size);
                            y2 = self.createStartWorldY + (dy >= 0 ? size : -size);
                        }
                        self.previewRect = normalizeWorldRect({
                            x1: self.createStartWorldX,
                            y1: self.createStartWorldY,
                            x2,
                            y2,
                        });
                        self.canvas.requestOverlayRender();
                    }
                    return true;
                }

                if (self.editing && (event.buttons & 1) && self.editStartRect && self.activeHandle) {
                    const dist = Math.hypot(event.offsetX - self.editStartScreenX, event.offsetY - self.editStartScreenY);
                    const moveThreshold = self.activeHandle === "move" ? threshold : Renderer.cssPx(1.5);
                    if (!self.editMoved) {
                        if (dist <= moveThreshold) return true;
                        self.editMoved = true;
                    }
                    const minSize = proj.sizeToLocal(Renderer.cssPx(4));
                    const next = applyRectResize(
                        self.editStartRect,
                        self.activeHandle,
                        self.editStartWorldX,
                        self.editStartWorldY,
                        worldPos.x,
                        worldPos.y,
                        { keepAspect: event.shiftKey, minSize },
                    );
                    self.target.setRect(next);
                    self.canvas.requestRender();
                    return true;
                }

                if (self.clickingOutside && (event.buttons & 1)) {
                    if (Math.hypot(event.offsetX - self.outsideStartScreenX, event.offsetY - self.outsideStartScreenY) > threshold) {
                        self.outsideMoved = true;
                    }
                    return true;
                }

                const rect = self.target.getRect();
                if (!rect) {
                    self.canvas.getElement().style.cursor = "crosshair";
                    return false;
                }
                const hoverHandle = self.hitTest(env, rect, event.offsetX, event.offsetY);
                self.canvas.getElement().style.cursor = cursorForRectHandle(hoverHandle);
                return false;
            }

            onmouseup(event: MouseIn): boolean {
                if (!self.target) return false;
                const proj = env.viewport.worldProjection;

                if (event.button === 0 && self.creating) {
                    const committedPreview = self.createMoved ? self.previewRect : null;
                    self.creating = false;
                    self.createMoved = false;
                    self.previewRect = null;
                    const minSize = proj.sizeToLocal(Renderer.cssPx(4));
                    if (committedPreview && isValidWorldRect(committedPreview, minSize)) {
                        self.target.onInteractionStart?.("rect.create");
                        self.target.setRect(committedPreview);
                        self.target.onInteractionCommit?.();
                        self.canvas.getElement().style.cursor = "";
                    } else {
                        self.canvas.getElement().style.cursor = self.target.getRect() ? "" : "crosshair";
                    }
                    self.canvas.requestRender();
                    return true;
                }

                if (event.button === 0 && self.editing) {
                    const moved = self.editMoved;
                    self.editing = false;
                    self.editMoved = false;
                    self.activeHandle = null;
                    self.editStartRect = null;
                    if (moved) {
                        self.target.onInteractionCommit?.();
                    } else {
                        self.target.onInteractionCancel?.();
                    }
                    const updatedRect = self.target.getRect();
                    const hoverHandle = updatedRect ? self.hitTest(env, updatedRect, event.offsetX, event.offsetY) : null;
                    self.canvas.getElement().style.cursor = updatedRect ? cursorForRectHandle(hoverHandle) : "crosshair";
                    self.canvas.requestRender();
                    return true;
                }

                if (event.button === 0 && self.clickingOutside) {
                    const wasClick = !self.outsideMoved;
                    self.clickingOutside = false;
                    self.outsideMoved = false;
                    if (wasClick) {
                        self.target.onDeselect?.();
                    }
                    return true;
                }

                if (event.button === 2) {
                    if (!self.rightMoved) {
                        self.target.onDeselect?.();
                    }
                    self.rightMoved = false;
                    return false;
                }

                return false;
            }

            onmouseout(_event: MouseIn): boolean {
                self.canvas.getElement().style.cursor = "";
                return false;
            }
        };

        this._keyboardListener = new class extends KeyboardListener {
            onkeydown(event: KeyboardIn): boolean {
                if (!self.target) return false;
                const screenMove = Ui.getMove(event, Renderer.cssPx(1));
                if (screenMove.dx !== 0 || screenMove.dy !== 0) {
                    if (!self.target.getRect()) return false;
                    const delta = env.viewport.worldProjection.screenDeltaToLocal(screenMove.dx, screenMove.dy);
                    self.target.onKeyboardMove?.(delta.x, delta.y);
                    self.canvas.requestRender();
                    return true;
                }
                if (event.key === "Delete" || event.key === "Backspace") {
                    if (!self.target.getRect()) return false;
                    self.target.onDelete?.();
                    self.canvas.requestRender();
                    return true;
                }
                return false;
            }
        };
    }

    public interruptDrag(env: Env): void {
        this.exit(env);
    }

    public exit(_env: Env): void {
        if (this.editing && this.target) {
            if (this.editMoved) this.target.onInteractionCommit?.();
            else this.target.onInteractionCancel?.();
        }
        this.clearTransientState();
        this.canvas.getElement().style.cursor = "";
    }

    public render(env: Env, renderer: Renderer): void {
        if (!this.target) return;
        const rect = this.previewRect || this.target.getRect();
        if (!rect) return;

        const style = this.target.getStyle ? this.target.getStyle() : DEFAULT_EDITABLE_RECT_STYLE;
        const proj = env.viewport.worldProjection;
        const p1 = proj.toScreen(rect.x1, rect.y1);
        const p2 = proj.toScreen(rect.x2, rect.y2);
        const minX = Math.min(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const maxX = Math.max(p1.x, p2.x);
        const maxY = Math.max(p1.y, p2.y);
        const midX = (minX + maxX) / 2;
        const midY = (minY + maxY) / 2;

        if (style.fillColor) {
            renderer.setColor(style.fillColor);
            renderer.drawRect(minX, minY, maxX, maxY, true, false);
        }

        renderer.setColor("rgba(0, 0, 0, 0.55)");
        renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(4));

        renderer.setColor(style.strokeColor);
        renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(2));

        const handleHalf = Renderer.cssPx(4.5);
        const handles: [number, number][] = [
            [minX, minY],
            [midX, minY],
            [maxX, minY],
            [maxX, midY],
            [maxX, maxY],
            [midX, maxY],
            [minX, maxY],
            [minX, midY],
        ];
        for (const [hx, hy] of handles) {
            renderer.setColor(style.handleFillColor);
            renderer.drawRect(hx - handleHalf, hy - handleHalf, hx + handleHalf, hy + handleHalf, true, false);
            renderer.setColor(style.handleStrokeColor);
            renderer.drawRect(hx - handleHalf, hy - handleHalf, hx + handleHalf, hy + handleHalf, false, true, Renderer.cssLineWidth());
        }

        if (style.label) {
            const labelSize = Renderer.cssPx(11);
            const labelY = minY >= Renderer.cssPx(18) ? minY - Renderer.cssPx(9) : minY + Renderer.cssPx(11);
            renderer.setColor(style.strokeColor);
            renderer.drawText(style.label, labelSize, minX + Renderer.cssPx(4), labelY, "left", "middle", 1);
        }
    }
}
