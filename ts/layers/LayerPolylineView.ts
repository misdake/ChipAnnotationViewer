import {Layer} from "./Layer";
import {Canvas} from "../Canvas";
import {Renderer} from "../Renderer";
import {DrawablePolyline, Point} from "../editable/DrawablePolyline";
import {AnnotationData} from "../data/Annotation";
import {LayerName} from "./Layers";
import {Env} from "../Env";
import {ChipNode} from "../scene/ChipNode";

export class LayerPolylineView extends Layer {

    public constructor(canvas: Canvas) {
        super(LayerName.POLYLINE_VIEW, canvas);
    }

    loadChip(env: Env): void {
    }

    loadData(env: Env): void {
    }

    public addPolyline(polyline: DrawablePolyline) {
        this.canvas.env.addPolyline(polyline);
        this.canvas.requestRender();
    }
    public deletePolyline(polyline: DrawablePolyline): boolean {
        return this.canvas.env.removePolyline(polyline);
    }
    public containPolyline(polyline: DrawablePolyline): boolean {
        return this.canvas.env.polylines.indexOf(polyline) >= 0;
    }

    public tryAlignPoint(point: Point, fromPolyline: DrawablePolyline, radius: number): Point | undefined {
        let r = radius;
        let p = undefined;
        for (let polyline of this.canvas.env.polylines) {
            if (polyline !== fromPolyline) {
                polyline.editor.forEachPoint((x, y) => {
                    let d = Math.hypot(x - point.x, y - point.y);
                    if (d < r) {
                        p = new Point(x, y);
                        r = d;
                    }
                });
            }
        }
        return p;
    }

    public saveData(data: AnnotationData): void {
        data.polylines = [];
        for (const polyline of this.canvas.env.polylines) {
            data.polylines.push(polyline.pack());
        }
    }

    public renderNode(renderer: Renderer, node: ChipNode): void {
        for (const polyline of node.polylines) {
            polyline.render(this.canvas, renderer, node.projection);
        }
    }

    public unload(): void {
    }

}
