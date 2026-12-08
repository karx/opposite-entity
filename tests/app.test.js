'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../index');

async function withServer(queryWikidata, run) {
  const server = createApp(queryWikidata).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    return await run(base);
  } finally {
    server.close();
  }
}

const get = async (base, path) => {
  const res = await fetch(base + path, { signal: AbortSignal.timeout(2000) });
  const body = await res.json();
  return { status: res.status, body };
};

const okStub = async () => ({ head: { vars: ['place'] }, results: { bindings: [{ placeLabel: { value: 'stub place' } }] } });

test('400 with a real-value message when params are missing', async () => {
  await withServer(okStub, async (base) => {
    const { status, body } = await get(base, '/get_opposite');
    assert.equal(status, 400);
    assert.ok(body.error, 'error field must exist');
    assert.match(body.error, /latitude/i);
  });
});

test('400 when params are not numeric or empty', async () => {
  await withServer(okStub, async (base) => {
    const { status, body } = await get(base, '/get_opposite?latitude=abc&longitude=xyz');
    assert.equal(status, 400);
    assert.match(body.error, /number/);

    const empty = await get(base, '/get_opposite?latitude=&longitude=');
    assert.equal(empty.status, 400);
    assert.match(empty.body.error, /number/);
  });
});

test('400 when coordinates are out of range', async () => {
  await withServer(okStub, async (base) => {
    const outOfRange = await get(base, '/get_opposite?latitude=95&longitude=0');
    assert.equal(outOfRange.status, 400);
    assert.match(outOfRange.body.error, /±90/);

    const badLng = await get(base, '/get_opposite?latitude=0&longitude=200');
    assert.equal(badLng.status, 400);
    assert.match(badLng.body.error, /±180/);
  });
});

test('200 passes the WDQS envelope through and queries the true antipode', async () => {
  let receivedQuery = '';
  await withServer(async (q) => { receivedQuery = q; return okStub(); }, async (base) => {
    const { status, body } = await get(base, '/get_opposite?latitude=31.23&longitude=121.47');
    assert.equal(status, 200);
    assert.equal(body.response.results.bindings[0].placeLabel.value, 'stub place');
    assert.ok(receivedQuery.includes('"Point(-58.53 -31.23)"'), `wrong antipode in query: ${receivedQuery}`);
    assert.deepEqual(body.antipode, { latitude: -31.23, longitude: -58.53 });
  });
});

test('502 with the upstream status when WDQS fails', async () => {
  await withServer(async () => { throw new Error('WDQS HTTP 500'); }, async (base) => {
    const { status, body } = await get(base, '/get_opposite?latitude=10&longitude=10');
    assert.equal(status, 502);
    assert.match(body.error, /WDQS HTTP 500/);
  });
});

test('GET /health returns 200 ok', async () => {
  await withServer(okStub, async (base) => {
    const { status, body } = await get(base, '/health');
    assert.equal(status, 200);
    assert.equal(body.status, 'ok');
  });
});

test('CSP allows direct browser WDQS connections for client-only mode', async () => {
  await withServer(okStub, async (base) => {
    const res = await fetch(`${base}/`, { signal: AbortSignal.timeout(2000) });
    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /connect-src 'self' https:\/\/query\.wikidata\.org/);
  });
});
