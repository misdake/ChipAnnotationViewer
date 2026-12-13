const test = require('node:test');
const assert = require('node:assert/strict');

const {
    TEXT_ANCHORS,
    normalizeTextAnchor,
    computeTextWorldBounds,
    computeTextUnderlineWorldSegment,
    computeAnchorShiftWorldDelta,
    flipTextAnchorWorld,
} = require('../.test-dist/editable/TextLayout.js');
const { DrawableText, DrawableTextPack } = require('../.test-dist/editable/DrawableText.js');
const { upgradeAnnotationData } = require('../.test-dist/data/AnnotationDataUpgrade.js');

function closeTo(actual, expected, eps = 1e-9) {
    assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be within ${eps} of ${expected}`);
}

test('normalizeTextAnchor validates all 9 anchors and defaults invalid values to center', () => {
    for (const def of TEXT_ANCHORS) {
        assert.equal(normalizeTextAnchor(def.value), def.value);
    }
    assert.equal(normalizeTextAnchor('invalid'), 'center');
    assert.equal(normalizeTextAnchor(null), 'center');
    assert.equal(normalizeTextAnchor(undefined), 'center');
});

test('computeTextWorldBounds swaps dimensions for 90/270 deg and always contains the anchor point', () => {
    const x = 10;
    const y = 20;
    const w = 8;
    const h = 4;

    for (const def of TEXT_ANCHORS) {
        for (const rot of [0, 1, 2, 3]) {
            const b = computeTextWorldBounds(x, y, w, h, def.value, rot);
            const expectedW = (rot % 2 === 0) ? w : h;
            const expectedH = (rot % 2 === 0) ? h : w;
            closeTo(b.x2 - b.x1, expectedW);
            closeTo(b.y2 - b.y1, expectedH);
            assert.ok(x >= b.x1 - 1e-9 && x <= b.x2 + 1e-9, `anchor x outside bounds for ${def.value} rot=${rot}`);
            assert.ok(y >= b.y1 - 1e-9 && y <= b.y2 + 1e-9, `anchor y outside bounds for ${def.value} rot=${rot}`);
        }
    }

    // Specific top-left check across 4 rotations:
    // rot 0: extends [+x, +y]
    const r0 = computeTextWorldBounds(10, 20, 8, 4, 'top-left', 0);
    assert.deepEqual(r0, { x1: 10, y1: 20, x2: 18, y2: 24 });
    // rot 1 (90 CW): local +x goes +y, local +y goes -x -> [10-4, 20] to [10, 20+8]
    const r1 = computeTextWorldBounds(10, 20, 8, 4, 'top-left', 1);
    assert.deepEqual(r1, { x1: 6, y1: 20, x2: 10, y2: 28 });
    // rot 2 (180 CW): [2, 16] to [10, 20]
    const r2 = computeTextWorldBounds(10, 20, 8, 4, 'top-left', 2);
    assert.deepEqual(r2, { x1: 2, y1: 16, x2: 10, y2: 20 });
    // rot 3 (270 CW): [10, 12] to [14, 20]
    const r3 = computeTextWorldBounds(10, 20, 8, 4, 'top-left', 3);
    assert.deepEqual(r3, { x1: 10, y1: 12, x2: 14, y2: 20 });
});

test('computeTextUnderlineWorldSegment places underline on the rotated glyph bottom edge', () => {
    const x = 10;
    const y = 20;
    const w = 8;
    const h = 4;

    // Centered: bottom edge at 0° is y=22, x in [6, 14]
    assert.deepEqual(computeTextUnderlineWorldSegment(x, y, w, h, 'center', 0), { x1: 6, y1: 22, x2: 14, y2: 22 });
    // 90° CW: bottom edge moves to left side x=8, y in [16, 24]
    assert.deepEqual(computeTextUnderlineWorldSegment(x, y, w, h, 'center', 1), { x1: 8, y1: 16, x2: 8, y2: 24 });
    // 180°: bottom edge moves to top side y=18, x in [14, 6]
    assert.deepEqual(computeTextUnderlineWorldSegment(x, y, w, h, 'center', 2), { x1: 14, y1: 18, x2: 6, y2: 18 });
    // 270°: bottom edge moves to right side x=12, y in [24, 16]
    assert.deepEqual(computeTextUnderlineWorldSegment(x, y, w, h, 'center', 3), { x1: 12, y1: 24, x2: 12, y2: 16 });

    // Top-left anchor at 90° CW: local bottom edge is (0..8, 4) -> (-4, 0)..(-4, 8) + (10, 20)
    assert.deepEqual(computeTextUnderlineWorldSegment(10, 20, 8, 4, 'top-left', 1), { x1: 6, y1: 20, x2: 6, y2: 28 });
    // Bottom-right anchor at 0°: bottom edge lies along y=20, x in [2, 10]
    assert.deepEqual(computeTextUnderlineWorldSegment(10, 20, 8, 4, 'bottom-right', 0), { x1: 2, y1: 20, x2: 10, y2: 20 });
});

test('computeAnchorShiftWorldDelta keeps visual world bounds invariant across all 9x9 transitions and 4 rotations', () => {
    const w = 12.5;
    const h = 4.25;
    const x0 = -3;
    const y0 = 7;

    for (const rot of [0, 1, 2, 3]) {
        for (const fromDef of TEXT_ANCHORS) {
            const before = computeTextWorldBounds(x0, y0, w, h, fromDef.value, rot);
            for (const toDef of TEXT_ANCHORS) {
                const { dx, dy } = computeAnchorShiftWorldDelta(w, h, fromDef.value, toDef.value, rot);
                const after = computeTextWorldBounds(x0 + dx, y0 + dy, w, h, toDef.value, rot);
                closeTo(after.x1, before.x1);
                closeTo(after.y1, before.y1);
                closeTo(after.x2, before.x2);
                closeTo(after.y2, before.y2);
            }
        }
    }
});

test('upgradeAnnotationData normalizes text rotation and anchor cleanly without altering defaults', () => {
    const upgraded = upgradeAnnotationData({
        version: 4,
        chips: [{ chip: 'Fiji', x: 0, y: 0, rotation: 0 }],
        polylines: [],
        texts: [
            { text: 'Default', x: 1, y: 2, fontSize: 0.5, color: 0xffffffff, multiline: false, rotation: 0, anchor: 'center' },
            { text: 'Rotated', x: 3, y: 4, fontSize: 0.5, color: 0xffffffff, multiline: false, rotation: 3, anchor: 'top-left' },
            { text: 'Invalid', x: 5, y: 6, fontSize: 0.5, color: 0xffffffff, multiline: false, rotation: 99, anchor: 'nowhere' },
        ],
    });

    assert.equal(upgraded.texts[0].rotation, undefined);
    assert.equal(upgraded.texts[0].anchor, undefined);
    assert.equal(upgraded.texts[1].rotation, 3);
    assert.equal(upgraded.texts[1].anchor, 'top-left');
    // 99 % 4 === 3
    assert.equal(upgraded.texts[2].rotation, 3);
    assert.equal(upgraded.texts[2].anchor, undefined);
});

test('DrawableText supports rotation, anchor preservation, pack round-trip, bounds, and pick', () => {
    const prevWindow = globalThis.window;
    globalThis.window = {
        devicePixelRatio: 1,
        location: { origin: 'https://example.test', pathname: '/' },
    };
    try {
        const pack = new DrawableTextPack('Label', 0xffffffff, 1, 10, 20, false, 1, 'top-left');
        assert.equal(pack.rotation, 1);
        assert.equal(pack.anchor, 'top-left');

        const defaultPack = new DrawableTextPack('Plain', 0xffffffff, 1, 0, 0, false, 0, 'center');
        assert.equal('rotation' in defaultPack, false);
        assert.equal('anchor' in defaultPack, false);

        const dt = new DrawableText(pack);
        const mockProj = {
            getScale: () => 10,
            sizeToLocal: px => px / 10,
        };
        const mockRenderer = {
            measureText: (_proj, _text, _size) => ({ width: 80, totalHeight: 40, fontSize: 10 }),
        };

        // Unrotated dimensions in world mm: 8 x 4, rot=1 (90 CW), top-left at (10, 20)
        const aabb1 = dt.validateCanvasAABB(mockProj, mockRenderer);
        assert.deepEqual({ x1: aabb1.x1, y1: aabb1.y1, x2: aabb1.x2, y2: aabb1.y2 }, { x1: 6, y1: 20, x2: 10, y2: 28 });
        assert.equal(dt.pick(7, 25, 0.1), true);
        assert.equal(dt.pick(12, 25, 0.1), false);

        // Changing anchor to bottom-right preserves world bounds while shifting (x, y)
        dt.setAnchorPreserveBounds('bottom-right', mockProj, mockRenderer);
        assert.equal(dt.anchor, 'bottom-right');
        closeTo(dt.x, 6);
        closeTo(dt.y, 28);
        const aabbAfterAnchor = dt.validateCanvasAABB(mockProj, mockRenderer);
        closeTo(aabbAfterAnchor.x1, 6);
        closeTo(aabbAfterAnchor.y1, 20);
        closeTo(aabbAfterAnchor.x2, 10);
        closeTo(aabbAfterAnchor.y2, 28);

        // rotateCCW / rotateCW update text rotation quarter-turns modulo 4
        dt.rotateCW(dt.x, dt.y);
        assert.equal(dt.rotation, 2);
        dt.rotateCCW(dt.x, dt.y);
        assert.equal(dt.rotation, 1);

        // applyPack and pack round-trip
        const repacked = dt.pack();
        const dt2 = new DrawableText(defaultPack);
        dt2.applyPack(repacked);
        assert.equal(dt2.rotation, 1);
        assert.equal(dt2.anchor, 'bottom-right');
        closeTo(dt2.x, 6);
        closeTo(dt2.y, 28);

        // dt2 has rotation=1, anchor='bottom-right', world bounds [6, 10] x [20, 28]
        // flipX(10) reflects bounds to [10, 14] x [20, 28], which at rot=1 corresponds to anchor='top-right' at (14, 28)
        dt2.flipX(10);
        assert.equal(dt2.anchor, 'top-right');
        closeTo(dt2.x, 14);
        const aabbFlipX = dt2.validateCanvasAABB(mockProj, mockRenderer);
        closeTo(aabbFlipX.x1, 10);
        closeTo(aabbFlipX.x2, 14);
        closeTo(aabbFlipX.y1, 20);
        closeTo(aabbFlipX.y2, 28);

        // flipY(25) reflects bounds to [10, 14] x [22, 30], which at rot=1 corresponds to anchor='top-left' at (14, 22)
        dt2.flipY(25);
        assert.equal(dt2.anchor, 'top-left');
        closeTo(dt2.y, 22);
        const aabbFlipY = dt2.validateCanvasAABB(mockProj, mockRenderer);
        closeTo(aabbFlipY.x1, 10);
        closeTo(aabbFlipY.x2, 14);
        closeTo(aabbFlipY.y1, 22);
        closeTo(aabbFlipY.y2, 30);
    } finally {
        if (prevWindow === undefined) delete globalThis.window;
        else globalThis.window = prevWindow;
    }
});

test('flipTextAnchorWorld mirrors bounds geometrically across all 9 anchors, 4 rotations, and both axes', () => {
    const w = 10;
    const h = 4;
    const x0 = 7;
    const y0 = 13;
    const cx = 2;
    const cy = -5;

    for (const rot of [0, 1, 2, 3]) {
        for (const def of TEXT_ANCHORS) {
            const before = computeTextWorldBounds(x0, y0, w, h, def.value, rot);

            const anchorX = flipTextAnchorWorld(def.value, rot, 'x');
            const afterX = computeTextWorldBounds(2 * cx - x0, y0, w, h, anchorX, rot);
            closeTo(afterX.x1, 2 * cx - before.x2);
            closeTo(afterX.x2, 2 * cx - before.x1);
            closeTo(afterX.y1, before.y1);
            closeTo(afterX.y2, before.y2);

            const anchorY = flipTextAnchorWorld(def.value, rot, 'y');
            const afterY = computeTextWorldBounds(x0, 2 * cy - y0, w, h, anchorY, rot);
            closeTo(afterY.x1, before.x1);
            closeTo(afterY.x2, before.x2);
            closeTo(afterY.y1, 2 * cy - before.y2);
            closeTo(afterY.y2, 2 * cy - before.y1);
        }
    }
});
