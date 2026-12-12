const test = require('node:test');
const assert = require('node:assert/strict');

const { AABB } = require('../.test-dist/util/AABB.js');
const { ChipTransform, normalizeChipScale, normalizeQuarterTurns } = require('../.test-dist/scene/ChipTransform.js');
const { computeEffectiveMaskBounds, prepareMaskPolygons } = require('../.test-dist/scene/MaskGeometry.js');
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

test('ChipTransform supports 90-degree multiple rotations and normalized AABBs', () => {
    assert.equal(normalizeQuarterTurns(-1), 3);
    assert.equal(normalizeQuarterTurns(5), 1);
    assert.equal(normalizeQuarterTurns(NaN), 0);

    // Rotate 2000x1000 chip 90deg CW around its center (1000, 500) -> center remains (1000, 500)
    const transform = new ChipTransform(1500, 0, 1, 1);
    assert.equal(transform.rotation, 1);

    const centerWorld = transform.localToWorld(1000, 500);
    assertClose(centerWorld.x, 1000);
    assertClose(centerWorld.y, 1000);

    const topLeftWorld = transform.localToWorld(0, 0);
    assertClose(topLeftWorld.x, 1500);
    assertClose(topLeftWorld.y, 0);

    const bottomRightWorld = transform.localToWorld(2000, 1000);
    assertClose(bottomRightWorld.x, 500);
    assertClose(bottomRightWorld.y, 2000);

    for (const rot of [0, 1, 2, 3]) {
        const t = new ChipTransform(320, -180, 0.5, rot);
        const pt = t.localToWorld(640, 210);
        const back = t.worldToLocal(pt.x, pt.y);
        assertClose(back.x, 640);
        assertClose(back.y, 210);

        const localBox = new AABB(100, 200, 900, 600);
        const worldBox = t.localAABBToWorld(localBox);
        assert.ok(worldBox.x1 <= worldBox.x2);
        assert.ok(worldBox.y1 <= worldBox.y2);
        const backBox = t.worldAABBToLocal(worldBox);
        assertClose(backBox.x1, localBox.x1);
        assertClose(backBox.y1, localBox.y1);
        assertClose(backBox.x2, localBox.x2);
        assertClose(backBox.y2, localBox.y2);
    }

    transform.rotateBy(-2);
    assert.equal(transform.rotation, 3);
    transform.setRotation(10);
    assert.equal(transform.rotation, 2);
});

test('AffineProjection2D composes rotated ChipTransform cleanly for points, matrices, deltas, and culling', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1200, getHeight: () => 800 });

    const chipTransform = new ChipTransform(2000, 0, 1, 1);
    const chipBoxLocal = new AABB(0, 0, 2000, 1000); // world AABB: [1000..2000, 0..2000]
    viewport.updateBounds([{
        getWorldAABB: () => chipTransform.localAABBToWorld(chipBoxLocal),
        getScaleMinForViewport: () => 1 / 16,
        getScaleMaxForViewport: () => 4,
    }]);
    viewport.fitAll();
    viewport.sync();

    assertClose(viewport.getScale(), 800 / 2000);

    for (const rot of [1, 2, 3]) {
        const t = new ChipTransform(600, 400, 0.5, rot);
        const proj = new AffineProjection2D();
        proj.composeFrom(viewport.worldProjection, t, 1200, 800);
        assert.equal(proj.getRotation(), rot);

        const lx = 420;
        const ly = 130;
        const expected = viewport.worldProjection.toScreen(...Object.values(t.localToWorld(lx, ly)));
        const actual = proj.toScreen(lx, ly);
        assertClose(actual.x, expected.x);
        assertClose(actual.y, expected.y);

        const m = proj.getMatrix();
        assertClose(m.a * lx + m.c * ly + m.e, actual.x);
        assertClose(m.b * lx + m.d * ly + m.f, actual.y);

        const back = proj.toLocal(actual.x, actual.y);
        assertClose(back.x, lx);
        assertClose(back.y, ly);

        const dScreenX = 30;
        const dScreenY = -12;
        const dLocal = proj.screenDeltaToLocal(dScreenX, dScreenY);
        const shifted = proj.toScreen(lx + dLocal.x, ly + dLocal.y);
        assertClose(shifted.x - actual.x, dScreenX);
        assertClose(shifted.y - actual.y, dScreenY);
    }

    const rotatedProj = new AffineProjection2D();
    rotatedProj.composeFrom(viewport.worldProjection, chipTransform, 1200, 800);
    assert.equal(rotatedProj.localAABBInScreen(new AABB(100, 100, 500, 400)), true);
    assert.equal(rotatedProj.localAABBInScreen(new AABB(-50000, -50000, -49000, -49000)), false);

    viewport.setCenterWorld(1200, 600);
    viewport.sync();
    const centerWorld = viewport.worldProjection.toLocal(600, 400);
    assertClose(centerWorld.x, 1200);
    assertClose(centerWorld.y, 600);
});

