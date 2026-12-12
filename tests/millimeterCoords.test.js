const test = require('node:test');
const assert = require('node:assert/strict');

const { computeChipScale, DEFAULT_FALLBACK_MM_PER_PIXEL } = require('../.test-dist/scene/ChipScale.js');
const { upgradeAnnotationData } = require('../.test-dist/data/AnnotationDataUpgrade.js');
const { ANNOTATION_DATA_VERSION } = require('../.test-dist/data/AnnotationVersion.js');
const { ChipTransform } = require('../.test-dist/scene/ChipTransform.js');
const { AffineProjection2D, snapNearPowerOfTwo } = require('../.test-dist/scene/Projection2D.js');
const { computeTileVertices } = require('../.test-dist/tile/TileGeometry.js');
const { BoardViewport } = require('../.test-dist/scene/BoardViewport.js');
const { AABB } = require('../.test-dist/util/AABB.js');

test('computeChipScale computes isotropic mmPerPixel conserving die area and falls back to 0.01 mm/px', () => {
    const physical = computeChipScale({
        width: 10000,
        height: 5000,
        widthMillimeter: 20,
        heightMillimeter: 10,
    });
    assert.equal(physical.isPhysical, true);
    assert.ok(Math.abs(physical.mmPerPixel - 0.002) < 1e-12);
    assert.ok(Math.abs(physical.widthMm * physical.heightMm - 200) < 1e-9);

    const fallback = computeChipScale({
        width: 4000,
        height: 3000,
        widthMillimeter: 0,
        heightMillimeter: 0,
    });
    assert.equal(fallback.isPhysical, false);
    assert.equal(fallback.mmPerPixel, DEFAULT_FALLBACK_MM_PER_PIXEL);
    assert.equal(fallback.widthMm, 40);
    assert.equal(fallback.heightMm, 30);
});

