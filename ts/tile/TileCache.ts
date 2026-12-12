import { LRU } from '../util/LRU';
import { detectTileCacheBudget } from '../util/TileCacheBudget';

export interface TileImageLike {
    readonly naturalWidth: number;
    readonly naturalHeight: number;
}

export interface TileHandle<T extends TileImageLike = HTMLImageElement> {
    readonly img: T;
    cancel(): void;
}

export interface TileLoader<T extends TileImageLike = HTMLImageElement> {
    load(src: string, tileSize: number, onReady: (img: T) => void, onError?: () => void): TileHandle<T>;
}

/**
 * Tracks a single image tile fetch, its decoded dimensions, and pending completion listeners.
 */
export class TileEntry<T extends TileImageLike = HTMLImageElement> {
    public readonly src: string;
    public readonly tileSize: number;

    private _img: T;
    private _loaded: boolean = false;
    private _cancelled: boolean = false;
    private _failed: boolean = false;
    private readonly handle: TileHandle<T>;
    private readonly listeners: Set<() => void> = new Set();

    public constructor(
        src: string,
        tileSize: number,
        loader: TileLoader<T>,
        onWeightResolved: (weight: number) => void,
        onFailed?: () => void,
    ) {
        this.src = src;
        this.tileSize = Math.max(1, tileSize || 512);
        this.handle = loader.load(
            src,
            this.tileSize,
            img => {
                if (this._cancelled || this._failed) return;
                this._img = img;
                this._loaded = true;
                onWeightResolved(this.computeWeight());
                const cbs = Array.from(this.listeners);
                this.listeners.clear();
                for (const cb of cbs) cb();
            },
            () => {
                if (this._cancelled || this._loaded) return;
                this._failed = true;
                this.listeners.clear();
                if (onFailed) onFailed();
            },
        );
        this._img = this.handle.img;
    }

    public get img(): T {
        return this._img;
    }

    public get loaded(): boolean {
        return this._loaded;
    }

    public get cancelled(): boolean {
        return this._cancelled;
    }

    public get failed(): boolean {
        return this._failed;
    }

    public get listenerCount(): number {
        return this.listeners.size;
    }

    public computeWeight(): number {
        const w = (this._img && this._img.naturalWidth) || this.tileSize;
        const h = (this._img && this._img.naturalHeight) || this.tileSize;
        return w * h * 4;
    }

    public addListener(cb?: () => void): void {
        if (!cb || this._loaded || this._cancelled || this._failed) return;
        this.listeners.add(cb);
    }

    public removeListener(cb?: () => void): void {
        if (!cb) return;
        this.listeners.delete(cb);
    }

    public cancel(): void {
        if (this._cancelled) return;
        this._cancelled = true;
        this.listeners.clear();
        this.handle.cancel();
    }
}

interface PinnedRecord<T extends TileImageLike> {
    entry: TileEntry<T>;
    refCount: number;
}

/**
 * Coordinates an LRU cache and reference-counted pinned tiles for chip pyramids.
 */
export class TileCache<T extends TileImageLike = HTMLImageElement> {
    private readonly lru: LRU<string, TileEntry<T>>;
    private readonly pinned: Map<string, PinnedRecord<T>> = new Map();
    private readonly loader: TileLoader<T>;
    private readonly evictListeners: Set<(img: T, src: string) => void> = new Set();

    public constructor(maxEntries: number, maxBytes: number, loader: TileLoader<T>) {
        this.lru = new LRU<string, TileEntry<T>>(maxEntries, maxBytes, (src, entry) => {
            if (!entry.loaded) entry.cancel();
            if (entry.img) {
                for (const listener of this.evictListeners) {
                    listener(entry.img, src);
                }
            }
        });
        this.loader = loader;
    }

    public onEvict(listener: (img: T, src: string) => void): () => void {
        this.evictListeners.add(listener);
        return () => this.evictListeners.delete(listener);
    }

    private createEntry(src: string, tileSize: number): TileEntry<T> {
        const entry = new TileEntry<T>(
            src,
            tileSize,
            this.loader,
            weight => {
                if (!this.pinned.has(src)) {
                    this.lru.updateWeight(src, weight);
                }
            },
            () => {
                if (this.lru.peek(src) === entry) {
                    this.lru.remove(src);
                }
            },
        );
        return entry;
    }

