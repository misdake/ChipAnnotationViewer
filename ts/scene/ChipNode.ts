import { ChipContent } from "../data/Chip";
import { AnnotationData } from "../data/Annotation";
import { DrawablePolyline } from "../editable/DrawablePolyline";
import { DrawableText } from "../editable/DrawableText";
import { Drawable } from "../drawable/Drawable";
import { Renderer } from "../Renderer";
import { AABB } from "../util/AABB";
import { ChipTransform } from "./ChipTransform";
import { AffineProjection2D, computeTileLevel } from "./Projection2D";
import { BoardViewport, ViewportBoundsItem } from "./BoardViewport";

let nextChipNodeId = 1;

export class ChipNode implements ViewportBoundsItem {
    public readonly id: string;
    public readonly chip: ChipContent;
    public readonly transform: ChipTransform;
    public readonly projection: AffineProjection2D = new AffineProjection2D();

    public data: AnnotationData = null;
    public polylines: DrawablePolyline[] = [];
    public texts: DrawableText[] = [];

    public constructor(chip: ChipContent, transform: ChipTransform = new ChipTransform(), id?: string) {
        this.id = id || `${chip.name}#${nextChipNodeId++}`;
        this.chip = chip;
        this.transform = transform;
    }

    public loadData(data: AnnotationData): void {
        this.data = data;
        this.polylines = [];
        this.texts = [];

        if (data && data.polylines) {
            for (const pack of data.polylines) {
                this.polylines.push(new DrawablePolyline(pack));
            }
        }
        if (data && data.texts) {
            for (const pack of data.texts) {
                this.texts.push(new DrawableText(pack));
            }
        }
    }

    public addPolyline(polyline: DrawablePolyline, index: number = this.polylines.length): void {
        const bounded = Math.max(0, Math.min(index, this.polylines.length));
        this.polylines.splice(bounded, 0, polyline);
    }

    public removePolyline(polyline: DrawablePolyline): boolean {
        const index = this.polylines.indexOf(polyline);
        if (index < 0) return false;
        this.polylines.splice(index, 1);
        return true;
    }

    public addText(text: DrawableText, index: number = this.texts.length): void {
        const bounded = Math.max(0, Math.min(index, this.texts.length));
        this.texts.splice(bounded, 0, text);
    }

    public removeText(text: DrawableText): boolean {
        const index = this.texts.indexOf(text);
        if (index < 0) return false;
        this.texts.splice(index, 1);
        return true;
    }

    public syncProjection(viewport: BoardViewport): void {
        this.projection.composeFrom(
            viewport.worldProjection,
            this.transform,
            viewport.getViewportWidth(),
            viewport.getViewportHeight(),
        );
    }

    public getLocalAABB(): AABB {
        return new AABB(0, 0, this.chip.width, this.chip.height);
    }

    public getWorldAABB(): AABB {
        return this.transform.localAABBToWorld(this.getLocalAABB());
    }

    public hitTestWorld(wx: number, wy: number): boolean {
        const local = this.transform.worldToLocal(wx, wy);
        return local.x >= 0 && local.x <= this.chip.width && local.y >= 0 && local.y <= this.chip.height;
    }

    public getTileLevel(): number {
        return computeTileLevel(this.projection.getZoom(), this.chip.maxLevel);
    }

    public getScaleMinForViewport(): number {
        return (1.0 / Math.pow(2, this.chip.maxLevel)) / this.transform.scale;
    }

    public getScaleMaxForViewport(): number {
        return (1.0 / Math.pow(2, -2)) / this.transform.scale;
    }

    public getVisibleLocalAABB(viewport: BoardViewport): AABB {
        viewport.sync();
        this.syncProjection(viewport);
        const topLeft = this.projection.toLocal(0, 0);
        const bottomRight = this.projection.toLocal(viewport.getViewportWidth(), viewport.getViewportHeight());
        return new AABB(topLeft.x, topLeft.y, bottomRight.x, bottomRight.y);
    }

    public getDrawablesLocalAABB(drawables: Drawable[], renderer: Renderer): AABB {
        const included = new Set(drawables || []);
        const bounds: AABB[] = [];
        for (const polyline of this.polylines) {
            if (included.has(polyline)) bounds.push(polyline.aabb());
        }
        for (const text of this.texts) {
            if (included.has(text)) bounds.push(text.validateCanvasAABB(this.projection, renderer));
        }
        return bounds.length ? AABB.combineAll(bounds) : null;
    }
}