test('single-chip rotation aligns world AABB top-left to (0, 0) while keeping zoomed anchor centered', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1200, getHeight: () => 800 });

    const widthMm = 24.1;
    const heightMm = 15.8;
    const localBox = new AABB(0, 0, widthMm, heightMm);
    const chipTransform = new ChipTransform(0, 0, 1, 0);

    const anchorChipLocal = { x: 6.4, y: 11.2 };

    for (const rot of [1, 2, 3, 0]) {
        chipTransform.setRotation(rot);
        chipTransform.alignLocalAABBTopLeftTo(localBox, 0, 0);
        const worldBox = chipTransform.localAABBToWorld(localBox);
        assertClose(worldBox.x1, 0);
        assertClose(worldBox.y1, 0);
        const expectedW = (rot & 1) === 1 ? heightMm : widthMm;
        const expectedH = (rot & 1) === 1 ? widthMm : heightMm;
        assertClose(worldBox.x2, expectedW);
        assertClose(worldBox.y2, expectedH);

        viewport.updateBounds([{
            getWorldAABB: () => worldBox,
            getScaleMinForViewport: () => 1,
            getScaleMaxForViewport: () => 500,
        }]);
        viewport.setScaleTo(120);
        const worldAnchor = chipTransform.localToWorld(anchorChipLocal.x, anchorChipLocal.y);
        viewport.setCenterWorld(worldAnchor.x, worldAnchor.y);
        viewport.sync();

        const chipProj = new AffineProjection2D();
        chipProj.composeFrom(viewport.worldProjection, chipTransform, 1200, 800);
        const screenPt = chipProj.toScreen(anchorChipLocal.x, anchorChipLocal.y);
        assertClose(screenPt.x, 600);
        assertClose(screenPt.y, 400);
    }
});

test('world-space annotation projection decouples annotations from chip rotation while preserving world coordinates', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1200, getHeight: () => 800 });

    const widthMm = 20;
    const heightMm = 10;
    const localBox = new AABB(0, 0, widthMm, heightMm);
    const chipTransform = new ChipTransform(0, 0, 1, 0);
    viewport.updateBounds([{
        getWorldAABB: () => chipTransform.localAABBToWorld(localBox),
        getScaleMinForViewport: () => 1,
        getScaleMaxForViewport: () => 500,
    }]);
    viewport.setScaleTo(40);
    viewport.setCenterWorld(5, 5);
    viewport.sync();

    const annotationWorldPt = { x: 4, y: 3 };
    const screenBeforeRotate = viewport.worldProjection.toScreen(annotationWorldPt.x, annotationWorldPt.y);

    chipTransform.setRotation(1);
    chipTransform.alignLocalAABBTopLeftTo(localBox, 0, 0);
    const rotatedChipWorldBox = chipTransform.localAABBToWorld(localBox);
    assertClose(rotatedChipWorldBox.x1, 0);
    assertClose(rotatedChipWorldBox.y1, 0);
    assertClose(rotatedChipWorldBox.x2, 10);
    assertClose(rotatedChipWorldBox.y2, 20);

    viewport.updateBounds([{
        getWorldAABB: () => rotatedChipWorldBox,
        getScaleMinForViewport: () => 1,
        getScaleMaxForViewport: () => 500,
    }]);
    viewport.setCenterWorld(5, 5);
    viewport.sync();

    const screenAfterRotate = viewport.worldProjection.toScreen(annotationWorldPt.x, annotationWorldPt.y);
    assertClose(screenAfterRotate.x, screenBeforeRotate.x);
    assertClose(screenAfterRotate.y, screenBeforeRotate.y);
    const roundTrip = viewport.worldProjection.toLocal(screenAfterRotate.x, screenAfterRotate.y);
    assertClose(roundTrip.x, annotationWorldPt.x);
    assertClose(roundTrip.y, annotationWorldPt.y);
});

