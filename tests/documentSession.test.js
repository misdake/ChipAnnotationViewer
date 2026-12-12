const test = require('node:test');
const assert = require('node:assert/strict');
const { BoardScene } = require('../.test-dist/scene/BoardScene');
const { BoardViewport } = require('../.test-dist/scene/BoardViewport');
const { Selection, SelectType } = require('../.test-dist/scene/Selection');
const { DrawablePolyline } = require('../.test-dist/editable/DrawablePolyline');
const { AnnotationHistory } = require('../.test-dist/history/AnnotationHistory');
const { AABB } = require('../.test-dist/util/AABB');
const { upgradeAnnotationData, upgradeStoredAnnotation } = require('../.test-dist/data/AnnotationDataUpgrade');
const { listedContext, resolveResources, documentSnapshot } = require('../.test-dist/data/DocumentSession');

const chip = name => ({ name, width: 100, height: 200, maxLevel: 0, levels: [] });
const instance = chip => ({ chip, x: 0, y: 0, rotation: 0 });
const board = (...chips) => ({ version: 4, chips, polylines: [], texts: [] });
const triangle = () => [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }];

test('saved annotations cannot silently drop masks or chip instances during upgrade', () => {
    const load = (content, version = 4) => upgradeStoredAnnotation({ version, content }, { chipName: 'A' });
    const withMask = points => board({ ...instance('A'), masks: [{ points }] });
    assert.deepEqual(load(withMask(triangle())).chips[0].masks[0].points, triangle());
    assert.throws(() => load(withMask([...triangle(), null])), /mask/);
    assert.throws(() => load(board({ ...instance('A'), listed: false })), /listed/);
    assert.throws(() => load({ ...board(instance('A')), version: 3 }), /mismatch/);
    assert.throws(() => load({ ...board(instance('A'), null), version: 3 }, 3), /chip/);
    assert.equal(load({ polylines: [], texts: [] }, 3).chips[0].chip, 'A');
    assert.equal(load({ ...board('A'), version: 3 }, 3).chips[0].chip, 'A');
});

test('active geometry is detached from input, save and clipboard snapshots', () => {
    const input = { points: triangle(), closed: false, lineWidth: 1, stroke: true };
    const line = new DrawablePolyline(input);
    assert.equal(line.picker.pickLine(0.5, 0.5, 0.01), null);
    const pack = line.pack();
    const sent = documentSnapshot('sample', pack);
    line.getPoints()[0].x = 7;
    line.getPoints().pop();
    assert.deepEqual(input.points, triangle());
    assert.equal(documentSnapshot('sample', pack), sent);
    assert.notEqual(documentSnapshot('sample', line.pack()), sent);
    assert.throws(() => upgradeAnnotationData({version: 4, polylines: [null]}), /geometry/);
    assert.throws(() => upgradeAnnotationData({version: 4, texts: [{x: 1, y: 2}]}), /geometry/);
    assert.throws(() => upgradeAnnotationData({version: 4, chips: {}}), /chip instances/);
});

test('resolve resources once per name, preserve preferred listed chip or choose next available', async () => {
    const fetched = [];
    const result = await resolveResources(['A', 'A', 'B', 'C'], async name => {
        fetched.push(name);
        if (name === 'A') throw new Error('offline');
        return chip(name);
    });
    assert.deepEqual(fetched, ['A', 'B', 'C']);
    assert.deepEqual(result.missing, ['A']);
    for (const [preferred, expected] of [['A','B'], ['C','C'], ['','B']]) {
        assert.equal(listedContext(fetched, preferred, name => result.resources.has(name)), expected);
    }
    assert.equal(listedContext(['A'], 'A', () => false), '');
});

test('incomplete load cannot replace a board, explicit v4 zero origin survives a round trip', () => {
    const scene = new BoardScene(new BoardViewport());
    const resources = new Map([['A', chip('A')]]);
    const data = board({ ...instance('A'), rotation: 1 });
    data.exportView = { x1: 0, x2: 1, y1: 0, y2: 1 };
    assert.equal(scene.loadActiveData(data, resources), true);
    const before = scene.saveActiveData();
    assert.equal(before.chips[0].x, 0);
    assert.equal(before.chips[0].y, 0);
    assert.equal(scene.loadActiveData(board(instance('A'), instance('B')), resources), false);
    assert.equal(scene.loadActiveData(board(instance('B')), resources), false);
    assert.deepEqual(scene.saveActiveData(), before);
    scene.replaceWithChip(chip('C'));
    assert.equal(scene.exportView, null);
});

