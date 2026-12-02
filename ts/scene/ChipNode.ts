import { ChipContent } from "../data/Chip";
import { AnnotationData } from "../data/Annotation";
import { DrawablePolyline, Point } from "../editable/DrawablePolyline";
import { DrawableText } from "../editable/DrawableText";
import { Drawable } from "../drawable/Drawable";
import { DEFAULT_RENDER_OPTIONS, Renderer, RenderOptions } from "../Renderer";
import { AABB } from "../util/AABB";
import { ChipTransform } from "./ChipTransform";
import { AffineProjection2D, computeTileLevel } from "./Projection2D";
import { BoardViewport, ViewportBoundsItem } from "./BoardViewport";
import { ChipTileMap } from "../tile/ChipTileMap";

let nextChipNodeId = 1;

export class ChipNode implements ViewportBoundsItem {
    public readonly id: string;
    public readonly chip: ChipContent;
    public readonly transform: ChipTransform;
    public readonly projection: AffineProjection2D = new AffineProjection2D();

    public data: AnnotationData = null;
    public polylines: DrawablePolyline[] = [];
    public texts: DrawableText[] = [];
    private tileMap: ChipTileMap = null;

    public constructor(chip: ChipContent, transform: ChipTransform = new ChipTransform(), id?: string) {
        this.id = id || `${chip.name}#${nextChipNodeId++}`;
        this.chip = chip;
        this.transform = transform;
    }

    public ensureTileMap(onTileLoaded: () => void): ChipTileMap {
        if (!this.tileMap) {
            this.tileMap = new ChipTileMap(this.chip, onTileLoaded);
        }
        return this.tileMap;
    }

    public dispose(): void {
        if (this.tileMap) {
            this.tileMap.dispose();
            this.tileMap = null;
        }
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

    public saveData(): AnnotationData {
        const data = AnnotationData.dummy();
        for (const polyline of this.polylines) {
            data.polylines.push(polyline.pack());
        }
        for (const text of this.texts) {
            data.texts.push(text.pack());
        }
        return data;
    }

    public tryAlignPoint(point: Point, fromPolyline: DrawablePolyline, radius: number): Point | undefined {
        let bestDistance = radius;
        let aligned: Point | undefined;
        for (const polyline of this.polylines) {
            if (polyline === fromPolyline) continue;
            polyline.editor.forEachPoint((x, y) => {
                const distance = Math.hypot(x - point.x, y - point.y);
                if (distance < bestDistance) {
                    aligned = new Point(x, y);
                    bestDistance = distance;
                }
            });
        }
        return aligned;
    }

    public render(renderer: Renderer, options: RenderOptions, onTileLoaded: () => void): void {
        this.ensureTileMap(onTileLoaded).render(renderer, this.projection);
        for (const polyline of this.polylines) {
            polyline.render(renderer, this.projection, options);
        }
        for (const text of this.texts) {
            text.render(renderer, this.projection, options);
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
        return new AABB(
            Math.min(topLeft.x, bottomRight.x),
            Math.min(topLeft.y, bottomRight.y),
            Math.max(topLeft.x, bottomRight.x),
            Math.max(topLeft.y, bottomRight.y),
        );
    }

    public getDrawablesLocalAABB(drawables: Drawable[], renderer: Renderer, options: RenderOptions = DEFAULT_RENDER_OPTIONS): AABB {
        const included = new Set(drawables || []);
        const bounds: AABB[] = [];
        for (const polyline of this.polylines) {
            if (included.has(polyline)) bounds.push(polyline.aabb());
        }
        for (const text of this.texts) {
            if (included.has(text)) bounds.push(text.validateCanvasAABB(this.projection, renderer, options));
        }
        return bounds.length ? AABB.combineAll(bounds) : null;
    }
}
