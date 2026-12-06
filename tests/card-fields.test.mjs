import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCardFields, coarsen } from '../public/js/card-fields.mjs';

const state = {
  latitude: 31.23,
  longitude: 121.47,
  antipode: { latitude: -31.23, longitude: -58.53 },
  bindings: [
    { placeLabel: { value: 'Stub Place' }, objecttypeLabel: { value: 'city' }, place: { value: 'http://www.wikidata.org/entity/Q1' } },
    { placeLabel: { value: 'Second Place' }, objecttypeLabel: { value: 'lake' }, place: { value: 'http://www.wikidata.org/entity/Q2' } },
  ],
};

test('coarsens coordinates to one decimal (~11 km)', () => {
  assert.equal(coarsen(31.23), '31.2');
  assert.equal(coarsen(-58.53), '-58.5');
  assert.equal(coarsen(-0.04), '-0');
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
  assert.equal(point.value, '31.2, 121.5');
  assert.equal(antipode.value, '-31.2, -58.5');
  assert.equal(point.label, 'YOUR POINT');
  assert.equal(antipode.label, 'ANTIPODE');
});

test('always summarizes the result count and nearest place', () => {
  const fields = buildCardFields(state);
  const results = fields.find((f) => f.key === 'results');
  const nearest = fields.find((f) => f.key === 'nearest');
  assert.equal(results.value, '2 places within 10 km');
  assert.equal(nearest.value, 'Stub Place · city');
});

test('singular count reads "1 place", zero reads "open water"', () => {
  const single = buildCardFields({ ...state, bindings: state.bindings.slice(0, 1) });
  assert.equal(single.find((f) => f.key === 'results').value, '1 place within 10 km');

  const ocean = buildCardFields({ ...state, bindings: [] });
  const nearest = ocean.find((f) => f.key === 'nearest');
  assert.equal(ocean.find((f) => f.key === 'results').value, 'open water');
  assert.equal(nearest.value, 'Nothing catalogued within 10 km');
});

test('falls back to the entity id when the label is missing', () => {
  const unlabeled = {
    ...state,
    bindings: [{ place: { value: 'http://www.wikidata.org/entity/Q42' } }],
  };
  assert.equal(buildCardFields(unlabeled).find((f) => f.key === 'nearest').value, 'Q42 · unknown type');
});
