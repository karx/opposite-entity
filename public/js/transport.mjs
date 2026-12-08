import { lookupAntipodeDirect } from './wdqs.mjs';

const VALID_MODES = new Set(['auto', 'direct', 'server']);

export function parseModeFromSearch(search) {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const raw = params.get('mode');
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'direct' || normalized === 'server') {
    return normalized;
  }
  return null;
}

export async function probeServerHealth({
  healthUrl = './health',
  fetchImpl = globalThis.fetch,
  timeoutMs = 1500,
} = {}) {
  const controller = new AbortController();
  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(healthUrl, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const contentType = res.headers?.get?.('content-type') || '';
    if (contentType && !contentType.toLowerCase().includes('json')) {
      return false;
    }
    const body = await res.json();
    return Boolean(body && body.status === 'ok');
  } catch {
    return false;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function lookupViaServer(
  latitude,
  longitude,
  { apiUrl = './get_opposite', fetchImpl = globalThis.fetch, signal } = {}
) {
  const url = `${apiUrl}?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}`;
  const res = await fetchImpl(url, { signal });

  let body = null;
  try {
    body = await res.json();
  } catch {
    const err = new Error(`Server returned non-JSON response (HTTP ${res.status})`);
    err.status = res.status;
    err.fallbackEligible = true;
    throw err;
  }

  if (!res.ok) {
    const err = new Error((body && body.error) || `HTTP ${res.status}`);
    err.status = res.status;
    err.fallbackEligible = res.status === 404 || res.status === 405 || res.status >= 500;
    throw err;
  }

  if (!body || !body.antipode || !body.response) {
    const err = new Error('Server returned unexpected payload');
    err.status = res.status;
    err.fallbackEligible = true;
    throw err;
  }

  return body;
}

function isAbortError(error) {
  return Boolean(error && error.name === 'AbortError');
}

function shouldFallback(error) {
  if (isAbortError(error)) return false;
  if (error && error.status === 400) return false;
  if (error && typeof error.fallbackEligible === 'boolean') return error.fallbackEligible;
  return true;
}

export function createTransport({
  initialMode = 'auto',
  healthUrl = './health',
  apiUrl = './get_opposite',
  endpointUrl,
  fetchImpl = globalThis.fetch,
  directLookup = lookupAntipodeDirect,
  timeoutMs,
} = {}) {
  let preference = VALID_MODES.has(initialMode) ? initialMode : 'auto';
  let serverAvailable = null;
  let activeMode = preference === 'server' ? 'server' : 'direct';
  let inflightDetect = null;

  function getState() {
    return { preference, serverAvailable, activeMode };
  }

  async function detect({ force = false } = {}) {
    if (!force && serverAvailable !== null) {
      return getState();
    }
    if (!force && inflightDetect) {
      return inflightDetect;
    }
    inflightDetect = probeServerHealth({ healthUrl, fetchImpl }).then((available) => {
      serverAvailable = available;
      if (preference === 'auto') {
        activeMode = available ? 'server' : 'direct';
      }
      inflightDetect = null;
      return getState();
    });
    return inflightDetect;
  }

  function setMode(nextMode) {
    if (!VALID_MODES.has(nextMode)) {
      throw new RangeError(`Unsupported mode: ${nextMode}`);
    }
    preference = nextMode;
    if (nextMode === 'direct') {
      activeMode = 'direct';
    } else if (nextMode === 'server') {
      activeMode = 'server';
    } else {
      activeMode = serverAvailable ? 'server' : 'direct';
    }
    return getState();
  }

  async function runDirect(latitude, longitude, signal) {
    const data = await directLookup(latitude, longitude, {
      fetchImpl,
      signal,
      ...(endpointUrl ? { endpointUrl } : {}),
      ...(timeoutMs ? { timeoutMs } : {}),
    });
    activeMode = 'direct';
    return data;
  }

  async function lookup(latitude, longitude, { signal } = {}) {
    if (preference === 'direct') {
      const data = await runDirect(latitude, longitude, signal);
      return { ...data, mode: 'direct', fellBack: false };
    }

    if (preference === 'server') {
      const data = await lookupViaServer(latitude, longitude, { apiUrl, fetchImpl, signal });
      activeMode = 'server';
      return { ...data, mode: 'server', fellBack: false };
    }

    // preference === 'auto'
    if (serverAvailable === null) {
      await detect();
    }
    if (signal?.aborted) {
      const err = new Error('The operation was aborted.');
      err.name = 'AbortError';
      throw err;
    }

    if (serverAvailable === false) {
      const data = await runDirect(latitude, longitude, signal);
      return { ...data, mode: 'direct', fellBack: false };
    }

    try {
      const data = await lookupViaServer(latitude, longitude, { apiUrl, fetchImpl, signal });
      activeMode = 'server';
      return { ...data, mode: 'server', fellBack: false };
    } catch (error) {
      if (!shouldFallback(error)) {
        throw error;
      }
      serverAvailable = false;
      activeMode = 'direct';
      const data = await runDirect(latitude, longitude, signal);
      return { ...data, mode: 'direct', fellBack: true };
    }
  }

  return {
    detect,
    setMode,
    getState,
    lookup,
  };
}
