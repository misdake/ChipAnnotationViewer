import {Canvas} from "./Canvas";
import {BoardScene} from "./scene/BoardScene";
import {BoardViewport} from "./scene/BoardViewport";
import {ChipNode} from "./scene/ChipNode";
import {Projection2D} from "./scene/Projection2D";
import {ChipContent} from "./data/Chip";
import {AnnotationData} from "./data/Annotation";
import {DrawablePolyline, Point} from "./editable/DrawablePolyline";
import {DrawableText} from "./editable/DrawableText";
import {DEFAULT_RENDER_OPTIONS, Renderer, RenderOptions} from "./Renderer";

export class Env {

    //after load

    canvas: Canvas;
    scene: BoardScene;
    viewport: BoardViewport;
    renderer: Renderer;

    private static readonly EMPTY_POLYLINES: DrawablePolyline[] = [];
    private static readonly EMPTY_TEXTS: DrawableText[] = [];
    private static readonly EMPTY_MASKS: DrawablePolyline[] = [];

    loadCanvas(canvas: Canvas, scene: BoardScene, renderer: Renderer) {
        this.canvas = canvas;
        this.scene = scene;
        this.viewport = scene.viewport;
        this.renderer = renderer;
    }

    //after selected map

    get nodes(): readonly ChipNode[] {
        return this.scene ? this.scene.getNodes() : [];
    }

    get activeNode(): ChipNode {
        return this.scene ? this.scene.getActiveNode() : null;
    }

    get chip(): ChipContent {
        const node = this.activeNode;
        return node ? node.chip : null;
    }

    get data(): AnnotationData {
        return this.scene ? this.scene.data : null;
    }

    get polylines(): DrawablePolyline[] {
        return this.scene ? this.scene.polylines : Env.EMPTY_POLYLINES;
    }

    get texts(): DrawableText[] {
        return this.scene ? this.scene.texts : Env.EMPTY_TEXTS;
    }

    get masks(): DrawablePolyline[] {
        return this.scene ? this.scene.getMasksForFocusedNode() : Env.EMPTY_MASKS;
    }

    get allMasks(): DrawablePolyline[] {
        return this.scene ? this.scene.getAllMasks() : Env.EMPTY_MASKS;
    }

    get activeProjection(): Projection2D {
        return this.scene ? this.scene.getActiveProjection() : null;
    }

    get renderOptions(): RenderOptions {
        return this.scene ? this.scene.getRenderOptions() : DEFAULT_RENDER_OPTIONS;
    }

    loadData(
        data: AnnotationData,
        chipContents?: ReadonlyMap<string, ChipContent>,
        preferredChipName?: string,
        forceReload: boolean = false,
    ) {
        if (this.scene) this.scene.loadActiveData(data, chipContents, preferredChipName, forceReload);
    }

    addPolyline(polyline: DrawablePolyline, index?: number): void {
        if (this.scene) this.scene.addPolyline(polyline, index);
    }

    removePolyline(polyline: DrawablePolyline): boolean {
        return this.scene ? this.scene.removePolyline(polyline) : false;
    }

    addText(text: DrawableText, index?: number): void {
        if (this.scene) this.scene.addText(text, index);
    }

    removeText(text: DrawableText): boolean {
        return this.scene ? this.scene.removeText(text) : false;
    }

    addMask(mask: DrawablePolyline, index?: number, ownerNode?: ChipNode): void {
        if (this.scene) this.scene.addMask(mask, index, ownerNode);
    }

    removeMask(mask: DrawablePolyline): boolean {
        return this.scene ? this.scene.removeMask(mask) : false;
    }

    tryAlignPoint(point: Point, fromPolyline: DrawablePolyline, radius: number): Point | undefined {
        return this.scene ? this.scene.tryAlignPoint(point, fromPolyline, radius) : undefined;
    }

}
