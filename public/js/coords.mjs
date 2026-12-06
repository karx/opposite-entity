export const VIEWBOX = { width: 1440, height: 720 };

export function latLngToSvg(latitude, longitude) {
  return {
    x: ((longitude + 180) / 360) * VIEWBOX.width,
    y: ((90 - latitude) / 180) * VIEWBOX.height,
  };
}

export function svgToLatLng(x, y) {
  return {
    latitude: 90 - (y / VIEWBOX.height) * 180,
    longitude: (x / VIEWBOX.width) * 360 - 180,
  };
}

export function eventToLatLng(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * VIEWBOX.width;
  const y = ((event.clientY - rect.top) / rect.height) * VIEWBOX.height;
  return svgToLatLng(x, y);
}
