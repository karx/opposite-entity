import {
  latLngToSvg,
  eventToLatLng,
  antipodeOf,
  formatCoord,
  projectLocalOffset,
} from './coords.mjs';
import { normalizeBindings, parseCoordsFromSearch, formatSearchQuery } from './results.mjs';
import { buildCardFields, coarsenPoint, cardFilename } from './card-fields.mjs';
import { renderCard, extractWorldMapPaths, CARD_WIDTH, CARD_HEIGHT } from './card-svg.mjs';
import { createTransport, parseModeFromSearch } from './transport.mjs';

const map = document.getElementById('map');
const modeToggle = document.getElementById('mode-toggle');
const transportMeta = document.getElementById('transport-meta');
const form = document.getElementById('coords-form');
const latInput = document.getElementById('latitude');
const lngInput = document.getElementById('longitude');
const findButton = document.getElementById('find');
const locateButton = document.getElementById('locate');
const statusLine = document.getElementById('status');
const summaryBar = document.getElementById('summary');
const antipodeReadout = document.getElementById('antipode-readout');
const summaryCount = document.getElementById('summary-count');
const resultsLayout = document.getElementById('results-layout');
const localMapBox = document.getElementById('local-map');
const resultsBox = document.getElementById('results');
const shareBlock = document.getElementById('share-block');
const sharePreview = document.getElementById('share-preview');
const includeCoords = document.getElementById('include-coords');
const shareNativeButton = document.getElementById('share-native');
const shareButton = document.getElementById('share-image');
const downloadButton = document.getElementById('download-image');
const copyLinkButton = document.getElementById('copy-link');
const shareStatus = document.getElementById('share-status');

const SVG_NS = 'http://www.w3.org/2000/svg';
const RADAR_SIZE = 200;
const RADAR_RADIUS_KM = 10;
const MODE_STORAGE_KEY = 'opposite-entity:mode';
const WORLD_SVG_URL = new URL('../assets/world.svg', import.meta.url);

function readStoredMode() {
  try {
    const saved = window.localStorage?.getItem(MODE_STORAGE_KEY);
    return saved === 'direct' || saved === 'server' ? saved : null;
  } catch {
    return null;
  }
}

