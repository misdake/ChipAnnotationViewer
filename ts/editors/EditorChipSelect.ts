import { Editor, Usage, UsageType } from "./Editor";
import { MouseIn, MouseListener } from "../MouseListener";
import { EditorName } from "./Editors";
import { Canvas } from "../Canvas";
import { Env } from "../Env";
import { Renderer } from "../Renderer";
import { ChipNode } from "../scene/ChipNode";
import { Selection, SelectType } from "../scene/Selection";
import { hitTestRectBorder } from "./RectGeometry";

export class EditorChipSelect extends Editor {
    private static readonly CLICK_DRAG_THRESHOLD_PX = 5;
    private static readonly CAMERA_BORDER_HIT_PX = 12;

    public onSelectCamera?: (startDrag?: { screenX: number; screenY: number }) => void;

    private leftDown = false;
    private leftStartScreenX = 0;
    private leftStartScreenY = 0;
    private leftMoved = false;

    private rightStartScreenX = 0;
    private rightStartScreenY = 0;
    private rightMoved = false;

    public constructor(canvas: Canvas) {
        super(EditorName.CHIP_SELECT, canvas);
    }

    public usages(): Usage[] {
        return [
            Editor.usage("left click a chip to select and orient it", UsageType.MOUSE),
            Editor.usage("click or drag the camera border (or press 3) to edit camera frame", UsageType.MOUSE),
            Editor.usage("drag the right button to pan", UsageType.MOUSE),
            Editor.usage("right click to clear the selection", UsageType.MOUSE),
        ];
    }

    public resetRuntimeState(): void {
        this.leftDown = false;
        this.leftMoved = false;
        this.rightMoved = false;
    }

    private isPointOnCameraBorder(env: Env, screenX: number, screenY: number): boolean {
        const camera = env.scene ? env.scene.camera : null;
        if (!camera) return false;
        const proj = env.viewport.worldProjection;
        const worldPos = proj.toLocal(screenX, screenY);
        const borderRadius = proj.sizeToLocal(Renderer.cssPx(EditorChipSelect.CAMERA_BORDER_HIT_PX));
        if (hitTestRectBorder(camera, worldPos.x, worldPos.y, borderRadius)) return true;

        // Also allow clicking the top-left "Camera" pill area
        const p1 = proj.toScreen(camera.x1, camera.y1);
        const p2 = proj.toScreen(camera.x2, camera.y2);
        const minX = Math.min(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const labelCenterY = minY >= Renderer.cssPx(18) ? minY - Renderer.cssPx(9) : minY + Renderer.cssPx(11);
        return screenX >= minX
            && screenX <= minX + Renderer.cssPx(64)
            && Math.abs(screenY - labelCenterY) <= Renderer.cssPx(14);
    }

    private pickTopChipAtScreen(env: Env, screenX: number, screenY: number): ChipNode {
        const worldPos = env.viewport.worldProjection.toLocal(screenX, screenY);
        const nodes = env.nodes;
        for (let i = nodes.length - 1; i >= 0; i--) {
            if (nodes[i].hitTestWorld(worldPos.x, worldPos.y)) {
                return nodes[i];
            }
        }
        return null;
    }

    public enter(env: Env): void {
        const self = this;
        this._mouseListener = new class extends MouseListener {
            onmousedown(event: MouseIn): boolean {
                if (event.button === 0) {
                    if (self.isPointOnCameraBorder(env, event.offsetX, event.offsetY) && self.onSelectCamera) {
                        self.onSelectCamera({ screenX: event.offsetX, screenY: event.offsetY });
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
                const hitCamera = self.isPointOnCameraBorder(env, event.offsetX, event.offsetY);
                const hitChip = hitCamera ? null : self.pickTopChipAtScreen(env, event.offsetX, event.offsetY);
                self.canvas.getElement().style.cursor = hitCamera ? "move" : hitChip ? "pointer" : "";
                return false;
            }

            onmouseup(event: MouseIn): boolean {
                if (event.button === 0 && self.leftDown) {
                    const wasClick = !self.leftMoved;
                    self.leftDown = false;
                    self.leftMoved = false;
                    if (wasClick) {
                        const hit = self.pickTopChipAtScreen(env, event.offsetX, event.offsetY);
                        if (hit) {
                            Selection.select(SelectType.CHIP, hit);
                        } else {
                            Selection.deselect(SelectType.CHIP);
                        }
                        self.canvas.getElement().style.cursor = hit ? "pointer" : "";
                        self.canvas.requestOverlayRender();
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
    }

    public exit(_env: Env): void {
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

        const camera = env.scene ? env.scene.camera : null;
        if (camera && selected.type !== SelectType.CAMERA) {
            const proj = env.viewport.worldProjection;
            const p1 = proj.toScreen(camera.x1, camera.y1);
            const p2 = proj.toScreen(camera.x2, camera.y2);
            const minX = Math.min(p1.x, p2.x);
            const minY = Math.min(p1.y, p2.y);
            const maxX = Math.max(p1.x, p2.x);
            const maxY = Math.max(p1.y, p2.y);

            renderer.setColor("rgba(0, 0, 0, 0.45)");
            renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(3.5));

            renderer.setColor("rgba(245, 158, 11, 0.82)");
            renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(1.5));

            const labelSize = Renderer.cssPx(11);
            const labelY = minY >= Renderer.cssPx(18) ? minY - Renderer.cssPx(9) : minY + Renderer.cssPx(11);
            renderer.setColor("rgba(245, 158, 11, 0.95)");
            renderer.drawText("Camera", labelSize, minX + Renderer.cssPx(4), labelY, "left", "middle", 1);
        }
    }
}
