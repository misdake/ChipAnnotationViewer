const test = require('node:test');
const assert = require('node:assert/strict');
const { ExportTilePool, ExportTileSchedule } = require('../.test-dist/export/ExportTileCache');
const { ExportEncoderSession } = require('../.test-dist/export/ExportEncoderSession');
const { StreamingJpegEncoder } = require('../.test-dist/export/StreamingJpegEncoder');
const { StreamingPngEncoder } = require('../.test-dist/export/StreamingPngEncoder');
const { validateExportDimensions } = require('../.test-dist/export/ExportMath');

test('unscheduled fallback tiles live until drawing finishes, even over budget', async () => {
    const closed = [];
    const pool = new ExportTilePool({
        schedule: new ExportTileSchedule(), maxBytes: 4,
        fetchTile: async src => ({width: 1, height: 1, close: () => closed.push(src)}),
    });
    await Promise.all(['parent1', 'parent2', 'parent1'].map(src => pool.acquire(src, 0)));
    assert.deepEqual(closed, []);
    pool.releaseBatch(0);
    assert.equal(pool.currentOwnedBytes, 4);
    pool.dispose();
    assert.deepEqual(closed.sort(), ['parent1', 'parent2']);
});

test('disposal rejects pending and subsequent acquisition and closes late tile once', async () => {
    let finish, closed = 0;
    const pool = new ExportTilePool({
        schedule: new ExportTileSchedule(), maxBytes: 100,
        fetchTile: () => new Promise(resolve => { finish = resolve; }),
    });
    const pending = pool.acquire('late', 0);
    pool.dispose();
    finish({width: 1, height: 1, close: () => closed++});
    await assert.rejects(pending, {name:'AbortError'});
    await assert.rejects(pool.acquire('late', 0), {name:'AbortError'});
    pool.dispose();
    assert.equal(closed, 1);
    assert.equal(pool.ownedCount, 0);
    assert.equal(pool.currentOwnedBytes, 0);
});

test('encoder waits abort during init, strip and finish', async () => {
    for (const reply of ['ready', 'ack', 'done']) {
        const controller = new AbortController();
        const worker = { postMessage() {}, terminate() { this.stopped = true; } };
        const session = new ExportEncoderSession(worker, controller.signal);
        const pending = session.send({}, reply);
        controller.abort();
        await assert.rejects(pending, {name:'AbortError'});
        session.dispose();
        assert.equal(worker.stopped, true);
    }
});

test('writer failure rejects without needing an encoder acknowledgement', async () => {
    const worker = {postMessage() {}, terminate() {}};
    const session = new ExportEncoderSession(worker, undefined, async () => { throw new Error('Disk full'); });
    const pending = session.send({}, 'ack');
    worker.onmessage({data: {type:'chunk', buffer: new ArrayBuffer(1)}});
    await assert.rejects(pending, /Disk full/);
    session.dispose();
});

test('encoder acknowledgements wait for writes, Blob output preserves chunks', async () => {
    const worker = {postMessage() {}, terminate() {}};
    const output = [];
    for (const streamed of [true, false]) {
        const session = new ExportEncoderSession(worker, undefined, streamed ? async chunk => {
            await new Promise(resolve => setImmediate(resolve));
            output.push(...chunk);
        } : undefined);
        const pending = session.send({}, 'done');
        for (const value of [5, 7]) worker.onmessage({data: {type:'chunk', buffer: Uint8Array.of(value).buffer}});
        worker.onmessage({data: {type:'done'}});
        await pending;
        const result = streamed ? output : [...new Uint8Array(await session.blob('image/png').arrayBuffer())];
        assert.deepEqual(result, [5, 7]);
        assert.equal(session.bytesWritten, 2);
        session.dispose();
    }
});

test('export dimensions outside encoder range are rejected before allocating buffers', () => {
    validateExportDimensions(65535, 65535);
    for (const width of [0, NaN, 3.1, 65536]) {
        for (const Encoder of [StreamingJpegEncoder, StreamingPngEncoder]) {
            assert.throws(() => new Encoder({width, height: 1}), /dimensions/);
        }
    }
});
