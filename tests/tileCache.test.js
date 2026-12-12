const test = require('node:test');
const assert = require('node:assert/strict');

const { computeTileCacheBudget } = require('../.test-dist/util/TileCacheBudget.js');
const { LRU } = require('../.test-dist/util/LRU.js');
const { TileCache } = require('../.test-dist/tile/TileCache.js');
const { computeChipScreenRect, computeTileVertices, computeTileScreenRect, isTileRectVisible } = require('../.test-dist/tile/TileGeometry.js');
const { ChipTransform } = require('../.test-dist/scene/ChipTransform.js');
const { AffineProjection2D } = require('../.test-dist/scene/Projection2D.js');
const { BoardViewport } = require('../.test-dist/scene/BoardViewport.js');

const MB = 1024 * 1024;

test('computeTileCacheBudget scales with screen size under desktop RAM cap', () => {
    const budget = computeTileCacheBudget({
        screenWidth: 1920,
        screenHeight: 1080,
        devicePixelRatio: 1,
        deviceMemoryGb: 8,
        isMobile: false,
    });
    assert.equal(budget.ramCapBytes, 256 * MB);
    assert.equal(budget.desiredBytes, 1920 * 1080 * 4 * 16);
    assert.equal(budget.maxBytes, 1920 * 1080 * 4 * 16);
    assert.equal(budget.maxEntries, 1024);
});

test('computeTileCacheBudget caps 4K desktop at 256 MiB and 2GB device at 64 MiB', () => {
    const desktop4k = computeTileCacheBudget({
        screenWidth: 3840,
        screenHeight: 2160,
        devicePixelRatio: 1,
        deviceMemoryGb: 8,
        isMobile: false,
    });
    assert.equal(desktop4k.maxBytes, 256 * MB);

    const lowRam = computeTileCacheBudget({
        screenWidth: 1920,
        screenHeight: 1080,
        devicePixelRatio: 1,
        deviceMemoryGb: 2,
        isMobile: false,
    });
    assert.equal(lowRam.ramCapBytes, 64 * MB);
    assert.equal(lowRam.maxBytes, 64 * MB);
});

test('computeTileCacheBudget uses safe defaults when deviceMemory is unavailable and enforces mobile cap', () => {
    const unknownDesktop = computeTileCacheBudget({
        screenWidth: 1920,
        screenHeight: 1080,
        devicePixelRatio: 2,
        deviceMemoryGb: undefined,
        isMobile: false,
    });
    assert.equal(unknownDesktop.ramCapBytes, 192 * MB);
    assert.equal(unknownDesktop.maxBytes, 192 * MB);

    const unknownMobile = computeTileCacheBudget({
        screenWidth: 390,
        screenHeight: 844,
        devicePixelRatio: 3,
        deviceMemoryGb: undefined,
        isMobile: true,
    });
    assert.equal(unknownMobile.ramCapBytes, 64 * MB);
    assert.equal(unknownMobile.maxBytes, 64 * MB);

    const highRamMobile = computeTileCacheBudget({
        screenWidth: 430,
        screenHeight: 932,
        devicePixelRatio: 3,
        deviceMemoryGb: 8,
        isMobile: true,
    });
    assert.equal(highRamMobile.ramCapBytes, 96 * MB);
    assert.equal(highRamMobile.maxBytes, 96 * MB);
});

test('LRU preserves count-based eviction and refreshes recency on get', () => {
    const lru = new LRU(2);
    lru.set('a', 1);
    lru.set('b', 2);
    assert.equal(lru.get('a'), 1);
    lru.set('c', 3);
    assert.equal(lru.get('b'), undefined);
    assert.equal(lru.get('a'), 1);
    assert.equal(lru.get('c'), 3);
});

