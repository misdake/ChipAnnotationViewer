import { Layer } from './Layer';
import { Canvas } from '../Canvas';
import { ChipContent } from '../data/Chip';
import { ChipNode } from '../scene/ChipNode';
import { Renderer } from '../Renderer';
import { DrawableImage, getCachedTile, pinTile, unpinTiles } from '../drawable/DrawableImage';
import { LayerName } from './Layers';
import { Env } from '../Env';
import { ScreenRect } from '../util/ScreenRect';

interface ChipTileState {
    chip: ChipContent;
    maxLevel: number;
    baseFolder: string;
    pinnedSrcs: string[];
    currentZoom: number;
    xCount: number;
    yCount: number;
    imageMatrix: DrawableImage[][];
    xVertices: number[];
    yVertices: number[];
}

export class LayerImage extends Layer {

    private readonly tileStates: Map<ChipNode, ChipTileState> = new Map();

    public constructor(canvas: Canvas) {
        super(LayerName.IMAGE, canvas);
    }

    public loadChip(env: Env): void {
        for (const node of env.nodes) {
            this.ensureNodeState(node);
        }
    }

    public loadData(env: Env): void {
    }

    private ensureNodeState(node: ChipNode): ChipTileState {
        const existing = this.tileStates.get(node);
        if (existing) return existing;

        const chip = node.chip;
        const stripTrailingSlash = (input: string) => input ? input.replace(/\/+$/, '') : '';
        const baseFolder = stripTrailingSlash(chip.baseUrl);
        const maxLevel = chip.maxLevel;
        const pinnedSrcs: string[] = [];

        const topLevel = chip.levels[maxLevel];
        for (let i = 0; i < topLevel.xMax; i++) {
            for (let j = 0; j < topLevel.yMax; j++) {
                const src = `${baseFolder}/${maxLevel}/${i}_${j}.jpg`;
                pinnedSrcs.push(src);
                pinTile(src, chip.tileSize, () => this.canvas.requestRender());
            }
        }

        const state: ChipTileState = {
            chip,
            maxLevel,
            baseFolder,
            pinnedSrcs,
            currentZoom: -1,
            xCount: 0,
            yCount: 0,
            imageMatrix: null,
            xVertices: [],
            yVertices: [],
        };
        this.tileStates.set(node, state);
        return state;
    }

    private prepare(state: ChipTileState, node: ChipNode): void {
        const zoom = node.getTileLevel();
        if (state.currentZoom === zoom) return;
        state.currentZoom = zoom;

        if (state.imageMatrix) {
            for (const line of state.imageMatrix) {
                for (const image of line) {
                    image.unloadIfNotCached();
                }
            }
        }

        const levelData = state.chip.levels[zoom];
        state.xCount = levelData.xMax;
        state.yCount = levelData.yMax;
        state.xVertices.length = state.xCount + 1;
        state.yVertices.length = state.yCount + 1;
        state.imageMatrix = [];
        for (let i = 0; i < state.xCount; i++) {
            state.imageMatrix[i] = [];
            for (let j = 0; j < state.yCount; j++) {
                state.imageMatrix[i][j] = new DrawableImage(
                    `${state.baseFolder}/${zoom}/${i}_${j}.jpg`,
                    _ => this.canvas.requestRender(),
                    state.chip.tileSize,
                );
            }
        }
    }

    private updateScreenVertices(node: ChipNode, vertices: number[], count: number, targetSize: number, horizontal: boolean): void {
        for (let i = 0; i <= count; i++) {
            const point = horizontal
                ? node.projection.toScreen(i * targetSize, 0)
                : node.projection.toScreen(0, i * targetSize);
            vertices[i] = horizontal ? Math.round(point.x) : Math.round(point.y);
        }
    }

    private isVisible(rect: ScreenRect, range: number): boolean {
        if (rect.left - range > this.canvas.getWidth() || rect.top - range > this.canvas.getHeight()) return false;
        if (rect.left + rect.width + range < 0 || rect.top + rect.height + range < 0) return false;
        return true;
    }

    public renderNode(renderer: Renderer, node: ChipNode): void {
        const state = this.ensureNodeState(node);
        this.prepare(state, node);
        if (!state.imageMatrix) return;

        const targetSize = state.chip.tileSize * Math.pow(2, state.currentZoom);
        this.updateScreenVertices(node, state.xVertices, state.xCount, targetSize, true);
        this.updateScreenVertices(node, state.yVertices, state.yCount, targetSize, false);

        for (let i = 0; i < state.xCount; i++) {
            for (let j = 0; j < state.yCount; j++) {
                const destRect = new ScreenRect(
                    state.xVertices[i],
                    state.yVertices[j],
                    state.xVertices[i + 1] - state.xVertices[i],
                    state.yVertices[j + 1] - state.yVertices[j],
                );
                if (!this.isVisible(destRect, Renderer.cssPx(100))) continue;

                const tile = state.imageMatrix[i][j];
                tile.render(renderer, destRect);
                if (!tile.isLoaded() && this.isVisible(destRect, 0)) {
                    this.renderFallbackTile(state, renderer, i, j, destRect);
                }
            }
        }
    }

    private renderFallbackTile(state: ChipTileState, renderer: Renderer, tileX: number, tileY: number, destRect: ScreenRect): void {
        const zoom = state.currentZoom;

        for (let k = 1; zoom + k <= state.maxLevel; k++) {
            const fallbackZoom = zoom + k;
            const scale = Math.pow(2, k);
            const parentX = Math.floor(tileX / scale);
            const parentY = Math.floor(tileY / scale);

            const src = `${state.baseFolder}/${fallbackZoom}/${parentX}_${parentY}.jpg`;
            const cached = getCachedTile(src);
            if (cached && cached.loaded) {
                const srcTileX = tileX - parentX * scale;
                const srcTileY = tileY - parentY * scale;
                const srcPixelSize = state.chip.tileSize / scale;

                const sx = srcTileX * srcPixelSize;
                const sy = srcTileY * srcPixelSize;
                const sw = srcPixelSize;
                const sh = srcPixelSize;

                renderer.drawCroppedImage(cached.img, sx, sy, sw, sh, destRect.left, destRect.top, destRect.width, destRect.height);
                return;
            }
        }
    }

    public unloadNode(node: ChipNode): void {
        const state = this.tileStates.get(node);
        if (!state) return;
        if (state.imageMatrix) {
            for (const line of state.imageMatrix) {
                for (const image of line) {
                    image.unloadIfNotCached();
                }
            }
        }
        unpinTiles(state.pinnedSrcs);
        this.tileStates.delete(node);
    }

    public unload(): void {
        for (const node of Array.from(this.tileStates.keys())) {
            this.unloadNode(node);
        }
    }

}
