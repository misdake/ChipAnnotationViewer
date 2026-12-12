// Run with npm run test:browser. Uses installed Chrome or CHROME_PATH, no live services.
const { chromium, devices } = require('playwright-core');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const dist = path.resolve(__dirname, '../dist');
const origin = 'http://localhost:9761';
const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'content-type,token',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};
const chip = name => ({
    name, url: 'https://tiles.test/' + name, family: 'family', vendor: 'vendor', type: 'type',
    levels: [{ level: 0, xMax: 1, yMax: 1 }], maxLevel: 0, width: 100, height: 100,
    widthMillimeter: 1, heightMillimeter: 1, tileSize: 100,
});
const chips = ['A', 'B', 'C'].map(chip);
const content = {
    version: 4, polylines: [], texts: [],
    chips: [{ chip: 'A', rotation: 0, x: 0, y: 0 }, { chip: 'B', rotation: 0, x: 1, y: 0 }],
    exportView: { x1: 0, x2: 2, y1: 0, y2: 1 },
};

async function mockServices(page, tileSize = 100, drawing = content) {
    let doc = { aid: 1, chips: ['A', 'B'], title: 'sample', content: drawing, userId: 1,
        userName: 'alice', version: 4, createTime: 1, updateTime: 1 };
    const resource = Promise.withResolvers();
    const stale = Promise.withResolvers();
    const save = Promise.withResolvers();
    const updates = [];
    await page.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        const p = url.pathname;
        const base = path.basename(p);
        const json = value => route.fulfill({ json: value, headers });
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        if (url.origin === origin) {
            const file = path.join(dist, p === '/' ? 'index.html' : p);
            if (fs.existsSync(file)) return route.fulfill({ path: file });
        }
        if (p.endsWith('list.json')) return json(chips);
        if (p.endsWith('content.json')) {
            if (p.includes('/B/')) await resource.promise;
            return json({ ...chip(p.split('/')[1]), width: tileSize, height: tileSize, tileSize });
        }
        if (p.endsWith('jpg')) {
            return route.fulfill({ headers, path: path.join(dist, 'res/github.png'), contentType: 'image/png' });
        }
        if (p.endsWith('login/get')) return json({ userId: 1, userName: 'alice' });
        if (p.includes('annotation/detail/')) {
            if (base === '2') {
                await stale.promise;
                return json({ ...doc, aid: 2, chips: ['C'] });
            }
            if (base === '3') return json({ ...doc, aid: 3, chips: ['Z', 'A'],
                content: { ...content, chips: [{ chip: 'Z' }, { chip: 'A' }] } });
            return json(doc);
        }
        if (p.endsWith('/annotation/create') || p.includes('/annotation/update/')) {
            const creating = p.endsWith('/create');
            const data = req.postDataJSON();
            if (!creating) {
                updates.push(data);
                await save.promise;
            }
            doc = { ...doc, ...data, aid: creating ? 4 : doc.aid, chips: ['B'] };
            return json({ ...doc, content: undefined });
        }
        if (p.includes('/annotation/listchip/')) {
            return json(doc.chips.includes(base) ? [{ ...doc, content: undefined }] : []);
        }
        if (p.includes('/count/')) return json(0);
        return json([]);
    });
    return { resource, stale, save, updates };
}

async function checkExport(page, width, format) {
    await page.setViewportSize({ width, height: 760 });
    await page.locator('#buttonOpenExportDialog').click();
    await page.getByRole('button', { name: format, exact: true }).click();
    const download = page.waitForEvent('download');
    await page.locator('.export-submit-btn').click();
    const bytes = fs.readFileSync(await (await download).path());
    if (format === 'PNG') {
        assert.equal(bytes.toString('ascii', 1, 4), 'PNG');
        assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [200, 100]);
    } else {
        assert.equal(bytes.readUInt16BE(0), 0xffd8);
        assert.equal(bytes.readUInt16BE(bytes.length - 2), 0xffd9);
    }
}

async function launchChrome(t) {
    const browser = await chromium.launch({
        ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
        args: ['--enable-unsafe-swiftshader'],
    });
    t.after(() => browser.close());
    return browser;
}

