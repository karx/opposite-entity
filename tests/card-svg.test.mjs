import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  renderCard,
  extractWorldMapPaths,
  truncate,
  TOKENS,
} from '../public/js/card-svg.mjs';

const fields = [
  { key: 'results', label: 'RESULTS', value: '2 places within 10 km' },
  { key: 'nearest', label: 'NEAREST', value: 'Stub Place', meta: 'city · 2.1 km' },
  { key: 'nearby', label: 'ALSO NEARBY', value: 'Second Place' },
];

const worldSvgText = readFileSync(new URL('../public/assets/world.svg', import.meta.url), 'utf8');

test('renders a 1200x630 SVG with explicit dimensions, site title, and attribution', () => {
  const svg = renderCard(fields);
  assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /width="1200" height="630" viewBox="0 0 1200 630"/);
  assert.match(svg, /OPPOSITE ENTITY/);
  assert.match(svg, /karx\.github\.io\/opposite-entity/);
  assert.ok(!svg.includes('opposite.akriya.co.in'), 'must not reference retired opposite.akriya.co.in domain');
  assert.match(svg, /NO COORDINATES INCLUDED/);
});

test('renders every field label, value, and meta detail', () => {
  const svg = renderCard(fields);
  assert.match(svg, /RESULTS/);
  assert.match(svg, /2 places within 10 km/);
  assert.match(svg, /NEAREST/);
  assert.match(svg, /Stub Place/);
  assert.match(svg, /city · 2\.1 km/);
  assert.match(svg, /ALSO NEARBY/);
  assert.match(svg, /Second Place/);
});

test('XML-escapes field text (Wikidata strings are external)', () => {
  const hostile = [{ key: 'nearest', label: 'NEAREST', value: 'A & B <tag> "q" \u2019', meta: 'x <y> & z' }];
  const svg = renderCard(hostile);
  assert.ok(!svg.includes('<tag>'), 'raw <tag> must not appear');
  assert.ok(!svg.includes('<y>'), 'raw <y> must not appear');
  assert.ok(svg.includes('A &amp; B &lt;tag&gt;'));
  assert.ok(svg.includes('x &lt;y&gt; &amp; z'));
});

test('truncates overly long Latin and wide CJK field values by display width', () => {
  const longName = 'A'.repeat(120);
  const svg = renderCard([{ key: 'nearest', label: 'NEAREST', value: longName }]);
  assert.ok(!svg.includes(longName), 'untruncated 120-char string must not overflow card');
  assert.ok(svg.includes('…'), 'truncated string should end with an ellipsis');

  const cjk = '東京駅周辺地域名'.repeat(5); // 40 CJK chars = 80 display columns
  const truncatedCjk = truncate(cjk, 42);
  assert.ok(truncatedCjk.endsWith('…'));
  assert.ok([...truncatedCjk].length <= 22, 'wide CJK characters must count as 2 columns');
});

test('embeds subtle background world map and optional coarsened markers', () => {
  const worldMap = extractWorldMapPaths(worldSvgText);
  assert.ok(worldMap && worldMap.land.length > 1000, 'should extract land paths from world.svg');
  assert.ok(worldMap.graticule.length > 50, 'should extract graticule paths from world.svg');

  const withoutMarkers = renderCard(fields, { worldMap });
  assert.match(withoutMarkers, /viewBox="0 0 1440 720"/);
  assert.ok(!withoutMarkers.includes('stroke-dasharray="6 6"'), 'must not draw antipode chord when markers are omitted');

  const withCoords = renderCard(
    [
      ...fields,
      { key: 'point', label: 'YOUR POINT', value: '40.4° N, 3.7° W' },
      { key: 'antipode-point', label: 'ANTIPODE', value: '40.4° S, 176.3° E' },
    ],
    {
      worldMap,
      markers: {
        point: { latitude: 40.4, longitude: -3.7 },
        antipode: { latitude: -40.4, longitude: 176.3 },
      },
      radar: {
        antipode: { latitude: -40.4168, longitude: 176.2962 },
        items: [{ point: { latitude: -40.4, longitude: 176.31 } }],
      },
    }
  );
  assert.ok(withCoords.includes('stroke-dasharray="6 6"'), 'should draw dashed connector between coarsened markers');
  assert.match(withCoords, /COORDS COARSENED ~11 KM/);
  assert.match(withCoords, /10 KM RADAR · NORTH UP/);
  assert.match(withCoords, /40\.4° N, 3\.7° W/);
  assert.match(withCoords, /40\.4° S, 176\.3° E/);
});

test('renders open-water radar inset when radar has zero items', () => {
  const svg = renderCard(
    [
      { key: 'results', label: 'RESULTS', value: 'Open water' },
      { key: 'nearest', label: 'NEAREST', value: 'Nothing catalogued within 10 km', meta: null },
    ],
    {
      radar: { antipode: { latitude: -10, longitude: -140 }, items: [] },
    }
  );
  assert.match(svg, /10 KM RADAR · OPEN WATER/);
});

test('card colors cannot drift from tokens.css', () => {
  const css = readFileSync(new URL('../public/styles/tokens.css', import.meta.url), 'utf8');
  for (const name of ['--k-bg', '--k-panel', '--k-card', '--k-border', '--k-border-strong', '--k-label', '--k-data', '--k-select', '--k-geo', '--k-body', '--k-dim-text', '--k-err', '--k-accent']) {
    const match = css.match(new RegExp(`${name}:([^;]+);`));
    assert.ok(match, `${name} missing from tokens.css`);
    assert.equal(TOKENS[name], match[1].trim(), `${name} drifted between card-svg and tokens.css`);
  }
});