function writeStoredMode(mode) {
  try {
    if (mode === 'direct' || mode === 'server') {
      window.localStorage?.setItem(MODE_STORAGE_KEY, mode);
    } else {
      window.localStorage?.removeItem(MODE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted/private contexts.
  }
}

const urlMode = parseModeFromSearch(window.location.search);
const initialMode = urlMode || readStoredMode() || 'auto';
const transport = createTransport({ initialMode });

let mapSvg = null;
let worldMapPaths = null;
let lastSearch = null;
let activeController = null;

function updateModeUI() {
  const { activeMode, serverAvailable } = transport.getState();
  const isDirect = activeMode === 'direct';

  modeToggle.classList.toggle('direct', isDirect);
  modeToggle.classList.toggle('server', !isDirect);
  modeToggle.setAttribute('aria-pressed', String(isDirect));

  if (isDirect) {
    modeToggle.textContent = 'Client-only · No server';
    modeToggle.title = serverAvailable === true
      ? 'Querying Wikidata directly from your browser. Click to switch to server mode.'
      : 'No backend server detected — querying Wikidata directly from your browser. Click to re-check server.';
    transportMeta.textContent = 'CLIENT-SIDE WDQS · NO SERVER';
  } else {
    modeToggle.textContent = 'Server · /get_opposite';
    modeToggle.title = 'Querying via server proxy. Click to switch to browser-only (no-server) mode.';
    transportMeta.textContent = 'GET /get_opposite · GET /health';
  }
}

function wireModeToggle() {
  modeToggle.addEventListener('click', async () => {
    const { activeMode, serverAvailable } = transport.getState();
    if (activeMode === 'server') {
      transport.setMode('direct');
      if (!urlMode) writeStoredMode('direct');
      updateModeUI();
      setStatus('Switched to client-only mode — querying Wikidata directly from your browser.');
      return;
    }

    if (serverAvailable === true) {
      transport.setMode('server');
      if (!urlMode) writeStoredMode('server');
      updateModeUI();
      setStatus('Switched to server mode (/get_opposite).');
      return;
    }

    modeToggle.disabled = true;
    modeToggle.textContent = 'Checking server…';
    const next = await transport.detect({ force: true });
    modeToggle.disabled = false;
    if (next.serverAvailable) {
      transport.setMode('server');
      if (!urlMode) writeStoredMode('server');
      updateModeUI();
      setStatus('Server detected — switched to server mode (/get_opposite).');
    } else {
      transport.setMode('auto');
      if (!urlMode) writeStoredMode(null);
      updateModeUI();
      setStatus('No backend server detected — staying in client-only mode.');
    }
  });
}

async function loadMap() {
  const res = await fetch(WORLD_SVG_URL);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const svgText = await res.text();
  worldMapPaths = extractWorldMapPaths(svgText);
  if (lastSearch) refreshCardPreview();
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  mapSvg = doc.documentElement;
  map.replaceChildren(mapSvg);
  mapSvg.addEventListener('click', onMapClick);

  const initial = parseCoordsFromSearch(window.location.search);
  if (initial) {
    latInput.value = String(initial.latitude);
    lngInput.value = String(initial.longitude);
    search();
  }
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

function crosshair(x, y, arm = 9) {
  return `M${x} ${y - arm}V${y + arm}M${x - arm} ${y}H${x + arm}`;
}

function setMarker(cls, latitude, longitude) {
  if (!mapSvg) return;
  const { x, y } = latLngToSvg(latitude, longitude);
  markerElement(cls).setAttribute('d', crosshair(x, y));
}

function clearMarker(cls) {
  mapSvg?.querySelector(`.marker.${cls}`)?.remove();
}

function clearEntityDots() {
  mapSvg?.querySelectorAll('.entity').forEach((el) => el.remove());
}

function setStatus(message, isError = false) {
  statusLine.textContent = message;
  statusLine.classList.toggle('error', isError);
}

function setActiveItem(id) {
  document.querySelectorAll('[data-entity-id]').forEach((el) => {
    el.classList.toggle('active', id !== null && el.dataset.entityId === id);
  });
}

function renderWorldEntities(items) {
  clearEntityDots();
  if (!mapSvg) return;
  items.forEach((item, index) => {
    if (!item.point) return;
    const { x, y } = latLngToSvg(item.point.latitude, item.point.longitude);
    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('class', 'entity');
    dot.setAttribute('cx', String(x));
    dot.setAttribute('cy', String(y));
    dot.setAttribute('r', '3.5');
    dot.dataset.entityId = item.id;
    dot.style.animationDelay = `${Math.min(index * 15, 240)}ms`;
    dot.addEventListener('mouseenter', () => setActiveItem(item.id));
    dot.addEventListener('mouseleave', () => setActiveItem(null));
    mapSvg.appendChild(dot);
  });
}

function renderLocalRadar(antipode, items) {
  const half = RADAR_SIZE / 2;
  const maxR = half - 16;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${RADAR_SIZE} ${RADAR_SIZE}`);
  svg.setAttribute('aria-hidden', 'true');

  const axis = document.createElementNS(SVG_NS, 'path');
  axis.setAttribute('class', 'radar-axis');
  axis.setAttribute('d', `M${half} 8V${RADAR_SIZE - 8}M8 ${half}H${RADAR_SIZE - 8}`);
  svg.appendChild(axis);

  for (const frac of [0.5, 1]) {
    const ring = document.createElementNS(SVG_NS, 'circle');
    ring.setAttribute('class', 'radar-ring');
    ring.setAttribute('cx', String(half));
    ring.setAttribute('cy', String(half));
    ring.setAttribute('r', String(Math.round(maxR * frac)));
    svg.appendChild(ring);
  }

  const label5 = document.createElementNS(SVG_NS, 'text');
  label5.setAttribute('class', 'radar-label');
  label5.setAttribute('x', String(half + 4));
  label5.setAttribute('y', String(half - Math.round(maxR * 0.5) - 3));
  label5.textContent = '5 km';
  svg.appendChild(label5);

  const label10 = document.createElementNS(SVG_NS, 'text');
  label10.setAttribute('class', 'radar-label');
  label10.setAttribute('x', String(half + 4));
  label10.setAttribute('y', String(half - maxR - 3));
  label10.textContent = '10 km';
  svg.appendChild(label10);

  const centerMark = document.createElementNS(SVG_NS, 'path');
  centerMark.setAttribute('class', 'marker antipode');
  centerMark.setAttribute('d', crosshair(half, half, 6));
  svg.appendChild(centerMark);

  items.forEach((item, index) => {
    if (!item.point) return;
    const { x, y } = projectLocalOffset(antipode, item.point, RADAR_RADIUS_KM, RADAR_SIZE);
    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('class', 'entity');
    dot.setAttribute('cx', String(x));
    dot.setAttribute('cy', String(y));
    dot.setAttribute('r', '4');
    dot.dataset.entityId = item.id;
    dot.style.animationDelay = `${Math.min(index * 15, 240)}ms`;
    const title = document.createElementNS(SVG_NS, 'title');
    title.textContent = item.distanceKm !== null ? `${item.name} (${item.distanceKm} km)` : item.name;
    dot.appendChild(title);
    dot.addEventListener('mouseenter', () => setActiveItem(item.id));
    dot.addEventListener('mouseleave', () => setActiveItem(null));
    svg.appendChild(dot);
  });

  const caption = document.createElement('p');
  caption.className = 'local-map-caption';
  caption.textContent = '10 km radar · north up';

  localMapBox.replaceChildren(svg, caption);
  localMapBox.hidden = false;
  resultsLayout.classList.remove('no-inset');
}

function renderResults(items) {
  resultsBox.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'The opposite point is in open water. Nothing catalogued within 10 km.';
    resultsBox.append(empty);
    return;
  }
  items.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = 'row';
    row.dataset.entityId = item.id;
    row.style.animationDelay = `${Math.min(index * 18, 220)}ms`;

    let nameEl;
    if (item.uri) {
      nameEl = document.createElement('a');
      nameEl.href = item.uri;
      nameEl.target = '_blank';
      nameEl.rel = 'noopener noreferrer';
    } else {
      nameEl = document.createElement('span');
    }
    nameEl.className = 'name';
    nameEl.textContent = item.name;

    const meta = document.createElement('span');
    meta.className = 'row-meta';

    if (item.type) {
      const type = document.createElement('span');
      type.className = 'type';
      type.textContent = item.type;
      meta.append(type);
    }
    if (item.distanceKm !== null) {
      const dist = document.createElement('span');
      dist.className = 'dist';
      dist.textContent = `${item.distanceKm.toFixed(1)} km`;
      meta.append(dist);
    }

    row.addEventListener('mouseenter', () => setActiveItem(item.id));
    row.addEventListener('mouseleave', () => setActiveItem(null));
    row.addEventListener('focusin', () => setActiveItem(item.id));
    row.addEventListener('focusout', () => setActiveItem(null));

    row.append(nameEl, meta);
    resultsBox.append(row);
  });
}

function clearResultsState() {
  lastSearch = null;
  clearCardPreview();
  clearMarker('antipode');
  clearEntityDots();
  summaryBar.hidden = true;
  localMapBox.hidden = true;
  resultsLayout.classList.add('no-inset');
  shareBlock.hidden = true;
  shareStatus.textContent = '';
  const idle = document.createElement('p');
  idle.className = 'idle';
  idle.textContent = 'No results loaded — adjust the coordinates and search again.';
  resultsBox.replaceChildren(idle);
}

function toCardBindings(items) {
  return items.map((item) => ({
    place: { value: item.uri || `http://www.wikidata.org/entity/${item.id}` },
    placeLabel: { value: item.name },
    ...(item.type ? { objecttypeLabel: { value: item.type } } : {}),
    ...(item.distanceKm !== null ? { distanceKm: item.distanceKm } : {}),
  }));
}