test('production Viewer keeps edits and identity across navigation, export and creation', async t => {
    const browser = await launchChrome(t);
    const page = await browser.newPage({ viewport: { width: 1300, height: 870 }, serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }));
    const { resource, stale, save, updates } = await mockServices(page);
    const select = page.locator('select-element');
    const waitForAid = aid => page.waitForFunction(id =>
        document.querySelector('select-element')?.annotation_current?.aid === id, aid);
    const ready = () => page.waitForFunction(() => document.querySelector('select-element').editMode === 'update');
    const state = () => select.evaluate(e => [e.chip_current.name, e.annotation_current.aid, e.editMode,
        e.dirty, e.canvas.getNodes().length]);

    await page.goto(origin + '/?annotation=1', { waitUntil: 'domcontentloaded' });
    await waitForAid(1);
    assert.equal((await state())[2], 'none');
    resource.resolve();
    await ready();
    assert.deepEqual(await state(), ['A', 1, 'update', false, 2]);
    await checkInterruptedEdits(page, select);

    await select.evaluate(e => {
        e.canvas.getNodes()[0].listed = false;
        e.onAnnotationChanged('renamed');
        e.uploadAnnotation();
        e.uploadAnnotation();
        e.onAnnotationChanged('next');
    });
    save.resolve();
    await page.waitForURL(/chip=B&annotation=1/);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].title, 'renamed');
    assert.equal(updates[0].content.chips[0].listed, false);
    assert.deepEqual(await state(), ['B', 1, 'update', true, 2]);

    page.on('dialog', dialog => dialog.accept());
    const delayed = page.waitForResponse(res => res.url().includes('/annotation/detail/2'));
    await select.evaluate(e => {
        e.navigateFromUser('C', 2);
        e.navigateFromUser('A', 3);
    });
    await waitForAid(3);
    stale.resolve();
    await (await delayed).finished();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await state(), ['A', 3, 'none', false, 1]);

    await select.evaluate(e => e.navigateFromUser('B', 1));
    await ready();
    await checkExport(page, 375, 'JPEG');
    await checkExport(page, 899, 'PNG');
    await page.setViewportSize({ width: 900, height: 760 });
    await page.locator('#buttonOpenExportDialog').click();
    await page.locator('.export-submit-btn').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.export-submit-btn').waitFor({ state: 'hidden' });
    await page.setViewportSize({ width: 1300, height: 870 });
    await ready();
    const counts = await select.evaluate(async ({ canvas }) => {
        const sizes = [canvas.afterRenderList.size];
        for (const tag of ['cameraedit-element', 'exportviewedit-element']) {
            await customElements.whenDefined(tag);
            const panel = document.createElement(tag);
            panel.canvas = canvas;
            for (let i = 0; i < 100; i++) {
                document.body.append(panel);
                await panel.updateComplete;
                if (canvas.afterRenderList.size !== sizes[0] + 1) throw Error(tag + " failed to subscribe");
                panel.remove();
            }
            sizes.push(canvas.afterRenderList.size);
        }
        return sizes;
    });
    assert.equal(new Set(counts).size, 1);

    await select.evaluate(e => e.navigateFromUser('A', 0));
    await waitForAid(0);
    const created = await select.evaluate(async (e, data) => {
        data.chips[0].listed = false;
        e.annotationDataToCreate = data;
        return e.confirmCreateAnnotation({ inputValue: 'New', setStatus() {}, setPrimaryDisabled() {} });
    }, content);
    assert.equal(created, true);
    await ready();
    assert.deepEqual(await state(), ['B', 4, 'update', false, 2]);
    await page.goBack();
    await waitForAid(0);
    await page.goForward();
    await waitForAid(4);
    await ready();

    // If a remote deletion turns an open document into a draft, keep tracking new edits.
    await page.route('**/annotation/listchip/**', route => route.fulfill({ json: [], headers }));
    await page.route('**/annotation/detail/4', route => route.fulfill({ status: 404, headers }));
    await select.evaluate(e => e.refreshAnnotationListInBackground(true));
    await waitForAid(0);
    assert.equal((await state())[3], false);
    await page.locator('#buttonModeChip').click();
    await page.locator('#buttonChipExportView').click();
    const [x, y] = await select.evaluate(({ canvas }) => {
        const rect = canvas.getElement().getBoundingClientRect();
        const point = canvas.getViewport().worldProjection.toScreen(1, 0.5);
        return [rect.x + point.x, rect.y + point.y];
    });
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 50, y + 35, { steps: 4 });
    await page.mouse.up();
    assert.equal((await state())[3], true);
    page.removeAllListeners('dialog');
    let confirmations = 0;
    page.on('dialog', dialog => { confirmations++; return dialog.dismiss(); });
    await select.evaluate(e => e.openTarget('C', 0, 'push'));
    assert.equal(confirmations, 1);
    assert.equal((await state())[0], 'B');
    assert.deepEqual(errors, []);
});

