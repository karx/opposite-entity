import { antipodeOf } from './coords.mjs';

export const WDQS_ENDPOINT = 'https://query.wikidata.org/sparql';
export const DEFAULT_TIMEOUT_MS = 10000;

function parseCoord(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return Number.NaN;
}

export function validateAndComputeAntipode(latitude, longitude) {
  const lat = parseCoord(latitude);
  const lng = parseCoord(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new TypeError(`latitude and longitude must be numbers, got "${latitude}", "${longitude}"`);
  }
  if (lat < -90 || lat > 90) {
    throw new RangeError(`latitude must be within ±90, got ${lat}`);
  }
  if (lng < -180 || lng > 180) {
    throw new RangeError(`longitude must be within ±180, got ${lng}`);
  }
  return antipodeOf(lat, lng);
}

export function buildAntipodeQuery(latitude, longitude) {
  return `SELECT ?place ?placeLabel ?objecttypeLabel ?image ?location ?distance
WHERE {
  {
    SELECT ?place (SAMPLE(?ot) AS ?objecttype) (SAMPLE(?img) AS ?image) (SAMPLE(?loc) AS ?location) (MIN(?dist) AS ?distance)
    WHERE {
      SERVICE wikibase:around {
        ?place wdt:P625 ?loc .
        bd:serviceParam wikibase:center "Point(${longitude} ${latitude})"^^geo:wktLiteral .
        bd:serviceParam wikibase:radius "10" .
        bd:serviceParam wikibase:distance ?dist .
      }
      OPTIONAL { ?place wdt:P31 ?ot }
      OPTIONAL { ?place wdt:P18 ?img }
    }
    GROUP BY ?place
    ORDER BY ?distance
    LIMIT 50
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul" }
}
ORDER BY ?distance`;
}

function combineSignalWithTimeout(externalSignal, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(externalSignal.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = timeoutMs > 0
    ? setTimeout(() => {
        timedOut = true;
        controller.abort(new Error(`Wikidata request timed out after ${timeoutMs} ms`));
      }, timeoutMs)
    : null;

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup() {
      if (timer !== null) clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    },
  };
}

export async function queryWdqsDirect(
  sparqlQuery,
  {
    endpointUrl = WDQS_ENDPOINT,
    fetchImpl = globalThis.fetch,
    signal,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = {}
) {
  const fullUrl = `${endpointUrl}?query=${encodeURIComponent(sparqlQuery)}`;
  const { signal: combinedSignal, didTimeout, cleanup } = combineSignalWithTimeout(signal, timeoutMs);

  try {
    const response = await fetchImpl(fullUrl, {
      headers: {
        Accept: 'application/sparql-results+json',
      },
      signal: combinedSignal,
    });
    if (!response.ok) {
      throw new Error(`WDQS HTTP ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    if (didTimeout()) {
      throw new Error(`Wikidata query timed out after ${timeoutMs} ms`);
    }
    throw error;
  } finally {
    cleanup();
  }
}

export async function lookupAntipodeDirect(latitude, longitude, options = {}) {
  const antipode = validateAndComputeAntipode(latitude, longitude);
  const sparqlQuery = buildAntipodeQuery(antipode.latitude, antipode.longitude);
  const response = await queryWdqsDirect(sparqlQuery, options);
  return { antipode, response };
}
