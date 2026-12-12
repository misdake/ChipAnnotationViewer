const test = require('node:test');
const assert = require('node:assert/strict');

const {
    splitTextLines,
    quarterTurnToRadians,
    quantizeFontSize,
    selectTextFontBucket,
    quantizeStrokeAlpha,
    needsStrokeRebuild,
    computeTextStrokeWidth,
} = require('../.test-dist/render/RenderMetrics.js');

test('quantizeFontSize clamps minimum size and assigns power-of-2 buckets starting at 16px', () => {
    assert.equal(quantizeFontSize(-5), 3);
    assert.equal(quantizeFontSize(2.9), 3);
    assert.equal(quantizeFontSize(3), 16);
    assert.equal(quantizeFontSize(16), 16);
    assert.equal(quantizeFontSize(16.1), 32);
    assert.equal(quantizeFontSize(64), 64);
    assert.equal(quantizeFontSize(65), 128);

    const distinctBuckets = new Set();
    for (let s = 3; s <= 256; s += 1) {
        const q = quantizeFontSize(s);
        assert.ok(q >= s, `quantized size ${q} should be >= ${s}`);
        distinctBuckets.add(q);
    }
    assert.deepEqual([...distinctBuckets], [16, 32, 64, 128, 256]);
});

test('selectTextFontBucket applies hysteresis within [0.42x, 1.15x] of the active bucket', () => {
    assert.equal(selectTextFontBucket(20, 0), 32);
    assert.equal(selectTextFontBucket(35, 32), 32);
    assert.equal(selectTextFontBucket(14, 32), 32);
    assert.equal(selectTextFontBucket(13, 32), 16);
    assert.equal(selectTextFontBucket(37, 32), 64);
});

test('quantizeStrokeAlpha preserves 8-bit 0..255 steps and clamps to [0, 1]', () => {
    assert.equal(quantizeStrokeAlpha(-0.3), 0);
    assert.equal(quantizeStrokeAlpha(1.5), 1);
    assert.equal(quantizeStrokeAlpha(1 / 255), 1 / 255);
    assert.equal(quantizeStrokeAlpha(3 / 255), 3 / 255);
    assert.equal(quantizeStrokeAlpha(128 / 255), 128 / 255);
});

test('needsStrokeRebuild triggers only beyond tolerance or zero transitions', () => {
    assert.equal(needsStrokeRebuild(0, 0), false);
    assert.equal(needsStrokeRebuild(0, 2), true);
    assert.equal(needsStrokeRebuild(2, 0), true);
    assert.equal(needsStrokeRebuild(10, 10.25), false);
    assert.equal(needsStrokeRebuild(10, 10.4), true);
});

test('quarterTurnToRadians and splitTextLines normalize inputs consistently', () => {
    assert.equal(quarterTurnToRadians(0), 0);
    assert.equal(quarterTurnToRadians(4), 0);
    assert.equal(quarterTurnToRadians(1), Math.PI / 2);
    assert.equal(quarterTurnToRadians(2), Math.PI);
    assert.equal(quarterTurnToRadians(-1), -Math.PI / 2);
    assert.deepEqual(splitTextLines('A^^B\r\nC\nD'), ['A', 'B', 'C', 'D']);
});

test('computeTextStrokeWidth keeps CSS stroke width identical across DPR values and tapers for small fonts', () => {
    assert.equal(computeTextStrokeWidth(0, 1), 0);
    assert.equal(computeTextStrokeWidth(-4, 2), 0);
    for (const cssFontSize of [6, 12, 16, 24, 64]) {
        const expectedCssStroke = Math.min(2.2, cssFontSize * 0.10);
        for (const dpr of [1, 1.5, 2]) {
            const devStroke = computeTextStrokeWidth(cssFontSize * dpr, dpr);
            assert.ok(
                Math.abs(devStroke / dpr - expectedCssStroke) < 1e-9,
                `font=${cssFontSize}px dpr=${dpr}: got ${devStroke / dpr}, expected ${expectedCssStroke}`,
            );
        }
    }
});
