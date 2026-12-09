import { ChipContent } from "../data/Chip";
import type { DrawablePolyline } from "../editable/DrawablePolyline";
import { AABB } from "../util/AABB";
import { ChipScale, computeChipScale } from "./ChipScale";
import { ChipTransform } from "./ChipTransform";
import { computeEffectiveMaskBounds, MaskPolygon, pointInPolygon, prepareMaskPolygons } from "./MaskGeometry";
import { AffineProjection2D, snapNearPowerOfTwo } from "./Projection2D";
import { BoardViewport, ViewportBoundsItem } from "./BoardViewport";
import { ChipTileMap } from "../tile/ChipTileMap";

let nextChipNodeId = 1;

export class ChipNode implements ViewportBoundsItem {
    public readonly id: string;
    public readonly chip: ChipContent;
    public readonly chipScale: ChipScale;
    public readonly transform: ChipTransform;
    public fixed: boolean = false;
    public listed: boolean = true;
    public masks: DrawablePolyline[] = [];
    public readonly projection: AffineProjection2D = new AffineProjection2D();
    public readonly tileProjection: AffineProjection2D = new AffineProjection2D();
    private readonly pixelToMmTransform: ChipTransform;

    private tileMap: ChipTileMap = null;

    public constructor(chip: ChipContent, transform: ChipTransform = new ChipTransform(), id?: string) {
        this.id = id || `${chip.name}#${nextChipNodeId++}`;
        this.chip = chip;
        this.chipScale = computeChipScale(chip);
        this.transform = transform;
        this.pixelToMmTransform = new ChipTransform(0, 0, this.chipScale.mmPerPixel, 0);
    }

    public getTileMap(): ChipTileMap {
        return this.tileMap;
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

    public syncProjection(viewport: BoardViewport): void {
        const viewportWidth = viewport.getViewportWidth();
        const viewportHeight = viewport.getViewportHeight();
        this.projection.composeFrom(
            viewport.worldProjection,
            this.transform,
            viewportWidth,
            viewportHeight,
        );
        this.tileProjection.composeFrom(
            this.projection,
            this.pixelToMmTransform,
            viewportWidth,
            viewportHeight,
        );
        this.tileProjection.scale = snapNearPowerOfTwo(this.tileProjection.scale);
    }

    public getLocalAABB(): AABB {
        return new AABB(0, 0, this.chipScale.widthMm, this.chipScale.heightMm);
    }

    public getWorldAABB(): AABB {
        return this.transform.localAABBToWorld(this.getLocalAABB());
    }

    public getEffectiveWorldAABB(): AABB | null {
        const prepared = prepareMaskPolygons(this.getEnabledMaskPolygons());
        if (prepared.length === 0) return this.getWorldAABB();
        const localBounds = computeEffectiveMaskBounds(this.getLocalAABB(), prepared);
        return localBounds ? this.transform.localAABBToWorld(localBounds) : null;
    }

    public getEnabledMaskPolygons(): MaskPolygon[] {
        const result: MaskPolygon[] = [];
        for (const mask of this.masks) {
            if (!mask.maskEnabled || mask.editor.pointCount() < 3) continue;
            result.push({
                points: mask.getPoints().map(pt => ({ x: pt.x, y: pt.y })),
            });
        }
        return result;
    }

    public hasHiddenMaskClip(): boolean {
        const prepared = prepareMaskPolygons(this.getEnabledMaskPolygons());
        if (prepared.length === 0) return false;
        return computeEffectiveMaskBounds(this.getLocalAABB(), prepared) === null;
    }

    public hitTestWorld(wx: number, wy: number, respectEnabledMasks: boolean = false): boolean {
        const local = this.transform.worldToLocal(wx, wy);
        const insideChip = local.x >= 0 && local.x <= this.chipScale.widthMm
            && local.y >= 0 && local.y <= this.chipScale.heightMm;
        if (!insideChip) return false;
        if (!respectEnabledMasks) return true;
        const prepared = prepareMaskPolygons(this.getEnabledMaskPolygons());
        if (prepared.length === 0) return true;
        for (const poly of prepared) {
            if (pointInPolygon(local.x, local.y, poly.points)) {
                return true;
            }
        }
        return false;
    }

    public getScaleMinForViewport(): number {
        return (1.0 / Math.pow(2, this.chip.maxLevel)) / (this.transform.scale * this.chipScale.mmPerPixel);
    }

    public getScaleMaxForViewport(): number {
        return (1.0 / Math.pow(2, -2)) / (this.transform.scale * this.chipScale.mmPerPixel);
    }
}
