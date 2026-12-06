import { ChipContent } from '../data/Chip';
import { Renderer } from '../Renderer';
import { QuarterTurn } from '../scene/ChipTransform';
import { computeTileLevel, Projection2D } from '../scene/Projection2D';
import { ScreenRect } from '../util/ScreenRect';
import { getDefaultTileCache, TileCache } from './TileCache';
import { computeChipScreenRect, computeTileScreenRect, computeTileVertices, isTileRectVisible } from './TileGeometry';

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

    private prepareLevel(zoom: number): void {
        if (this.currentZoom === zoom) return;
        this.releaseActiveLoading();
        this.currentZoom = zoom;
        const levelData = this.chip.levels[zoom];
        this.xCount = levelData ? levelData.xMax : 0;
        this.yCount = levelData ? levelData.yMax : 0;
    }

    public render(renderer: Renderer, projection: Projection2D): void {
        if (this.disposed) return;

        const clipRect = computeChipScreenRect(projection, this.chip.width, this.chip.height);
        if (clipRect.width <= 0 || clipRect.height <= 0) {
            this.releaseActiveLoading();
            return;
        }

        const zoom = computeTileLevel(projection.getZoom(), this.maxLevel);
        this.prepareLevel(zoom);
        if (this.xCount <= 0 || this.yCount <= 0) return;

        const rotation = projection.getRotation();
        const flipX = projection.getFlipX();
        const targetSize = this.chip.tileSize * Math.pow(2, this.currentZoom);
        computeTileVertices(projection, this.xCount, targetSize, true, this.xVertices);
        computeTileVertices(projection, this.yCount, targetSize, false, this.yVertices);

        const screenWidth = renderer.getWidth();
        const screenHeight = renderer.getHeight();
        const preloadMargin = Renderer.cssPx(100);
        this.nextLoadingSrcs.clear();

        renderer.withClipRect(clipRect, () => {
            for (let i = 0; i < this.xCount; i++) {
                for (let j = 0; j < this.yCount; j++) {
                    const destRect = computeTileScreenRect(this.xVertices, this.yVertices, i, j, rotation);
                    if (!isTileRectVisible(destRect, screenWidth, screenHeight, preloadMargin)) continue;

                    const src = `${this.baseFolder}/${this.currentZoom}/${i}_${j}.jpg`;
                    const entry = this.cache.getOrLoad(src, this.chip.tileSize, this.onTileLoaded);
                    if (entry.loaded) {
                        renderer.drawImage(entry.img, destRect, rotation, flipX);
                    } else {
                        this.nextLoadingSrcs.add(src);
                        if (isTileRectVisible(destRect, screenWidth, screenHeight, 0)) {
                            this.renderFallbackTile(renderer, i, j, destRect, rotation, flipX);
                        }
                    }
                }
            }
        });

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
