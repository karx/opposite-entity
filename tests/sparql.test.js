'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SPARQLQueryDispatcher } = require('../await-sparql');

function fakeFetch(status, body, captured = {}) {
  return async (url, options) => {
    captured.url = url;
    captured.headers = options.headers;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    };
  };
}

test('sends a descriptive User-Agent and SPARQL Accept header (WDQS policy)', async () => {
  const captured = {};
  const dispatcher = new SPARQLQueryDispatcher({ fetchImpl: fakeFetch(200, {}, captured) });
  await dispatcher.query('SELECT 1');
  assert.ok(captured.headers['User-Agent'], 'User-Agent header must be set');
  assert.match(captured.headers['User-Agent'], /opposite-entity/);
  assert.match(captured.headers['User-Agent'], /https:/);
  assert.equal(captured.headers['Accept'], 'application/sparql-results+json');
});

test('URL-encodes the query against the Wikidata endpoint', async () => {
  const captured = {};
  const dispatcher = new SPARQLQueryDispatcher({ fetchImpl: fakeFetch(200, {}, captured) });
  await dispatcher.query('SELECT ?a WHERE { ?a wdt:P31 ?b }');
  assert.ok(captured.url.startsWith('https://query.wikidata.org/sparql?query='));
  assert.ok(captured.url.includes(encodeURIComponent('SELECT ?a')));
});

test('rejects with the HTTP status on non-2xx responses', async () => {
  const dispatcher = new SPARQLQueryDispatcher({ fetchImpl: fakeFetch(500, {}) });
  await assert.rejects(() => dispatcher.query('SELECT 1'), /HTTP 500/);
});

test('resolves with the parsed SPARQL JSON on success', async () => {
  const result = { head: { vars: ['place'] }, results: { bindings: [] } };
  const dispatcher = new SPARQLQueryDispatcher({ fetchImpl: fakeFetch(200, result) });
  assert.deepEqual(await dispatcher.query('SELECT 1'), result);
});

test('exports a default query function with the dispatcher wired up', async () => {
  const awaitSparql = require('../await-sparql');
  assert.equal(typeof awaitSparql.queryWikidata, 'function');
});
