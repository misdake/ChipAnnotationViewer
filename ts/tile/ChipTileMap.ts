import { ChipContent } from '../data/Chip';
import { Renderer } from '../Renderer';
import { ChipScale } from '../scene/ChipScale';
import { QuarterTurn } from '../scene/ChipTransform';
import { computeVisibleTileRange, PreparedMaskPolygon, rectIntersectsAnyPolygon } from '../scene/MaskGeometry';
import { computeTileLevel, Projection2D } from '../scene/Projection2D';
import { AABB } from '../util/AABB';
import { ScreenRect } from '../util/ScreenRect';
import { getDefaultTileCache, TileCache } from './TileCache';
import { computeChipScreenRect, computeTileScreenRect, computeTileVertices, isTileRectVisible } from './TileGeometry';

export interface TileRenderOptions {
    readonly chipScale?: ChipScale;
    readonly coveragePolygons?: readonly PreparedMaskPolygon[];
    readonly effectiveLocalBounds?: AABB | null;
    readonly manageLoading?: boolean;
}

function stripTrailingSlash(input: string): string {
    return input ? input.replace(/\/+$/, '') : '';
}

/**
 * Manages tile pyramid LOD selection, pinning, fallback lookup, and rendering for one chip.
 */
export class ChipTileMap {
    private readonly chip: ChipContent;
    private readonly baseFolder: string;
    private readonly maxLevel: number;
    private readonly onTileLoaded: () => void;
    private readonly cache: TileCache<HTMLImageElement>;

    private readonly pinnedSrcs: string[] = [];
    private readonly activeLoadingSrcs: Set<string> = new Set();
    private readonly nextLoadingSrcs: Set<string> = new Set();
    private readonly xVertices: number[] = [];
    private readonly yVertices: number[] = [];

    private currentZoom: number = -1;
    private xCount: number = 0;
    private yCount: number = 0;
    private disposed: boolean = false;

    public constructor(
        chip: ChipContent,
        onTileLoaded: () => void,
        cache: TileCache<HTMLImageElement> = getDefaultTileCache(),
    ) {
        this.chip = chip;
        this.baseFolder = stripTrailingSlash(chip.baseUrl);
        this.maxLevel = chip.maxLevel;
        this.onTileLoaded = onTileLoaded;
        this.cache = cache;

        const topLevel = chip.levels[this.maxLevel];
        if (topLevel) {
            for (let i = 0; i < topLevel.xMax; i++) {
                for (let j = 0; j < topLevel.yMax; j++) {
                    const src = `${this.baseFolder}/${this.maxLevel}/${i}_${j}.jpg`;
                    this.pinnedSrcs.push(src);
                    this.cache.pin(src, chip.tileSize, this.onTileLoaded);
                }
            }
        }
    }

    private releaseActiveLoading(): void {
        this.nextLoadingSrcs.clear();
        if (this.activeLoadingSrcs.size === 0) return;
        for (const src of this.activeLoadingSrcs) {
            this.cache.releaseLoading(src, this.onTileLoaded);
        }
        this.activeLoadingSrcs.clear();
    }

    public cancelPendingLoads(): void {
        this.releaseActiveLoading();
    }

    private prepareLevel(zoom: number, manageLoading: boolean): void {
        if (this.currentZoom === zoom) return;
        if (manageLoading) {
            this.releaseActiveLoading();
        }
        this.currentZoom = zoom;
        const levelData = this.chip.levels[zoom];
        this.xCount = levelData ? levelData.xMax : 0;
        this.yCount = levelData ? levelData.yMax : 0;
    }

