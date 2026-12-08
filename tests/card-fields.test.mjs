import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCardFields,
  coarsen,
  coarsenPoint,
  formatCoarsenedCoord,
  cardFilename,
} from '../public/js/card-fields.mjs';

const state = {
  latitude: 31.23,
  longitude: 121.47,
  antipode: { latitude: -31.23, longitude: -58.53 },
  bindings: [
    {
      placeLabel: { value: 'Stub Place' },
      objecttypeLabel: { value: 'city' },
      place: { value: 'http://www.wikidata.org/entity/Q1' },
      distanceKm: 2.14,
    },
    {
      placeLabel: { value: 'Second Place' },
      objecttypeLabel: { value: 'lake' },
      place: { value: 'http://www.wikidata.org/entity/Q2' },
    },
  ],
};

test('coarsens coordinates to one decimal (~11 km)', () => {
  assert.equal(coarsen(31.23), '31.2');
  assert.equal(coarsen(-58.53), '-58.5');
  assert.equal(coarsen(-0.04), '0');
  assert.deepEqual(coarsenPoint(-0.04, 121.47), { latitude: 0, longitude: 121.5 });
});

test('formats coarsened coordinates with readable hemispheres', () => {
  assert.equal(formatCoarsenedCoord(31.23, 121.47), '31.2° N, 121.5° E');
  assert.equal(formatCoarsenedCoord(-31.23, -58.53), '31.2° S, 58.5° W');
  assert.equal(formatCoarsenedCoord(-0.04, 0.02), '0°, 0°');
});

test('by default the card does not include any coordinates', () => {
  const fields = buildCardFields(state);
  const keys = fields.map((f) => f.key);
  assert.ok(!keys.includes('point'));
  assert.ok(!keys.includes('antipode-point'));
});

test('opting in adds coarsened point and antipode coordinates', () => {
  const fields = buildCardFields({ ...state, includeCoordinates: true });
  const point = fields.find((f) => f.key === 'point');
  const antipode = fields.find((f) => f.key === 'antipode-point');
  assert.equal(point.value, '31.2° N, 121.5° E');
  assert.equal(antipode.value, '31.2° S, 58.5° W');
  assert.equal(point.label, 'YOUR POINT');
  assert.equal(antipode.label, 'ANTIPODE');
});

test('always summarizes the result count, nearest place with distance, and nearby places', () => {
  const fields = buildCardFields(state);
  const results = fields.find((f) => f.key === 'results');
  const nearest = fields.find((f) => f.key === 'nearest');
  const nearby = fields.find((f) => f.key === 'nearby');
  assert.equal(results.value, '2 places within 10 km');
  assert.equal(nearest.value, 'Stub Place');
  assert.equal(nearest.meta, 'city · 2.1 km');
  assert.equal(nearby.value, 'Second Place');
});

test('summarizes additional nearby places with a remainder count', () => {
  const many = {
    ...state,
    bindings: [
      ...state.bindings,
      { placeLabel: { value: 'Third Place' }, place: { value: 'http://www.wikidata.org/entity/Q3' } },
      { placeLabel: { value: 'Fourth Place' }, place: { value: 'http://www.wikidata.org/entity/Q4' } },
      { placeLabel: { value: 'Fifth Place' }, place: { value: 'http://www.wikidata.org/entity/Q5' } },
    ],
  };
  const nearby = buildCardFields(many).find((f) => f.key === 'nearby');
  assert.equal(nearby.value, 'Second Place, Third Place (+2 more)');
});

test('singular count reads "1 place", zero reads "Open water"', () => {
  const single = buildCardFields({ ...state, bindings: state.bindings.slice(0, 1) });
  assert.equal(single.find((f) => f.key === 'results').value, '1 place within 10 km');
  assert.equal(single.find((f) => f.key === 'nearby'), undefined);

  const ocean = buildCardFields({ ...state, bindings: [] });
  const nearest = ocean.find((f) => f.key === 'nearest');
  assert.equal(ocean.find((f) => f.key === 'results').value, 'Open water');
  assert.equal(nearest.value, 'Nothing catalogued within 10 km');
  assert.equal(nearest.meta, null);
  assert.equal(ocean.find((f) => f.key === 'nearby'), undefined);
});

test('falls back to the entity id when the label is missing', () => {
  const unlabeled = {
    ...state,
    bindings: [{ place: { value: 'http://www.wikidata.org/entity/Q42' } }],
  };
  const nearest = buildCardFields(unlabeled).find((f) => f.key === 'nearest');
  assert.equal(nearest.value, 'Q42');
  assert.equal(nearest.meta, 'unknown type');
});

test('generates safe descriptive PNG filenames', () => {
  assert.equal(cardFilename({ bindings: [] }), 'opposite-entity-open-water.png');
  assert.equal(cardFilename(state), 'opposite-entity-stub-place.png');
  assert.equal(
    cardFilename({ bindings: [{ placeLabel: { value: 'Bogotá / San José' }, place: { value: 'http://www.wikidata.org/entity/Q9' } }] }),
    'opposite-entity-bogota-san-jose.png'
  );
  assert.equal(
    cardFilename({ bindings: [{ placeLabel: { value: '上海市' }, place: { value: 'http://www.wikidata.org/entity/Q8686' } }] }),
    'opposite-entity-q8686.png'
  );
});
