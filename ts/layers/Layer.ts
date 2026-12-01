import {Canvas} from "../Canvas";
import {BoardViewport} from "../scene/BoardViewport";
import {ChipNode} from "../scene/ChipNode";
import {Renderer} from "../Renderer";
import {LayerName} from "./Layers";
import {Env} from "../Env";
import {AnnotationData} from "../data/Annotation";

export abstract class Layer {

    public readonly name: LayerName;

    protected readonly canvas: Canvas;
    protected readonly viewport: BoardViewport;

    public constructor(name: LayerName, canvas: Canvas) {
        this.name = name;
        this.canvas = canvas;
        this.viewport = canvas.getViewport();
    }

    public abstract loadChip(env: Env): void;

    public abstract loadData(env: Env): void;

    public abstract renderNode(renderer: Renderer, node: ChipNode): void;

    public unloadNode(node: ChipNode): void {

    }

    public abstract unload(): void;

    public saveData(data: AnnotationData): void {

    }
}
