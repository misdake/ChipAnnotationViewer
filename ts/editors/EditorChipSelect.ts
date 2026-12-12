import { Editor, Usage, UsageType } from "./Editor";
import { MouseIn, MouseListener } from "../MouseListener";
import { KeyboardIn, KeyboardListener } from "../KeyboardListener";
import { EditorName } from "./EditorName";
import { Canvas } from "../Canvas";
import { Env } from "../Env";
import { Renderer } from "../Renderer";
import { ChipNode } from "../scene/ChipNode";
import { Selection, SelectType } from "../scene/Selection";
import { Ui } from "../util/Ui";
import { annotationHistory, ChipHistoryTransaction } from "../history/AnnotationHistory";
import { hitTestRectBorder } from "./RectGeometry";

export class EditorChipSelect extends Editor {
    private static readonly CLICK_DRAG_THRESHOLD_PX = 5;
    private static readonly CAMERA_BORDER_HIT_PX = 12;

    public onSelectCamera?: (startDrag?: { screenX: number; screenY: number }) => void;
    public onSelectExportView?: (startDrag?: { screenX: number; screenY: number }) => void;

    private leftDown = false;
    private leftStartScreenX = 0;
    private leftStartScreenY = 0;
    private leftMoved = false;

    private rightStartScreenX = 0;
    private rightStartScreenY = 0;
    private rightMoved = false;

    private draggingChip = false;
    private dragChipNode: ChipNode = null;
    private dragMoved = false;
    private dragStartScreenX = 0;
    private dragStartScreenY = 0;
    private dragStartWorldX = 0;
    private dragStartWorldY = 0;
    private dragStartChipX = 0;
    private dragStartChipY = 0;
    private dragTx: ChipHistoryTransaction = null;

    public constructor(canvas: Canvas) {
        super(EditorName.CHIP_SELECT, canvas);
    }

    public usages(): Usage[] {
        return [
            Editor.usage("left click a chip to select, drag to move (when unlocked)", UsageType.MOUSE),
            Editor.usage("click or drag the initial view border (or press 3) to edit initial view", UsageType.MOUSE),
            Editor.usage("WSAD / arrows to move selected chip", UsageType.KEYBOARD),
            Editor.usage("drag the right button to pan", UsageType.MOUSE),
            Editor.usage("right click to clear the selection", UsageType.MOUSE),
        ];
    }

    public resetRuntimeState(): void {
        super.resetRuntimeState();
        this.leftDown = false;
        this.leftMoved = false;
        this.rightMoved = false;
        this.draggingChip = false;
        this.dragChipNode = null;
        this.dragMoved = false;
        this.dragTx = null;
    }

