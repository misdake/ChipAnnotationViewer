import {KeyboardIn, KeyboardListener} from "../KeyboardListener";
import {Projection2D} from "../scene/Projection2D";
import {Canvas} from "../Canvas";
import {Renderer} from "../Renderer";
import {EditableDeleteClone, EditableMove} from "../editable/Editable";

export class Ui {

    static isMobile() {
        return (/Mobi|Android/i.test(navigator.userAgent));
    }

    static createKeyboardListener(canvas: Canvas, getProjection: () => Projection2D, drawable: EditableMove & EditableDeleteClone, ondelete: () => void, onmove?: (dx: number, dy: number) => void) {
        return new class extends KeyboardListener {
            public onkeydown(event: KeyboardIn): boolean {
                let scale = getProjection().sizeToLocal(Renderer.cssPx(1));
                let {dx, dy} = Ui.getMove(event, scale);
                if (dx !== 0 || dy !== 0) {
                    if (onmove) onmove(dx, dy);
                    else drawable.move(dx, dy);
                    canvas.requestRender();
                    return true;
                }
                if (event.key === "Delete") {
                    if (ondelete) ondelete();
                    canvas.requestRender();
                    return true;
                }
                return false;
            }
        };
    }
    static getMove(event: KeyboardIn, scale: number) {
        let dx = 0, dy = 0;
        if (event.ctrlKey || event.metaKey || event.altKey) return {dx, dy};
        if (event.shiftKey) scale *= 10;
        switch (event.key) {
            case 'w':
            case 'W':
            case 'ArrowUp':
                dy -= scale;
                break;
            case 'a':
            case 'A':
            case 'ArrowLeft':
                dx -= scale;
                break;
            case 's':
            case 'S':
            case 'ArrowDown':
                dy += scale;
                break;
            case 'd':
            case 'D':
            case 'ArrowRight':
                dx += scale;
                break;
        }
        return {dx: dx, dy: dy};
    }

}
