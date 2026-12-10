const test = require('node:test');
const assert = require('node:assert/strict');
const { unzlibSync } = require('fflate');

const {
    dpiToPxPerMm,
    pxPerMmToDpi,
    computeExportDimensions,
    computeSingleChipRatioPxPerMm,
    computeSingleChipEffectiveRatio,
    computeExportTextStrokeWidth,
    formatDensityInputValue,
    formatExportRatioLabel,
    SINGLE_CHIP_RATIO_PRESETS,
    computeDefaultExportPxPerMm,
    computeDensityPresets,
    computeExportUiScale,
    computeMaxNativePxPerMm,
    padWorldRect,
    chooseExportStripGeometry,
    planExportStrips,
} = require('../.test-dist/export/ExportMath.js');
const { ExportTileSchedule, ExportTilePool } = require('../.test-dist/export/ExportTileCache.js');
const { computeScaleBar } = require('../.test-dist/render/CanvasViewSettings.js');
const { StreamingPngEncoder } = require('../.test-dist/export/StreamingPngEncoder.js');
const { StreamingJpegEncoder } = require('../.test-dist/export/StreamingJpegEncoder.js');
const { upgradeAnnotationData } = require('../.test-dist/data/AnnotationDataUpgrade.js');

function concatChunks(chunks) {
    const total = chunks.reduce((sum, c) => sum + c.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
        out.set(c, offset);
        offset += c.length;
    }
    return out;
}

function parsePngChunks(bytes) {
    assert.deepEqual(
        Array.from(bytes.subarray(0, 8)),
        [137, 80, 78, 71, 13, 10, 26, 10],
        'PNG signature mismatch',
    );
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const chunks = [];
    let pos = 8;
    while (pos < bytes.length) {
        const len = view.getUint32(pos, false);
        const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
        const data = bytes.subarray(pos + 8, pos + 8 + len);
        chunks.push({ type, data });
        pos += 12 + len;
    }
    assert.equal(pos, bytes.length);
    return chunks;
}

test('ExportMath converts units, calculates single-chip ratios, dimensions, and strip plans cleanly', () => {
    assert.ok(Math.abs(pxPerMmToDpi(dpiToPxPerMm(600)) - 600) < 1e-9);
    const pxPerMm1x = computeSingleChipRatioPxPerMm(0.002, 1); // 500 px/mm
    assert.equal(pxPerMm1x, 500);
    assert.equal(computeSingleChipRatioPxPerMm(0.002, 2), 1000);
    assert.equal(computeSingleChipEffectiveRatio(0.002, 1000), 2);
    assert.equal(formatExportRatioLabel(1), '1:1');
    assert.equal(formatExportRatioLabel(0.5), '1:2');
    assert.equal(formatExportRatioLabel(2), '2:1');

    const dims = computeExportDimensions({ x1: 1, y1: 2, x2: 11, y2: 10 }, 500);
    assert.equal(dims.widthMm, 10);
    assert.equal(dims.heightMm, 8);
    assert.equal(dims.width, 5000);
    assert.equal(dims.height, 4000);
    assert.equal(dims.megapixels, 20);

    const defaultSingle = computeDefaultExportPxPerMm(
        [{ chipScale: { isPhysical: true, mmPerPixel: 0.002 }, transform: { scale: 1 } }],
        { x1: 0, y1: 0, x2: 10, y2: 10 },
    );
    assert.equal(defaultSingle, 500);

    // Oversized 25000px single chip snaps cleanly to 1:2 (250 px/mm) under the 16384px default cap
    const defaultOversizedSingle = computeDefaultExportPxPerMm(
        [{ chipScale: { isPhysical: true, mmPerPixel: 0.002 }, transform: { scale: 1 } }],
        { x1: 0, y1: 0, x2: 50, y2: 40 },
    );
    assert.equal(defaultOversizedSingle, 250);

    const strips = planExportStrips(4500, 600, 2048, 256);
    assert.equal(strips.length, 3);
    assert.deepEqual(strips.map(s => ({ y: s.y, height: s.height, tiles: s.tiles })), [
        { y: 0, height: 256, tiles: [{ x: 0, width: 2048 }, { x: 2048, width: 2048 }, { x: 4096, width: 404 }] },
        { y: 256, height: 256, tiles: [{ x: 0, width: 2048 }, { x: 2048, width: 2048 }, { x: 4096, width: 404 }] },
        { y: 512, height: 88, tiles: [{ x: 0, width: 2048 }, { x: 2048, width: 2048 }, { x: 4096, width: 404 }] },
    ]);
});

