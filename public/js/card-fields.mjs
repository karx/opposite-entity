export function coarsen(value) {
  return String(Number(value.toFixed(1)));
}

export function coarsenPoint(latitude, longitude) {
  return {
    latitude: Number(latitude.toFixed(1)) || 0,
    longitude: Number(longitude.toFixed(1)) || 0,
  };
}

export function formatCoarsenedCoord(latitude, longitude) {
  const { latitude: lat, longitude: lng } = coarsenPoint(latitude, longitude);
  const latStr = lat === 0 ? '0°' : `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? 'S' : 'N'}`;
  const lngStr = lng === 0 ? '0°' : `${Math.abs(lng).toFixed(1)}° ${lng < 0 ? 'W' : 'E'}`;
  return `${latStr}, ${lngStr}`;
}

function entityName(binding) {
  if (binding.placeLabel?.value) return binding.placeLabel.value;
  if (binding.name) return binding.name;
  return binding.place?.value?.split('/').pop() || 'Unknown place';
}

function entityType(binding) {
  if (binding.objecttypeLabel?.value) return binding.objecttypeLabel.value;
  if (binding.type) return binding.type;
  return 'unknown type';
}

function entityDistanceKm(binding) {
  if (typeof binding.distanceKm === 'number' && Number.isFinite(binding.distanceKm)) {
    return binding.distanceKm;
  }
  const raw = binding.distance?.value;
  if (raw !== undefined && raw !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return Math.round(parsed * 100) / 100;
  }
  return null;
}

export function cardFilename({ bindings = [] } = {}) {
  if (!bindings.length) return 'opposite-entity-open-water.png';
  const rawName = entityName(bindings[0]);
  const slug = rawName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
    .replace(/-+$/, '');
  if (slug) return `opposite-entity-${slug}.png`;
  const id = (bindings[0].place?.value?.split('/').pop() || bindings[0].id || 'card')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '');
  return `opposite-entity-${id || 'card'}.png`;
}

export function buildCardFields({ latitude, longitude, antipode, bindings = [], includeCoordinates = false }) {
  const fields = [];
  const count = bindings.length;

  fields.push({
    key: 'results',
    label: 'RESULTS',
    value: count === 0 ? 'Open water' : `${count} ${count === 1 ? 'place' : 'places'} within 10 km`,
  });

  if (count === 0) {
    fields.push({
      key: 'nearest',
      label: 'NEAREST',
      value: 'Nothing catalogued within 10 km',
      meta: null,
    });
  } else {
    const first = bindings[0];
    const dist = entityDistanceKm(first);
    const metaParts = [entityType(first)];
    if (dist !== null) metaParts.push(`${dist.toFixed(1)} km`);
    fields.push({
      key: 'nearest',
      label: 'NEAREST',
      value: entityName(first),
      meta: metaParts.join(' · '),
    });
  }

  if (count > 1) {
    const more = bindings.slice(1, 3).map(entityName);
    const remaining = count - 1 - more.length;
    const summary = remaining > 0 ? `${more.join(', ')} (+${remaining} more)` : more.join(', ');
    fields.push({
      key: 'nearby',
      label: 'ALSO NEARBY',
      value: summary,
    });
  }

  if (includeCoordinates) {
    fields.push({
      key: 'point',
      label: 'YOUR POINT',
      value: formatCoarsenedCoord(latitude, longitude),
    });
    fields.push({
      key: 'antipode-point',
      label: 'ANTIPODE',
      value: formatCoarsenedCoord(antipode.latitude, antipode.longitude),
    });
  }

  return fields;
}
