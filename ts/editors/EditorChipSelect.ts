import { Editor, Usage, UsageType } from "./Editor";
import { MouseIn, MouseListener } from "../MouseListener";
import { EditorName } from "./Editors";
import { Canvas } from "../Canvas";
import { Env } from "../Env";
import { Renderer } from "../Renderer";
import { ChipNode } from "../scene/ChipNode";
import { Selection, SelectType } from "../scene/Selection";

export class EditorChipSelect extends Editor {
    private static readonly CLICK_DRAG_THRESHOLD_PX = 5;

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
            Editor.usage("left click a chip to select and rotate it", UsageType.MOUSE),
            Editor.usage("drag the right button to pan", UsageType.MOUSE),
            Editor.usage("right click to clear the selection", UsageType.MOUSE),
        ];
    }

    public resetRuntimeState(): void {
        this.leftDown = false;
        this.leftMoved = false;
        this.rightMoved = false;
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
                const hit = self.pickTopChipAtScreen(env, event.offsetX, event.offsetY);
                self.canvas.getElement().style.cursor = hit ? "pointer" : "";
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
        if (selected.type !== SelectType.CHIP || !selected.item) return;

        const node = selected.item as ChipNode;
        const proj = env.viewport.worldProjection;
        const box = node.getWorldAABB();
        const p1 = proj.toScreen(box.x1, box.y1);
        const p2 = proj.toScreen(box.x2, box.y2);
        const minX = Math.min(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const maxX = Math.max(p1.x, p2.x);
        const maxY = Math.max(p1.y, p2.y);

        renderer.setColor("rgba(0, 0, 0, 0.55)");
        renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(4));

        renderer.setColor("rgba(56, 189, 248, 0.95)");
        renderer.drawRect(minX, minY, maxX, maxY, false, true, Renderer.cssPx(2));

        const handleHalf = Renderer.cssPx(3);
        const corners: [number, number][] = [
            [minX, minY],
            [maxX, minY],
            [maxX, maxY],
            [minX, maxY],
        ];
        for (const [cx, cy] of corners) {
            renderer.setColor("rgba(56, 189, 248, 1)");
            renderer.drawRect(cx - handleHalf, cy - handleHalf, cx + handleHalf, cy + handleHalf, true, false);
            renderer.setColor("rgba(15, 23, 42, 0.95)");
            renderer.drawRect(cx - handleHalf, cy - handleHalf, cx + handleHalf, cy + handleHalf, false, true, Renderer.cssLineWidth());
        }
    }
}