test('upgradeAnnotationData upgrades v1, v2, and v3 annotations to v4 with chips[] and camera preservation', () => {
    const scale = computeChipScale({
        width: 2000,
        height: 1000,
        widthMillimeter: 20,
        heightMillimeter: 10,
    });
    assert.equal(ANNOTATION_DATA_VERSION, 4);
    assert.ok(Math.abs(scale.mmPerPixel - 0.01) < 1e-12);

    const v1Data = {
        polylines: [{
            points: [{ x: 100, y: 200 }, { x: 500, y: 200 }],
            closed: false,
            lineWidth: { onScreen: 2, onCanvas: 4 },
            fill: false,
            fillColorName: 'red',
            fillAlphaName: '25',
            stroke: true,
            strokeColorName: 'white',
            strokeAlphaName: '100',
        }],
        texts: [{
            text: 'CU',
            colorName: 'cyan',
            alphaName: '75',
            fontSize: { onScreen: 14, onCanvas: 10 },
            x: 300,
            y: 400,
            multiline: false,
        }],
    };

    const upgraded = upgradeAnnotationData(v1Data, { chipScale: scale, chipName: 'Fiji' });
    assert.equal(upgraded.version, 4);
    assert.equal('w' in upgraded, false);
    assert.equal('h' in upgraded, false);
    assert.deepEqual(upgraded.chips, [{
        chip: 'Fiji',
        x: 0,
        y: 0,
        rotation: 0,
        w: scale.widthMm,
        h: scale.heightMm,
    }]);
    assert.deepEqual(upgraded.polylines[0].points, [{ x: 1, y: 2 }, { x: 5, y: 2 }]);
    // 20x10mm chip fitted into 1600x900 gives refPxPerMm = min(1600/20, 900/10) = 80
    // lineWidth (px): 2 + 0.04*80 = 5.2 px; fontSize (mm): 10*0.01 + 14/80 = 0.275 mm
    assert.equal(upgraded.polylines[0].lineWidth, 5.2);
    assert.equal(upgraded.texts[0].x, 3);
    assert.equal(upgraded.texts[0].y, 4);
    assert.equal(upgraded.texts[0].fontSize, 0.275);

    // v3 -> v4 preserves camera, consumes v3 w/h into chips[0], and drops top-level w/h
    const v3Upgraded = upgradeAnnotationData({
        version: 3,
        w: 15,
        h: 8,
        camera: { x1: 1, y1: 2, x2: 10, y2: 6 },
        polylines: [],
        texts: [],
    }, { chipName: 'Hawaii' });
    assert.equal(v3Upgraded.version, 4);
    assert.deepEqual(v3Upgraded.chips, [{ chip: 'Hawaii', x: 0, y: 0, rotation: 0, w: 15, h: 8 }]);
    assert.deepEqual(v3Upgraded.camera, { x1: 1, y1: 2, x2: 10, y2: 6 });
    assert.equal('w' in v3Upgraded, false);
    assert.equal('h' in v3Upgraded, false);

    // Already v4 passes through without rescaling
    const passthrough = upgradeAnnotationData(upgraded, { chipScale: scale, chipName: 'Fiji' });
    assert.equal(passthrough.polylines[0].points[0].x, 1);

    // Upgrading v2 without chipScale fails explicitly
    assert.throws(() => upgradeAnnotationData({ version: 2, polylines: [], texts: [] }), /chipScale/);

    // Early v4 payload with camera + legacy { onScreen, onCanvas } converts using camera fitted to 1600x900
    const earlyV4 = upgradeAnnotationData({
        version: 4,
        chips: [{ chip: 'Fiji', x: 0, y: 0, rotation: 0, w: 26.5, h: 22.5 }],
        camera: { x1: 6, y1: 3, x2: 14, y2: 12 }, // 8x9 mm -> refPxPerMm = min(1600/8, 900/9) = 100
        polylines: [{
            points: [{ x: 7, y: 4 }, { x: 9, y: 4 }],
            closed: false,
            lineWidth: { onScreen: 4, onCanvas: 0 },
            fill: false,
            fillColor: 0,
            stroke: true,
            strokeColor: 0xffffffff,
        }],
        texts: [{
            text: 'CU',
            color: 0xffffffff,
            fontSize: { onScreen: 10, onCanvas: 0.6 },
            x: 8,
            y: 5,
            multiline: false,
        }],
    });
    assert.equal(earlyV4.polylines[0].lineWidth, 4);
    assert.equal(earlyV4.texts[0].fontSize, 0.7);
    const earlyV4Repeat = upgradeAnnotationData(earlyV4);
    assert.equal(earlyV4Repeat.polylines[0].lineWidth, 4);
    assert.equal(earlyV4Repeat.texts[0].fontSize, 0.7);

    // v3 -> v4 preserves flipX and normalizes flipY into canonical (rotation, flipX), plus fixed lock
    const mirroredUpgrade = upgradeAnnotationData({
        version: 3,
        chips: [
            { chip: 'A', x: 0, y: 0, rotation: 1, flipX: true, fixed: true },
            { chip: 'B', x: 2.5, y: -1.5, rotation: 0, flipY: true, fixed: false },
        ],
        polylines: [],
        texts: [],
    });
    assert.deepEqual(mirroredUpgrade.chips, [
        { chip: 'A', x: 0, y: 0, rotation: 1, flipX: true, fixed: true },
        { chip: 'B', x: 2.5, y: -1.5, rotation: 2, flipX: true },
    ]);

    // v4 normalizes per-chip masks and migrates legacy top-level masks onto chips[0] in chip-local coordinates
    const perChipV4 = upgradeAnnotationData({
        version: 4,
        chips: [{
            chip: 'A',
            x: 0,
            y: 0,
            rotation: 0,
            masks: [
                { points: [{ x: 1, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 4 }], enabled: true },
                { points: [{ x: 2, y: 2 }, { x: 3, y: 2 }] }, // invalid (< 3 points)
                { points: [{ x: 6, y: 2 }, { x: 9, y: 2 }, { x: 9, y: 6 }, { x: 6, y: 6 }], enabled: false },
            ],
        }],
        polylines: [],
        texts: [],
    });
    assert.deepEqual(perChipV4.chips[0].masks, [
        { points: [{ x: 1, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 4 }] },
    ]);

    const legacyTopMaskV4 = upgradeAnnotationData({
        version: 4,
        chips: [{ chip: 'A', x: 10, y: 5, rotation: 1, flipX: true }],
        masks: [
            { points: [{ x: 5, y: 5 }, { x: 10, y: 5 }, { x: 10, y: 10 }, { x: 5, y: 10 }] },
        ],
        polylines: [],
        texts: [],
    });
    assert.equal('masks' in legacyTopMaskV4, false);
    assert.equal(legacyTopMaskV4.chips[0].masks.length, 1);
    const localTx = new ChipTransform(10, 5, 1, 1, true);
    const roundTripped = legacyTopMaskV4.chips[0].masks[0].points.map(pt => localTx.localToWorld(pt.x, pt.y));
    assert.ok(Math.abs(roundTripped[0].x - 5) < 1e-9 && Math.abs(roundTripped[0].y - 5) < 1e-9);
    assert.ok(Math.abs(roundTripped[2].x - 10) < 1e-9 && Math.abs(roundTripped[2].y - 10) < 1e-9);

    // listed flag: omits listed: true, preserves listed: false alongside another listed chip, and enforces at least one listed chip
    const listedV4 = upgradeAnnotationData({
        version: 4,
        chips: [
            { chip: 'A', x: 0, y: 0, rotation: 0, listed: true },
            { chip: 'B', x: 1, y: 0, rotation: 0, listed: false },
        ],
        polylines: [],
        texts: [],
    });
    assert.deepEqual(listedV4.chips, [
        { chip: 'A', x: 0, y: 0, rotation: 0 },
        { chip: 'B', x: 1, y: 0, rotation: 0, listed: false },
    ]);

    const allUnlistedV4 = upgradeAnnotationData({
        version: 4,
        chips: [
            { chip: 'A', x: 0, y: 0, rotation: 0, listed: false },
            { chip: 'B', x: 1, y: 0, rotation: 0, listed: false },
        ],
        polylines: [],
        texts: [],
    });
    assert.deepEqual(allUnlistedV4.chips, [
        { chip: 'A', x: 0, y: 0, rotation: 0 },
        { chip: 'B', x: 1, y: 0, rotation: 0, listed: false },
    ]);

    // per-chip scale normalization: omits 1, preserves non-1 clamped to [0.01, 100], ignores invalid values
    const scaledV4 = upgradeAnnotationData({
        version: 4,
        chips: [
            { chip: 'A', x: 0, y: 0, rotation: 0, scale: 1 },
            { chip: 'B', x: 10, y: 0, rotation: 0, scale: 1.25 },
            { chip: 'C', x: 20, y: 0, rotation: 0, scale: -3 },
            { chip: 'D', x: 30, y: 0, rotation: 0, scale: 500 },
        ],
        polylines: [],
        texts: [],
    });
    assert.deepEqual(scaledV4.chips, [
        { chip: 'A', x: 0, y: 0, rotation: 0 },
        { chip: 'B', x: 10, y: 0, rotation: 0, scale: 1.25 },
        { chip: 'C', x: 20, y: 0, rotation: 0 },
        { chip: 'D', x: 30, y: 0, rotation: 0, scale: 100 },
    ]);
});

