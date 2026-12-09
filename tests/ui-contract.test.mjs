import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const appJs = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
const tokensCss = readFileSync(new URL('../public/styles/tokens.css', import.meta.url), 'utf8');
const uiCss = readFileSync(new URL('../public/styles/ui.css', import.meta.url), 'utf8');

test('every getElementById in app.js exists in index.html', () => {
  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const jsIds = [...appJs.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);
  assert.ok(jsIds.length > 0, 'app.js should query DOM elements');
  for (const id of jsIds) {
    assert.ok(htmlIds.has(id), `app.js references #${id} which is missing from public/index.html`);
  }
});

test('every --k-* custom property referenced in ui.css is defined in tokens.css', () => {
  const defined = new Set([...tokensCss.matchAll(/(--k-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set([...uiCss.matchAll(/var\(\s*(--k-[a-z0-9-]+)/g)].map((m) => m[1]));
  assert.ok(used.size > 0, 'ui.css should reference tokens');
  for (const token of used) {
    assert.ok(defined.has(token), `ui.css references undefined token ${token}`);
  }
});

test('map container avoids invalid role="application" without keyboard controls', () => {
  assert.ok(!html.includes('role="application"'), 'map should not use role="application" without keyboard handlers');
});

test('ui.css styles legend swatches, summary, idle state, share block, share preview, presets, local radar inset, and mode badge', () => {
  for (const selector of [
    '.swatch.you',
    '.swatch.antipode',
    '.swatch.entity',
    '.summary',
    '.results .idle',
    '.share',
    '.share-preview',
    '.presets',
    '.local-map',
    '.mode-badge',
  ]) {
    assert.ok(uiCss.includes(selector), `ui.css is missing styling for ${selector}`);
  }
});

test('index.html exposes presets, geolocation button, summary readout, local radar inset, share preview & actions, and mode toggle', () => {
  for (const required of [
    'data-lat=',
    'id="locate"',
    'id="summary"',
    'id="local-map"',
    'id="share-block"',
    'id="share-preview"',
    'id="share-native"',
    'id="share-image"',
    'id="download-image"',
    'id="copy-link"',
    'id="mode-toggle"',
    'id="transport-meta"',
  ]) {
    assert.ok(html.includes(required), `index.html is missing ${required}`);
  }
});

test('static assets use subpath-safe relative paths (GitHub Pages compatible)', () => {
  assert.ok(!/(?:href|src)="\//.test(html), 'index.html must not use root-relative / asset paths');
  assert.ok(!appJs.includes("'/assets/"), 'app.js must resolve assets via import.meta.url, not root-relative /assets/');
  assert.ok(!appJs.includes("`/assets/"), 'app.js must resolve assets via import.meta.url, not root-relative /assets/');
  assert.ok(!appJs.includes("'/get_opposite"), 'app.js must route lookups through transport.mjs');
});

test('app.js guards concurrent searches with AbortController and renders clickable Wikidata links', () => {
  assert.ok(appJs.includes('AbortController'), 'app.js must abort superseded searches');
  assert.ok(appJs.includes('normalizeBindings'), 'app.js must normalize/dedupe bindings');
  assert.ok(appJs.includes('noopener'), 'external Wikidata links must set rel="noopener noreferrer"');
});

test('app.js hardens share-card rendering, capability detection, and geolocation privacy', () => {
  assert.ok(appJs.includes('canShare({ files:'), 'app.js must test file-sharing capability, not just canShare existence');
  assert.ok(appJs.includes('img.decode'), 'app.js should await img.decode before canvas rasterization');
  assert.ok(appJs.includes('Font load failed'), 'loadFonts must validate HTTP status before caching');
  assert.ok(appJs.includes('includeCoords.checked = false'), 'geolocation must reset coordinate opt-in');
});

test('GitHub Pages workflow tests the suite and deploys a self-contained public/ directory', () => {
  const workflow = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  assert.match(workflow, /pages:\s*write/);
  assert.match(workflow, /id-token:\s*write/);
  assert.match(workflow, /run:\s*npm test/);
  assert.match(workflow, /actions\/upload-pages-artifact@v3/);
  assert.match(workflow, /path:\s*public/);
  assert.match(workflow, /actions\/deploy-pages@v4/);

  assert.ok(existsSync(fileURLToPath(new URL('../public/.nojekyll', import.meta.url))), 'public/.nojekyll should exist');

  // Verify every relative static asset referenced in index.html and tokens.css exists in public/.
  const htmlRefs = [...html.matchAll(/(?:href|src)="(\.[^"]+)"/g)].map((m) => m[1]);
  assert.ok(htmlRefs.length >= 3, 'index.html should reference relative stylesheets and script');
  for (const ref of htmlRefs) {
    const resolved = fileURLToPath(new URL(ref, new URL('../public/index.html', import.meta.url)));
    assert.ok(existsSync(resolved), `missing static asset referenced by index.html: ${ref}`);
  }

  const fontRefs = [...tokensCss.matchAll(/url\(['"](\.\.[^'"]+)['"]\)/g)].map((m) => m[1]);
  assert.ok(fontRefs.length === 3, 'tokens.css should reference all 3 bundled font weights');
  for (const ref of fontRefs) {
    const resolved = fileURLToPath(new URL(ref, new URL('../public/styles/tokens.css', import.meta.url)));
    assert.ok(existsSync(resolved), `missing font referenced by tokens.css: ${ref}`);
  }
});

test('index.html and package.json declare canonical GitHub Pages site URL', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.homepage, 'https://karx.github.io/opposite-entity/');
  assert.match(html, /<link rel="canonical" href="https:\/\/karx\.github\.io\/opposite-entity\/">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/karx\.github\.io\/opposite-entity\/">/);
});
