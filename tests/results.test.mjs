import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBindings, parseCoordsFromSearch, formatSearchQuery } from '../public/js/results.mjs';

test('normalizes bindings with id, safe uri, label, type, distance, and parsed location', () => {
  const items = normalizeBindings([
    {
      place: { value: 'http://www.wikidata.org/entity/Q123' },
      placeLabel: { value: 'Weber' },
      objecttypeLabel: { value: 'locality' },
      location: { value: 'Point(176.1833 -40.4)' },
      distance: { value: '2.345' },
    },
  ]);
  assert.equal(items.length, 1);
  assert.deepEqual(items[0], {
    id: 'Q123',
    uri: 'https://www.wikidata.org/entity/Q123',
    name: 'Weber',
    type: 'locality',
    distanceKm: 2.35,
    point: { latitude: -40.4, longitude: 176.1833 },
  });
});

test('deduplicates repeated entities and merges distinct types', () => {
  const items = normalizeBindings([
    {
      place: { value: 'http://www.wikidata.org/entity/Q1' },
      placeLabel: { value: 'Concordia' },
      objecttypeLabel: { value: 'city' },
      distance: { value: '1.2' },
    },
    {
      place: { value: 'http://www.wikidata.org/entity/Q1' },
      placeLabel: { value: 'Concordia' },
      objecttypeLabel: { value: 'municipality' },
      distance: { value: '1.2' },
    },
    {
      place: { value: 'http://www.wikidata.org/entity/Q1' },
      placeLabel: { value: 'Concordia' },
      objecttypeLabel: { value: 'city' },
    },
  ]);
  assert.equal(items.length, 1);
  assert.equal(items[0].type, 'city, municipality');
});

test('falls back to entity QID when placeLabel is missing and blocks unsafe URIs', () => {
  const items = normalizeBindings([
    { place: { value: 'http://www.wikidata.org/entity/Q42' } },
    { place: { value: 'javascript:alert(1)' }, placeLabel: { value: 'Bad' } },
  ]);
  assert.equal(items[0].name, 'Q42');
  assert.equal(items[0].uri, 'https://www.wikidata.org/entity/Q42');
  assert.equal(items[1].uri, null);
});

test('parses valid lat/lng from URL query string and rejects invalid params', () => {
  assert.deepEqual(parseCoordsFromSearch('?lat=31.23&lng=121.47'), { latitude: 31.23, longitude: 121.47 });
  assert.deepEqual(parseCoordsFromSearch('?latitude=-40.4&longitude=-3.7'), { latitude: -40.4, longitude: -3.7 });
  assert.equal(parseCoordsFromSearch(''), null);
  assert.equal(parseCoordsFromSearch('?lat=&lng='), null);
  assert.equal(parseCoordsFromSearch('?lat=95&lng=0'), null);
  assert.equal(parseCoordsFromSearch('?lat=0&lng=190'), null);
  assert.equal(parseCoordsFromSearch('?lat=abc&lng=10'), null);
});

test('formats clean search query strings', () => {
  assert.equal(formatSearchQuery(31.23, 121.47), '?lat=31.23&lng=121.47');
  assert.equal(formatSearchQuery(31.23, 121.47, { mode: 'direct' }), '?lat=31.23&lng=121.47&mode=direct');
});
