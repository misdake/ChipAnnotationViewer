const test = require('node:test');
const assert = require('node:assert/strict');

const { computeChipScale, DEFAULT_FALLBACK_MM_PER_PIXEL } = require('../.test-dist/scene/ChipScale.js');
const { upgradeAnnotationData } = require('../.test-dist/data/AnnotationDataUpgrade.js');
const { ANNOTATION_DATA_VERSION } = require('../.test-dist/data/AnnotationVersion.js');
const { ChipTransform } = require('../.test-dist/scene/ChipTransform.js');
const { AffineProjection2D } = require('../.test-dist/scene/Projection2D.js');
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

test('upgradeAnnotationData upgrades v1 and v2 annotations to millimeter v3 with w/h metadata', () => {
    const scale = computeChipScale({
        width: 2000,
        height: 1000,
        widthMillimeter: 20,
        heightMillimeter: 10,
    });
    assert.equal(ANNOTATION_DATA_VERSION, 3);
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

    const upgraded = upgradeAnnotationData(v1Data, scale);
    assert.equal(upgraded.version, 3);
    assert.equal(upgraded.w, scale.widthMm);
    assert.equal(upgraded.h, scale.heightMm);
    assert.deepEqual(upgraded.polylines[0].points, [{ x: 1, y: 2 }, { x: 5, y: 2 }]);
    assert.equal(upgraded.polylines[0].lineWidth.onScreen, 2);
    assert.ok(Math.abs(upgraded.polylines[0].lineWidth.onCanvas - 0.04) < 1e-12);
    assert.equal(upgraded.texts[0].x, 3);
    assert.equal(upgraded.texts[0].y, 4);
    assert.equal(upgraded.texts[0].fontSize.onScreen, 14);
    assert.ok(Math.abs(upgraded.texts[0].fontSize.onCanvas - 0.1) < 1e-12);

    // Already v3 passes through without rescaling
    const passthrough = upgradeAnnotationData(upgraded, scale);
    assert.equal(passthrough.polylines[0].points[0].x, 1);

    // Upgrading v2 without chipScale fails explicitly
    assert.throws(() => upgradeAnnotationData({ version: 2, polylines: [], texts: [] }), /chipScale/);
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
