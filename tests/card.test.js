/* Sestavená karta v prohlížeči s napodobeninou Home Assistantu (fake-ha.js). */
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const file = (path) => fileURLToPath(new URL(path, import.meta.url));

const CHARGING = {
  min: 0,
  start: 'input_number.start',
  current: 'sensor.level',
  target: 'input_number.target',
  max: 100,
  intervals: [
    { from: 'start', to: 'current', entities: ['sensor.energy'] },
    { from: 'min', to: 'max', label: 'Full charge' },
  ],
};
const GRAPH = { intensity: 'sensor.power', history_popup: true, history_intervals: true };

let browser;
let page;
let errors;

before(async () => {
  const { BROWSER_PATH: executablePath } = process.env;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
});
after(() => browser?.close());

beforeEach(async () => {
  errors = [];
  page = await browser.newPage({ reducedMotion: 'reduce' });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setContent('<!doctype html><html lang="en"><body></body></html>');
  await page.addScriptTag({ path: file('fake-ha.js') });
  await page.addScriptTag({ path: file('../interval-slider-card.js'), type: 'module' });
  await page.waitForFunction(() => customElements.get('interval-slider-card'));
});
afterEach(async () => {
  await page.close();
  assert.deepEqual(errors, []);
});

const show = (config, width) => page.evaluate(([c, w]) => window.showCard(c, w), [config, width]);
/** Viditelné popisky: text a obdélník. */
const labels = () =>
  page.evaluate(() =>
    [...window.root.querySelectorAll('.block')]
      .filter((b) => b.offsetWidth && !b.closest('.past'))
      .map((b) => {
        const { left, right, top, bottom } = b.getBoundingClientRect();
        return { text: b.innerText.replace(/\s+/g, ' ').trim(), left, right, top, bottom };
      }),
  );

test('ukáže hodnoty bodů a intervalů', async () => {
  await show(CHARGING);
  const texts = (await labels()).map((b) => b.text);
  for (const text of ['0 %', '20 %', '50 %', '80 %', '100 %', '20 kWh', 'Full charge']) {
    assert.ok(texts.includes(text), `${text} chybí: ${texts}`);
  }
});

test('popisky se nepřekrývají a zůstanou v kartě, ani když je úzká', async () => {
  for (const width of [260, 360, 600]) {
    await show({ ...CHARGING, graph: { ...GRAPH, overlap: 'none' } }, width);
    const list = await labels();
    assert.ok(list.length >= 4);
    list.forEach((a, i) => {
      assert.ok(a.left >= 0 && a.right <= width + 16, `${a.text} přesahuje kartu širokou ${width}`);
      list.slice(i + 1).forEach((b) => {
        const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        assert.ok(apart, `${a.text} a ${b.text} se překrývají při šířce ${width}`);
      });
    });
  }
});

test('při malé výšce je každý popisek intervalu tak široký, jak se vejde, bez ohledu na ostatní', async () => {
  const energy = '1234567890 kWh';
  const shortened = async (width) => {
    // na tuto výšku se musí skrýt i druhý řádek, hodnoty jsou proto zkrácené nejvíc, jak to jde
    const [first, second] = CHARGING.intervals;
    const intervals = [{ ...first, entities: ['sensor.energy', 'sensor.power'] }, second];
    await show({ ...CHARGING, intervals, height: 155 }, width);
    await page.evaluate(async () => {
      window.card.hass = window.makeHass({ 'sensor.energy': 1234567890 });
      await window.settle();
    });
    return page.evaluate(
      (texts) =>
        Object.fromEntries(
          [...window.root.querySelectorAll('.value, .caption')]
            .filter((node) => node.offsetWidth && texts.includes(node.textContent))
            .map((node) => [node.textContent, node.scrollWidth > node.clientWidth]),
        ),
      [energy, 'Full charge'],
    );
  };
  assert.deepEqual(await shortened(600), { [energy]: false, 'Full charge': false });
  assert.deepEqual(await shortened(340), { [energy]: true, 'Full charge': false });
});

