const test = require('node:test');
const assert = require('node:assert/strict');

const {
    aabbToWorldRect,
    applyRectResize,
    cursorForRectHandle,
    hitTestRectBorder,
    hitTestRectHandle,
    isValidWorldRect,
    normalizeWorldRect,
    worldRectsEqual,
    worldRectToAABB,
} = require('../.test-dist/editors/RectGeometry.js');

function assertClose(actual, expected, eps = 1e-9) {
    assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be within ${eps} of ${expected}`);
}

test('RectGeometry normalizes, validates, converts, and compares WorldRect cleanly', () => {
    const raw = { x1: 12, y1: 8, x2: 2, y2: -4 };
    const norm = normalizeWorldRect(raw);
    assert.deepEqual(norm, { x1: 2, y1: -4, x2: 12, y2: 8 });
    assert.equal(isValidWorldRect(norm), true);
    assert.equal(isValidWorldRect({ x1: 1, y1: 1, x2: 1, y2: 5 }), false);
    assert.equal(isValidWorldRect({ x1: 0, y1: 0, x2: NaN, y2: 2 }), false);
    assert.equal(isValidWorldRect(null), false);

    assert.equal(worldRectsEqual(norm, { x1: 2, y1: -4, x2: 12, y2: 8 }), true);
    assert.equal(worldRectsEqual(norm, { x1: 2, y1: -4, x2: 12.1, y2: 8 }), false);
    assert.equal(worldRectsEqual(null, null), true);
    assert.equal(worldRectsEqual(norm, null), false);

    const aabb = worldRectToAABB(raw);
    assert.equal(aabb.x1, 2);
    assert.equal(aabb.y1, -4);
    assert.equal(aabb.x2, 12);
    assert.equal(aabb.y2, 8);
    assert.deepEqual(aabbToWorldRect(aabb), norm);
});

test('RectGeometry hit tests borders, all 8 handles, edge lines, and interior move', () => {
    const rect = { x1: 10, y1: 20, x2: 50, y2: 40 };

    assert.equal(hitTestRectBorder(rect, 10, 30, 1), true);
    assert.equal(hitTestRectBorder(rect, 30, 20.5, 1), true);
    assert.equal(hitTestRectBorder(rect, 30, 30, 1), false);
    assert.equal(hitTestRectBorder(rect, 5, 30, 1), false);

    assert.equal(hitTestRectHandle(rect, 10, 20, 1), 'nw');
    assert.equal(hitTestRectHandle(rect, 50, 20, 1), 'ne');
    assert.equal(hitTestRectHandle(rect, 50, 40, 1), 'se');
    assert.equal(hitTestRectHandle(rect, 10, 40, 1), 'sw');

    assert.equal(hitTestRectHandle(rect, 30, 20, 1), 'n');
    assert.equal(hitTestRectHandle(rect, 50, 30, 1), 'e');
    assert.equal(hitTestRectHandle(rect, 30, 40, 1), 's');
    assert.equal(hitTestRectHandle(rect, 10, 30, 1), 'w');

    // Off-midpoint border click defaults to move, while explicit resize borderMode keeps edge resize
    assert.equal(hitTestRectHandle(rect, 18, 20.4, 1, 1), 'move');
    assert.equal(hitTestRectHandle(rect, 49.5, 25, 1, 1), 'move');
    assert.equal(hitTestRectHandle(rect, 18, 20.4, 1, 1, true, 'resize'), 'n');
    assert.equal(hitTestRectHandle(rect, 49.5, 25, 1, 1, true, 'resize'), 'e');

    // Interior move vs outside miss
    assert.equal(hitTestRectHandle(rect, 25, 30, 1, 1, true), 'move');
    assert.equal(hitTestRectHandle(rect, 25, 30, 1, 1, false), null);
    assert.equal(hitTestRectHandle(rect, 0, 0, 1, 1, true), null);

    assert.equal(cursorForRectHandle('nw'), 'nwse-resize');
    assert.equal(cursorForRectHandle('ne'), 'nesw-resize');
    assert.equal(cursorForRectHandle('e'), 'ew-resize');
    assert.equal(cursorForRectHandle('s'), 'ns-resize');
    assert.equal(cursorForRectHandle('move'), 'move');
    assert.equal(cursorForRectHandle(null), '');
});

test('applyRectResize supports move, edge/corner resize, inversion, and Shift aspect lock', () => {
    const start = { x1: 10, y1: 20, x2: 50, y2: 40 }; // 40 x 20 (2:1 aspect)

    assert.deepEqual(
        applyRectResize(start, 'move', 20, 30, 25, 22),
        { x1: 15, y1: 12, x2: 55, y2: 32 },
    );

    assert.deepEqual(
        applyRectResize(start, 'e', 50, 30, 62, 35),
        { x1: 10, y1: 20, x2: 62, y2: 40 },
    );

    // Dragging west edge past east edge flips horizontally cleanly
    assert.deepEqual(
        applyRectResize(start, 'w', 10, 30, 70, 30),
        { x1: 50, y1: 20, x2: 70, y2: 40 },
    );

    // Corner resize with Shift keeps 2:1 aspect anchored at opposite corner (nw = 10, 20)
    const aspectResized = applyRectResize(start, 'se', 50, 40, 70, 45, { keepAspect: true, minSize: 0.1 });
    assertClose(aspectResized.x1, 10);
    assertClose(aspectResized.y1, 20);
    assertClose(aspectResized.x2 - aspectResized.x1, 60);
    assertClose(aspectResized.y2 - aspectResized.y1, 30);
});
