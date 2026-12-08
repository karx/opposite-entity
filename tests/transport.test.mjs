import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseModeFromSearch,
  probeServerHealth,
  createTransport,
} from '../public/js/transport.mjs';

function jsonResponse(status, body, contentType = 'application/json') {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => (k.toLowerCase() === 'content-type' ? contentType : null) },
    json: async () => body,
  };
}

function htmlResponse(status, html = '<!doctype html><html>404</html>') {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null) },
    json: async () => {
      throw new SyntaxError(`Unexpected token '<' in ${html.slice(0, 10)}`);
    },
  };
}

test('parseModeFromSearch recognizes direct and server modes case-insensitively', () => {
  assert.equal(parseModeFromSearch('?mode=direct'), 'direct');
  assert.equal(parseModeFromSearch('?lat=10&mode=SERVER'), 'server');
  assert.equal(parseModeFromSearch('?mode=unknown'), null);
  assert.equal(parseModeFromSearch(''), null);
});

test('probeServerHealth returns true only for 200 JSON { status: "ok" }', async () => {
  assert.equal(
    await probeServerHealth({ fetchImpl: async () => jsonResponse(200, { status: 'ok' }) }),
    true
  );
  assert.equal(
    await probeServerHealth({ fetchImpl: async () => htmlResponse(404) }),
    false
  );
  // GitHub Pages / SPA static host returning 200 HTML fallback must NOT count as healthy server
  assert.equal(
    await probeServerHealth({ fetchImpl: async () => htmlResponse(200, '<html>index</html>') }),
    false
  );
  assert.equal(
    await probeServerHealth({ fetchImpl: async () => jsonResponse(200, { status: 'nope' }) }),
    false
  );
  assert.equal(
    await probeServerHealth({ fetchImpl: async () => { throw new TypeError('network down'); } }),
    false
  );
});

test('auto mode uses direct WDQS immediately when ./health returns 404 (GitHub Pages)', async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    return htmlResponse(404);
  };
  const directStub = async () => ({
    antipode: { latitude: -40.4168, longitude: 176.2962 },
    response: { head: { vars: [] }, results: { bindings: [] } },
  });

  const transport = createTransport({ fetchImpl: fakeFetch, directLookup: directStub });
  const state = await transport.detect();
  assert.equal(state.serverAvailable, false);
  assert.equal(state.activeMode, 'direct');

  const result = await transport.lookup('40.4168', '-3.7038');
  assert.equal(result.mode, 'direct');
  assert.equal(result.fellBack, false);
  // Should only have probed ./health once and never hit ./get_opposite
  assert.deepEqual(calls, ['./health']);
});

test('auto mode uses server when ./health returns ok', async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url === './health') return jsonResponse(200, { status: 'ok' });
    return jsonResponse(200, {
      antipode: { latitude: -31.23, longitude: -58.53 },
      response: { head: { vars: [] }, results: { bindings: [] } },
    });
  };
  let directCalled = false;
  const directStub = async () => {
    directCalled = true;
    throw new Error('should not call direct');
  };

  const transport = createTransport({ fetchImpl: fakeFetch, directLookup: directStub });
  const result = await transport.lookup('31.23', '121.47');
  assert.equal(result.mode, 'server');
  assert.equal(result.fellBack, false);
  assert.deepEqual(result.antipode, { latitude: -31.23, longitude: -58.53 });
  assert.equal(directCalled, false);
  assert.equal(calls.length, 2);
  assert.equal(calls[0], './health');
  assert.ok(calls[1].startsWith('./get_opposite?'));
});

test('auto mode falls back to direct WDQS if server becomes unreachable mid-session', async () => {
  const fakeFetch = async (url) => {
    if (url === './health') return jsonResponse(200, { status: 'ok' });
    throw new TypeError('Failed to fetch');
  };
  const directStub = async () => ({
    antipode: { latitude: -31.23, longitude: -58.53 },
    response: { head: { vars: [] }, results: { bindings: [] } },
  });

  const transport = createTransport({ fetchImpl: fakeFetch, directLookup: directStub });
  await transport.detect();
  assert.equal(transport.getState().activeMode, 'server');

  const result = await transport.lookup('31.23', '121.47');
  assert.equal(result.mode, 'direct');
  assert.equal(result.fellBack, true);
  assert.equal(transport.getState().serverAvailable, false);
  assert.equal(transport.getState().activeMode, 'direct');
});

test('auto mode does NOT fall back on 400 validation errors from the server', async () => {
  const fakeFetch = async (url) => {
    if (url === './health') return jsonResponse(200, { status: 'ok' });
    return jsonResponse(400, { error: 'latitude must be within ±90, got 95' });
  };
  let directCalled = false;
  const directStub = async () => {
    directCalled = true;
    return { antipode: { latitude: 0, longitude: 0 }, response: {} };
  };

  const transport = createTransport({ fetchImpl: fakeFetch, directLookup: directStub });
  await assert.rejects(
    () => transport.lookup('95', '0'),
    /latitude must be within ±90/
  );
  assert.equal(directCalled, false);
});

test('auto mode does NOT fall back when caller aborts the search', async () => {
  const controller = new AbortController();
  const fakeFetch = async (url) => {
    if (url === './health') return jsonResponse(200, { status: 'ok' });
    controller.abort();
    const err = new Error('aborted');
    err.name = 'AbortError';
    throw err;
  };
  let directCalled = false;
  const directStub = async () => {
    directCalled = true;
    return { antipode: { latitude: 0, longitude: 0 }, response: {} };
  };

  const transport = createTransport({ fetchImpl: fakeFetch, directLookup: directStub });
  await transport.detect();
  await assert.rejects(
    () => transport.lookup('31.23', '121.47', { signal: controller.signal }),
    (err) => err && err.name === 'AbortError'
  );
  assert.equal(directCalled, false);
});

test('explicit direct mode skips health check and server entirely', async () => {
  let fetchCalled = false;
  const fakeFetch = async () => {
    fetchCalled = true;
    return jsonResponse(200, { status: 'ok' });
  };
  const directStub = async () => ({
    antipode: { latitude: 0, longitude: 180 },
    response: { head: { vars: [] }, results: { bindings: [] } },
  });

  const transport = createTransport({
    initialMode: 'direct',
    fetchImpl: fakeFetch,
    directLookup: directStub,
  });
  const result = await transport.lookup('0', '0');
  assert.equal(result.mode, 'direct');
  assert.equal(fetchCalled, false);
});

test('setMode toggles cleanly between direct and server', async () => {
  const fakeFetch = async (url) => {
    if (url === './health') return jsonResponse(200, { status: 'ok' });
    return jsonResponse(200, {
      antipode: { latitude: 0, longitude: 180 },
      response: { head: { vars: [] }, results: { bindings: [] } },
    });
  };
  const directStub = async () => ({
    antipode: { latitude: 0, longitude: 180 },
    response: { head: { vars: [] }, results: { bindings: [] } },
  });

  const transport = createTransport({ fetchImpl: fakeFetch, directLookup: directStub });
  await transport.detect();
  assert.equal(transport.getState().activeMode, 'server');

  transport.setMode('direct');
  assert.equal(transport.getState().activeMode, 'direct');
  const directResult = await transport.lookup('0', '0');
  assert.equal(directResult.mode, 'direct');

  transport.setMode('server');
  assert.equal(transport.getState().activeMode, 'server');
  const serverResult = await transport.lookup('0', '0');
  assert.equal(serverResult.mode, 'server');
});