test('ChipTransform and AffineProjection2D support all 8 D4 orientations (rotation + Flip X/Y)', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1200, getHeight: () => 800 });
    const localBox = new AABB(0, 0, 20, 10);

    // D4 algebraic checks: Flip X -> Flip X = identity; Flip X + Flip Y = 180 deg rotation
    for (const startRot of [0, 1, 2, 3]) {
        for (const startFlip of [false, true]) {
            const t = new ChipTransform(0, 0, 1, startRot, startFlip);
            const sample = t.localToWorld(4, 7);

            t.flipWorldX();
            t.flipWorldX();
            assert.equal(t.rotation, startRot);
            assert.equal(t.flipX, startFlip);
            assertClose(t.localToWorld(4, 7).x, sample.x);
            assertClose(t.localToWorld(4, 7).y, sample.y);

            const expected180 = new ChipTransform(0, 0, 1, startRot, startFlip);
            expected180.rotateBy(2);
            const flipBoth = new ChipTransform(0, 0, 1, startRot, startFlip);
            flipBoth.flipWorldX();
            flipBoth.flipWorldY();
            assert.equal(flipBoth.rotation, expected180.rotation);
            assert.equal(flipBoth.flipX, expected180.flipX);
        }
    }

    // Round-trips, top-left (0,0) alignment, and composed projection across all 8 D4 states
    for (const rot of [0, 1, 2, 3]) {
        for (const flipX of [false, true]) {
            const t = new ChipTransform(0, 0, 1, rot, flipX);
            t.alignLocalAABBTopLeftTo(localBox, 0, 0);
            const worldBox = t.localAABBToWorld(localBox);
            assertClose(worldBox.x1, 0);
            assertClose(worldBox.y1, 0);
            assertClose(worldBox.x2, (rot & 1) === 1 ? 10 : 20);
            assertClose(worldBox.y2, (rot & 1) === 1 ? 20 : 10);

            viewport.updateBounds([{
                getWorldAABB: () => worldBox,
                getScaleMinForViewport: () => 1,
                getScaleMaxForViewport: () => 500,
            }]);
            viewport.fitAll();
            viewport.sync();

            const proj = new AffineProjection2D();
            proj.composeFrom(viewport.worldProjection, t, 1200, 800);
            assert.equal(proj.getRotation(), rot);
            assert.equal(proj.getFlipX(), flipX);

            const lx = 6.25;
            const ly = 3.5;
            const wPt = t.localToWorld(lx, ly);
            const expectedScreen = viewport.worldProjection.toScreen(wPt.x, wPt.y);
            const actualScreen = proj.toScreen(lx, ly);
            assertClose(actualScreen.x, expectedScreen.x);
            assertClose(actualScreen.y, expectedScreen.y);

            const m = proj.getMatrix();
            assertClose(m.a * lx + m.c * ly + m.e, actualScreen.x);
            assertClose(m.b * lx + m.d * ly + m.f, actualScreen.y);

            const backLocal = proj.toLocal(actualScreen.x, actualScreen.y);
            assertClose(backLocal.x, lx);
            assertClose(backLocal.y, ly);

            const deltaLocal = proj.screenDeltaToLocal(18, -9);
            const shifted = proj.toScreen(lx + deltaLocal.x, ly + deltaLocal.y);
            assertClose(shifted.x - actualScreen.x, 18);
            assertClose(shifted.y - actualScreen.y, -9);
        }
    }
});