test('při malé výšce zůstane název entity tam, kde je na něj místo', async () => {
  const intervals = [
    { from: 'start', to: 'current', entities: [{ entity: 'sensor.energy', name: 'Energy' }, 'sensor.power'] },
    { from: 'min', to: 'max', entities: [{ entity: 'sensor.power', name: 'Power of the charger' }] },
  ];
  await show({ ...CHARGING, intervals, height: 155 }, 340);
  const texts = (await labels()).map((b) => b.text);
  assert.ok(texts.includes('20 kWh') && texts.includes('Power of the charger 7 kW'), `${texts}`);
});

test('změna stavu se projeví', async () => {
  await show(CHARGING);
  await page.evaluate(async () => {
    window.card.hass = window.makeHass({ 'sensor.level': 60 });
    await window.settle();
  });
  assert.ok((await labels()).some((b) => b.text === '60 %'));
});

test('klávesa posune cíl a hodnota se odešle', async () => {
  await show(CHARGING);
  await page.locator('.thumb.target').press('ArrowRight');
  await page.waitForFunction(() => window.calls.length);
  const [[domain, service, data]] = await page.evaluate(() => window.calls);
  assert.deepEqual([domain, service, data.value], ['input_number', 'set_value', 81]);
});

test('tažení posune start a zastaví se u cíle', async () => {
  await show(CHARGING);
  const box = await page.locator('.thumb.start').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(490, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction(() => window.calls.length);
  assert.equal((await page.evaluate(() => window.calls))[0][2].value, 80);
});

test('bez maxima je úchyt cíle vypnutý a karta to vysvětlí', async () => {
  await show({ ...CHARGING, max: undefined });
  assert.equal(await page.locator('.thumb.target').isVisible(), false);
  assert.match(await page.locator('.alerts').innerText(), /Target handle is off/);
});

test('ukázání na graf zobrazí hodnoty z historie', async () => {
  await show({ ...CHARGING, graph: GRAPH });
  assert.equal(await page.locator('.past .when').isVisible(), false);
  const hit = await page.evaluate(() => {
    const [box] = [...window.root.querySelectorAll('.hit')]
      .map((h) => h.getBoundingClientRect())
      .filter((r) => r.width);
    return { x: box.left + box.width * 0.5, y: box.top + box.height / 2 };
  });
  await page.mouse.move(hit.x, hit.y);
  await page.locator('.past .when').waitFor();
  await page.evaluate(() => window.settle());
  const level = Number.parseInt(await page.locator('.past .block').first().innerText(), 10);
  assert.ok(level > 20 && level < 50, `hodnota z historie: ${level}`);
  assert.match(await page.locator('.past .when').innerText(), /^[^–]*\d:\d\d(:\d\d)?$/);
});

test('krátké svislice vnějších vrstev jsou stejně dlouhé a nezasáhnou do konce sloupce', async () => {
  const entities = ['sensor.energy', 'sensor.energy', 'sensor.energy'];
  const config = {
    ...CHARGING,
    short_stems: true,
    max: 400, // úzký interval má popisek nad čárou, svislice tak vede vedle sloupců
    start: { entity: 'input_number.start', position: 'above', entities: ['sensor.energy'] },
    intervals: [
      { from: 'start', to: 'current', entities, position: 'above', layer: 2 },
      { from: 'current', to: 'target', entities, position: 'below', layer: 2 },
    ],
  };
  const measure = async (graph) => {
    await show({ ...config, graph });
    return page.evaluate(() => {
      const lines = [...window.root.querySelectorAll('.lines line')].map((l) =>
        Object.fromEntries(['x1', 'y1', 'x2', 'y2'].map((k) => [k, Number(l.getAttribute(k))])),
      );
      const levels = new Set(lines.filter((l) => l.y1 === l.y2).map((l) => l.y1));
      const stems = lines.filter((l) => l.x1 === l.x2 && (levels.has(l.y1) || levels.has(l.y2)));
      const bars = [...window.root.querySelectorAll('.fills > path')].map((b) => b.getBBox().y);
      return {
        lengths: stems.map((l) => Math.abs(l.y1 - l.y2)),
        end: Math.max(...stems.slice(0, 2).map((l) => Math.max(l.y1, l.y2))),
        tip: Math.min(...bars),
      };
    });
  };
  const same = ({ lengths }) => {
    assert.equal(lengths.length, 4);
    assert.ok(Math.max(...lengths) - Math.min(...lengths) <= 1, `délky: ${lengths}`);
  };
  const plain = await measure({});
  same(plain);
  for (const max_height of [90, 100]) {
    const found = await measure({ ...GRAPH, axis: 'value', max_height });
    same(found);
    assert.ok(found.end < found.tip, `svislice končí v ${found.end}, sloupec v ${found.tip}`);
    assert.ok(
      found.lengths[0] >= 9 && found.lengths[0] < plain.lengths[0],
      `délky: ${found.lengths}, bez grafu ${plain.lengths}, max ${max_height}`,
    );
  }
});

test('na ose hodnoty se čas neukazuje', async () => {
  await show({ ...CHARGING, graph: { ...GRAPH, axis: 'value' } });
  const hit = await page.evaluate(() => {
    const [box] = [...window.root.querySelectorAll('.hit')]
      .map((h) => h.getBoundingClientRect())
      .filter((r) => r.width);
    return { x: box.left + box.width * 0.5, y: box.top + box.height / 2 };
  });
  await page.mouse.move(hit.x, hit.y);
  await page.locator('.past .block').first().waitFor();
  assert.equal(await page.locator('.past .when').isVisible(), false);
});

test('bez pozadí nemá karta odsazení ani podklad v barvě karty a graf ustoupí popiskům', async () => {
  await show({ ...CHARGING, title: 'Charging', no_background: true, graph: GRAPH });
  const seen = await page.evaluate(() => {
    const find = (selector) => window.root.querySelector(selector);
    const style = (selector) => getComputedStyle(find(selector));
    return {
      border: style('ha-card').borderStyle,
      content: style('.card-content').padding,
      header: style('.card-header').paddingInline,
      label: style('.block .row').backgroundColor,
      rows: [...window.root.querySelectorAll('.block')]
        .filter((b) => !b.closest('.past'))
        .flatMap((b) => [...b.children])
        .filter((r) => r.offsetWidth).length,
      cuts: window.root.querySelectorAll('#cut-under .under rect').length,
      bars: window.root.querySelectorAll('.graph .fills > path').length,
    };
  });
  assert.equal(seen.border, 'none');
  assert.equal(seen.content, '0px');
  assert.equal(seen.header, '0px');
  assert.match(seen.label, /\/ 0\)$|, 0\)$/);
  assert.ok(seen.bars > 0);
  assert.equal(seen.cuts, seen.rows);
});

