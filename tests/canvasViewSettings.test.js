const test = require('node:test');
const assert = require('node:assert/strict');

const {
    areCanvasViewSettingsEqual,
    CANVAS_VIEW_SETTINGS_STORAGE_KEY,
    computeGridSpec,
    computeScaleBar,
    createDefaultCanvasViewSettings,
    formatPhysicalLength,
    loadCanvasViewSettings,
    normalizeCanvasViewSettings,
    parseHexColorNumber,
    saveCanvasViewSettings,
} = require('../.test-dist/render/CanvasViewSettings.js');

test('normalizeCanvasViewSettings validates colors, enums, bounds, and storage persistence', () => {
    const defaults = createDefaultCanvasViewSettings();
    assert.equal(defaults.backgroundColor, '#000000');
    assert.equal(defaults.grid.enabled, false);
    assert.equal(defaults.scaleBar.enabled, true);

    const normalized = normalizeCanvasViewSettings({
        backgroundColor: '  #1E293B ',
        grid: {
            enabled: true,
            layer: 'foreground',
            spacingMode: 'fixed',
            fixedSpacingMm: 0.0001,
            style: 'dashed',
            color: 'not-a-color',
            opacity: 2,
            showSubgrid: false,
        },
        scaleBar: { enabled: false },
    });

    assert.equal(normalized.backgroundColor, '#1e293b');
    assert.equal(normalized.grid.enabled, true);
    assert.equal(normalized.grid.layer, 'foreground');
    assert.equal(normalized.grid.spacingMode, 'fixed');
    assert.equal(normalized.grid.fixedSpacingMm, 0.001);
    assert.equal(normalized.grid.style, 'dashed');
    assert.equal(normalized.grid.color, defaults.grid.color);
    assert.equal(normalized.grid.opacity, 1);
    assert.equal(normalized.grid.showSubgrid, false);
    assert.equal(normalized.scaleBar.enabled, false);

    assert.equal(parseHexColorNumber('#0f172a'), 0x0f172a);
    assert.equal(parseHexColorNumber('invalid', 0x123456), 0x123456);

    const store = new Map();
    const mockStorage = {
        getItem: key => (store.has(key) ? store.get(key) : null),
        setItem: (key, val) => store.set(key, val),
    };
    saveCanvasViewSettings(normalized, mockStorage);
    assert.ok(store.has(CANVAS_VIEW_SETTINGS_STORAGE_KEY));
    const loaded = loadCanvasViewSettings(mockStorage);
    assert.deepEqual(loaded, normalized);

    store.set(CANVAS_VIEW_SETTINGS_STORAGE_KEY, '{bad-json');
    assert.deepEqual(loadCanvasViewSettings(mockStorage), defaults);

    assert.equal(areCanvasViewSettingsEqual(defaults, createDefaultCanvasViewSettings()), true);
    assert.equal(areCanvasViewSettingsEqual(normalized, {
        ...normalized,
        grid: { ...normalized.grid, opacity: normalized.grid.opacity + 1e-11 },
    }), true);
    assert.equal(areCanvasViewSettingsEqual(normalized, defaults), false);
    assert.equal(areCanvasViewSettingsEqual(normalized, {
        ...normalized,
        backgroundColor: '#334155',
    }), false);
});

test('computeGridSpec picks 1-2-5 millimeter steps in auto mode and protects dense fixed mode', () => {
    const baseGrid = {
        enabled: true,
        layer: 'background',
        spacingMode: 'auto',
        fixedSpacingMm: 1,
        style: 'solid',
        color: '#94a3b8',
        opacity: 0.3,
        showSubgrid: true,
    };

    assert.equal(computeGridSpec(100, 1, { ...baseGrid, enabled: false }), null);
    assert.equal(computeGridSpec(0, 1, baseGrid), null);

    // 100 px/mm @ dpr 1 -> 1 mm = 100 CSS px (>= 72)
    const spec1x = computeGridSpec(100, 1, baseGrid);
    assert.ok(spec1x);
    assert.equal(spec1x.majorStepMm, 1);
    assert.equal(spec1x.subdivisions, 5);
    assert.equal(spec1x.minorStepMm, 0.2);
    assert.ok(spec1x.minorAlphaFactor > 0);

    // 100 px/mm @ dpr 2 -> 50 CSS px/mm -> needs 2 mm = 100 CSS px
    const spec2x = computeGridSpec(100, 2, baseGrid);
    assert.ok(spec2x);
    assert.equal(spec2x.majorStepMm, 2);
    assert.equal(spec2x.subdivisions, 4);
    assert.equal(spec2x.minorStepMm, 0.5);

    // Fixed mode 1 mm when zoomed far out (1 px/mm @ dpr 1) steps cleanly up so spacing >= 10 CSS px
    const denseFixed = computeGridSpec(1, 1, {
        ...baseGrid,
        spacingMode: 'fixed',
        fixedSpacingMm: 1,
    });
    assert.ok(denseFixed);
    assert.equal(denseFixed.majorStepMm, 10);
    assert.equal(denseFixed.minorStepMm, null);

    // Subgrid disabled suppresses minorStepMm
    const noSub = computeGridSpec(100, 1, { ...baseGrid, showSubgrid: false });
    assert.ok(noSub);
    assert.equal(noSub.minorStepMm, null);
});

test('computeScaleBar and formatPhysicalLength produce clean 1-2-5 mm, um, and nm labels', () => {
    assert.equal(formatPhysicalLength(10), '10 mm');
    assert.equal(formatPhysicalLength(1), '1 mm');
    assert.equal(formatPhysicalLength(0.5), '500 μm');
    assert.equal(formatPhysicalLength(0.002), '2 μm');
    assert.equal(formatPhysicalLength(0.0005), '500 nm');

    // 100 px/mm @ dpr 1, max 128 CSS px -> 1.28 mm -> 1 mm = 100 px
    const bar1 = computeScaleBar(100, 1, 128);
    assert.ok(bar1);
    assert.equal(bar1.lengthMm, 1);
    assert.equal(bar1.widthCssPx, 100);
    assert.equal(bar1.label, '1 mm');

    // 200 px/mm @ dpr 2 (= 100 CSS px/mm), max 128 CSS px -> 1 mm = 100 CSS px
    const barDpr2 = computeScaleBar(200, 2, 128);
    assert.ok(barDpr2);
    assert.equal(barDpr2.lengthMm, 1);
    assert.equal(barDpr2.widthCssPx, 100);
    assert.equal(barDpr2.label, '1 mm');

    // Very zoomed in: 10000 CSS px/mm -> max 0.0128 mm -> 10 um = 100 CSS px
    const barUm = computeScaleBar(10000, 1, 128);
    assert.ok(barUm);
    assert.equal(barUm.label, '10 μm');
    assert.ok(Math.abs(barUm.widthCssPx - 100) < 1e-9);
});
