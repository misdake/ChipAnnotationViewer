const test = require('node:test');
const assert = require('node:assert/strict');

const { createScaleHelper, isDiscreteWheelEvent } = require('../.test-dist/scene/ScaleHelper.js');

function assertClose(actual, expected, eps = 1e-9) {
    assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be close to ${expected}`);
}

test('createScaleHelper differentiates single-chip vs multi-chip capabilities and scale labels', () => {
    const single = createScaleHelper([
        { chipScale: { isPhysical: true, mmPerPixel: 0.002 }, transform: { scale: 1 } },
    ]);
    assert.equal(single.mode, 'single-chip');
    assert.deepEqual(single.capabilities, {
        mode: 'single-chip',
        showActualSize: true,
        showPixelScaleText: true,
        snapPixelPowers: true,
    });
    assertClose(single.getActualSizeScale(), 500);
    assert.equal(single.formatScaleLabel(500), '1:1');
    assert.equal(single.formatScaleLabel(250), '1:2');
    assert.equal(single.formatScaleLabel(1000), '2:1');
    assert.equal(single.formatScaleLabel(500 * Math.SQRT1_2), '71%');
    assert.equal(single.hasPhysicalScale(), true);

    const multi = createScaleHelper([
        { chipScale: { isPhysical: true, mmPerPixel: 0.002 }, transform: { scale: 1 } },
        { chipScale: { isPhysical: false, mmPerPixel: 0.01 }, transform: { scale: 1 } },
    ]);
    assert.equal(multi.mode, 'multi-chip');
    assert.deepEqual(multi.capabilities, {
        mode: 'multi-chip',
        showActualSize: false,
        showPixelScaleText: false,
        snapPixelPowers: false,
    });
    assert.equal(multi.getActualSizeScale(), null);
    assert.equal(multi.formatScaleLabel(500), null);
    assert.equal(multi.hasPhysicalScale(), true);

    const multiNonPhysical = createScaleHelper([
        { chipScale: { isPhysical: false, mmPerPixel: 0.01 }, transform: { scale: 1 } },
        { chipScale: { isPhysical: false, mmPerPixel: 0.01 }, transform: { scale: 1 } },
    ]);
    assert.equal(multiNonPhysical.hasPhysicalScale(), false);
});

test('ScaleHelper discrete wheel detection excludes trackpad continuous scroll, diagonal scroll, and ctrl pinch', () => {
    assert.equal(isDiscreteWheelEvent({ deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: false }), true);
    assert.equal(isDiscreteWheelEvent({ deltaX: 0, deltaY: 120, deltaMode: 0, ctrlKey: false }), true);
    assert.equal(isDiscreteWheelEvent({ deltaX: 0, deltaY: -3, deltaMode: 1, ctrlKey: false }), true);
    assert.equal(isDiscreteWheelEvent({ deltaX: 0, deltaY: -12, deltaMode: 0, ctrlKey: false }), false);
    assert.equal(isDiscreteWheelEvent({ deltaX: 4, deltaY: -80, deltaMode: 0, ctrlKey: false }), false);
    assert.equal(isDiscreteWheelEvent({ deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: true }), false);
});

test('ScaleHelper discrete wheel snaps comfortably first, respects dead-zone, and then steps cleanly', () => {
    const single = createScaleHelper([
        { chipScale: { isPhysical: true, mmPerPixel: 0.002 }, transform: { scale: 1 } },
    ]);
    const zoomStep = Math.SQRT2;
    const scale1x = 500;
    const scaleSqrt2Down = 500 / Math.SQRT2; // ~70.7% pixel scale

    // From 63% (well below -1 stop), first notch up snaps onto -1 stop (70.7%)
    const snapped = single.getWheelTargetScale(500 * 0.63, { deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: false }, zoomStep);
    assertClose(snapped, scaleSqrt2Down);

    // Second notch up from -1 stop moves to 1:1 (500 px/mm)
    const steppedTo1x = single.getWheelTargetScale(snapped, { deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: false }, zoomStep);
    assertClose(steppedTo1x, scale1x);

    // Near-stop value within dead-zone (~69.5% vs 70.7%) skips tiny nudge and lands directly on 1:1
    const skippedTiny = single.getWheelTargetScale(500 * 0.695, { deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: false }, zoomStep);
    assertClose(skippedTiny, scale1x);

    // Firefox DOM_DELTA_LINE notch down from 1:1 moves cleanly to 70.7%
    const lineDown = single.getWheelTargetScale(scale1x, { deltaX: 0, deltaY: 3, deltaMode: 1, ctrlKey: false }, zoomStep);
    assertClose(lineDown, scaleSqrt2Down);

    // Continuous small trackpad wheel preserves smooth proportional zoom
    const smooth = single.getWheelTargetScale(scale1x, { deltaX: 0, deltaY: -10, deltaMode: 0, ctrlKey: false }, zoomStep);
    assertClose(smooth, scale1x * Math.pow(zoomStep, 0.1));

    // Multi-chip world +/- buttons snap onto world √2 stops and step symmetrically
    const multi = createScaleHelper([
        { chipScale: { isPhysical: true, mmPerPixel: 0.002 }, transform: { scale: 1 } },
        { chipScale: { isPhysical: true, mmPerPixel: 0.004 }, transform: { scale: 1 } },
    ]);
    const snappedMulti = multi.getNextButtonScale(10, true, zoomStep);
    assertClose(snappedMulti, Math.pow(zoomStep, 7));
    const up = multi.getNextButtonScale(snappedMulti, true, zoomStep);
    assertClose(up, 16);
    const downBack = multi.getNextButtonScale(up, false, zoomStep);
    assertClose(downBack, snappedMulti);
});