async function checkInterruptedEdits(page, select) {
    const snapshot = () => select.evaluate(e => e.canvas.save());
    const dirty = () => select.evaluate(e => e.dirty);
    const blur = () => page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const mouse = page.mouse;
    const original = await snapshot();

    // Unplaced text and drag previews are not part of the saved document.
    await page.locator('#buttonCreateText').click();
    await mouse.move(540, 420);
    await mouse.down();
    await blur();
    await mouse.up();
    assert.deepEqual(await snapshot(), original);
    assert.equal(await dirty(), false);
    await mouse.click(540, 420);
    assert.equal((await snapshot()).texts.length, 1);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await snapshot(), original);

    const startRect = async () => {
        await mouse.move(450, 360);
        await mouse.down();
        await mouse.move(590, 465, { steps: 4 });
    };
    await page.locator('#buttonCreateRect').click();
    await startRect();
    assert.deepEqual(await snapshot(), original);
    await blur();
    await mouse.up();
    assert.deepEqual(await snapshot(), original);
    await startRect();
    await mouse.up();
    const placed = await snapshot();
    assert.equal(placed.polylines.length, 1);
    assert.equal(await dirty(), true);

    // Losing focus finishes an existing vertex drag exactly once.
    await mouse.move(450, 360);
    await mouse.down();
    await mouse.move(500, 400, { steps: 4 });
    await blur();
    await mouse.up();
    const moved = await snapshot();
    assert.notDeepEqual(moved, placed);
    await mouse.move(680, 500);
    assert.deepEqual(await snapshot(), moved);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await snapshot(), placed);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await snapshot(), original);

    // Releasing the old gesture after switching tools must not place a text object.
    await page.locator('#buttonCreateRect').click();
    await startRect();
    await page.keyboard.press('5');
    await mouse.up();
    await page.locator('#buttonSelect').click();
    assert.deepEqual(await snapshot(), original);
    assert.equal(await dirty(), false);
}

