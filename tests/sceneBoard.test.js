const test = require('node:test');
const assert = require('node:assert/strict');

const { AABB } = require('../.test-dist/util/AABB.js');
const { ChipTransform } = require('../.test-dist/scene/ChipTransform.js');
const { AffineProjection2D, computeTileLevel } = require('../.test-dist/scene/Projection2D.js');
const { BoardViewport } = require('../.test-dist/scene/BoardViewport.js');

function assertClose(actual, expected, eps = 1e-9) {
    assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be within ${eps} of ${expected}`);
}

test('ChipTransform round-trips points and AABBs between chip local and world spaces', () => {
    const transform = new ChipTransform(600, -400, 0.5);
    const localPt = { x: 1000, y: 800 };
    const worldPt = transform.localToWorld(localPt.x, localPt.y);
    assert.equal(worldPt.x, 1100);
    assert.equal(worldPt.y, 0);

    const roundTripPt = transform.worldToLocal(worldPt.x, worldPt.y);
    assertClose(roundTripPt.x, localPt.x);
    assertClose(roundTripPt.y, localPt.y);

    const localBox = new AABB(100, 200, 500, 1000);
    const worldBox = transform.localAABBToWorld(localBox);
    assert.equal(worldBox.x1, 650);
    assert.equal(worldBox.y1, -300);
    assert.equal(worldBox.x2, 850);
    assert.equal(worldBox.y2, 100);

    const roundTripBox = transform.worldAABBToLocal(worldBox);
    assertClose(roundTripBox.x1, 100);
    assertClose(roundTripBox.y1, 200);
    assertClose(roundTripBox.x2, 500);
    assertClose(roundTripBox.y2, 1000);
});

test('AffineProjection2D composes viewport and chip transforms identically to two-step mapping', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1600, getHeight: () => 900 });
    const chipTransform = new ChipTransform(600, 400, 0.5);
    const chipBoxLocal = new AABB(0, 0, 2000, 1000);

    viewport.updateBounds([{
        getWorldAABB: () => chipTransform.localAABBToWorld(chipBoxLocal),
        getScaleMinForViewport: () => (1 / 16) / chipTransform.scale,
        getScaleMaxForViewport: () => 4 / chipTransform.scale,
    }]);
    viewport.fitAll();
    viewport.setScaleAroundScreenPoint(1.25, 500, 300);
    viewport.sync();

    const chipProj = new AffineProjection2D();
    chipProj.composeFrom(viewport.worldProjection, chipTransform, 1600, 900);

    const lx = 750;
    const ly = 320;
    const worldPt = chipTransform.localToWorld(lx, ly);
    const expectedScreen = viewport.worldProjection.toScreen(worldPt.x, worldPt.y);
    const actualScreen = chipProj.toScreen(lx, ly);

    assertClose(actualScreen.x, expectedScreen.x);
    assertClose(actualScreen.y, expectedScreen.y);

    const backToLocal = chipProj.toLocal(actualScreen.x, actualScreen.y);
    assertClose(backToLocal.x, lx);
    assertClose(backToLocal.y, ly);

    assertClose(chipProj.sizeToScreen(20), viewport.worldProjection.sizeToScreen(20 * chipTransform.scale));
    assertClose(chipProj.sizeToLocal(chipProj.sizeToScreen(42)), 42);
    assert.equal(chipProj.localAABBInScreen(new AABB(700, 300, 800, 400)), true);
    assert.equal(chipProj.localAABBInScreen(new AABB(100000, 100000, 100100, 100100)), false);
});

test('BoardViewport supports single-chip fitAll, multi-chip union bounds, soft clamping, and anchor zoom', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1000, getHeight: () => 500 });

    const chipA = new ChipTransform(0, 0, 1);
    const chipB = new ChipTransform(2500, -500, 0.5);
    const itemA = {
        getWorldAABB: () => chipA.localAABBToWorld(new AABB(0, 0, 2000, 1000)),
        getScaleMinForViewport: () => 1 / 8,
        getScaleMaxForViewport: () => 4,
    };
    const itemB = {
        getWorldAABB: () => chipB.localAABBToWorld(new AABB(0, 0, 2000, 2000)), // world [2500..3500, -500..500]
        getScaleMinForViewport: () => (1 / 16) / 0.5,
        getScaleMaxForViewport: () => 4 / 0.5,
    };

    // Single chip fit
    viewport.updateBounds([itemA]);
    viewport.fitAll();
    viewport.sync();
    assertClose(viewport.getScale(), 0.5);
    const singleMid = viewport.worldProjection.toScreen(1000, 500);
    assertClose(singleMid.x, 500);
    assertClose(singleMid.y, 250);

    // Multi-chip combined bounds: [0..3500, -500..1000]
    viewport.updateBounds([itemA, itemB]);
    const combined = viewport.getContentBounds();
    assert.equal(combined.x1, 0);
    assert.equal(combined.y1, -500);
    assert.equal(combined.x2, 3500);
    assert.equal(combined.y2, 1000);
    assertClose(viewport.getScaleMax(), 8);

    // Soft boundary clamp allows panning to chip B and stops at union boundary
    viewport.moveWorld(100000, -100000);
    viewport.sync();
    const clampedCenter = viewport.worldProjection.toLocal(500, 250);
    assertClose(clampedCenter.x, 3500);
    assertClose(clampedCenter.y, -500);

    // Anchor invariance under setScaleAroundScreenPoint
    viewport.fitAll();
    viewport.sync();
    const anchorScreenX = 320;
    const anchorScreenY = 180;
    const worldBefore = viewport.worldProjection.toLocal(anchorScreenX, anchorScreenY);
    viewport.setScaleAroundScreenPoint(1.5, anchorScreenX, anchorScreenY);
    viewport.sync();
    const worldAfter = viewport.worldProjection.toLocal(anchorScreenX, anchorScreenY);
    assertClose(worldAfter.x, worldBefore.x, 1e-6);
    assertClose(worldAfter.y, worldBefore.y, 1e-6);

    // fitToWorldAABB frames target world box
    const fitted = viewport.fitToWorldAABB(new AABB(2500, -500, 3500, 500), 0);
    assert.equal(fitted, true);
    viewport.sync();
    const boxCenter = viewport.worldProjection.toScreen(3000, 0);
    assertClose(boxCenter.x, 500);
    assertClose(boxCenter.y, 250);
    assertClose(viewport.getScale(), 0.5);
});

test('computeTileLevel derives independent LOD per chip projection', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1200, getHeight: () => 800 });
    const tA = new ChipTransform(0, 0, 1);
    const tB = new ChipTransform(1000, 0, 0.25);
    viewport.updateBounds([
        { getWorldAABB: () => new AABB(0, 0, 2000, 1000), getScaleMinForViewport: () => 1 / 32, getScaleMaxForViewport: () => 16 },
    ]);
    viewport.setScaleTo(0.5);
    viewport.sync();

    const pA = new AffineProjection2D();
    const pB = new AffineProjection2D();
    pA.composeFrom(viewport.worldProjection, tA, 1200, 800); // effScale = 0.5 -> zoom 1
    pB.composeFrom(viewport.worldProjection, tB, 1200, 800); // effScale = 0.125 -> zoom 3

    assert.equal(computeTileLevel(pA.getZoom(), 5), 1);
    assert.equal(computeTileLevel(pB.getZoom(), 5), 3);
    assert.equal(computeTileLevel(pB.getZoom(), 2), 2);
});
