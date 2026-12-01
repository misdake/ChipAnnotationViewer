import { Renderer } from '../Renderer';
import { LRU } from '../util/LRU';
import { ScreenRect } from '../util/ScreenRect';
import { detectTileCacheBudget } from '../util/TileCacheBudget';

export class ImageCacheItem {
    private _img: HTMLImageElement = undefined;
    private _loaded: boolean = false;
    private _cancelled: boolean = false;
    private _src: string = '';
    private _tileSize: number = 512;
    private _onloaded: () => void = undefined;

    public static onloaded: () => void;

    static load(src: string, tileSize: number = 512, onloaded?: () => void): ImageCacheItem {
        let r = new ImageCacheItem();
        r._src = src;
        r._tileSize = tileSize;
        r._onloaded = onloaded;
        r._img = new Image();
        r._img.decoding = 'async';
        r._loaded = false;

        const markReady = () => {
            if (r._cancelled) return;
            r._loaded = true;
            const w = r._img.naturalWidth || r._tileSize;
            const h = r._img.naturalHeight || r._tileSize;
            imageCache.updateWeight(r._src, w * h * 4);
            if (r._onloaded) {
                r._onloaded();
            } else if (ImageCacheItem.onloaded) {
                ImageCacheItem.onloaded();
            }
        };

        r._img.onload = () => {
            if (r._cancelled) return;
            if (typeof r._img.decode === 'function') {
                r._img.decode().then(markReady, markReady);
            } else {
                markReady();
            }
        };
        r._img.src = src;
        return r;
    }

    get img(): HTMLImageElement {
        return this._img;
    }

    get loaded(): boolean {
        return this._loaded;
    }

    unloadIfNotLoaded() {
        if (!this._loaded && !pinnedTileCache.has(this._src)) {
            this._cancelled = true;
            imageCache.remove(this._src);
            this._img.src = '';
        }
    }
}

export const tileCacheBudget = detectTileCacheBudget();
export const imageCache = new LRU<string, ImageCacheItem>(tileCacheBudget.maxEntries, tileCacheBudget.maxBytes);
const pinnedTileCache = new Map<string, ImageCacheItem>();

export function clearPinnedTiles(): void {
    for (const item of pinnedTileCache.values()) {
        if (!item.loaded) {
            item.img.src = '';
        }
    }
    pinnedTileCache.clear();
}

export function unpinTiles(srcs: Iterable<string>): void {
    for (const src of srcs) {
        const item = pinnedTileCache.get(src);
        if (!item) continue;
        if (!item.loaded) {
            item.img.src = '';
        }
        pinnedTileCache.delete(src);
    }
}

export function pinTile(src: string, tileSize: number = 512, onloaded?: () => void): ImageCacheItem {
    const existingPinned = pinnedTileCache.get(src);
    if (existingPinned) return existingPinned;
    const existingCached = imageCache.get(src);
    if (existingCached) {
        imageCache.remove(src);
        pinnedTileCache.set(src, existingCached);
        return existingCached;
    }
    const item = ImageCacheItem.load(src, tileSize, onloaded);
    pinnedTileCache.set(src, item);
    return item;
}

export function getCachedTile(src: string): ImageCacheItem | undefined {
    return pinnedTileCache.get(src) || imageCache.get(src);
}

export class DrawableImage {

    private img: ImageCacheItem;
    private readonly src: string;
    private readonly tileSize: number;
    private readonly estimatedBytes: number;
    private readonly onloaded: () => void;

    public constructor(src: string, onload: (image: DrawableImage) => void, tileSize: number = 512) {
        this.src = src;
        this.tileSize = Math.max(1, tileSize || 512);
        this.estimatedBytes = this.tileSize * this.tileSize * 4;
        this.onloaded = () => onload(this);
        ImageCacheItem.onloaded = this.onloaded;
    }

    private loadIfNotLoaded() {
        const pinned = pinnedTileCache.get(this.src);
        if (pinned) {
            this.img = pinned;
            return;
        }
        this.img = imageCache.getOrInsert(
            this.src,
            key => ImageCacheItem.load(key, this.tileSize, this.onloaded),
            this.estimatedBytes,
        );
    }

    public isLoaded(): boolean {
        return this.img !== undefined && this.img.loaded;
    }

    public render(renderer: Renderer, rect: ScreenRect): void {
        this.loadIfNotLoaded();
        if (this.img && this.img.loaded) {
            renderer.drawImage(this.img.img, rect);
        }
    }

    public unloadIfNotCached() {
        if (this.img) {
            this.img.unloadIfNotLoaded();
        }
    }

}