    private isPointOnRectFrame(
        env: Env,
        rect: { x1: number; y1: number; x2: number; y2: number } | null,
        screenX: number,
        screenY: number,
    ): boolean {
        if (!rect) return false;
        const proj = env.viewport.worldProjection;
        const worldPos = proj.toLocal(screenX, screenY);
        const borderRadius = proj.sizeToLocal(Renderer.cssPx(EditorChipSelect.CAMERA_BORDER_HIT_PX));
        if (hitTestRectBorder(rect, worldPos.x, worldPos.y, borderRadius)) return true;

        // Also allow clicking the top-left frame label pill area
        const p1 = proj.toScreen(rect.x1, rect.y1);
        const p2 = proj.toScreen(rect.x2, rect.y2);
        const minX = Math.min(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const labelCenterY = minY >= Renderer.cssPx(18) ? minY - Renderer.cssPx(9) : minY + Renderer.cssPx(11);
        return screenX >= minX
            && screenX <= minX + Renderer.cssPx(84)
            && Math.abs(screenY - labelCenterY) <= Renderer.cssPx(14);
    }

    private isPointOnCameraBorder(env: Env, screenX: number, screenY: number): boolean {
        return this.isPointOnRectFrame(env, env.scene ? env.scene.camera : null, screenX, screenY);
    }

    private isPointOnExportViewBorder(env: Env, screenX: number, screenY: number): boolean {
        return this.isPointOnRectFrame(env, env.scene ? env.scene.exportView : null, screenX, screenY);
    }

    private pickTopChipAtScreen(env: Env, screenX: number, screenY: number): ChipNode {
        const worldPos = env.viewport.worldProjection.toLocal(screenX, screenY);
        const focused = env.scene ? env.scene.getFocusedMaskNode() : null;
        if (focused && focused.hitTestWorld(worldPos.x, worldPos.y, false)) {
            return focused;
        }
        const nodes = env.nodes;
        for (let i = nodes.length - 1; i >= 0; i--) {
            if (nodes[i] === focused) continue;
            if (nodes[i].hitTestWorld(worldPos.x, worldPos.y, true)) {
                return nodes[i];
            }
        }
        return null;
    }

    public tryBeginCameraDrag(env: Env, event: MouseIn): boolean {
        if (this.isPointOnExportViewBorder(env, event.offsetX, event.offsetY) && this.onSelectExportView) {
            this.onSelectExportView({ screenX: event.offsetX, screenY: event.offsetY });
            return true;
        }
        if (this.isPointOnCameraBorder(env, event.offsetX, event.offsetY) && this.onSelectCamera) {
            this.onSelectCamera({ screenX: event.offsetX, screenY: event.offsetY });
            return true;
        }
        return false;
    }

    public handleEmptyClick(env: Env, event: MouseIn): void {
        const hit = this.pickTopChipAtScreen(env, event.offsetX, event.offsetY);
        if (hit) {
            env.scene?.setActiveNode(hit);
            Selection.select(SelectType.CHIP, hit);
        } else {
            Selection.deselectAny();
        }
        this.canvas.getElement().style.cursor = hit ? (hit.fixed ? "pointer" : "grab") : "";
        this.canvas.requestOverlayRender();
    }

    public tryBeginSelectedChipDrag(env: Env, event: MouseIn, allowOnMask: boolean = false): boolean {
        const selected = Selection.getSelected();
        if (selected.type !== SelectType.CHIP || !selected.item) return false;
        const node = selected.item as ChipNode;
        if (node.fixed) return false;
        const worldPos = env.viewport.worldProjection.toLocal(event.offsetX, event.offsetY);
        if (!allowOnMask && !node.hitTestWorld(worldPos.x, worldPos.y, false)) return false;

        this.draggingChip = true;
        this.dragChipNode = node;
        this.dragMoved = false;
        this.dragStartScreenX = event.offsetX;
        this.dragStartScreenY = event.offsetY;
        this.dragStartWorldX = worldPos.x;
        this.dragStartWorldY = worldPos.y;
        this.dragStartChipX = node.transform.x;
        this.dragStartChipY = node.transform.y;
        this.dragTx = annotationHistory.beginChipMove(this.canvas, node, "chip.move");
        this.canvas.getElement().style.cursor = "grabbing";
        return true;
    }

    public handleChipDragMove(env: Env, event: MouseIn): boolean {
        if (!this.draggingChip || !this.dragChipNode) return false;
        if (!(event.buttons & 1)) {
            return this.handleChipDragUp(env, event);
        }
        const threshold = Renderer.cssPx(EditorChipSelect.CLICK_DRAG_THRESHOLD_PX);
        if (!this.dragMoved) {
            if (Math.hypot(event.offsetX - this.dragStartScreenX, event.offsetY - this.dragStartScreenY) <= threshold) {
                return true;
            }
            this.dragMoved = true;
        }
        const worldPos = env.viewport.worldProjection.toLocal(event.offsetX, event.offsetY);
        const dx = worldPos.x - this.dragStartWorldX;
        const dy = worldPos.y - this.dragStartWorldY;
        this.canvas.setChipPosition(this.dragChipNode, this.dragStartChipX + dx, this.dragStartChipY + dy, false);
        return true;
    }

    public finishChipDragUp(env: Env, event: MouseIn): "dragged" | "clicked" | false {
        if (!this.draggingChip) return false;
        const moved = this.dragMoved;
        const tx = this.dragTx;
        this.draggingChip = false;
        this.dragChipNode = null;
        this.dragMoved = false;
        this.dragTx = null;
        this.canvas.finishChipDrag();
        if (tx) {
            if (moved) annotationHistory.commitChipMove(this.canvas, tx);
            else annotationHistory.cancelChipMove(this.canvas, tx);
        }
        this.canvas.getElement().style.cursor = this.getHoverCursor(env, event);
        return moved ? "dragged" : "clicked";
    }

    public handleChipDragUp(env: Env, event: MouseIn): boolean {
        return this.finishChipDragUp(env, event) !== false;
    }

    public getHoverCursor(env: Env, event: MouseIn): string {
        if (this.isPointOnExportViewBorder(env, event.offsetX, event.offsetY)) return "move";
        if (this.isPointOnCameraBorder(env, event.offsetX, event.offsetY)) return "move";
        const hit = this.pickTopChipAtScreen(env, event.offsetX, event.offsetY);
        if (!hit) return "";
        const selected = Selection.getSelected();
        if (selected.type === SelectType.CHIP && selected.item === hit && !hit.fixed) {
            return "grab";
        }
        return "pointer";
    }

    public enter(env: Env): void {
        const self = this;
        this._mouseListener = new class extends MouseListener {
            onmousedown(event: MouseIn): boolean {
                if (event.button === 0) {
                    if (self.tryBeginCameraDrag(env, event)) {
                        return true;
                    }
                    if (self.tryBeginSelectedChipDrag(env, event)) {
                        return true;
                    }
                    self.leftDown = true;
                    self.leftMoved = false;
                    self.leftStartScreenX = event.offsetX;
                    self.leftStartScreenY = event.offsetY;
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
                if (self.handleChipDragMove(env, event)) {
                    return true;
                }
                const threshold = Renderer.cssPx(EditorChipSelect.CLICK_DRAG_THRESHOLD_PX);
                if (self.leftDown && (event.buttons & 1)) {
                    if (Math.hypot(event.offsetX - self.leftStartScreenX, event.offsetY - self.leftStartScreenY) > threshold) {
                        self.leftMoved = true;
                    }
                    return true;
                }
                if ((event.buttons & 2) && !self.rightMoved) {
                    if (Math.hypot(event.offsetX - self.rightStartScreenX, event.offsetY - self.rightStartScreenY) > threshold) {
                        self.rightMoved = true;
                    }
                    return false;
                }
                self.canvas.getElement().style.cursor = self.getHoverCursor(env, event);
                return false;
            }

            onmouseup(event: MouseIn): boolean {
                if (event.button === 0 && self.handleChipDragUp(env, event)) {
                    return true;
                }
                if (event.button === 0 && self.leftDown) {
                    const wasClick = !self.leftMoved;
                    self.leftDown = false;
                    self.leftMoved = false;
                    if (wasClick) {
                        self.handleEmptyClick(env, event);
                    }
                    return true;
                }
                if (event.button === 2) {
                    if (!self.rightMoved && Selection.getSelected().type === SelectType.CHIP) {
                        Selection.deselect(SelectType.CHIP);
                        self.canvas.requestOverlayRender();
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
                const selected = Selection.getSelected();
                if (selected.type !== SelectType.CHIP || !selected.item) return false;
                const node = selected.item as ChipNode;
                if (node.fixed) return false;
                const screenMove = Ui.getMove(event, Renderer.cssPx(1));
                if (screenMove.dx === 0 && screenMove.dy === 0) return false;
                const delta = env.viewport.worldProjection.screenDeltaToLocal(screenMove.dx, screenMove.dy);
                annotationHistory.moveChipKeyboard(self.canvas, node, delta.x, delta.y);
                return true;
            }
        };
    }

    public exit(_env: Env): void {
        if (this.draggingChip) {
            const moved = this.dragMoved;
            const tx = this.dragTx;
            this.draggingChip = false;
            this.dragChipNode = null;
            this.dragMoved = false;
            this.dragTx = null;
            this.canvas.finishChipDrag();
            if (tx) {
                if (moved) annotationHistory.commitChipMove(this.canvas, tx);
                else annotationHistory.cancelChipMove(this.canvas, tx);
            }
        }
        this.resetRuntimeState();
        this.canvas.getElement().style.cursor = "";
    }

    public render(env: Env, renderer: Renderer): void {
        const selected = Selection.getSelected();
        if (selected.type === SelectType.CHIP && selected.item) {
            const node = selected.item as ChipNode;
            const proj = env.viewport.worldProjection;
            const box = node.getWorldAABB();
            const p1 = proj.toScreen(box.x1, box.y1);
            const p2 = proj.toScreen(box.x2, box.y2);
            const minX = Math.min(p1.x, p2.x);
            const minY = Math.min(p1.y, p2.y);
            const maxX = Math.max(p1.x, p2.x);
            const maxY = Math.max(p1.y, p2.y);

            if (node.fixed) {
                renderer.setColor("rgba(148, 163, 184, 0.06)");
                renderer.drawRect(minX, minY, maxX, maxY, true, false);

                renderer.setColor("rgba(0, 0, 0, 0.55)");
                renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(4));

                renderer.setColor("rgba(148, 163, 184, 0.9)");
                renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(2));

                const labelSize = Renderer.cssPx(11);
                const labelY = minY >= Renderer.cssPx(18) ? minY - Renderer.cssPx(9) : minY + Renderer.cssPx(11);
                renderer.setColor("rgba(148, 163, 184, 0.95)");
                renderer.drawText("Fixed", labelSize, minX + Renderer.cssPx(4), labelY, "left", "middle", 1);
            } else {
                renderer.setColor("rgba(34, 211, 238, 0.06)");
                renderer.drawRect(minX, minY, maxX, maxY, true, false);

                renderer.setColor("rgba(0, 0, 0, 0.55)");
                renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(4));

                renderer.setColor("rgba(34, 211, 238, 0.95)");
                renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(2));

                const handleHalf = Renderer.cssPx(3);
                const corners: [number, number][] = [
                    [minX, minY],
                    [maxX, minY],
                    [maxX, maxY],
                    [minX, maxY],
                ];
                for (const [cx, cy] of corners) {
                    renderer.setColor("rgba(34, 211, 238, 1)");
                    renderer.drawRect(cx - handleHalf, cy - handleHalf, cx + handleHalf, cy + handleHalf, true, false);
                    renderer.setColor("rgba(15, 23, 42, 0.95)");
                    renderer.drawRect(cx - handleHalf, cy - handleHalf, cx + handleHalf, cy + handleHalf, false, true, Renderer.cssLineWidth());
                }
            }
        }

        const camera = env.scene ? env.scene.camera : null;
        if (camera && selected.type !== SelectType.CAMERA) {
            this.renderInactiveRectFrame(renderer, env, camera, "rgba(245, 158, 11, 0.82)", "rgba(245, 158, 11, 0.95)", "Initial View");
        }
        const exportView = env.scene ? env.scene.exportView : null;
        if (exportView && selected.type !== SelectType.EXPORT_VIEW) {
            this.renderInactiveRectFrame(renderer, env, exportView, "rgba(168, 85, 247, 0.85)", "rgba(192, 132, 252, 0.96)", "Export View");
        }
    }

    private renderInactiveRectFrame(
        renderer: Renderer,
        env: Env,
        rect: { x1: number; y1: number; x2: number; y2: number },
        strokeColor: string,
        labelColor: string,
        label: string,
    ): void {
        const proj = env.viewport.worldProjection;
        const p1 = proj.toScreen(rect.x1, rect.y1);
        const p2 = proj.toScreen(rect.x2, rect.y2);
        const minX = Math.min(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const maxX = Math.max(p1.x, p2.x);
        const maxY = Math.max(p1.y, p2.y);

        renderer.setColor("rgba(0, 0, 0, 0.45)");
        renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(3.5));

        renderer.setColor(strokeColor);
        renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(1.5));

        const labelSize = Renderer.cssPx(11);
        const labelY = minY >= Renderer.cssPx(18) ? minY - Renderer.cssPx(9) : minY + Renderer.cssPx(11);
        renderer.setColor(labelColor);
        renderer.drawText(label, labelSize, minX + Renderer.cssPx(4), labelY, "left", "middle", 1);
    }
}