async function search() {
  const lat = latInput.value.trim();
  const lng = lngInput.value.trim();
  if (lat === '' || lng === '') {
    setStatus('Enter both coordinates, or click the map.', true);
    return;
  }

  if (activeController) activeController.abort();
  const controller = new AbortController();
  activeController = controller;

  const numLat = Number(lat);
  const numLng = Number(lng);
  if (Number.isFinite(numLat) && Number.isFinite(numLng) && numLat >= -90 && numLat <= 90 && numLng >= -180 && numLng <= 180) {
    setMarker('you', numLat, numLng);
    const preview = antipodeOf(numLat, numLng);
    setMarker('antipode', preview.latitude, preview.longitude);
  }

  findButton.disabled = true;
  setStatus(`Searching the antipode of ${lat}, ${lng} …`);

  try {
    const body = await transport.lookup(lat, lng, { signal: controller.signal });
    if (controller.signal.aborted) return;

    updateModeUI();
    const items = normalizeBindings(body.response?.results?.bindings || []);
    setMarker('you', numLat, numLng);
    setMarker('antipode', body.antipode.latitude, body.antipode.longitude);
    renderWorldEntities(items);
    renderLocalRadar(body.antipode, items);
    renderResults(items);

    antipodeReadout.textContent = formatCoord(body.antipode.latitude, body.antipode.longitude);
    const count = items.length;
    summaryCount.textContent = count === 0
      ? 'Open water'
      : `${count} ${count === 1 ? 'place' : 'places'} within 10 km`;
    summaryBar.hidden = false;

    lastSearch = {
      latitude: numLat,
      longitude: numLng,
      antipode: body.antipode,
      items,
      bindings: toCardBindings(items),
    };
    shareBlock.hidden = false;
    shareStatus.textContent = '';
    refreshCardPreview();

    window.history.replaceState(null, '', formatSearchQuery(numLat, numLng, { mode: urlMode }));
    const modeNote = body.fellBack ? ' (fell back to client-only mode)' : '';
    setStatus(count === 0
      ? `Antipode found in open water.${modeNote}`
      : `${count} ${count === 1 ? 'place is' : 'places are'} catalogued within 10 km of the antipode, nearest first.${modeNote}`);
  } catch (error) {
    if (error && error.name === 'AbortError') return;
    updateModeUI();
    const isNetworkError = error instanceof TypeError && /fetch|network|load failed/i.test(error.message || '');
    setStatus(isNetworkError ? `Network error: ${error.message}` : error.message, true);
    clearResultsState();
  } finally {
    if (activeController === controller) {
      activeController = null;
      findButton.disabled = false;
    }
  }
}

