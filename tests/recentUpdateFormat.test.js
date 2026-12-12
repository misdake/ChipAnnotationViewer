const test = require('node:test');
const assert = require('node:assert/strict');

const {
    resolveRecentUpdateChips,
    formatRecentUpdateChipSummary,
    buildRecentUpdateHref,
    formatRecentUpdateRow,
} = require('../.test-dist/util/RecentUpdateFormat.js');

test('RecentUpdateFormat handles single-chip events and preserves chipDisplay override', () => {
    const resolver = name => ({ fiji: 'AMD Fiji', ad102: 'NVIDIA AD102' }[name]);

    const chipEvent = { kind: 'chip', chip: 'fiji', chipDisplay: 'R9 Fury X' };
    assert.deepEqual(resolveRecentUpdateChips(chipEvent), ['fiji']);
    assert.equal(buildRecentUpdateHref(chipEvent), '?chip=fiji');
    const chipRow = formatRecentUpdateRow(chipEvent, resolver);
    assert.equal(chipRow.badge, 'Chip');
    assert.equal(chipRow.text, 'R9 Fury X');
    assert.equal(chipRow.title, 'R9 Fury X');

    const singleAnn = {
        kind: 'annotation-create',
        chip: 'ad102',
        aid: 42,
        title: 'Tensor Cores',
        userName: 'misdake',
    };
    const annRow = formatRecentUpdateRow(singleAnn, resolver);
    assert.equal(annRow.badge, 'Annotation');
    assert.equal(annRow.text, 'Tensor Cores (NVIDIA AD102) by misdake');
    assert.equal(annRow.title, 'Tensor Cores (NVIDIA AD102) by misdake');
    assert.equal(annRow.href, '?chip=ad102&annotation=42');
    assert.equal(annRow.isMultiChip, false);
});

test('RecentUpdateFormat formats two-chip annotations and deduplicates chips', () => {
    const resolver = name => ({ ad102: 'AD102', gb202: 'GB202' }[name]);
    const event = {
        kind: 'annotation-update',
        chip: 'ad102',
        chips: ['ad102', ' gb202 ', 'ad102'],
        chipDisplay: 'Legacy display',
        aid: 88,
        title: 'Architecture Compare',
        userName: 'misdake',
    };
    const row = formatRecentUpdateRow(event, resolver);
    assert.equal(row.badge, 'Updated');
    assert.equal(row.text, 'Architecture Compare (AD102 + GB202) by misdake');
    assert.equal(row.title, 'Architecture Compare (AD102, GB202) by misdake');
    assert.equal(row.href, '?annotation=88');
    assert.equal(row.primaryChip, 'ad102');
    assert.equal(row.isMultiChip, true);
});

test('RecentUpdateFormat formats 3+ chip annotations with compact +N label and full tooltip', () => {
    const resolver = name => ({
        navi21: 'Navi 21',
        navi31: 'Navi 31',
        navi48: 'Navi 48',
    }[name]);
    const event = {
        kind: 'annotation-create',
        chip: 'navi21',
        chips: ['navi21', 'navi31', 'navi48', 'vega20'],
        aid: 105,
        title: 'RDNA Evolution',
        userName: 'alice',
    };
    const summary = formatRecentUpdateChipSummary(event, resolver);
    assert.equal(summary.label, 'Navi 21, Navi 31 +2');
    assert.equal(summary.fullList, 'Navi 21, Navi 31, Navi 48, vega20');
    assert.equal(summary.isMultiChip, true);

    const row = formatRecentUpdateRow(event, resolver);
    assert.equal(row.text, 'RDNA Evolution (Navi 21, Navi 31 +2) by alice');
    assert.equal(row.title, 'RDNA Evolution (Navi 21, Navi 31, Navi 48, vega20) by alice');
    assert.equal(row.href, '?annotation=105');
});

test('RecentUpdateFormat formats multi-chip comments and single-chip comments without title', () => {
    const multiComment = {
        kind: 'comment',
        chip: 'chipA',
        chips: ['chipA', 'chipB'],
        aid: 77,
        title: 'Cache Die',
        userName: 'bob',
    };
    const multiRow = formatRecentUpdateRow(multiComment);
    assert.equal(multiRow.badge, 'Comment');
    assert.equal(multiRow.text, 'Comment on Cache Die (chipA + chipB) by bob');
    assert.equal(multiRow.title, 'Comment on Cache Die (chipA, chipB) by bob');
    assert.equal(multiRow.href, '?annotation=77');

    const chipOnlyComment = {
        kind: 'comment',
        chip: 'chipA',
        userName: 'carol',
    };
    const chipCommentRow = formatRecentUpdateRow(chipOnlyComment);
    assert.equal(chipCommentRow.text, 'Comment on chipA by carol');
    assert.equal(chipCommentRow.href, '?chip=chipA');
});

test('RecentUpdateFormat handles missing chips gracefully on aid-only annotations', () => {
    const event = {
        kind: 'annotation-update',
        chip: '',
        aid: 99,
        title: 'Standalone Note',
    };
    const row = formatRecentUpdateRow(event);
    assert.equal(row.text, 'Standalone Note');
    assert.equal(row.title, 'Standalone Note');
    assert.equal(row.href, '?annotation=99');
    assert.equal(row.primaryChip, '');
});
