export const VIEWBOX = { width: 1440, height: 720 };

const KM_PER_DEG = 111.32;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function latLngToSvg(latitude, longitude) {
  return {
    x: ((longitude + 180) / 360) * VIEWBOX.width,
    y: ((90 - latitude) / 180) * VIEWBOX.height,
  };
}

export function svgToLatLng(x, y) {
  return {
    latitude: clamp(90 - (y / VIEWBOX.height) * 180, -90, 90),
    longitude: clamp((x / VIEWBOX.width) * 360 - 180, -180, 180),
  };
}

export function eventToLatLng(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * VIEWBOX.width;
  const y = ((event.clientY - rect.top) / rect.height) * VIEWBOX.height;
  return svgToLatLng(x, y);
}

export function parseWktPoint(wkt) {
  if (typeof wkt !== 'string') return null;
  const match = wkt.trim().match(/^Point\(\s*([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)\s*\)$/i);
  if (!match) return null;
  const longitude = Number(match[1]);
  const latitude = Number(match[2]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

export function antipodeOf(latitude, longitude) {
  const round = (n) => Math.round(n * 1e6) / 1e6;
  return {
    latitude: round(-latitude) || 0,
    longitude: round(longitude > 0 ? longitude - 180 : longitude + 180) || 0,
  };
}

export function formatCoord(latitude, longitude) {
  const latHem = latitude < 0 ? 'S' : 'N';
  const lngHem = longitude < 0 ? 'W' : 'E';
  return `${Math.abs(latitude).toFixed(4)}° ${latHem}, ${Math.abs(longitude).toFixed(4)}° ${lngHem}`;
}

export function projectLocalOffset(center, target, radiusKm = 10, size = 200) {
  const half = size / 2;
  const maxR = half - 16;
  let dLng = target.longitude - center.longitude;
  if (dLng > 180) dLng -= 360;
  if (dLng < -180) dLng += 360;
  const dLat = target.latitude - center.latitude;
  const eastKm = dLng * KM_PER_DEG * Math.cos((center.latitude * Math.PI) / 180);
  const northKm = dLat * KM_PER_DEG;
  const scale = maxR / radiusKm;
  let dx = eastKm * scale;
  let dy = -northKm * scale;
  const dist = Math.hypot(dx, dy);
  if (dist > maxR) {
    dx = (dx / dist) * maxR;
    dy = (dy / dist) * maxR;
  }
  const round = (n) => Math.round(n * 100) / 100;
  return { x: round(half + dx), y: round(half + dy) };
}