function onMapClick(event) {
  const { latitude, longitude } = eventToLatLng(event);
  latInput.value = String(Number(latitude.toFixed(4)));
  lngInput.value = String(Number(longitude.toFixed(4)));
  search();
}

function wirePresets() {
  document.querySelectorAll('.preset[data-lat][data-lng]').forEach((button) => {
    button.addEventListener('click', () => {
      latInput.value = button.dataset.lat;
      lngInput.value = button.dataset.lng;
      search();
    });
  });

  if (!navigator.geolocation) {
    locateButton.hidden = true;
    return;
  }
  locateButton.addEventListener('click', () => {
    locateButton.disabled = true;
    setStatus('Reading your browser location …');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        locateButton.disabled = false;
        includeCoords.checked = false;
        latInput.value = String(Number(position.coords.latitude.toFixed(4)));
        lngInput.value = String(Number(position.coords.longitude.toFixed(4)));
        search();
      },
      (error) => {
        locateButton.disabled = false;
        setStatus(`Location unavailable: ${error.message}`, true);
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  });
}

/* ---- share snapshot ---- */

let fontCache = null;
let fontPromise = null;
let previewObjectUrl = null;
let cardRenderSeq = 0;
let cachedCard = null;

function loadFonts() {
  if (fontCache) return Promise.resolve(fontCache);
  if (fontPromise) return fontPromise;
  fontPromise = Promise.all([400, 600, 700].map(async (weight) => {
    const fontUrl = new URL(`../assets/fonts/ibm-plex-mono-latin-${weight}-normal.woff2`, import.meta.url);
    const res = await fetch(fontUrl);
    if (!res.ok) throw new Error(`Font load failed: HTTP ${res.status}`);
    const buffer = new Uint8Array(await res.arrayBuffer());
    let binary = '';
    for (let i = 0; i < buffer.length; i += 8192) {
      binary += String.fromCharCode(...buffer.subarray(i, i + 8192));
    }
    return { weight, base64: btoa(binary) };
  })).then((fonts) => {
    fontCache = fonts;
    return fonts;
  }).catch((error) => {
    fontPromise = null;
    throw error;
  });
  return fontPromise;
}

