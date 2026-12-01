import {Layer} from "./Layer";
import {Canvas} from "../Canvas";
import {Renderer} from "../Renderer";
import {DrawableText} from "../editable/DrawableText";
import {AnnotationData} from "../data/Annotation";
import {LayerName} from "./Layers";
import {Env} from "../Env";
import {ChipNode} from "../scene/ChipNode";

export class LayerTextView extends Layer {

    public constructor(canvas: Canvas) {
        super(LayerName.TEXT_VIEW, canvas);
    }

    loadChip(env : Env): void {
    }

    loadData(env : Env): void {
    }

    public addText(text: DrawableText) {
        this.canvas.env.addText(text);
        this.canvas.requestRender();
    }
    public deleteText(text: DrawableText): boolean {
        return this.canvas.env.removeText(text);
    }

    public saveData(data: AnnotationData): void {
        data.texts = [];
        for (const text of this.canvas.env.texts) {
            data.texts.push(text.pack());
        }
    }

    public renderNode(renderer: Renderer, node: ChipNode): void {
        for (const text of node.texts) {
            text.render(this.canvas, renderer, node.projection);
        }
    }

    public unload(): void {
    }

}
