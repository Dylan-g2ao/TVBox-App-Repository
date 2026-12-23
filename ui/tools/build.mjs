// Run from any directory with Node.js 18+. Generates both catalogs and the main preview data.
import { extension } from '../board-game/build.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const check = process.argv.includes('--check');
const sources = {
  themes: ['midnight', 'minimal-light', 'nature', 'kids', 'neon'],
  components: ['button', 'card', 'dialog', 'progress', 'scoreboard', 'navigation',
    'list-item', 'switch', 'selector', 'toast'],
  layouts: ['center', 'split', 'grid', 'dashboard', 'immersive', 'carousel', 'list'],
};
const text = value => typeof value === 'string' && value.trim().length > 0;
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const read = path => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');
const digest = raw => createHash('sha256').update(raw).digest('hex');

function validateLayout({ description, requiredSlots, optionalSlots, focus }, slug) {
  assert.deepEqual(requiredSlots, slug === 'split' ? ['content', 'aside'] : ['content'], 'requiredSlots');
  assert.deepEqual(optionalSlots, ['header', 'actions'], 'optionalSlots');
  assert(text(focus) && [...focus].length <= 45, 'focus');
  assert([...description].length <= 55, 'description');
}

function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
    const c = parseInt(pair, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function validateTheme({ scheme, colors, radii, typography }) {
  assert(['dark', 'light'].includes(scheme), 'scheme');
  const surfaces = ['background', 'surface', 'raised'];
  const foregrounds = ['text', 'muted', 'accent', 'focus'];
  const keys = [...surfaces, ...foregrounds, 'onAccent', 'border', 'track', 'danger', 'onDanger'];
  for (const key of keys) {
    assert(/^#[\da-f]{6}$/i.test(colors[key]), `colors.${key} must be #RRGGBB`);
  }
  for (const key of ['panel', 'control', 'pill']) {
    assert(Number.isInteger(radii[key]) && radii[key] >= 0, `radii.${key}`);
  }
  for (const key of ['title', 'body', 'small', 'weight']) {
    assert(Number.isInteger(typography[key]) && typography[key] > 0, `typography.${key}`);
  }
  function contrast(a, b, minimum = 4.5) {
    const ratio = (luminance(colors[a]) + 0.05) / (luminance(colors[b]) + 0.05);
    const result = Math.max(ratio, 1 / ratio);
    assert(result >= minimum, `${a}/${b} contrast ${result.toFixed(3)} < ${minimum}`);
  }
  for (const fg of foregrounds) for (const bg of surfaces) contrast(fg, bg);
  contrast('onAccent', 'accent');
  contrast('onDanger', 'danger');
  contrast('accent', 'track', 3);
}

function validateComponent({ props, actions }) {
  assert(record(props) && Object.keys(props).length, 'props');
  assert(Array.isArray(actions) && actions.every(text), 'actions');
  for (const [key, spec] of Object.entries(props)) {
    const { type, default: value, maxLength, min, max, minItems, maxItems } = spec;
    const validText = s => text(s) && (maxLength === undefined || [...s].length <= maxLength);
    const within = (n, lo, hi) => (lo === undefined || n >= lo) && (hi === undefined || n <= hi);
    const error = `invalid props.${key} definition or default`;
    for (const limit of [maxLength, minItems, maxItems]) {
      assert(limit === undefined || (Number.isSafeInteger(limit) && limit > 0), error);
    }
    if (type === 'string') {
      assert(validText(value), error);
      if (spec.enum !== undefined) {
        assert(Array.isArray(spec.enum) && spec.enum.every(validText) && spec.enum.includes(value), error);
      }
    } else if (type === 'strings') {
      assert(Array.isArray(value) && value.length && value.every(validText)
        && within(value.length, minItems, maxItems), error);
    } else if (type === 'integer') {
      assert([min, max].every(n => n === undefined || Number.isSafeInteger(n)), error);
      assert(Number.isSafeInteger(value) && within(value, min, max), error);
    } else {
      assert(type === 'boolean' && typeof value === 'boolean', error);
    }
  }
  if (props.selected) {
    assert(props.selected.type === 'integer' && props.items?.type === 'strings'
      && props.selected.default >= 0 && props.selected.default < props.items.default.length,
    'selected must index an item');
  }
}

const catalog = { schemaVersion: 1 };
const data = { schemaVersion: 1 };
for (const [kind, slugs] of Object.entries(sources)) {
  catalog[kind] = [];
  data[kind] = [];
  for (const slug of slugs) {
    const path = `${kind}/${slug}/v1.json`;
    try {
      // The distribution repository stores these files as UTF-8 with LF.
      const raw = read(path);
      const item = JSON.parse(raw);
      const { id, name, description, version } = item;
      assert.equal(id, `${kind.slice(0, -1)}.${slug}`);
      assert.equal(version, 1);
      assert(text(name) && text(description), 'missing name or description');
      if (kind === 'themes') validateTheme(item);
      else if (kind === 'layouts') validateLayout(item, slug);
      else validateComponent(item);
      const sha256 = digest(raw);
      catalog[kind].push({ id, name, description, version, path, sha256 });
      data[kind].push(item);
    } catch (error) {
      throw new Error(`${path}: ${error.message}`, { cause: error });
    }
  }
}

function output(path, content) {
  const file = new URL(path, root);
  if (check) {
    assert(readFileSync(file, 'utf8') === content, `${path} is stale. Run node ui/tools/build.mjs`);
  } else {
    mkdirSync(new URL('.', file), { recursive: true });
    writeFileSync(file, content);
  }
}

const payload = JSON.stringify(data).replace(/[<>&\u2028\u2029]/g,
  c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
catalog.layoutRuntime = ['layouts/v1.css', 'layouts/v1.js'].map(path => {
  const source = read(path);
  assert(text(source) && !/<\/(?:script|style)/i.test(source), `Invalid inline layout asset ${path}`);
  return { path, sha256: digest(source) };
});
catalog.extensions = [extension];
output('catalog.json', JSON.stringify(catalog, null, 2) + '\n');
output('preview/data.js', `window.TVBOX_UI_DATA = ${payload};\n`);
console.log(`${check ? 'Verified' : 'Built'} ${data.themes.length} themes, ${data.components.length} components, ${data.layouts.length} layouts`);