test('BoardViewport allows oversized camera bounds for pan and contain-fit while fitAll preserves chip fit', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1000, getHeight: () => 500 });

    const chipBounds = new AABB(0, 0, 20, 10);
    viewport.updateBounds([{
        getWorldAABB: () => chipBounds,
        getScaleMinForViewport: () => 50,
        getScaleMaxForViewport: () => 500,
    }]);

    // Chip fitScale = min(1000/20, 500/10) = 50 px/mm
    viewport.fitAll();
    viewport.sync();
    assertClose(viewport.getFitScale(), 50);
    assertClose(viewport.getScale(), 50);

    // Camera extends beyond chip bounds: [-10, -5, 50, 25] (60 x 30 mm -> 16.6667 px/mm)
    const oversizedCamera = new AABB(-10, -5, 50, 25);
    viewport.setExtraBounds(oversizedCamera);
    assert.equal(viewport.fitToWorldAABB(oversizedCamera, 0), true);
    viewport.sync();
    assertClose(viewport.getScale(), 500 / 30);

    const centerWorld = viewport.worldProjection.toLocal(500, 250);
    assertClose(centerWorld.x, 20);
    assertClose(centerWorld.y, 10);

    // Can pan outside chip bounds to the extended camera corner (-10, -5)
    viewport.setCenterWorld(-10, -5);
    viewport.sync();
    const extendedCenter = viewport.worldProjection.toLocal(500, 250);
    assertClose(extendedCenter.x, -10);
    assertClose(extendedCenter.y, -5);

    // fitAll still frames only the chip itself
    viewport.fitAll();
    viewport.sync();
    assertClose(viewport.getScale(), 50);
});

test('BoardViewport.setFitBounds fits cropped region while keeping full chip pan bounds', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1000, getHeight: () => 500 });

    const chipBounds = new AABB(0, 0, 20, 10);
    viewport.updateBounds([{
        getWorldAABB: () => chipBounds,
        getScaleMinForViewport: () => 25,
        getScaleMaxForViewport: () => 500,
    }]);

    // Active mask crops fit view to [2..12, 1..6] (10 x 5 mm -> 100 px/mm)
    viewport.setFitBounds(new AABB(2, 1, 12, 6));
    viewport.fitAll();
    viewport.sync();
    assertClose(viewport.getFitScale(), 100);
    assertClose(viewport.getScale(), 100);

    const centerWorld = viewport.worldProjection.toLocal(500, 250);
    assertClose(centerWorld.x, 7);
    assertClose(centerWorld.y, 3.5);

    // Full chip bounds remain pannable when editing masks
    viewport.setCenterWorld(18, 9);
    viewport.sync();
    const pannedCenter = viewport.worldProjection.toLocal(500, 250);
    assertClose(pannedCenter.x, 18);
    assertClose(pannedCenter.y, 9);

    // Clearing fitBounds restores full-chip fitAll
    viewport.setFitBounds(null);
    viewport.fitAll();
    viewport.sync();
    assertClose(viewport.getScale(), 50);
});

test('Chip translation preserves rotated/flipped world bounds and interacts with Mask fitBounds', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1000, getHeight: () => 500 });

    const localChip = new AABB(0, 0, 20, 10);
    const chipTransform = new ChipTransform(0, 0, 1, 1, true);
    chipTransform.alignLocalAABBTopLeftTo(localChip, 0, 0);
    // Translate chip top-left from (0, 0) to (12, 8): world AABB becomes [12..22, 8..28]
    chipTransform.alignLocalAABBTopLeftTo(localChip, 12, 8);
    const worldBox = chipTransform.localAABBToWorld(localChip);
    assertClose(worldBox.x1, 12);
    assertClose(worldBox.y1, 8);
    assertClose(worldBox.x2, 22);
    assertClose(worldBox.y2, 28);

    viewport.updateBounds([{
        getWorldAABB: () => worldBox,
        getScaleMinForViewport: () => 10,
        getScaleMaxForViewport: () => 500,
    }]);
    viewport.setFitBounds(new AABB(14, 10, 22, 14));
    viewport.fitAll();
    viewport.sync();
    const fitCenter = viewport.worldProjection.toLocal(500, 250);
    assertClose(fitCenter.x, 18);
    assertClose(fitCenter.y, 12);
});

