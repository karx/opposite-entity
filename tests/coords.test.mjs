import test from 'node:test';
import assert from 'node:assert/strict';
import { VIEWBOX, latLngToSvg, svgToLatLng, eventToLatLng } from '../public/js/coords.mjs';

test('viewbox is 1440x720 (2:1 equirectangular)', () => {
  assert.deepEqual(VIEWBOX, { width: 1440, height: 720 });
});

test('maps lat/lng to svg point: poles, equator, antimeridian, prime meridian', () => {
  assert.deepEqual(latLngToSvg(0, 0), { x: 720, y: 360 });
  assert.deepEqual(latLngToSvg(90, 0), { x: 720, y: 0 });
  assert.deepEqual(latLngToSvg(-90, 0), { x: 720, y: 720 });
  assert.deepEqual(latLngToSvg(0, -180), { x: 0, y: 360 });
  assert.deepEqual(latLngToSvg(0, 180), { x: 1440, y: 360 });
});

test('maps svg point back to lat/lng', () => {
  assert.deepEqual(svgToLatLng(720, 360), { latitude: 0, longitude: 0 });
  assert.deepEqual(svgToLatLng(0, 0), { latitude: 90, longitude: -180 });
  assert.deepEqual(svgToLatLng(1440, 720), { latitude: -90, longitude: 180 });
});

test('svg <-> lat/lng roundtrip is stable', () => {
  for (const [lat, lng] of [[28.61, 77.23], [-31.23, -58.53], [51.5, -0.13]]) {
    const { x, y } = latLngToSvg(lat, lng);
    const back = svgToLatLng(x, y);
    assert.ok(Math.abs(back.latitude - lat) < 0.01);
    assert.ok(Math.abs(back.longitude - lng) < 0.01);
  }
});

test('maps a click event through a scaled, offset element to lat/lng', () => {
  const target = {
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 720, height: 360 }),
  };
  const event = { clientX: 100 + 360, clientY: 50 + 180, currentTarget: target };
  assert.deepEqual(eventToLatLng(event), { latitude: 0, longitude: 0 });

  const topLeft = { clientX: 100, clientY: 50, currentTarget: target };
  assert.deepEqual(eventToLatLng(topLeft), { latitude: 90, longitude: -180 });
});
