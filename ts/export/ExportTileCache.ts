export interface ExportTileResource {
    readonly width: number;
    readonly height: number;
    close?: () => void;
}

/**
 * Tracks all strip indices where each tile URL is referenced during a tiled export pass.
 * Enables deterministic eviction as soon as a tile's final strip completes, and Belady MIN eviction under budget.
 */
export class ExportTileSchedule {
    private readonly stripsBySrc: Map<string, number[]> = new Map();

    public recordUsage(src: string, firstStrip: number, lastStrip: number): void {
        const start = Math.max(0, Math.floor(firstStrip));
        const end = Math.max(start, Math.floor(lastStrip));
        let list = this.stripsBySrc.get(src);
        if (!list) {
            list = [];
            for (let s = start; s <= end; s++) list.push(s);
            this.stripsBySrc.set(src, list);
            return;
        }
        for (let s = start; s <= end; s++) {
            if (list.indexOf(s) < 0) list.push(s);
        }
        list.sort((a, b) => a - b);
    }

    public get totalTiles(): number {
        return this.stripsBySrc.size;
    }

    public isNeededInStrip(src: string, stripIndex: number): boolean {
        const list = this.stripsBySrc.get(src);
        return !!list && list.indexOf(stripIndex) >= 0;
    }

    /**
     * Returns the earliest strip index strictly after `stripIndex` where `src` is used,
     * or `Infinity` if `src` is never referenced again.
     */
    public getNextStripAfter(src: string, stripIndex: number): number {
        const list = this.stripsBySrc.get(src);
        if (!list || list.length === 0) return Infinity;
        for (let i = 0; i < list.length; i++) {
            if (list[i] > stripIndex) return list[i];
        }
        return Infinity;
    }
}

export interface ExportTileAcquisition<T extends ExportTileResource> {
    readonly resource: T;
    readonly borrowed: boolean;
}

export interface ExportTilePoolOptions<T extends ExportTileResource> {
    readonly schedule: ExportTileSchedule;
    readonly maxBytes: number;
    readonly getBorrowed?: (src: string) => T | null | undefined;
    readonly fetchTile: (src: string, signal?: AbortSignal) => Promise<T | null>;
}

interface OwnedEntry<T extends ExportTileResource> {
    readonly resource: T | null;
    readonly weightBytes: number;
}

/**
 * Export-scoped tile cache that borrows already-loaded tiles from the main TileCache,
 * deduplicates concurrent loads, evicts tiles immediately after their last used strip,
 * and falls back to Belady farthest-next-use eviction if total owned memory exceeds `maxBytes`.
 */
export class ExportTilePool<T extends ExportTileResource> {
    private readonly schedule: ExportTileSchedule;
    private readonly maxBytes: number;
    private readonly getBorrowed?: (src: string) => T | null | undefined;
    private readonly fetchTile: (src: string, signal?: AbortSignal) => Promise<T | null>;

    private readonly owned: Map<string, OwnedEntry<T>> = new Map();
    private readonly inFlight: Map<string, Promise<T | null>> = new Map();
    private ownedBytes: number = 0;
    private disposed = false;
    // A fallback may never appear in the prepass. Pin all acquisitions through draw.
    private readonly drawing = new Set<string>();

    public constructor(options: ExportTilePoolOptions<T>) {
        this.schedule = options.schedule;
        this.maxBytes = Math.max(0, options.maxBytes);
        this.getBorrowed = options.getBorrowed;
        this.fetchTile = options.fetchTile;
    }

    public get currentOwnedBytes(): number {
        return this.ownedBytes;
    }

    public get ownedCount(): number {
        return this.owned.size;
    }

    public async acquire(
        src: string,
        currentStrip: number,
        signal?: AbortSignal,
    ): Promise<ExportTileAcquisition<T> | null> {
        if (this.disposed || signal?.aborted) throw new DOMException('Export aborted', 'AbortError');
        const borrowed = this.getBorrowed ? this.getBorrowed(src) : null;
        if (borrowed) {
            return { resource: borrowed, borrowed: true };
        }

        this.drawing.add(src);
        if (this.owned.has(src)) {
            const entry = this.owned.get(src);
            return entry.resource ? { resource: entry.resource, borrowed: false } : null;
        }

        let promise = this.inFlight.get(src);
        if (!promise) {
            promise = this.fetchTile(src, signal)
                .then(resource => {
                    this.inFlight.delete(src);
                    if (this.disposed || signal?.aborted) {
                        resource?.close?.();
                        throw new DOMException('Export aborted', 'AbortError');
                    }
                    this.storeOwned(src, resource ?? null, currentStrip);
                    return resource ?? null;
                })
                .catch(err => {
                    this.inFlight.delete(src);
                    throw err;
                });
            this.inFlight.set(src, promise);
        }

        const resolved = await promise;
        if (this.disposed || signal?.aborted) throw new DOMException('Export aborted', 'AbortError');
        return resolved ? { resource: resolved, borrowed: false } : null;
    }

    private storeOwned(src: string, resource: T | null, currentStrip: number): void {
        if (this.owned.has(src)) return;
        const weightBytes = resource
            ? Math.max(1, Math.round(resource.width || 1)) * Math.max(1, Math.round(resource.height || 1)) * 4
            : 0;
        this.owned.set(src, { resource, weightBytes });
        this.ownedBytes += weightBytes;
        this.evictOverBudget(currentStrip);
    }

    public releaseBatch(strip: number): void {
        this.drawing.clear();
        this.evictOverBudget(strip);
    }

    private evictOverBudget(currentStrip: number): void {
        if (this.ownedBytes <= this.maxBytes) return;

        while (this.ownedBytes > this.maxBytes) {
            let victimSrc: string | null = null;
            let farthestNextStrip = -1;

            for (const [candidateSrc, entry] of this.owned) {
                if (this.drawing.has(candidateSrc) || entry.weightBytes <= 0) continue;
                const nextStrip = this.schedule.getNextStripAfter(candidateSrc, currentStrip);
                if (nextStrip > farthestNextStrip) {
                    farthestNextStrip = nextStrip;
                    victimSrc = candidateSrc;
                    if (nextStrip === Infinity) break;
                }
            }

            if (!victimSrc) break;
            this.evictEntry(victimSrc);
        }
    }

    private evictEntry(src: string): void {
        const entry = this.owned.get(src);
        if (!entry) return;
        this.owned.delete(src);
        this.ownedBytes = Math.max(0, this.ownedBytes - entry.weightBytes);
        if (entry.resource && typeof entry.resource.close === 'function') {
            try {
                entry.resource.close();
            } catch {
                // Ignore already-closed bitmap errors.
            }
        }
    }

    public releaseAfterStrip(stripIndex: number): void {
        this.drawing.clear();
        const toRelease: string[] = [];
        for (const src of this.owned.keys()) {
            if (this.schedule.getNextStripAfter(src, stripIndex) === Infinity) {
                toRelease.push(src);
            }
        }
        for (const src of toRelease) {
            this.evictEntry(src);
        }
    }

    public dispose(): void {
        this.disposed = true;
        this.drawing.clear();
        for (const entry of this.owned.values()) {
            if (entry.resource && typeof entry.resource.close === 'function') {
                try {
                    entry.resource.close();
                } catch {
                    // Ignore already-closed bitmap errors.
                }
            }
        }
        this.owned.clear();
        this.inFlight.clear();
        this.ownedBytes = 0;
    }
}