test('BoardViewport.setPanBounds clamps panning and zoom-out to masked area when exterior is hidden', () => {
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1000, getHeight: () => 500 });

    const chipBounds = new AABB(0, 0, 20, 10);
    viewport.updateBounds([{
        getWorldAABB: () => chipBounds,
        getScaleMinForViewport: () => 5,
        getScaleMaxForViewport: () => 500,
    }]);

    const maskedBounds = new AABB(2, 1, 12, 6);
    viewport.setFitBounds(maskedBounds);
    viewport.setPanBounds(maskedBounds);
    viewport.fitAll();
    viewport.sync();

    assertClose(viewport.getFitScale(), 100);
    assertClose(viewport.getScaleMin(), 50);

    // Panning toward masked-out exterior clamps inside maskedBounds [2..12, 1..6]
    viewport.setCenterWorld(18, 9);
    viewport.sync();
    const clampedCenter = viewport.worldProjection.toLocal(500, 250);
    assertClose(clampedCenter.x, 12);
    assertClose(clampedCenter.y, 6);

    // Initial View (extraBounds) extending outside panBounds remains reachable
    viewport.setExtraBounds(new AABB(10, 4, 24, 12));
    viewport.setCenterWorld(20, 10);
    viewport.sync();
    const extendedCenter = viewport.worldProjection.toLocal(500, 250);
    assertClose(extendedCenter.x, 20);
    assertClose(extendedCenter.y, 10);

    // Clearing panBounds (e.g. focused chip edit in Chip mode) restores full-chip pan and zoom floor
    viewport.setExtraBounds(null);
    viewport.setPanBounds(null);
    assertClose(viewport.getScaleMin(), 5);
    viewport.setCenterWorld(18, 9);
    viewport.sync();
    const restoredCenter = viewport.worldProjection.toLocal(500, 250);
    assertClose(restoredCenter.x, 18);
    assertClose(restoredCenter.y, 9);
});

test('chip scale normalization and effective-top-left anchoring keep unmasked and masked cores pinned', () => {
    assert.equal(normalizeChipScale(undefined), 1);
    assert.equal(normalizeChipScale(-2), 1);
    assert.equal(normalizeChipScale(1 + 1e-8), 1);
    assert.equal(normalizeChipScale(0.001), 0.01);
    assert.equal(normalizeChipScale(500), 100);
    assert.equal(normalizeChipScale(1.185), 1.185);

    const localChip = new AABB(0, 0, 20, 10);
    // Unmasked chip aligned at (5, 3), rotated 90 deg -> visible width=10, height=20
    const rotated = new ChipTransform(0, 0, 1, 1);
    rotated.alignLocalAABBTopLeftTo(localChip, 5, 3);
    const beforeBox = rotated.localAABBToWorld(localChip);
    assertClose(beforeBox.x1, 5);
    assertClose(beforeBox.y1, 3);

    rotated.setScale(1.25);
    const afterUncompensated = rotated.localAABBToWorld(localChip);
    rotated.moveWorld(beforeBox.x1 - afterUncompensated.x1, beforeBox.y1 - afterUncompensated.y1);
    const afterAnchored = rotated.localAABBToWorld(localChip);
    assertClose(afterAnchored.x1, 5);
    assertClose(afterAnchored.y1, 3);
    assertClose(afterAnchored.x2, 5 + 10 * 1.25);
    assertClose(afterAnchored.y2, 3 + 20 * 1.25);

    // Masked sub-region [8..12, 4..6] pinned at world top-left while scaling 1x -> 1.5x
    const preparedMasks = prepareMaskPolygons([{
        points: [
            { x: 8, y: 4 },
            { x: 12, y: 4 },
            { x: 12, y: 6 },
            { x: 8, y: 6 },
        ],
    }]);
    const maskedLocal = computeEffectiveMaskBounds(localChip, preparedMasks);
    const maskedTx = new ChipTransform(10, 2, 1, 0);
    const maskBefore = maskedTx.localAABBToWorld(maskedLocal);
    maskedTx.setScale(1.5);
    const maskUncompensated = maskedTx.localAABBToWorld(maskedLocal);
    maskedTx.moveWorld(maskBefore.x1 - maskUncompensated.x1, maskBefore.y1 - maskUncompensated.y1);
    const maskAfter = maskedTx.localAABBToWorld(maskedLocal);
    assertClose(maskAfter.x1, maskBefore.x1);
    assertClose(maskAfter.y1, maskBefore.y1);
    assertClose(maskAfter.x2 - maskAfter.x1, 4 * 1.5);
    assertClose(maskAfter.y2 - maskAfter.y1, 2 * 1.5);
});