test('editor uloží změnu a nezmění ostatní nastavení', async () => {
  const saved = await page.evaluate(
    async (config) => {
      const editor = document.createElement('interval-slider-card-editor');
      document.body.append(editor);
      let result;
      editor.addEventListener('config-changed', (e) => {
        result = e.detail.config;
      });
      editor.setConfig(config);
      editor.hass = window.makeHass();
      const form = editor.querySelector('ha-form');
      form.dispatchEvent(new CustomEvent('value-changed', { detail: { value: { ...form.data, title: 'New' } } }));
      return result;
    },
    { type: 'custom:interval-slider-card', ...CHARGING },
  );
  assert.equal(saved.title, 'New');
  assert.equal(saved.intervals.length, 2);
});

test('koš je na středu výběru akce s popiskem uvnitř i nad ním', async () => {
  const offsets = await page.evaluate(async () => {
    const result = [];
    for (const header of [0, 32]) {
      const actions = document.createElement('ha-form-interval_slider_actions');
      document.body.append(actions);
      actions.schema = { schema: [{ name: 'hold_action' }], remove: 'Remove' };
      actions.data = { hold_action: { action: 'navigate' } };
      const [form, remove] = actions.firstElementChild.children;
      remove.style.height = '48px';
      const editor = document.createElement('div');
      editor.attachShadow({ mode: 'open' }).innerHTML =
        `<div style="height:${header}px"></div><ha-select style="display:block;height:56px"></ha-select><p>Path</p>`;
      form.attachShadow({ mode: 'open' }).append(editor);
      form.style.display = 'block';
      await window.settle();
      const [a, b] = [editor.shadowRoot.querySelector('ha-select'), remove].map((n) => n.getBoundingClientRect());
      result.push(a.top + a.height / 2 - b.top - b.height / 2);
    }
    return result;
  });
  assert.deepEqual(offsets, [0, 0]);
});
