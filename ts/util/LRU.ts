interface LruEntry<V> {
    value: V;
    weight: number;
}

export class LRU<K, V> {
    private readonly max: number;
    private readonly maxWeightLimit: number;
    private readonly cache: Map<K, LruEntry<V>>;
    private _totalWeight: number = 0;
    private readonly onEvict?: (key: K, value: V) => void;

    constructor(max = 10, maxWeight: number = Infinity, onEvict?: (key: K, value: V) => void) {
        this.max = max;
        this.maxWeightLimit = maxWeight;
        this.cache = new Map();
        this.onEvict = onEvict;
    }

    get size(): number {
        return this.cache.size;
    }

    get totalWeight(): number {
        return this._totalWeight;
    }

    get maxWeight(): number {
        return this.maxWeightLimit;
    }

    getOrInsert(key: K, create: (key: K) => V, weight: number = 1): V {
        if (this.cache.has(key)) return this.get(key) as V;
        const value = create(key);
        this.set(key, value, weight);
        return value;
    }

    get(key: K): V | undefined {
        const entry = this.cache.get(key);
        if (!entry) return undefined;
        // refresh key recency
        this.cache.delete(key);
        this.cache.set(key, entry);
        return entry.value;
    }

    peek(key: K): V | undefined {
        const entry = this.cache.get(key);
        return entry ? entry.value : undefined;
    }

    set(key: K, val: V, weight: number = 1): void {
        const normalizedWeight = this.normalizeWeight(weight);
        const existing = this.cache.get(key);
        if (existing) {
            this._totalWeight -= existing.weight;
            this.cache.delete(key);
        }
        this.cache.set(key, { value: val, weight: normalizedWeight });
        this._totalWeight += normalizedWeight;
        this.evictIfNeeded(key);
    }

    updateWeight(key: K, weight: number): void {
        const entry = this.cache.get(key);
        if (!entry) return;
        const normalizedWeight = this.normalizeWeight(weight);
        if (entry.weight === normalizedWeight) return;
        this._totalWeight += normalizedWeight - entry.weight;
        entry.weight = normalizedWeight;
        this.evictIfNeeded(key);
    }

    remove(key: K): void {
        const existing = this.cache.get(key);
        if (!existing) return;
        this._totalWeight -= existing.weight;
        this.cache.delete(key);
    }

    clear(): void {
        if (this.onEvict) {
            for (const [k, entry] of this.cache) {
                this.onEvict(k, entry.value);
            }
        }
        this.cache.clear();
        this._totalWeight = 0;
    }

    private normalizeWeight(weight: number): number {
        return Number.isFinite(weight) && weight >= 0 ? weight : 0;
    }

    private evictIfNeeded(protectedKey?: K): void {
        while (this.cache.size > this.max || this._totalWeight > this.maxWeightLimit) {
            let evicted = false;
            for (const [k, entry] of this.cache) {
                if (protectedKey !== undefined && k === protectedKey) continue;
                this._totalWeight -= entry.weight;
                this.cache.delete(k);
                this.onEvict?.(k, entry.value);
                evicted = true;
                break;
            }
            if (!evicted) break;
        }
    }
}
