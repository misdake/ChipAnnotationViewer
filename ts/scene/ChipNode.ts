import { ChipContent } from "../data/Chip";
import type { DrawablePolyline } from "../editable/DrawablePolyline";
import { AABB } from "../util/AABB";
import { ChipScale, computeChipScale } from "./ChipScale";
import { ChipTransform } from "./ChipTransform";
import { computeEffectiveMaskBounds, PreparedMaskPolygon, pointInPolygon, prepareMaskPolygons } from "./MaskGeometry";
import { AffineProjection2D, Projection2D, snapNearPowerOfTwo } from "./Projection2D";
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
        this.composeProjections(viewport.worldProjection, viewport.getViewportWidth(), viewport.getViewportHeight(),
            this.projection, this.tileProjection);
    }

    public composeProjections(world: Projection2D, width: number, height: number,
                              chip: AffineProjection2D, tile: AffineProjection2D): void {
        chip.composeFrom(world, this.transform, width, height);
        tile.composeFrom(chip, this.pixelToMmTransform, width, height);
        tile.scale = snapNearPowerOfTwo(tile.scale);
    }

    public getLocalAABB(): AABB {
        return new AABB(0, 0, this.chipScale.widthMm, this.chipScale.heightMm);
    }

    public getWorldAABB(): AABB {
        return this.transform.localAABBToWorld(this.getLocalAABB());
    }

    private maskSources: { mask: DrawablePolyline; version: number }[] = [];
    private maskGeometry: { polygons: PreparedMaskPolygon[]; bounds: AABB | null } | null = null;

    // Clip in chip coordinates once. Moving the chip or camera only changes the projection.
    public getMaskGeometry() {
        const sources = this.maskSources;
        if (!this.maskGeometry || sources.length !== this.masks.length ||
            this.masks.some((mask, i) => mask !== sources[i].mask || mask.geometryVersion !== sources[i].version)) {
            this.maskSources = this.masks.map(mask => ({ mask, version: mask.geometryVersion }));
            const polygons = prepareMaskPolygons(this.masks.map(mask => ({
                points: mask.getPoints(),
            })));
            const chip = this.getLocalAABB();
            this.maskGeometry = { polygons, bounds: polygons.length ? computeEffectiveMaskBounds(chip, polygons) : chip };
        }
        return this.maskGeometry;
    }

    public getEffectiveWorldAABB(): AABB | null {
        const { bounds } = this.getMaskGeometry();
        return bounds ? this.transform.localAABBToWorld(bounds) : null;
    }

    public hasHiddenMaskClip(): boolean {
        return this.getMaskGeometry().bounds === null;
    }

    public hitTestWorld(wx: number, wy: number, respectMasks: boolean = false): boolean {
        const local = this.transform.worldToLocal(wx, wy);
        const insideChip = local.x >= 0 && local.x <= this.chipScale.widthMm
            && local.y >= 0 && local.y <= this.chipScale.heightMm;
        if (!insideChip) return false;
        if (!respectMasks) return true;
        const prepared = this.getMaskGeometry().polygons;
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