test('StreamingPngEncoder streams valid lossless RGB and RGBA PNG chunks across multiple strips', () => {
    const w = 13;
    const h = 7;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            rgba[idx] = (x * 19 + y * 7) & 0xff;
            rgba[idx + 1] = (y * 33 + 11) & 0xff;
            rgba[idx + 2] = (x * 7 + 200) & 0xff;
            rgba[idx + 3] = (x + y) % 2 === 0 ? 255 : 120;
        }
    }

    const chunks = [];
    const encoder = new StreamingPngEncoder({
        width: w,
        height: h,
        pxPerMm: 100,
        transparent: true,
        onChunk: c => chunks.push(c),
    });
    encoder.pushStrip(rgba.subarray(0, 3 * w * 4), 3);
    encoder.pushStrip(rgba.subarray(3 * w * 4, 7 * w * 4), 4);
    encoder.finish();

    const png = concatChunks(chunks);
    const parsed = parsePngChunks(png);
    assert.equal(parsed[0].type, 'IHDR');
    const ihdrView = new DataView(parsed[0].data.buffer, parsed[0].data.byteOffset, parsed[0].data.byteLength);
    assert.equal(ihdrView.getUint32(0, false), w);
    assert.equal(ihdrView.getUint32(4, false), h);
    assert.equal(parsed[0].data[9], 6); // RGBA
    assert.equal(parsed[1].type, 'pHYs');
    assert.equal(parsed[parsed.length - 1].type, 'IEND');

    const idat = concatChunks(parsed.filter(c => c.type === 'IDAT').map(c => c.data));
    const rawScanlines = unzlibSync(idat);
    assert.equal(rawScanlines.length, h * (1 + w * 4));

    // Reconstruct Sub-filtered rows and verify exact pixel round-trip
    for (let y = 0; y < h; y++) {
        const rowOff = y * (1 + w * 4);
        assert.equal(rawScanlines[rowOff], 1);
        const recon = new Uint8Array(w * 4);
        for (let i = 0; i < w * 4; i++) {
            const left = i >= 4 ? recon[i - 4] : 0;
            recon[i] = (rawScanlines[rowOff + 1 + i] + left) & 0xff;
            assert.equal(recon[i], rgba[y * w * 4 + i]);
        }
    }
});

test('StreamingJpegEncoder produces valid baseline JFIF markers across 4:4:4 and 4:2:0 multi-strip encoding', () => {
    for (const quality of [92, 75]) {
        const w = 19; // intentionally not a multiple of 8/16
        const h = 11;
        const rgba = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const idx = (y * w + x) * 4;
                rgba[idx] = (x * 13) & 0xff;
                rgba[idx + 1] = (y * 23) & 0xff;
                rgba[idx + 2] = 180;
                rgba[idx + 3] = 255;
            }
        }
        const chunks = [];
        const encoder = new StreamingJpegEncoder({
            width: w,
            height: h,
            quality,
            pxPerMm: 100,
            onChunk: c => chunks.push(c),
        });
        encoder.pushStrip(rgba.subarray(0, 5 * w * 4), 5);
        encoder.pushStrip(rgba.subarray(5 * w * 4), 6);
        encoder.finish();

        const jpg = concatChunks(chunks);
        assert.equal(jpg[0], 0xff);
        assert.equal(jpg[1], 0xd8); // SOI
        assert.equal(jpg[jpg.length - 2], 0xff);
        assert.equal(jpg[jpg.length - 1], 0xd9); // EOI

        // Locate SOF0 and verify dimensions + subsampling factor
        let sof0Offset = -1;
        for (let i = 2; i < jpg.length - 8; i++) {
            if (jpg[i] === 0xff && jpg[i + 1] === 0xc0) {
                sof0Offset = i;
                break;
            }
        }
        assert.ok(sof0Offset > 0, 'SOF0 marker missing');
        const view = new DataView(jpg.buffer, jpg.byteOffset, jpg.byteLength);
        assert.equal(view.getUint16(sof0Offset + 5, false), h);
        assert.equal(view.getUint16(sof0Offset + 7, false), w);
        assert.equal(jpg[sof0Offset + 11], quality >= 90 ? 0x11 : 0x22);
    }
});

