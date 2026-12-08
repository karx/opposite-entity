export function coarsen(value) {
  return String(Number(value.toFixed(1)));
}

function entityName(binding) {
  if (binding.placeLabel) return binding.placeLabel.value;
  return binding.place.value.split('/').pop();
}

function entityType(binding) {
  if (binding.objecttypeLabel) return binding.objecttypeLabel.value;
  return 'unknown type';
}

export function buildCardFields({ latitude, longitude, antipode, bindings, includeCoordinates = false }) {
  const fields = [];
  const count = bindings.length;

  fields.push({
    key: 'results',
    label: 'RESULTS',
    value: count === 0 ? 'open water' : `${count} ${count === 1 ? 'place' : 'places'} within 10 km`,
  });

  fields.push({
    key: 'nearest',
    label: 'NEAREST',
    value: count === 0
      ? 'Nothing catalogued within 10 km'
      : `${entityName(bindings[0])} · ${entityType(bindings[0])}`,
  });

  if (includeCoordinates) {
    fields.push({
      key: 'point',
      label: 'YOUR POINT',
      value: `${coarsen(latitude)}, ${coarsen(longitude)}`,
    });
    fields.push({
      key: 'antipode-point',
      label: 'ANTIPODE',
      value: `${coarsen(antipode.latitude)}, ${coarsen(antipode.longitude)}`,
    });
  }

  return fields;
}
