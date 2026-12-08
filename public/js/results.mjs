import { parseWktPoint } from './coords.mjs';

function safeWikidataUri(raw) {
  if (typeof raw !== 'string') return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.hostname === 'www.wikidata.org' && url.protocol === 'http:') {
      url.protocol = 'https:';
    }
    return url.toString();
  } catch {
    return null;
  }
}

function entityId(rawUri, fallbackIndex) {
  if (typeof rawUri === 'string' && rawUri.includes('/')) {
    const tail = rawUri.split('/').pop();
    if (tail) return tail;
  }
  return `item-${fallbackIndex}`;
}

export function normalizeBindings(bindings = []) {
  const seen = new Map();
  const items = [];

  bindings.forEach((binding, index) => {
    const rawUri = binding.place?.value || '';
    const key = rawUri || `row-${index}`;
    const typeVal = binding.objecttypeLabel?.value?.trim() || '';

    if (seen.has(key)) {
      const existing = seen.get(key);
      if (typeVal && !existing._types.includes(typeVal)) {
        existing._types.push(typeVal);
        existing.type = existing._types.join(', ');
      }
      if (!existing.point && binding.location?.value) {
        existing.point = parseWktPoint(binding.location.value);
      }
      return;
    }

    const id = entityId(rawUri, index);
    const rawDist = binding.distance?.value;
    const parsedDist = rawDist !== undefined && rawDist !== '' ? Number(rawDist) : Number.NaN;
    const entry = {
      id,
      uri: safeWikidataUri(rawUri),
      name: binding.placeLabel?.value || id,
      type: typeVal,
      distanceKm: Number.isFinite(parsedDist) ? Math.round(parsedDist * 100) / 100 : null,
      point: parseWktPoint(binding.location?.value),
      _types: typeVal ? [typeVal] : [],
    };
    seen.set(key, entry);
    items.push(entry);
  });

  return items.map(({ _types, ...rest }) => rest);
}

export function parseCoordsFromSearch(search) {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const rawLat = params.get('lat') ?? params.get('latitude');
  const rawLng = params.get('lng') ?? params.get('longitude');
  if (rawLat === null || rawLng === null) return null;
  if (rawLat.trim() === '' || rawLng.trim() === '') return null;
  const latitude = Number(rawLat);
  const longitude = Number(rawLng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

export function formatSearchQuery(latitude, longitude, { mode } = {}) {
  const base = `?lat=${encodeURIComponent(String(latitude))}&lng=${encodeURIComponent(String(longitude))}`;
  return mode ? `${base}&mode=${encodeURIComponent(String(mode))}` : base;
}