function svgToPngBlob(svgString, width, height) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svgString], { type: 'image/svg+xml' }));
    const img = new Image();
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode().catch(() => {});
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('rasterization failed'))), 'image/png');
      } catch (error) {
        URL.revokeObjectURL(url);
        reject(error);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('SVG image failed to load'));
    };
    img.src = url;
  });
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function setShareStatus(message, isError = false) {
  shareStatus.textContent = message;
  shareStatus.classList.toggle('error', isError);
}

function supportsFileShare() {
  if (typeof navigator.canShare !== 'function' || typeof File !== 'function') return false;
  try {
    const probe = new File([new Uint8Array(1)], 'probe.png', { type: 'image/png' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

function supportsClipboardImage() {
  return Boolean(navigator.clipboard?.write && typeof window.ClipboardItem === 'function');
}

function updateShareActions() {
  shareNativeButton.hidden = !supportsFileShare();
  shareButton.hidden = !supportsClipboardImage();
}

function setPreviewSvg(svg) {
  if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
  previewObjectUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  sharePreview.src = previewObjectUrl;
}

function clearCardPreview() {
  cardRenderSeq += 1;
  cachedCard = null;
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }
  sharePreview.removeAttribute('src');
}

function buildCurrentCardData() {
  const include = includeCoords.checked;
  const fields = buildCardFields({ ...lastSearch, includeCoordinates: include });
  const markers = include
    ? {
        point: coarsenPoint(lastSearch.latitude, lastSearch.longitude),
        antipode: coarsenPoint(lastSearch.antipode.latitude, lastSearch.antipode.longitude),
      }
    : null;
  const radar = { antipode: lastSearch.antipode, items: lastSearch.items };
  const summary = fields.find((f) => f.key === 'results').value;
  const filename = cardFilename(lastSearch);
  return { fields, markers, radar, summary, filename };
}

function refreshCardPreview() {
  if (!lastSearch) return;
  const seq = ++cardRenderSeq;
  const { fields, markers, radar, summary, filename } = buildCurrentCardData();

  if (fontCache) {
    const svg = renderCard(fields, { fonts: fontCache, worldMap: worldMapPaths, radar, markers });
    setPreviewSvg(svg);
    const pngPromise = svgToPngBlob(svg, CARD_WIDTH, CARD_HEIGHT);
    const entry = { seq, blob: null, pngPromise, filename, summary };
    cachedCard = entry;
    pngPromise.then((blob) => {
      if (cachedCard === entry) entry.blob = blob;
    }).catch(() => {
      if (cachedCard === entry) cachedCard = null;
    });
    return;
  }

  // Show an immediate preview while fonts load, then upgrade and rasterize.
  setPreviewSvg(renderCard(fields, { worldMap: worldMapPaths, radar, markers }));
  const pngPromise = loadFonts()
    .catch(() => [])
    .then((fonts) => {
      const svg = renderCard(fields, { fonts, worldMap: worldMapPaths, radar, markers });
      if (seq === cardRenderSeq) setPreviewSvg(svg);
      return svgToPngBlob(svg, CARD_WIDTH, CARD_HEIGHT);
    });

  const entry = { seq, blob: null, pngPromise, filename, summary };
  cachedCard = entry;
  pngPromise.then((blob) => {
    if (cachedCard === entry) entry.blob = blob;
  }).catch(() => {
    if (cachedCard === entry) cachedCard = null;
  });
}

function getCardEntry() {
  if (!cachedCard) refreshCardPreview();
  return cachedCard;
}

function setShareButtonsDisabled(disabled) {
  shareNativeButton.disabled = disabled;
  shareButton.disabled = disabled;
  downloadButton.disabled = disabled;
  copyLinkButton.disabled = disabled;
}

async function copyShareImage() {
  if (!lastSearch) return;
  const entry = getCardEntry();
  setShareButtonsDisabled(true);
  setShareStatus('Copying image …');
  try {
    // Pass Blob (if pre-rendered) or Promise<Blob> synchronously inside ClipboardItem to preserve Safari user activation.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': entry.blob || entry.pngPromise })]);
    setShareStatus('Image copied to clipboard.');
  } catch (error) {
    try {
      const blob = entry.blob || await entry.pngPromise;
      downloadBlob(blob, entry.filename);
      setShareStatus('Clipboard unavailable — PNG downloaded.');
    } catch (renderError) {
      setShareStatus(`Copy failed: ${renderError.message || error.message}`, true);
    }
  } finally {
    setShareButtonsDisabled(false);
  }
}

async function nativeShareImage() {
  if (!lastSearch) return;
  const entry = getCardEntry();
  setShareButtonsDisabled(true);
  setShareStatus('Opening share sheet …');
  try {
    const blob = entry.blob || await entry.pngPromise;
    const file = new File([blob], entry.filename, { type: 'image/png' });
    await navigator.share({
      files: [file],
      title: 'Opposite Entity',
      text: `Antipode lookup: ${entry.summary}`,
    });
    setShareStatus('Shared.');
  } catch (error) {
    if (error && error.name === 'AbortError') {
      setShareStatus('Share cancelled.');
    } else {
      setShareStatus(`Share failed: ${error.message}`, true);
    }
  } finally {
    setShareButtonsDisabled(false);
  }
}

async function downloadShareImage() {
  if (!lastSearch) return;
  const entry = getCardEntry();
  setShareButtonsDisabled(true);
  setShareStatus('Preparing PNG …');
  try {
    const blob = entry.blob || await entry.pngPromise;
    downloadBlob(blob, entry.filename);
    setShareStatus(`Downloaded ${entry.filename}.`);
  } catch (error) {
    setShareStatus(`Download failed: ${error.message}`, true);
  } finally {
    setShareButtonsDisabled(false);
  }
}

async function copyShareLink() {
  if (!lastSearch) return;
  const shareUrl = new URL(
    formatSearchQuery(lastSearch.latitude, lastSearch.longitude, { mode: urlMode }),
    window.location.href
  ).toString();
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareUrl);
    } else {
      const input = document.createElement('input');
      input.value = shareUrl;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      const ok = document.execCommand('copy');
      input.remove();
      if (!ok) throw new Error('clipboard unavailable');
    }
    setShareStatus('Link copied to clipboard.');
  } catch (error) {
    setShareStatus(`Copy link failed: ${error.message}`, true);
  }
}

updateShareActions();
updateModeUI();
wireModeToggle();
wirePresets();
includeCoords.addEventListener('change', () => {
  shareStatus.textContent = '';
  refreshCardPreview();
});
shareNativeButton.addEventListener('click', nativeShareImage);
shareButton.addEventListener('click', copyShareImage);
downloadButton.addEventListener('click', downloadShareImage);
copyLinkButton.addEventListener('click', copyShareLink);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  search();
});

if (initialMode === 'auto') {
  transport.detect().then(updateModeUI);
}

loadMap().catch((error) => setStatus(`Map failed to load: ${error.message}`, true));
