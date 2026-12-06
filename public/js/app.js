import { latLngToSvg, eventToLatLng } from './coords.mjs';

const map = document.getElementById('map');
const form = document.getElementById('coords-form');
const latInput = document.getElementById('latitude');
const lngInput = document.getElementById('longitude');
const findButton = document.getElementById('find');
const statusLine = document.getElementById('status');
const resultsBox = document.getElementById('results');

const SVG_NS = 'http://www.w3.org/2000/svg';
let mapSvg = null;

async function loadMap() {
  const res = await fetch('/assets/world.svg');
  const doc = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
  mapSvg = doc.documentElement;
  map.replaceChildren(mapSvg);
  mapSvg.addEventListener('click', onMapClick);
}

function markerElement(cls) {
  let el = mapSvg.querySelector(`.marker.${cls}`);
  if (!el) {
    el = document.createElementNS(SVG_NS, 'path');
    el.setAttribute('class', `marker ${cls}`);
    mapSvg.appendChild(el);
  }
  return el;
}

function crosshair(x, y) {
  return `M${x} ${y - 9}V${y + 9}M${x - 9} ${y}H${x + 9}`;
}

function setMarker(cls, latitude, longitude) {
  const { x, y } = latLngToSvg(latitude, longitude);
  markerElement(cls).setAttribute('d', crosshair(x, y));
}

function clearMarker(cls) {
  mapSvg?.querySelector(`.marker.${cls}`)?.remove();
}

function setStatus(message, isError = false) {
  statusLine.textContent = message;
  statusLine.classList.toggle('error', isError);
}

function entityName(binding) {
  if (binding.placeLabel) return binding.placeLabel.value;
  return binding.place.value.split('/').pop();
}

function renderResults(bindings) {
  resultsBox.replaceChildren();
  if (!bindings.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'The opposite point is in open water. Nothing catalogued within 10 km.';
    resultsBox.append(empty);
    return;
  }
  for (const binding of bindings) {
    const row = document.createElement('div');
    row.className = 'row';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = entityName(binding);
    const type = document.createElement('span');
    type.className = 'type';
    type.textContent = binding.objecttypeLabel ? binding.objecttypeLabel.value : '';
    row.append(name, type);
    resultsBox.append(row);
  }
}

async function search() {
  const lat = latInput.value.trim();
  const lng = lngInput.value.trim();
  if (lat === '' || lng === '') {
    setStatus('Enter both coordinates, or click the map.', true);
    return;
  }
  findButton.disabled = true;
  setStatus(`Searching the antipode of ${lat}, ${lng} …`);
  try {
    const res = await fetch(`/get_opposite?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}`);
    const body = await res.json();
    if (!res.ok) {
      setStatus(body.error || `HTTP ${res.status}`, true);
      clearMarker('antipode');
      return;
    }
    setMarker('you', Number(lat), Number(lng));
    setMarker('antipode', body.antipode.latitude, body.antipode.longitude);
    renderResults(body.response.results.bindings);
    const count = body.response.results.bindings.length;
    setStatus(count === 0
      ? 'Antipode found in open water.'
      : `${count} ${count === 1 ? 'place is' : 'places are'} catalogued within 10 km of the antipode, nearest first.`);
  } catch (error) {
    setStatus(`Network error: ${error.message}`, true);
  } finally {
    findButton.disabled = false;
  }
}

function onMapClick(event) {
  const { latitude, longitude } = eventToLatLng(event);
  latInput.value = String(Number(latitude.toFixed(4)));
  lngInput.value = String(Number(longitude.toFixed(4)));
  search();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  search();
});

loadMap().catch((error) => setStatus(`Map failed to load: ${error.message}`, true));
