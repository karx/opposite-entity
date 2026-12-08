import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  WDQS_ENDPOINT,
  validateAndComputeAntipode,
  buildAntipodeQuery,
  queryWdqsDirect,
  lookupAntipodeDirect,
} from '../public/js/wdqs.mjs';

const require = createRequire(import.meta.url);
const { computeAntipode: backendComputeAntipode } = require('../lib/antipode');
const { buildAntipodeQuery: backendBuildQuery } = require('../lib/query');

test('validateAndComputeAntipode matches backend parity for valid inputs and edge cases', () => {
  const cases = [
    ['28.61', '77.23'],
    ['-28.652', '-152.769'],
    [31.23, 121.47],
    [0, 179.5],
    [0, -179.5],
    [0, 0],
    [90, 0],
    [0, 180],
  ];
  for (const [lat, lng] of cases) {
    assert.deepEqual(
      validateAndComputeAntipode(lat, lng),
      backendComputeAntipode(lat, lng),
      `mismatch for (${lat}, ${lng})`
    );
  }
  assert.ok(!Object.is(validateAndComputeAntipode(0, 180).latitude, -0));
  assert.ok(!Object.is(validateAndComputeAntipode(0, 180).longitude, -0));
});

test('validateAndComputeAntipode rejects non-numeric input with TypeError', () => {
  assert.throws(() => validateAndComputeAntipode('abc', '12'), TypeError);
  assert.throws(() => validateAndComputeAntipode(undefined, undefined), TypeError);
  assert.throws(() => validateAndComputeAntipode('', ''), TypeError);
  assert.throws(() => validateAndComputeAntipode('   ', '0'), TypeError);
  assert.throws(() => validateAndComputeAntipode(null, 0), TypeError);
  assert.throws(() => validateAndComputeAntipode(true, false), TypeError);
});

test('validateAndComputeAntipode rejects out-of-range coordinates with RangeError', () => {
  assert.throws(() => validateAndComputeAntipode(91, 0), RangeError);
  assert.throws(() => validateAndComputeAntipode(0, 181), RangeError);
  assert.throws(() => validateAndComputeAntipode(-90.5, 0), RangeError);
});

test('buildAntipodeQuery matches backend SPARQL query exactly', () => {
  assert.equal(buildAntipodeQuery(-31.23, -58.53), backendBuildQuery(-31.23, -58.53));
  assert.equal(buildAntipodeQuery(28.652, 27.231), backendBuildQuery(28.652, 27.231));
});

test('queryWdqsDirect sends a CORS simple GET with Accept header only (no preflight headers)', async () => {
  let captured = null;
  const fakeFetch = async (url, options) => {
    captured = { url, options };
    return {
      ok: true,
      status: 200,
      json: async () => ({ head: { vars: [] }, results: { bindings: [] } }),
    };
  };

  const result = await queryWdqsDirect('SELECT 1', { fetchImpl: fakeFetch });
  assert.deepEqual(result, { head: { vars: [] }, results: { bindings: [] } });
  assert.equal(captured.url, `${WDQS_ENDPOINT}?query=${encodeURIComponent('SELECT 1')}`);
  assert.deepEqual(captured.options.headers, { Accept: 'application/sparql-results+json' });
  assert.ok(captured.options.signal instanceof AbortSignal);
});

test('queryWdqsDirect rejects with WDQS HTTP status on non-2xx response', async () => {
  const fakeFetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
  await assert.rejects(() => queryWdqsDirect('SELECT 1', { fetchImpl: fakeFetch }), /WDQS HTTP 429/);
});

test('queryWdqsDirect honors caller AbortSignal', async () => {
  const controller = new AbortController();
  let seenSignal = null;
  const fakeFetch = async (_url, options) => {
    seenSignal = options.signal;
    controller.abort();
    const err = new Error('aborted');
    err.name = 'AbortError';
    throw err;
  };
  await assert.rejects(
    () => queryWdqsDirect('SELECT 1', { fetchImpl: fakeFetch, signal: controller.signal }),
    (err) => err && err.name === 'AbortError'
  );
  assert.equal(seenSignal.aborted, true);
});

test('lookupAntipodeDirect returns the same { antipode, response } envelope as /get_opposite', async () => {
  let requestedUrl = '';
  const wdqsBody = { head: { vars: ['place'] }, results: { bindings: [{ placeLabel: { value: 'Stub' } }] } };
  const fakeFetch = async (url) => {
    requestedUrl = url;
    return { ok: true, status: 200, json: async () => wdqsBody };
  };

  const out = await lookupAntipodeDirect('31.23', '121.47', { fetchImpl: fakeFetch });
  assert.deepEqual(out.antipode, { latitude: -31.23, longitude: -58.53 });
  assert.deepEqual(out.response, wdqsBody);
  assert.ok(requestedUrl.includes(encodeURIComponent('"Point(-58.53 -31.23)"')));
});

test('lookupAntipodeDirect validates inputs before fetching WDQS', async () => {
  let called = false;
  const fakeFetch = async () => {
    called = true;
    return { ok: true, status: 200, json: async () => ({}) };
  };
  await assert.rejects(() => lookupAntipodeDirect('bad', '0', { fetchImpl: fakeFetch }), TypeError);
  await assert.rejects(() => lookupAntipodeDirect('95', '0', { fetchImpl: fakeFetch }), RangeError);
  assert.equal(called, false);
});