test('LRU enforces byte weight limits on insert, updateWeight, and remove', () => {
    const lru = new LRU(10, 100);
    lru.getOrInsert('a', () => 'A', 40);
    lru.getOrInsert('b', () => 'B', 40);
    assert.equal(lru.totalWeight, 80);

    // Refresh 'a' so 'b' is evicted when 'c' arrives
    assert.equal(lru.get('a'), 'A');
    lru.getOrInsert('c', () => 'C', 40);
    assert.equal(lru.get('b'), undefined);
    assert.equal(lru.totalWeight, 80);

    // Growing 'c' triggers eviction of 'a'
    lru.updateWeight('c', 70);
    assert.equal(lru.get('a'), undefined);
    assert.equal(lru.get('c'), 'C');
    assert.equal(lru.totalWeight, 70);

    lru.remove('c');
    assert.equal(lru.size, 0);
    assert.equal(lru.totalWeight, 0);
});

test('LRU never immediately evicts the newly inserted entry even if heavier than maxWeight', () => {
    const lru = new LRU(10, 50);
    lru.set('old', 'OLD', 30);
    lru.set('huge', 'HUGE', 80);
    assert.equal(lru.get('old'), undefined);
    assert.equal(lru.get('huge'), 'HUGE');
    assert.equal(lru.totalWeight, 80);
});

function createFakeTileLoader() {
    const loads = [];
    const loader = {
        load(src, tileSize, onReady, onError) {
            const record = {
                src,
                tileSize,
                cancelled: false,
                complete(w = tileSize, h = tileSize) {
                    if (record.cancelled) return;
                    onReady({ naturalWidth: w, naturalHeight: h });
                },
                fail() {
                    if (record.cancelled) return;
                    if (onError) onError();
                },
            };
            loads.push(record);
            return {
                img: { naturalWidth: 0, naturalHeight: 0 },
                cancel() {
                    record.cancelled = true;
                },
            };
        },
    };
    return { loader, loads };
}

test('TileCache reference-counts pinned tiles across multiple holders and cancels unpinned incomplete fetches', () => {
    const { loader, loads } = createFakeTileLoader();
    const cache = new TileCache(16, 64 * MB, loader);

    const p1 = cache.pin('chip/2/0_0.jpg', 512);
    const p2 = cache.pin('chip/2/0_0.jpg', 512);
    assert.equal(p1, p2);
    assert.equal(loads.length, 1);
    assert.equal(cache.getPinnedRefCount('chip/2/0_0.jpg'), 2);

    // First unpin keeps tile pinned
    cache.unpin(['chip/2/0_0.jpg']);
    assert.equal(cache.getPinnedRefCount('chip/2/0_0.jpg'), 1);
    assert.equal(p1.cancelled, false);

    // Loaded tile moves to LRU on final unpin
    loads[0].complete(512, 512);
    cache.unpin(['chip/2/0_0.jpg']);
    assert.equal(cache.getPinnedRefCount('chip/2/0_0.jpg'), 0);
    assert.equal(cache.lruSize, 1);
    assert.equal(cache.getCached('chip/2/0_0.jpg'), p1);

    // Incomplete pinned tile cancels on final unpin
    const p3 = cache.pin('chip/2/0_1.jpg', 512);
    assert.equal(loads.length, 2);
    cache.unpin(['chip/2/0_1.jpg']);
    assert.equal(p3.cancelled, true);
    assert.equal(loads[1].cancelled, true);
});

test('TileCache notifies multiple listeners and cancels shared fetch only when last listener releases', () => {
    const { loader, loads } = createFakeTileLoader();
    const cache = new TileCache(16, 64 * MB, loader);

    let hitsA = 0;
    let hitsB = 0;
    const onA = () => { hitsA++; };
    const onB = () => { hitsB++; };

    const e1 = cache.getOrLoad('chip/0/1_2.jpg', 512, onA);
    const e2 = cache.getOrLoad('chip/0/1_2.jpg', 512, onB);
    assert.equal(e1, e2);
    assert.equal(loads.length, 1);
    assert.equal(e1.listenerCount, 2);

    // Releasing one listener preserves in-flight fetch for the remaining listener
    cache.releaseLoading('chip/0/1_2.jpg', onA);
    assert.equal(e1.cancelled, false);
    assert.equal(e1.listenerCount, 1);

    loads[0].complete(512, 512);
    assert.equal(hitsA, 0);
    assert.equal(hitsB, 1);

    // Unused in-flight tile cancels when its last listener releases before load
    const onC = () => {};
    const e3 = cache.getOrLoad('chip/0/9_9.jpg', 512, onC);
    assert.equal(e3.cancelled, false);
    cache.releaseLoading('chip/0/9_9.jpg', onC);
    assert.equal(e3.cancelled, true);
    assert.equal(cache.getCached('chip/0/9_9.jpg'), undefined);
});