    public pin(src: string, tileSize: number = 512, onLoaded?: () => void): TileEntry<T> {
        const existingPinned = this.pinned.get(src);
        if (existingPinned) {
            existingPinned.refCount++;
            if (existingPinned.entry.failed) {
                existingPinned.entry = this.createEntry(src, tileSize);
            }
            existingPinned.entry.addListener(onLoaded);
            return existingPinned.entry;
        }

        const existingLru = this.lru.get(src);
        if (existingLru && !existingLru.cancelled && !existingLru.failed) {
            this.lru.remove(src);
            this.pinned.set(src, { entry: existingLru, refCount: 1 });
            existingLru.addListener(onLoaded);
            return existingLru;
        }

        const entry = this.createEntry(src, tileSize);
        this.pinned.set(src, { entry, refCount: 1 });
        entry.addListener(onLoaded);
        return entry;
    }

    public unpin(srcs: Iterable<string>): void {
        for (const src of srcs) {
            const record = this.pinned.get(src);
            if (!record) continue;
            record.refCount--;
            if (record.refCount > 0) continue;

            this.pinned.delete(src);
            if (!record.entry.loaded) {
                record.entry.cancel();
            } else {
                this.lru.set(src, record.entry, record.entry.computeWeight());
            }
        }
    }

    public getOrLoad(src: string, tileSize: number = 512, onLoaded?: () => void): TileEntry<T> {
        const existingPinned = this.pinned.get(src);
        if (existingPinned) {
            if (existingPinned.entry.failed) {
                existingPinned.entry = this.createEntry(src, tileSize);
            }
            existingPinned.entry.addListener(onLoaded);
            return existingPinned.entry;
        }

        const existingLru = this.lru.get(src);
        if (existingLru && !existingLru.cancelled && !existingLru.failed) {
            existingLru.addListener(onLoaded);
            return existingLru;
        }

        const entry = this.createEntry(src, tileSize);
        const estimatedBytes = entry.tileSize * entry.tileSize * 4;
        this.lru.set(src, entry, estimatedBytes);
        entry.addListener(onLoaded);
        return entry;
    }

    public getCached(src: string): TileEntry<T> | undefined {
        const pinned = this.pinned.get(src);
        if (pinned) return !pinned.entry.cancelled && !pinned.entry.failed ? pinned.entry : undefined;
        const entry = this.lru.get(src);
        return entry && !entry.cancelled && !entry.failed ? entry : undefined;
    }

    public releaseLoading(src: string, listener?: () => void): void {
        const pinned = this.pinned.get(src);
        if (pinned) {
            pinned.entry.removeListener(listener);
            return;
        }
        const entry = this.lru.peek(src);
        if (!entry) return;
        entry.removeListener(listener);
        if (!entry.loaded && entry.listenerCount === 0) {
            entry.cancel();
            this.lru.remove(src);
        }
    }

    public getPinnedRefCount(src: string): number {
        const record = this.pinned.get(src);
        return record ? record.refCount : 0;
    }

    public get lruSize(): number {
        return this.lru.size;
    }
}

export class BrowserTileLoader implements TileLoader<HTMLImageElement> {
    public load(src: string, _tileSize: number, onReady: (img: HTMLImageElement) => void, onError?: () => void): TileHandle<HTMLImageElement> {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        let cancelled = false;

        const finish = () => {
            if (cancelled) return;
            img.onload = img.onerror = null;
            onReady(img);
        };

        const fail = () => {
            if (cancelled) return;
            img.onload = null;
            img.onerror = null;
            if (onError) onError();
        };

        img.onload = () => {
            if (cancelled) return;
            if (typeof img.decode === 'function') {
                img.decode().then(finish, fail);
            } else {
                finish();
            }
        };
        img.onerror = fail;
        img.src = src;

        return {
            img,
            cancel(): void {
                if (cancelled) return;
                cancelled = true;
                img.onload = null;
                img.onerror = null;
                img.src = '';
            },
        };
    }
}

let defaultTileCache: TileCache<HTMLImageElement> = null;

export function getDefaultTileCache(): TileCache<HTMLImageElement> {
    if (!defaultTileCache) {
        const budget = detectTileCacheBudget();
        defaultTileCache = new TileCache<HTMLImageElement>(
            budget.maxEntries,
            budget.maxBytes,
            new BrowserTileLoader(),
        );
    }
    return defaultTileCache;
}