test('upgradeAnnotationData preserves exportView rect across load', () => {
    const upgraded = upgradeAnnotationData({
        version: 4,
        chips: [{ chip: 'A', x: 0, y: 0, rotation: 0 }],
        camera: { x1: 0, y1: 0, x2: 10, y2: 10 },
        exportView: { x1: 1, y1: 2, x2: 9, y2: 8 },
        polylines: [],
        texts: [],
    });
    assert.deepEqual(upgraded.exportView, { x1: 1, y1: 2, x2: 9, y2: 8 });
});

test('padWorldRect expands bounds uniformly by 0.5 mm default margin', () => {
    assert.deepEqual(padWorldRect({ x1: 1, y1: 2, x2: 11, y2: 8 }), {
        x1: 0.5,
        y1: 1.5,
        x2: 11.5,
        y2: 8.5,
    });
});

test('computeMaxNativePxPerMm and computeDensityPresets derive chip-scale ceiling presets', () => {
    const lowChip = {
        chipScale: { isPhysical: true, mmPerPixel: 0.004 }, // 250 px/mm
        transform: { scale: 1 },
        getEffectiveWorldAABB: () => ({ x1: 0, y1: 0, x2: 10, y2: 10 }),
    };
    const highInsideChip = {
        chipScale: { isPhysical: true, mmPerPixel: 0.002 }, // 500 px/mm
        transform: { scale: 1 },
        getEffectiveWorldAABB: () => ({ x1: 2, y1: 2, x2: 8, y2: 8 }),
    };
    const higherOutsideChip = {
        chipScale: { isPhysical: true, mmPerPixel: 0.001 }, // 1000 px/mm
        transform: { scale: 1 },
        getEffectiveWorldAABB: () => ({ x1: 50, y1: 50, x2: 60, y2: 60 }),
    };

    // Only chips intersecting Export View determine the ceiling
    const ceiling = computeMaxNativePxPerMm(
        [lowChip, highInsideChip, higherOutsideChip],
        { x1: 0, y1: 0, x2: 12, y2: 12 },
    );
    assert.equal(ceiling, 500);

    // Fallback to all chips if rect hits none
    const fallbackCeiling = computeMaxNativePxPerMm(
        [lowChip, higherOutsideChip],
        { x1: 200, y1: 200, x2: 210, y2: 210 },
    );
    assert.equal(fallbackCeiling, 1000);

    const mmPresets = computeDensityPresets(500, 'mm');
    assert.deepEqual(mmPresets.map(p => p.value), [50, 100, 200, 500]);
    assert.equal(mmPresets[mmPresets.length - 1].isNativeMax, true);

    const dpiPresets = computeDensityPresets(500, 'in');
    assert.deepEqual(dpiPresets.map(p => p.value), [1000, 2000, 5000, 10000, 12700]);
    assert.equal(dpiPresets[dpiPresets.length - 1].isNativeMax, true);
    assert.equal(dpiPresets[dpiPresets.length - 1].pxPerMm, 500);
});

test('export scale bar stays proportional to uiScale without double-scaling', () => {
    const pxPerMm = 500;
    const width = 10800;
    const height = 10800;
    const uiScale = computeExportUiScale(width, height);
    assert.equal(uiScale, 10);
    const metrics = computeScaleBar(pxPerMm, uiScale, 128);
    assert.ok(metrics);
    const renderedBarWidthPx = metrics.widthCssPx * uiScale;
    assert.ok(renderedBarWidthPx <= 128 * uiScale + 1, `unexpected bar width ${renderedBarWidthPx}`);
});