test('TileCache evicts failed LRU tiles and retries cleanly for both LRU and pinned entries', () => {
    const { loader, loads } = createFakeTileLoader();
    const cache = new TileCache(16, 64 * MB, loader);

    // LRU tile failure removes entry and lets next getOrLoad retry
    let hits = 0;
    const failedEntry = cache.getOrLoad('chip/0/3_3.jpg', 512, () => { hits++; });
    assert.equal(loads.length, 1);
    loads[0].fail();
    assert.equal(failedEntry.failed, true);
    assert.equal(cache.lruSize, 0);
    assert.equal(cache.getCached('chip/0/3_3.jpg'), undefined);

    const retried = cache.getOrLoad('chip/0/3_3.jpg', 512, () => { hits++; });
    assert.equal(loads.length, 2);
    assert.notEqual(retried, failedEntry);
    loads[1].complete(512, 512);
    assert.equal(hits, 1);

    // Pinned tile failure keeps refCount intact and retries on next pin/getOrLoad
    const p1 = cache.pin('chip/2/0_0.jpg', 512);
    assert.equal(loads.length, 3);
    loads[2].fail();
    assert.equal(p1.failed, true);
    assert.equal(cache.getPinnedRefCount('chip/2/0_0.jpg'), 1);

    let pinHits = 0;
    const p2 = cache.getOrLoad('chip/2/0_0.jpg', 512, () => { pinHits++; });
    assert.equal(loads.length, 4);
    assert.notEqual(p2, p1);
    assert.equal(cache.getPinnedRefCount('chip/2/0_0.jpg'), 1);
    loads[3].complete(512, 512);
    assert.equal(pinHits, 1);
});

test('TileGeometry produces contiguous positive-sized tiles with shared integer edges for all 8 D4 orientations', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1200, getHeight: () => 900 });
    viewport.updateBounds([]);
    viewport.setScaleTo(0.37);
    viewport.setCenterWorld(600, 450);
    viewport.sync();

    const uVerts = [];
    const vVerts = [];
    for (const flipX of [false, true]) {
        for (const rot of [0, 1, 2, 3]) {
            const transform = new ChipTransform(400, 300, 1, rot, flipX);
            const proj = new AffineProjection2D();
            proj.composeFrom(viewport.worldProjection, transform, 1200, 900);

            computeTileVertices(proj, 3, 512, true, uVerts);
            computeTileVertices(proj, 2, 512, false, vVerts);

            const rects = [];
            for (let i = 0; i < 3; i++) {
                rects[i] = [];
                for (let j = 0; j < 2; j++) {
                    const r = computeTileScreenRect(uVerts, vVerts, i, j, rot);
                    assert.ok(r.width > 0 && r.height > 0, `orientation (rot=${rot}, flipX=${flipX}) produced non-positive tile size`);
                    assert.equal(isTileRectVisible(r, 1200, 900, 100), true);
                    rects[i][j] = r;
                }
            }

            // Verify adjacent tiles share exact integer edges with zero gaps/overlaps
            for (let i = 0; i < 2; i++) {
                for (let j = 0; j < 2; j++) {
                    const a = rects[i][j];
                    const b = rects[i + 1][j];
                    const touchesX = a.left + a.width === b.left || b.left + b.width === a.left;
                    const touchesY = a.top + a.height === b.top || b.top + b.height === a.top;
                    if ((rot & 1) === 0) assert.ok(touchesX && a.top === b.top && a.height === b.height);
                    else assert.ok(touchesY && a.left === b.left && a.width === b.width);
                }
            }
        }
    }
});