test('dual annotationProjection and tileProjection align chip pixels and mm bounds across all quarter-turn rotations', () => {
    const chip = { width: 4096, height: 2048, widthMillimeter: 20, heightMillimeter: 10 };
    const scale = computeChipScale(chip);
    const viewport = new BoardViewport();
    viewport.attach({ getWidth: () => 1600, getHeight: () => 1000 });

    const pixelToMm = new ChipTransform(0, 0, scale.mmPerPixel, 0);
    for (const rot of [0, 1, 2, 3]) {
        const chipTransform = new ChipTransform(10, 5, 1, rot);
        const mmBounds = chipTransform.localAABBToWorld(new AABB(0, 0, scale.widthMm, scale.heightMm));
        viewport.updateBounds([{
            getWorldAABB: () => mmBounds,
            getScaleMinForViewport: () => 1 / (16 * scale.mmPerPixel),
            getScaleMaxForViewport: () => 4 / scale.mmPerPixel,
        }]);
        viewport.fitAll();
        viewport.sync();

        const annotationProj = new AffineProjection2D();
        annotationProj.composeFrom(viewport.worldProjection, chipTransform, 1600, 1000);

        const tileProj = new AffineProjection2D();
        tileProj.composeFrom(annotationProj, pixelToMm, 1600, 1000);

        assert.ok(Math.abs(tileProj.getScale() - annotationProj.getScale() * scale.mmPerPixel) < 1e-12);

        const mmOrigin = annotationProj.toScreen(0, 0);
        const pxOrigin = tileProj.toScreen(0, 0);
        assert.ok(Math.hypot(mmOrigin.x - pxOrigin.x, mmOrigin.y - pxOrigin.y) < 1e-9);

        const mmFar = annotationProj.toScreen(scale.widthMm, scale.heightMm);
        const pxFar = tileProj.toScreen(chip.width, chip.height);
        assert.ok(Math.hypot(mmFar.x - pxFar.x, mmFar.y - pxFar.y) < 1e-9);
    }
});