test('mobile touches zoom, pan and open export', async t => {
    const browser = await launchChrome(t);
    const page = await browser.newPage({
        ...devices['Pixel 7'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, serviceWorkers: 'block',
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const {resource} = await mockServices(page, 1024);
    resource.resolve();
    await page.goto(origin + '/?annotation=1');
    await page.waitForFunction(() => document.querySelector('select-element')?.canvas?.getNodes().length === 2);
    const view = () => page.locator('select-element').evaluate(e => {
        const viewport = e.canvas.getViewport();
        return [viewport.getScale(), viewport.worldProjection.tx];
    });
    const cdp = await page.context().newCDPSession(page);
    async function swipe(positions) {
        for (let i = 0; i <= 10; i++) {
            await cdp.send('Input.dispatchTouchEvent', {
                type: i ? 'touchMove' : 'touchStart',
                touchPoints: positions(i).map((x, id) => ({ x, y: 420, id })),
            });
            // Space out the samples so Chrome recognizes a drag, not a fling.
            await page.waitForTimeout(40);
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    const [scale] = await view();
    await swipe(i => [175 - 9 * i, 215 + 9 * i]);
    const [zoomed, left] = await view();
    assert.ok(zoomed > scale * 1.2);
    await swipe(i => [145 + i * 10]);
    const [afterPan, moved] = await view();
    assert.equal(afterPan, zoomed);
    assert.ok(moved > left + 20);
    await page.locator('#buttonOpenExportDialog').tap();
    await page.locator('.export-submit-btn').waitFor();
    assert.deepEqual(errors, []);
});

test('comments submit once with Cmd+Enter or Ctrl+Enter and keep plain Enter for newlines', async t => {
    const browser = await launchChrome(t);
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    await mockServices(page);
    const submitted = [];
    page.on('request', request => {
        if (request.method() === 'POST' && request.url().endsWith('/comment/create/A/0')) {
            submitted.push(request.postDataJSON().content);
        }
    });
    await page.goto(origin + '/comments.html?chip=A');
    const input = page.locator('#comment-content');
    await input.fill('First');
    await input.dispatchEvent('keydown', { key: 'Enter', metaKey: true, isComposing: true });
    assert.equal(await page.locator('#comment-submit').isEnabled(), true);
    await input.press('Enter');
    assert.equal(await input.inputValue(), 'First\n');
    await input.pressSequentially('line');
    await input.press('Meta+Enter');
    await page.waitForFunction(() => document.querySelector('#comment-content').value === '');
    assert.deepEqual(submitted, ['First\nline']);
    await input.fill('Second');
    await input.press('Control+Enter');
    await page.waitForFunction(() => document.querySelector('#comment-content').value === '');
    assert.deepEqual(submitted, ['First\nline', 'Second']);
});

test('multi-chip wheel zoom returns to the opening frame at a fixed cursor', async t => {
    const browser = await launchChrome(t);
    const page = await browser.newPage({ viewport: { width: 1300, height: 870 } });
    page.setDefaultTimeout(10000);
    const camera = { x1: 0.2, y1: 0.1, x2: 1.8, y2: 0.9 };
    const { resource } = await mockServices(page, 350, { ...content, camera });
    resource.resolve();
    await page.goto(origin + '/?annotation=1');
    await page.waitForFunction(() => document.querySelector('select-element')?.editMode === 'update');
    const frame = () => page.locator('select-element').evaluate(({ canvas }) => {
        const v = canvas.getViewport();
        const rect = v.getVisibleWorldAABB();
        return [v.getScale(), rect.centerX, rect.centerY];
    });
    const initial = await frame();
    await page.mouse.move(510, 360);
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(s => document.querySelector('select-element').canvas.getViewport().getScale() < s, initial[0]);
    const smaller = await frame();
    await page.mouse.wheel(0, -100);
    await page.waitForFunction(s => document.querySelector('select-element').canvas.getViewport().getScale() > s, smaller[0]);
    const restored = await frame();
    initial.forEach((value, i) => assert.ok(Math.abs(restored[i] - value) < 1e-9,
        `expected ${initial} after a wheel round trip, got ${restored}`));
});

test('chip visibility toggles default on and are temporarily overridden while drawing masks', async t => {
    const browser = await launchChrome(t);
    const page = await browser.newPage({ viewport: { width: 1300, height: 870 } });
    page.setDefaultTimeout(10000);
    const { resource } = await mockServices(page);
    resource.resolve();
    await page.goto(origin + '/?annotation=1');
    await page.waitForFunction(() => document.querySelector('select-element')?.editMode === 'update');
    await page.locator('#buttonModeChip').click();
    const chipA = page.locator('.chipListRow').filter({ has: page.getByText('A', { exact: true }) });
    const toggle = page.locator('#buttonToggleMaskOutside');
    const annotations = page.locator('#buttonToggleAnnotations');
    const checkVisibility = async (outside, labels) => {
        assert.equal(await toggle.getAttribute('aria-checked'), String(outside));
        assert.equal(await annotations.getAttribute('aria-checked'), String(labels));
        const opts = await page.locator('select-element').evaluate(e => e.canvas.getRenderOptions());
        assert.equal(opts.maskOutsideAlpha, outside ? 0.35 : 0);
        assert.equal(opts.showAnnotations, labels);
        assert.equal(opts.annotationAlpha, labels ? 0.5 : 0);
    };
    // No selection, masks or annotations yet.
    await checkVisibility(true, true);
    await annotations.click();
    await checkVisibility(true, false);
    await toggle.click();
    await checkVisibility(false, false);
    await chipA.click();
    const state = () => page.locator('select-element').evaluate(({canvas}) => {
        const opts = canvas.getRenderOptions();
        return [opts.maskDisplayMode, opts.maskOutsideAlpha,
            canvas.getFocusedMaskNode()?.chip.name, canvas.save().chips[0].masks?.length ?? 0];
    });
    const mouse = page.mouse;
    await page.locator('#buttonCreateMaskRect').click();
    await mouse.move(340, 360);
    await mouse.down();
    await mouse.move(475, 485, {steps: 4});
    assert.deepEqual(await state(), ['edit', 0.35, 'A', 0]);
    await checkVisibility(true, true);
    await mouse.up();
    assert.deepEqual(await state(), ['edit', 0, 'A', 1]);
    await checkVisibility(false, false);

    await mouse.down();
    await mouse.move(500, 510, {steps: 3});
    assert.deepEqual(await state(), ['edit', 0.35, 'A', 1]);
    await mouse.up();
    assert.deepEqual(await state(), ['edit', 0, 'A', 1]);

    await page.locator('#buttonCreateMaskPolyline').click();
    assert.deepEqual(await state(), ['edit', 0.35, 'A', 1]);
    await mouse.click(525, 425);
    await checkVisibility(true, true);
    await mouse.click(570, 460);
    await mouse.click(525, 490);
    assert.deepEqual(await state(), ['edit', 0.35, 'A', 1]);
    await mouse.click(525, 490, {button: 'right'});
    assert.deepEqual(await state(), ['edit', 0, 'A', 2]);

    await checkVisibility(false, false);
    await toggle.click();
    await page.locator('#buttonCreateMaskRect').click();
    await checkVisibility(true, true);
    await page.locator('#buttonCreateMaskRect').click();
    await checkVisibility(true, false);
    await chipA.click();
    assert.deepEqual(await state(), ['edit', 0.35, 'A', 2]);

    await page.locator('#buttonOpenExportDialog').click();
    await page.locator('.export-submit-btn').waitFor();
    assert.deepEqual((await state()).slice(0, 2), ['clip', 0]);
    await page.keyboard.press('Escape');
    await page.locator('.export-submit-btn').waitFor({state: 'hidden'});
    await checkVisibility(true, false);
    await page.locator('#buttonModeAnnotate').click();
    assert.deepEqual((await state()).slice(0, 2), ['clip', 0]);
});