test('computeChipScreenRect clips padded edge tiles to exact chip dimensions across all 8 orientations', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1600, getHeight: () => 1200 });
    viewport.updateBounds([]);
    viewport.setScaleTo(0.5);
    viewport.setCenterWorld(650, 350);
    viewport.sync();

    const uVerts = [];
    const vVerts = [];
    const chipW = 1300;
    const chipH = 700; // padded 3x2 grid of 512px tiles covers 1536x1024

    for (const flipX of [false, true]) {
        for (const rot of [0, 1, 2, 3]) {
            const transform = new ChipTransform(400, 300, 1, rot, flipX);
            const proj = new AffineProjection2D();
            proj.composeFrom(viewport.worldProjection, transform, 1600, 1200);

            computeTileVertices(proj, 3, 512, true, uVerts);
            computeTileVertices(proj, 2, 512, false, vVerts);

            const clip = computeChipScreenRect(proj, chipW, chipH);
            const topLeftTile = computeTileScreenRect(uVerts, vVerts, 0, 0, rot);
            const bottomRightTile = computeTileScreenRect(uVerts, vVerts, 2, 1, rot);

            const gridLeft = Math.min(topLeftTile.left, bottomRightTile.left);
            const gridTop = Math.min(topLeftTile.top, bottomRightTile.top);
            const gridRight = Math.max(topLeftTile.left + topLeftTile.width, bottomRightTile.left + bottomRightTile.width);
            const gridBottom = Math.max(topLeftTile.top + topLeftTile.height, bottomRightTile.top + bottomRightTile.height);

            assert.ok(clip.width > 0 && clip.height > 0);
            assert.ok(clip.left >= gridLeft);
            assert.ok(clip.top >= gridTop);
            assert.ok(clip.left + clip.width <= gridRight);
            assert.ok(clip.top + clip.height <= gridBottom);

            // Corner corresponding to local (0, 0) stays flush with the (0,0) tile corner; padded sides stay strictly inside
            const origin = proj.toScreen(0, 0);
            const flushLeft = Math.abs(origin.x - gridLeft) < 1e-6;
            const flushTop = Math.abs(origin.y - gridTop) < 1e-6;
            if (flushLeft) {
                assert.equal(clip.left, gridLeft);
                assert.ok(clip.left + clip.width < gridRight);
            } else {
                assert.equal(clip.left + clip.width, gridRight);
                assert.ok(clip.left > gridLeft);
            }
            if (flushTop) {
                assert.equal(clip.top, gridTop);
                assert.ok(clip.top + clip.height < gridBottom);
            } else {
                assert.equal(clip.top + clip.height, gridBottom);
                assert.ok(clip.top > gridTop);
            }
        }
    }
});

test('TileCache fires onEvict listeners when cached tiles are evicted from LRU', () => {
    const { loader, loads } = createFakeTileLoader();
    const cache = new TileCache(2, 64 * MB, loader);
    const evicted = [];
    const unsubscribe = cache.onEvict((img, src) => {
        evicted.push({ img, src });
    });

    cache.getOrLoad('chip/0/0_0.jpg', 512);
    loads[0].complete(512, 512);
    cache.getOrLoad('chip/0/1_0.jpg', 512);
    loads[1].complete(512, 512);
    assert.equal(evicted.length, 0);

    // Inserting a third entry evicts the least recently used entry
    cache.getOrLoad('chip/0/2_0.jpg', 512);
    loads[2].complete(512, 512);
    assert.equal(evicted.length, 1);
    assert.equal(evicted[0].src, 'chip/0/0_0.jpg');
    assert.equal(evicted[0].img.naturalWidth, 512);

    unsubscribe();
    cache.getOrLoad('chip/0/3_0.jpg', 512);
    loads[3].complete(512, 512);
    assert.equal(evicted.length, 1);
});

test('LRU.clear notifies onEvict for all entries and resets size and totalWeight', () => {
    const evicted = [];
    const lru = new LRU(10, 1024, (key, value) => {
        evicted.push({ key, value });
    });

    lru.set('a', { id: 1 }, 128);
    lru.set('b', { id: 2 }, 256);
    assert.equal(lru.size, 2);
    assert.equal(lru.totalWeight, 384);

    lru.clear();
    assert.equal(lru.size, 0);
    assert.equal(lru.totalWeight, 0);
    assert.deepEqual(evicted, [
        { key: 'a', value: { id: 1 } },
        { key: 'b', value: { id: 2 } },
    ]);
});
