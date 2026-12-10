const test = require('node:test');
const assert = require('node:assert/strict');

const { computeChipReorderTargetIndex, reorderByIds } = require('../.test-dist/scene/ChipOrder.js');

test('ChipOrder maps top-first list drag-and-drop to underlying Z-order indices cleanly', () => {
    // nodes [A, B, C] -> display [C (0, top), B (1), A (2, bottom)]
    // Drag bottom A (display 2) above C (display 0, placeAfter=false) -> display [A, C, B] -> node index 2 (top)
    assert.equal(computeChipReorderTargetIndex(3, 2, 0, false), 2);
    // Drag top C (display 0) below A (display 2, placeAfter=true) -> display [B, A, C] -> node index 0 (bottom)
    assert.equal(computeChipReorderTargetIndex(3, 0, 2, true), 0);
    // Dragging A (display 2) just below B (display 1, placeAfter=true) is a no-op
    assert.equal(computeChipReorderTargetIndex(3, 2, 1, true), null);
    // Dragging C (display 0) just above B (display 1, placeAfter=false) is a no-op
    assert.equal(computeChipReorderTargetIndex(3, 0, 1, false), null);

    const items = [{ id: 'A' }, { id: 'B' }, { id: 'C' }];
    assert.deepEqual(reorderByIds(items, ['C', 'A', 'B']).map(x => x.id), ['C', 'A', 'B']);
    assert.deepEqual(reorderByIds(items, ['B']).map(x => x.id), ['B', 'A', 'C']);
});
