import { ImageSource, Texture } from 'pixi.js';
import { getDefaultTileCache } from '../tile/TileCache';

export interface CachedTileTexture {
    source: ImageSource;
    fullTexture: Texture;
}

export class TileTextureCache {
    private readonly entries: Map<HTMLImageElement, CachedTileTexture> = new Map();
    private readonly retired: CachedTileTexture[] = [];
    private readonly unsubscribeEvict: () => void;

    public constructor() {
        this.unsubscribeEvict = getDefaultTileCache().onEvict(img => {
            this.retire(img);
        });
    }

    public getOrCreate(image: HTMLImageElement): CachedTileTexture | null {
        if (!image || !image.complete || image.naturalWidth <= 0 || image.naturalHeight <= 0) {
            return null;
        }
        const existing = this.entries.get(image);
        if (existing) return existing;

        const source = new ImageSource({
            resource: image,
            scaleMode: 'linear',
        });
        const fullTexture = new Texture({ source });
        const created: CachedTileTexture = { source, fullTexture };
        this.entries.set(image, created);
        return created;
    }

    public retire(image: HTMLImageElement): void {
        const entry = this.entries.get(image);
        if (!entry) return;
        this.entries.delete(image);
        this.retired.push(entry);
    }

    public flushRetired(): void {
        for (const entry of this.retired) {
            if (!entry.fullTexture.destroyed) {
                entry.fullTexture.destroy(false);
            }
            if (!entry.source.destroyed) {
                entry.source.destroy();
            }
        }
        this.retired.length = 0;
    }

    public dispose(): void {
        this.unsubscribeEvict();
        this.flushRetired();
        for (const entry of this.entries.values()) {
            if (!entry.fullTexture.destroyed) {
                entry.fullTexture.destroy(false);
            }
            if (!entry.source.destroyed) {
                entry.source.destroy();
            }
        }
        this.entries.clear();
    }
}