test('ExportTileSchedule and ExportTilePool borrow cached tiles, retain shared tiles, and evict finished tiles eagerly', async () => {
    const schedule = new ExportTileSchedule();
    // One-shot tile used only in strip 0
    schedule.recordUsage('tile/oneshot.jpg', 0, 0);
    // Multi-instance tiles used in strip 0 and again in later strips
    schedule.recordUsage('tile/shared-mid.jpg', 0, 0);
    schedule.recordUsage('tile/shared-mid.jpg', 2, 2);
    schedule.recordUsage('tile/shared-far.jpg', 0, 0);
    schedule.recordUsage('tile/shared-far.jpg', 4, 4);
    // Strip 1 tile
    schedule.recordUsage('tile/strip1.jpg', 1, 1);
    // Already present in main TileCache (borrowed)
    schedule.recordUsage('tile/borrowed.jpg', 0, 1);

    assert.equal(schedule.totalTiles, 5);
    assert.equal(schedule.getNextStripAfter('tile/oneshot.jpg', 0), Infinity);
    assert.equal(schedule.getNextStripAfter('tile/shared-mid.jpg', 0), 2);
    assert.equal(schedule.getNextStripAfter('tile/shared-far.jpg', 0), 4);

    const closed = [];
    const fetched = new Map();
    const borrowedImg = { width: 512, height: 512, close: () => closed.push('borrowed-should-not-close') };

    // Budget enough for 2 owned 512x512 RGBA tiles (2 MiB)
    const pool = new ExportTilePool({
        schedule,
        maxBytes: 2 * 512 * 512 * 4,
        getBorrowed: src => (src === 'tile/borrowed.jpg' ? borrowedImg : null),
        fetchTile: async src => {
            fetched.set(src, (fetched.get(src) || 0) + 1);
            return {
                width: 512,
                height: 512,
                close: () => closed.push(src),
            };
        },
    });

    // Borrowed tile skips fetch and reports borrowed=true
    const b = await pool.acquire('tile/borrowed.jpg', 0);
    assert.equal(b.borrowed, true);
    assert.equal(fetched.has('tile/borrowed.jpg'), false);

    // Deduplicates concurrent acquire calls for the same URL
    const [o1, o2] = await Promise.all([
        pool.acquire('tile/oneshot.jpg', 0),
        pool.acquire('tile/oneshot.jpg', 0),
    ]);
    assert.equal(o1.borrowed, false);
    assert.equal(o1.resource, o2.resource);
    assert.equal(fetched.get('tile/oneshot.jpg'), 1);

    await pool.acquire('tile/shared-mid.jpg', 0);
    await pool.acquire('tile/shared-far.jpg', 0);

    // Oneshot tile stays intact during strip 0, then is eagerly freed right after strip 0 completes
    pool.releaseAfterStrip(0);
    assert.ok(closed.includes('tile/oneshot.jpg'));
    assert.equal(pool.ownedCount, 2);

    // Strip 1 acquires a 3rd tile (> 2 MiB budget) -> Belady evicts shared-far (next=4) and keeps shared-mid (next=2)
    await pool.acquire('tile/strip1.jpg', 1);
    assert.ok(closed.includes('tile/shared-far.jpg'));
    assert.equal(closed.includes('tile/shared-mid.jpg'), false);
    assert.equal(pool.ownedCount, 2);

    pool.releaseAfterStrip(1);
    assert.ok(closed.includes('tile/strip1.jpg'));
    assert.equal(pool.ownedCount, 1);

    // Strip 2 hits shared-mid without re-fetching, then frees eagerly
    await pool.acquire('tile/shared-mid.jpg', 2);
    assert.equal(fetched.get('tile/shared-mid.jpg'), 1);
    pool.releaseAfterStrip(2);
    assert.ok(closed.includes('tile/shared-mid.jpg'));
    assert.equal(pool.ownedCount, 0);
    assert.equal(pool.currentOwnedBytes, 0);
    assert.equal(closed.includes('borrowed-should-not-close'), false);
    pool.dispose();
});

