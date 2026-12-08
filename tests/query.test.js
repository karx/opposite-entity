'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildAntipodeQuery } = require('../lib/query');

test('builds a wikibase:around query centered on the antipode (WKT order: lng lat)', () => {
  const q = buildAntipodeQuery(-31.23, -58.53);
  assert.ok(q.includes('"Point(-58.53 -31.23)"^^geo:wktLiteral'), `center point wrong in: ${q}`);
});

test('searches a 10 km radius ordered by distance', () => {
  const q = buildAntipodeQuery(0, 0);
  assert.ok(q.includes('wikibase:radius "10"'));
  assert.match(q, /order\s+by\s+\?distance/i);
});

test('caps results at 50', () => {
  const q = buildAntipodeQuery(0, 0);
  assert.match(q, /LIMIT\s+50/i);
});

test('selects place, labels, optional image, location point, and distance; English with mul fallback', () => {
  const q = buildAntipodeQuery(0, 0);
  assert.ok(q.includes('?place ?placeLabel ?objecttypeLabel ?image ?location ?distance'));
  assert.ok(q.includes('wikibase:language "en,mul"'));
  assert.ok(q.includes('OPTIONAL { ?place wdt:P18'));
  assert.ok(q.includes('OPTIONAL { ?place wdt:P31'));
});

test('deduplicates places via GROUP BY ?place so multi-typed entities do not repeat', () => {
  const q = buildAntipodeQuery(0, 0);
  assert.match(q, /GROUP\s+BY\s+\?place/i);
  assert.match(q, /SAMPLE\(/i);
  assert.match(q, /MIN\(/i);
});
