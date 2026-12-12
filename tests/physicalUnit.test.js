const test = require('node:test');
const assert = require('node:assert/strict');

const {
    roundSignificant,
    formatCleanNumber,
    isIntermediateNumberDraft,
    parsePhysicalLengthInput,
    computeAdaptiveStep,
    mmToDisplayUnit,
    displayUnitToMm,
    formatUnitLabel,
} = require('../.test-dist/util/PhysicalUnit.js');

test('roundSignificant and formatCleanNumber format small decimals cleanly without scientific notation', () => {
    assert.equal(roundSignificant(0, 4), 0);
    assert.equal(roundSignificant(0.023187491, 4), 0.02319);
    assert.equal(formatCleanNumber(0, 4), '0');
    assert.equal(formatCleanNumber(0.023187491, 4), '0.02319');
    assert.equal(formatCleanNumber(0.00005, 4), '0.00005');
    assert.equal(formatCleanNumber(0.5000000001, 4), '0.5');
    assert.equal(formatCleanNumber(23.187491, 4), '23.19');
    assert.equal(formatCleanNumber(1200, 4), '1200');
});

test('isIntermediateNumberDraft accepts empty and trailing-decimal typing states', () => {
    assert.equal(isIntermediateNumberDraft(''), true);
    assert.equal(isIntermediateNumberDraft('.'), true);
    assert.equal(isIntermediateNumberDraft('0.'), true);
    assert.equal(isIntermediateNumberDraft('12.'), true);
    assert.equal(isIntermediateNumberDraft('-'), true);
    assert.equal(isIntermediateNumberDraft('0.5'), false);
    assert.equal(isIntermediateNumberDraft('.5'), false);
    assert.equal(isIntermediateNumberDraft('50um'), false);
});

test('parsePhysicalLengthInput parses bare numbers in fallback unit and explicit suffixes', () => {
    assert.deepEqual(parsePhysicalLengthInput('0.5', 'mm'), { valueMm: 0.5, explicitUnit: null });
    assert.deepEqual(parsePhysicalLengthInput('.5', 'mm'), { valueMm: 0.5, explicitUnit: null });
    assert.deepEqual(parsePhysicalLengthInput('50', 'um'), { valueMm: 0.05, explicitUnit: null });
    assert.deepEqual(parsePhysicalLengthInput('50um', 'mm'), { valueMm: 0.05, explicitUnit: 'um' });
    assert.deepEqual(parsePhysicalLengthInput('50 μm', 'mm'), { valueMm: 0.05, explicitUnit: 'um' });
    assert.deepEqual(parsePhysicalLengthInput('0.5mm', 'um'), { valueMm: 0.5, explicitUnit: 'mm' });
    assert.deepEqual(parsePhysicalLengthInput('500nm', 'mm'), { valueMm: 0.0005, explicitUnit: 'nm' });
    assert.equal(parsePhysicalLengthInput('abc', 'mm'), null);
    assert.equal(parsePhysicalLengthInput('', 'mm'), null);

    assert.equal(mmToDisplayUnit(0.05, 'um'), 50);
    assert.equal(displayUnitToMm(50, 'um'), 0.05);
});

test('computeAdaptiveStep uses reversible boundary-aware steps for px, mm, and um', () => {
    // px
    assert.equal(computeAdaptiveStep(2, 'px', 1, 'normal'), 3);
    assert.equal(computeAdaptiveStep(2, 'px', 1, 'coarse'), 12);
    assert.equal(computeAdaptiveStep(2, 'px', -1, 'fine'), 1.5);

    // mm boundaries
    assert.equal(computeAdaptiveStep(0.05, 'mm', 1, 'normal'), 0.06);
    assert.equal(computeAdaptiveStep(0.1, 'mm', -1, 'normal'), 0.09);
    assert.equal(computeAdaptiveStep(0.09, 'mm', 1, 'normal'), 0.1);
    assert.equal(computeAdaptiveStep(1, 'mm', -1, 'normal'), 0.9);
    assert.equal(computeAdaptiveStep(0.9, 'mm', 1, 'normal'), 1);
    assert.equal(computeAdaptiveStep(1, 'mm', 1, 'normal'), 1.5);
    assert.equal(computeAdaptiveStep(0.5, 'mm', 1, 'coarse'), 1.5);
    assert.equal(computeAdaptiveStep(0.5, 'mm', 1, 'fine'), 0.51);

    // um boundaries
    assert.equal(computeAdaptiveStep(10, 'um', -1, 'normal'), 9);
    assert.equal(computeAdaptiveStep(9, 'um', 1, 'normal'), 10);
    assert.equal(computeAdaptiveStep(100, 'um', -1, 'normal'), 90);
    assert.equal(computeAdaptiveStep(90, 'um', 1, 'normal'), 100);
    assert.equal(computeAdaptiveStep(50, 'um', 1, 'coarse'), 150);
    assert.equal(computeAdaptiveStep(50, 'um', 1, 'fine'), 51);

    // scale multiplier
    assert.equal(formatUnitLabel('scale'), '×');
    assert.equal(computeAdaptiveStep(1, 'scale', 1, 'normal'), 1.01);
    assert.equal(computeAdaptiveStep(1, 'scale', -1, 'normal'), 0.99);
    assert.equal(computeAdaptiveStep(1.25, 'scale', 1, 'coarse'), 1.35);
    assert.equal(computeAdaptiveStep(1.25, 'scale', -1, 'fine'), 1.249);
});