test('chooseExportStripGeometry scales strip/tile dimensions cleanly within 64 MiB bounds', () => {
    const cases = [
        { w: 4000, h: 4000, expectedStripH: 2048, expectedTileW: 8192, expectedStrips: 2, expectedTilesPerStrip: 1 },
        { w: 8000, h: 8000, expectedStripH: 2048, expectedTileW: 8192, expectedStrips: 4, expectedTilesPerStrip: 1 },
        { w: 10000, h: 10000, expectedStripH: 1664, expectedTileW: 8192, expectedStrips: 7, expectedTilesPerStrip: 2 },
        { w: 16000, h: 16000, expectedStripH: 1040, expectedTileW: 8192, expectedStrips: 16, expectedTilesPerStrip: 2 },
        { w: 32000, h: 32000, expectedStripH: 512, expectedTileW: 8192, expectedStrips: 63, expectedTilesPerStrip: 4 },
        { w: 65535, h: 65535, expectedStripH: 256, expectedTileW: 8192, expectedStrips: 256, expectedTilesPerStrip: 8 },
    ];
    for (const c of cases) {
        const geom = chooseExportStripGeometry(c.w, c.h);
        assert.equal(geom.stripHeight, c.expectedStripH, `${c.w}x${c.h} stripHeight`);
        assert.equal(geom.maxTileWidth, c.expectedTileW, `${c.w}x${c.h} maxTileWidth`);
        assert.equal(geom.stripHeight % 16, 0, `${c.w}x${c.h} stripHeight aligned to 16`);
        assert.ok(c.w * Math.min(c.h, geom.stripHeight) <= 16 * 1024 * 1024);
        assert.ok(geom.maxTileWidth * geom.stripHeight <= 16 * 1024 * 1024);
        const strips = planExportStrips(c.w, c.h, geom.maxTileWidth, geom.stripHeight);
        assert.equal(strips.length, c.expectedStrips, `${c.w}x${c.h} strip count`);
        assert.equal(strips[0].tiles.length, c.expectedTilesPerStrip, `${c.w}x${c.h} tiles per strip`);
    }
});

test('SINGLE_CHIP_RATIO_PRESETS provides 1:2^n presets up to 1:1 without 2:1 and formatDensityInputValue supports ratio unit', () => {
    assert.deepEqual(
        SINGLE_CHIP_RATIO_PRESETS.map(r => formatExportRatioLabel(r)),
        ['1:32', '1:16', '1:8', '1:4', '1:2', '1:1'],
    );
    assert.ok(SINGLE_CHIP_RATIO_PRESETS.every(r => r <= 1));

    const mmPerPixel = 0.002; // 1:1 = 500 px/mm
    assert.equal(formatDensityInputValue(500, 'mm'), '500');
    assert.equal(formatDensityInputValue(500, 'in'), '12700');
    assert.equal(formatDensityInputValue(500, 'ratio', mmPerPixel), '1');
    assert.equal(formatDensityInputValue(250, 'ratio', mmPerPixel), '0.5');
    assert.equal(formatDensityInputValue(125, 'ratio', mmPerPixel), '0.25');
    assert.equal(formatDensityInputValue(62.5, 'ratio', mmPerPixel), '0.125');
    assert.equal(formatDensityInputValue(31.25, 'ratio', mmPerPixel), '0.0625');
    assert.equal(formatDensityInputValue(15.625, 'ratio', mmPerPixel), '0.03125');
    assert.equal(formatDensityInputValue(500, 'ratio'), '');
});

test('computeExportTextStrokeWidth matches live zoom stroke behavior and caps at 2.2 px', () => {
    assert.equal(computeExportTextStrokeWidth(0), 0);
    assert.equal(computeExportTextStrokeWidth(-5), 0);
    assert.ok(Math.abs(computeExportTextStrokeWidth(8) - 0.8) < 1e-9);
    assert.ok(Math.abs(computeExportTextStrokeWidth(12) - 1.2) < 1e-9);
    assert.ok(Math.abs(computeExportTextStrokeWidth(16) - 1.6) < 1e-9);
    assert.equal(computeExportTextStrokeWidth(22), 2.2);
    assert.equal(computeExportTextStrokeWidth(120), 2.2);
    assert.equal(computeExportTextStrokeWidth(500), 2.2);
});