test('mask geometry survives chip motion and refreshes after edits or removal', () => {
    const scene = new BoardScene(new BoardViewport());
    const data = board({ ...instance('A'), masks: [{ points: triangle() }] });
    scene.loadActiveData(data, new Map([['A', chip('A')]]));
    const node = scene.getActiveNode();
    const cached = node.getMaskGeometry();
    assert.equal(cached.bounds.y2, 1);
    node.transform.setPosition(4, 5);
    assert.equal(node.getMaskGeometry(), cached);
    assert.equal(node.getEffectiveWorldAABB().y2, 6);
    node.masks[0].editor.setPoint(2, 1, 0.5);
    const changed = node.getMaskGeometry();
    assert.notEqual(changed, cached);
    assert.equal(cached.bounds.y2, 1);
    assert.equal(changed.bounds.y2, 0.5);
    node.masks.pop();
    assert.deepEqual(node.getMaskGeometry().bounds, node.getLocalAABB());
});

test('undo deletion then undo mask edit restores exactly one mask with original identity', () => {
    const scene = new BoardScene(new BoardViewport());
    const history = new AnnotationHistory();
    const data = board({ ...instance('A'), masks: [{ points: triangle() }] }, instance('B'));
    scene.loadActiveData(data, new Map([['A', chip('A')], ['B', chip('B')]]));
    const canvas = Object.assign(scene, { env: scene, requestRender() {} });
    const node = scene.getActiveNode();
    const mask = node.masks[0];
    history.mutatePolyline(canvas, mask, 'mask.move', line => { line.getPoints()[0].x = 0.5; });
    history.removeChipNode(canvas, node);
    history.undo(canvas);
    history.undo(canvas);
    const restored = scene.findNodeById(node.id);
    assert.deepEqual(restored.masks.map(m => m.historyId), [mask.historyId]);
    assert.equal(restored.masks[0].getPoints()[0].x, 0);
    assert.equal('historyId' in scene.saveActiveData().chips[0].masks[0], false);
    history.redo(canvas);
    assert.equal(restored.masks[0].getPoints()[0].x, 0.5);
    history.redo(canvas);
    assert.equal(scene.getNodes().length, 1);
    Selection.deselectAny();
});

test('undo auto-commits an active export frame and redo restores it', () => {
    const history = new AnnotationHistory();
    let rect = null;
    const canvas = {
        getExportRect: () => rect, setExportRect: value => { rect = value; },
        getNodes: () => [], env: {polylines: [], texts: []}, requestRender() {},
    };
    const tx = history.beginExportView(canvas, 'export.move');
    const changed = rect = {x1: 0, y1: 0, x2: 2, y2: 1};
    history.undo(canvas);
    assert.equal(tx.active, false);
    assert.equal(rect, null);
    history.redo(canvas);
    assert.deepEqual(rect, changed);
});

test('deselection observers see cleared state and can reselect without recursion', () => {
    const unsubscribe = Selection.register(SelectType.CHIP, null, () => {
        assert.equal(Selection.getSelected().type, null);
        Selection.deselectAny();
        Selection.select(SelectType.TEXT, {});
    });
    Selection.select(SelectType.CHIP, {});
    Selection.deselectAny();
    assert.equal(Selection.getSelected().type, SelectType.TEXT);
    unsubscribe();
    Selection.deselectAny();
});

test('tiny mask retains zoom-out range even above the maximum fit scale', () => {
    const v = new BoardViewport();
    v.attach({getWidth: () => 800, getHeight: () => 600});
    v.setFitBounds(new AABB(0, 0, 1, 1));
    v.setPanBounds(new AABB(0, 0, 1, 1));
    v.fitAll();
    assert.ok(v.getScaleMin() < v.getScaleMax());
    v.changeScaleBy(0.5);
    assert.ok(v.getScale() < v.getScaleMax());
});
