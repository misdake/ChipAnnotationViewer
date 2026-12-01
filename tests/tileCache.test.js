const test = require('node:test');
const assert = require('node:assert/strict');

const { computeTileCacheBudget } = require('../.test-dist/util/TileCacheBudget.js');
const { LRU } = require('../.test-dist/util/LRU.js');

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
