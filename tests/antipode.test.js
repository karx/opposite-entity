'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { computeAntipode } = require('../lib/antipode');

test('inverts latitude and flips hemisphere sign for positive (eastern) longitudes', () => {
  // New Delhi (28.61, 77.23E) -> antipode in the Pacific (-28.61, -102.77)
  assert.deepEqual(computeAntipode('28.61', '77.23'), { latitude: -28.61, longitude: -102.77 });
});

test('adds 180 for negative (western) longitudes', () => {
  // README demo point (-28.652, -152.769W) -> Egypt (28.652, 27.231E)
  assert.deepEqual(computeAntipode('-28.652', '-152.769'), { latitude: 28.652, longitude: 27.231 });
});

test('eastern-hemisphere case: Shanghai antipodes to Argentina', () => {
  // (31.23, 121.47E) -> (-31.23, -58.53) Argentina, NOT +58.53 Indian Ocean
  const result = computeAntipode(31.23, 121.47);
  assert.equal(result.longitude, -58.53);
});

test('returns numbers, accepting numeric strings from query params', () => {
  const result = computeAntipode('40.5', '86.55');
  assert.equal(typeof result.latitude, 'number');
  assert.equal(typeof result.longitude, 'number');
});

test('handles the antimeridian', () => {
  assert.deepEqual(computeAntipode(0, 179.5), { latitude: 0, longitude: -0.5 });
  assert.deepEqual(computeAntipode(0, -179.5), { latitude: 0, longitude: 0.5 });
});

test('handles the prime meridian, equator and poles', () => {
  assert.deepEqual(computeAntipode(0, 0), { latitude: 0, longitude: 180 });
  assert.deepEqual(computeAntipode(90, 0), { latitude: -90, longitude: 180 });
});

test('returns clean values: no -0, no float artifacts', () => {
  const result = computeAntipode(-28.652, -152.769);
  assert.deepEqual(result, { latitude: 28.652, longitude: 27.231 });
  assert.ok(!Object.is(result.latitude, -0));
});

test('rejects non-numeric input with TypeError', () => {
  assert.throws(() => computeAntipode('abc', '12'), TypeError);
  assert.throws(() => computeAntipode(undefined, undefined), TypeError);
  assert.throws(() => computeAntipode('', ''), TypeError);
  assert.throws(() => computeAntipode('   ', '0'), TypeError);
  assert.throws(() => computeAntipode(null, 0), TypeError);
  assert.throws(() => computeAntipode(true, false), TypeError);
});

test('rejects out-of-range coordinates with RangeError', () => {
  assert.throws(() => computeAntipode(91, 0), RangeError);
  assert.throws(() => computeAntipode(0, 181), RangeError);
  assert.throws(() => computeAntipode(-90.5, 0), RangeError);
});
