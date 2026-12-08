import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderCard, TOKENS } from '../public/js/card-svg.mjs';

const fields = [
  { key: 'results', label: 'RESULTS', value: '2 places within 10 km' },
  { key: 'nearest', label: 'NEAREST', value: 'Stub Place · city' },
];

test('renders a 1200x630 SVG with the site title and attribution', () => {
  const svg = renderCard(fields);
  assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /viewBox="0 0 1200 630"/);
  assert.match(svg, /OPPOSITE ENTITY/);
  assert.match(svg, /opposite\.akriya\.co\.in/);
});

test('renders every field label and value', () => {
  const svg = renderCard(fields);
  assert.match(svg, /RESULTS/);
  assert.match(svg, /2 places within 10 km/);
  assert.match(svg, /NEAREST/);
  assert.match(svg, /Stub Place · city/);
});

test('XML-escapes field text (Wikidata strings are external)', () => {
  const hostile = [{ key: 'x', label: 'NEAREST', value: 'A & B <tag> "q" \u2019' }];
  const svg = renderCard(hostile);
  assert.ok(!svg.includes('<tag>'), 'raw <tag> must not appear');
  assert.ok(svg.includes('A &amp; B &lt;tag&gt;'));
});

test('truncates overly long field values so text stays inside the 1200px card', () => {
  const longName = 'A'.repeat(120);
  const svg = renderCard([{ key: 'nearest', label: 'NEAREST', value: longName }]);
  assert.ok(!svg.includes(longName), 'untruncated 120-char string must not overflow card');
  assert.ok(svg.includes('…'), 'truncated string should end with an ellipsis');
});

test('card colors cannot drift from tokens.css', () => {
  const css = readFileSync(new URL('../public/styles/tokens.css', import.meta.url), 'utf8');
  for (const name of ['--k-bg', '--k-panel', '--k-card', '--k-border', '--k-border-strong', '--k-label', '--k-data', '--k-body', '--k-dim-text', '--k-err', '--k-accent']) {
    const match = css.match(new RegExp(`${name}:([^;]+);`));
    assert.ok(match, `${name} missing from tokens.css`);
    assert.equal(TOKENS[name], match[1].trim(), `${name} drifted between card-svg and tokens.css`);
  }
});
