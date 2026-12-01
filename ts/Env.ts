import {Canvas} from "./Canvas";
import {BoardViewport} from "./scene/BoardViewport";
import {ChipNode} from "./scene/ChipNode";
import {Projection2D} from "./scene/Projection2D";
import {ChipContent} from "./data/Chip";
import {AnnotationData} from "./data/Annotation";
import {DrawablePolyline} from "./editable/DrawablePolyline";
import {DrawableText} from "./editable/DrawableText";
import {Renderer} from "./Renderer";

export class Env {

    //after load

    canvas: Canvas;
    viewport: BoardViewport;
    renderer: Renderer;
    overlayRenderer: Renderer;

    nodes: ChipNode[] = [];
    activeNode: ChipNode = null;

    private static readonly EMPTY_POLYLINES: DrawablePolyline[] = [];
    private static readonly EMPTY_TEXTS: DrawableText[] = [];

    loadCanvas(canvas: Canvas, renderer: Renderer, overlayRenderer: Renderer) {
        this.canvas = canvas;
        this.viewport = canvas.getViewport();
        this.renderer = renderer;
        this.overlayRenderer = overlayRenderer;
    }

    //after selected map

    get chip(): ChipContent {
        return this.activeNode ? this.activeNode.chip : null;
    }

    get data(): AnnotationData {
        return this.activeNode ? this.activeNode.data : null;
    }

    get polylines(): DrawablePolyline[] {
        return this.activeNode ? this.activeNode.polylines : Env.EMPTY_POLYLINES;
    }

    get texts(): DrawableText[] {
        return this.activeNode ? this.activeNode.texts : Env.EMPTY_TEXTS;
    }

    get activeProjection(): Projection2D {
        return this.activeNode ? this.activeNode.projection : this.viewport.worldProjection;
    }

    setNodes(nodes: ChipNode[], activeNode: ChipNode): void {
        this.nodes = nodes;
        this.activeNode = activeNode;
    }

    loadChip(chipContent: ChipContent) {
        this.loadChipNode(new ChipNode(chipContent));
    }

    loadChipNode(node: ChipNode) {
        this.nodes = [node];
        this.activeNode = node;
    }

    loadData(data: AnnotationData) {
        if (this.activeNode) {
            this.activeNode.loadData(data);
        }
    }

    addPolyline(polyline: DrawablePolyline, index?: number): void {
        if (this.activeNode) this.activeNode.addPolyline(polyline, index);
    }

    removePolyline(polyline: DrawablePolyline): boolean {
        return this.activeNode ? this.activeNode.removePolyline(polyline) : false;
    }

    addText(text: DrawableText, index?: number): void {
        if (this.activeNode) this.activeNode.addText(text, index);
    }

    removeText(text: DrawableText): boolean {
        return this.activeNode ? this.activeNode.removeText(text) : false;
    }

}