    public render(renderer: Renderer, projection: Projection2D, options?: TileRenderOptions): void {
        if (this.disposed) return;

        const manageLoading = !options || options.manageLoading !== false;
        const clipRect = computeChipScreenRect(projection, this.chip.width, this.chip.height);
        if (clipRect.width <= 0 || clipRect.height <= 0) {
            if (manageLoading) this.releaseActiveLoading();
            return;
        }

        const zoom = computeTileLevel(projection.getZoom(), this.maxLevel);
        this.prepareLevel(zoom, manageLoading);
        if (this.xCount <= 0 || this.yCount <= 0) return;

        const rotation = projection.getRotation();
        const flipX = projection.getFlipX();
        const targetSize = this.chip.tileSize * Math.pow(2, this.currentZoom);

        const hasCoverage = !!(options && options.coveragePolygons && options.coveragePolygons.length > 0 && options.chipScale);
        let iMin = 0;
        let iMax = this.xCount - 1;
        let jMin = 0;
        let jMax = this.yCount - 1;
        let tileMmSize = 0;
        if (hasCoverage) {
            tileMmSize = targetSize * options.chipScale.mmPerPixel;
            const range = computeVisibleTileRange(options.effectiveLocalBounds, tileMmSize, this.xCount, this.yCount);
            if (!range) {
                if (manageLoading) this.releaseActiveLoading();
                return;
            }
            iMin = range.iMin;
            iMax = range.iMax;
            jMin = range.jMin;
            jMax = range.jMax;
        }

        computeTileVertices(projection, this.xCount, targetSize, true, this.xVertices);
        computeTileVertices(projection, this.yCount, targetSize, false, this.yVertices);

        const screenWidth = renderer.getWidth();
        const screenHeight = renderer.getHeight();
        const preloadMargin = Renderer.cssPx(100);
        if (manageLoading) {
            this.nextLoadingSrcs.clear();
        }

        renderer.withClipRect(clipRect, () => {
            for (let i = iMin; i <= iMax; i++) {
                for (let j = jMin; j <= jMax; j++) {
                    if (hasCoverage) {
                        const tileRect = new AABB(
                            i * tileMmSize,
                            j * tileMmSize,
                            Math.min(options.chipScale.widthMm, (i + 1) * tileMmSize),
                            Math.min(options.chipScale.heightMm, (j + 1) * tileMmSize),
                        );
                        if (!rectIntersectsAnyPolygon(tileRect, options.coveragePolygons)) continue;
                    }

                    const destRect = computeTileScreenRect(this.xVertices, this.yVertices, i, j, rotation);
                    if (!isTileRectVisible(destRect, screenWidth, screenHeight, preloadMargin)) continue;

                    const src = `${this.baseFolder}/${this.currentZoom}/${i}_${j}.jpg`;
                    if (manageLoading) {
                        const entry = this.cache.getOrLoad(src, this.chip.tileSize, this.onTileLoaded);
                        if (entry.loaded) {
                            renderer.drawImage(entry.img, destRect, rotation, flipX);
                        } else {
                            this.nextLoadingSrcs.add(src);
                            if (isTileRectVisible(destRect, screenWidth, screenHeight, 0)) {
                                this.renderFallbackTile(renderer, i, j, destRect, rotation, flipX);
                            }
                        }
                    } else {
                        const cached = this.cache.getCached(src);
                        if (cached && cached.loaded) {
                            renderer.drawImage(cached.img, destRect, rotation, flipX);
                        } else if (isTileRectVisible(destRect, screenWidth, screenHeight, 0)) {
                            this.renderFallbackTile(renderer, i, j, destRect, rotation, flipX);
                        }
                    }
                }
            }
        });

        if (manageLoading) {
            for (const src of this.activeLoadingSrcs) {
                if (!this.nextLoadingSrcs.has(src)) {
                    this.cache.releaseLoading(src, this.onTileLoaded);
                }
            }
            this.activeLoadingSrcs.clear();
            for (const src of this.nextLoadingSrcs) {
                this.activeLoadingSrcs.add(src);
            }
            this.nextLoadingSrcs.clear();
        }
    }

    private renderFallbackTile(
        renderer: Renderer,
        tileX: number,
        tileY: number,
        destRect: ScreenRect,
        rotation: QuarterTurn,
        flipX: boolean,
    ): void {
        const zoom = this.currentZoom;
        for (let k = 1; zoom + k <= this.maxLevel; k++) {
            const fallbackZoom = zoom + k;
            const scale = Math.pow(2, k);
            const parentX = Math.floor(tileX / scale);
            const parentY = Math.floor(tileY / scale);

            const src = `${this.baseFolder}/${fallbackZoom}/${parentX}_${parentY}.jpg`;
            const cached = this.cache.getCached(src);
            if (cached && cached.loaded) {
                const srcTileX = tileX - parentX * scale;
                const srcTileY = tileY - parentY * scale;
                const srcPixelSize = this.chip.tileSize / scale;

                const sx = srcTileX * srcPixelSize;
                const sy = srcTileY * srcPixelSize;
                const sw = srcPixelSize;
                const sh = srcPixelSize;

                renderer.drawCroppedImage(cached.img, sx, sy, sw, sh, destRect.left, destRect.top, destRect.width, destRect.height, rotation, flipX);
                return;
            }
        }
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.releaseActiveLoading();
        this.cache.unpin(this.pinnedSrcs);
        this.pinnedSrcs.length = 0;
    }
}
