const test = require('node:test');
const assert = require('node:assert/strict');

const { AABB } = require('../.test-dist/util/AABB.js');
const { ChipTransform } = require('../.test-dist/scene/ChipTransform.js');
const {
    clipPolygonToAABB,
    computeEffectiveMaskBounds,
    computeVisibleTileRange,
    ensureClockwisePolygon,
    prepareMaskPolygons,
    rectIntersectsAnyPolygon,
    rectIntersectsPolygon,
    signedPolygonArea,
    transformMaskPolygonsToLocal,
} = require('../.test-dist/scene/MaskGeometry.js');

function assertClose(actual, expected, eps = 1e-9) {
    assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be within ${eps} of ${expected}`);
}

test('MaskGeometry normalizes polygons to clockwise Y-down winding and filters degenerate shapes', () => {
    const cwSquare = [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
    ];
    const ccwSquare = cwSquare.slice().reverse();

    assert.ok(signedPolygonArea(cwSquare) > 0);
    assert.ok(signedPolygonArea(ccwSquare) < 0);

    const normalized = ensureClockwisePolygon(ccwSquare);
    assert.ok(signedPolygonArea(normalized) > 0);

    const prepared = prepareMaskPolygons([
        { points: [{ x: 0, y: 0 }, { x: 5, y: 0 }] },
        { points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }] }, // collinear zero area
        { points: ccwSquare },
    ]);
    assert.equal(prepared.length, 1);
    assert.ok(signedPolygonArea(prepared[0].points) > 0);
    assertClose(prepared[0].aabb.x1, 0);
    assertClose(prepared[0].aabb.y1, 0);
    assertClose(prepared[0].aabb.x2, 10);
    assertClose(prepared[0].aabb.y2, 10);
});

test('MaskGeometry clips polygons to chip bounds and computes effective fit/coverage bounds', () => {
    const chipBounds = new AABB(0, 0, 20, 10);
    const partialMask = [
        { x: -5, y: 2 },
        { x: 8, y: 2 },
        { x: 8, y: 14 },
        { x: -5, y: 14 },
    ];
    const clipped = clipPolygonToAABB(partialMask, chipBounds);
    assert.ok(clipped.length >= 4);

    const prepared = prepareMaskPolygons([
        { points: partialMask },
        { points: [{ x: 25, y: 0 }, { x: 35, y: 0 }, { x: 35, y: 10 }, { x: 25, y: 10 }] }, // outside chip
    ]);
    const effective = computeEffectiveMaskBounds(chipBounds, prepared);
    assert.ok(effective);
    assertClose(effective.x1, 0);
    assertClose(effective.y1, 2);
    assertClose(effective.x2, 8);
    assertClose(effective.y2, 10);

    const noOverlap = prepareMaskPolygons([
        { points: [{ x: 25, y: 0 }, { x: 35, y: 0 }, { x: 35, y: 10 }, { x: 25, y: 10 }] },
    ]);
    assert.equal(computeEffectiveMaskBounds(chipBounds, noOverlap), null);
});

test('MaskGeometry rejects tiles outside diagonal or multi-corner polygons while keeping intersected tiles', () => {
    // Thin diagonal band from (1, 1) to (19, 9)
    const diagonalPoly = prepareMaskPolygons([{
        points: [
            { x: 1, y: 2 },
            { x: 2, y: 1 },
            { x: 19, y: 8 },
            { x: 18, y: 9 },
        ],
    }])[0];

    // Tile inside upper-right corner (16..20, 0..4) does not intersect diagonal band
    assert.equal(rectIntersectsPolygon(new AABB(16, 0, 20, 4), diagonalPoly), false);
    // Tile in middle (8..12, 4..6) intersects diagonal band
    assert.equal(rectIntersectsPolygon(new AABB(8, 4, 12, 6), diagonalPoly), true);

    // Two opposite corner masks leave middle tile uncovered
    const twoCorners = prepareMaskPolygons([
        { points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }] },
        { points: [{ x: 16, y: 12 }, { x: 20, y: 12 }, { x: 20, y: 16 }, { x: 16, y: 16 }] },
    ]);
    assert.equal(rectIntersectsAnyPolygon(new AABB(0, 0, 4, 4), twoCorners), true);
    assert.equal(rectIntersectsAnyPolygon(new AABB(16, 12, 20, 16), twoCorners), true);
    assert.equal(rectIntersectsAnyPolygon(new AABB(8, 6, 12, 10), twoCorners), false);
});

test('MaskGeometry computes visible tile index range and transforms world masks to rotated/flipped chip local space', () => {
    const range = computeVisibleTileRange(new AABB(2.5, 5.1, 7.6, 10.0), 2.5, 10, 10);
    assert.deepEqual(range, { iMin: 1, iMax: 3, jMin: 2, jMax: 3 });

    const localChipBox = new AABB(0, 0, 20, 10);
    const chipTransform = new ChipTransform(0, 0, 1, 1, true);
    chipTransform.alignLocalAABBTopLeftTo(localChipBox, 0, 0);

    // World mask in [0..5, 0..4] (world chip box is [0..10, 0..20])
    const worldMask = [{
        points: [
            { x: 0, y: 0 },
            { x: 5, y: 0 },
            { x: 5, y: 4 },
            { x: 0, y: 4 },
        ],
    }];
    const localPolys = transformMaskPolygonsToLocal(worldMask, chipTransform);
    assert.equal(localPolys.length, 1);
    const localBounds = computeEffectiveMaskBounds(localChipBox, localPolys);
    assert.ok(localBounds);
    const roundTrippedWorld = chipTransform.localAABBToWorld(localBounds);
    assertClose(roundTrippedWorld.x1, 0);
    assertClose(roundTrippedWorld.y1, 0);
    assertClose(roundTrippedWorld.x2, 5);
    assertClose(roundTrippedWorld.y2, 4);

    // Flip-X turns a local CW polygon into CCW on screen; ensureClockwisePolygon restores CW union winding
    const localCw = ensureClockwisePolygon([
        { x: 1, y: 1 },
        { x: 5, y: 1 },
        { x: 5, y: 4 },
        { x: 1, y: 4 },
    ]);
    const flippedScreenPts = localCw.map(pt => chipTransform.localToWorld(pt.x, pt.y));
    assert.ok(signedPolygonArea(flippedScreenPts) < 0);
    assert.ok(signedPolygonArea(ensureClockwisePolygon(flippedScreenPts)) > 0);
});