test('snapNearPowerOfTwo snaps near-exact scales and prevents half-integer tile seam jitter', () => {
    assert.equal(snapNearPowerOfTwo(1 + 2.22e-16), 1);
    assert.equal(snapNearPowerOfTwo(1 - 1.11e-16), 1);
    assert.equal(snapNearPowerOfTwo(0.5 + 1e-15), 0.5);
    assert.equal(snapNearPowerOfTwo(2 - 1e-15), 2);
    assert.equal(snapNearPowerOfTwo(0.25 + 1e-15), 0.25);

    const mmPerPixel = Math.sqrt((23.7 * 17.3) / (19200 * 14000));
    const roundTrip = (1 / mmPerPixel) * mmPerPixel;
    assert.equal(snapNearPowerOfTwo(roundTrip), 1);

    assert.equal(snapNearPowerOfTwo(1.000001), 1.000001);
    assert.equal(snapNearPowerOfTwo(Math.SQRT2), Math.SQRT2);
    assert.equal(snapNearPowerOfTwo(0), 0);
    assert.equal(snapNearPowerOfTwo(-1), -1);
    assert.ok(Number.isNaN(snapNearPowerOfTwo(NaN)));
    assert.equal(snapNearPowerOfTwo(Infinity), Infinity);

    const proj = new AffineProjection2D();
    proj.set(snapNearPowerOfTwo(1 - 1.11e-16), 0.5, 0.5, 1600, 1000, 0);
    const out = [];
    computeTileVertices(proj, 64, 512, true, out);
    assert.equal(out.length, 65);
    for (let i = 0; i < 64; i++) {
        assert.equal(out[i + 1] - out[i], 512);
    }
});

test('upgradeAnnotationData converts upgraded lineWidth and fontSize to 4 significant digits while keeping full point precision', () => {
    const scale = computeChipScale({
        width: 19200,
        height: 14000,
        widthMillimeter: 23.7,
        heightMillimeter: 17.3,
    });
    const refPxPerMm = Math.min(1600 / scale.widthMm, 900 / scale.heightMm);
    const rawLineWidth = 2 + 3 * scale.mmPerPixel * refPxPerMm;
    const rawFontSize = 17 * scale.mmPerPixel;
    const rawPtX = 1234 * scale.mmPerPixel;
    assert.ok(String(rawLineWidth).length > 10);

    const upgraded = upgradeAnnotationData({
        version: 2,
        polylines: [{
            points: [{ x: 1234, y: 567 }],
            closed: false,
            lineWidth: { onScreen: 2, onCanvas: 3 },
            fill: false,
            fillColor: 0,
            stroke: true,
            strokeColor: 0xffffffff,
        }],
        texts: [{
            text: 'CPU',
            color: 0xffffffff,
            fontSize: { onScreen: 0, onCanvas: 17 },
            x: 1234,
            y: 567,
            multiline: false,
        }],
    }, { chipScale: scale, chipName: 'TestDie' });

    assert.equal(upgraded.polylines[0].lineWidth, Number(rawLineWidth.toPrecision(4)));
    assert.equal(upgraded.texts[0].fontSize, Number(rawFontSize.toPrecision(4)));
    assert.equal(upgraded.polylines[0].points[0].x, rawPtX);
    assert.equal(upgraded.texts[0].x, rawPtX);
});
