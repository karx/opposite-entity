import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VIEWBOX,
  latLngToSvg,
  svgToLatLng,
  eventToLatLng,
  parseWktPoint,
  antipodeOf,
  formatCoord,
  projectLocalOffset,
} from '../public/js/coords.mjs';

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

test('clamps out-of-bounds SVG coordinates into valid lat/lng range', () => {
  assert.deepEqual(svgToLatLng(-20, -10), { latitude: 90, longitude: -180 });
  assert.deepEqual(svgToLatLng(1500, 800), { latitude: -90, longitude: 180 });
});

test('parses WKT Point(lng lat) strings from Wikidata', () => {
  assert.deepEqual(parseWktPoint('Point(-58.53 -31.23)'), { latitude: -31.23, longitude: -58.53 });
  assert.deepEqual(parseWktPoint('Point( 27.231   28.652 )'), { latitude: 28.652, longitude: 27.231 });
  assert.equal(parseWktPoint(''), null);
  assert.equal(parseWktPoint(null), null);
  assert.equal(parseWktPoint('LineString(0 0, 1 1)'), null);
  assert.equal(parseWktPoint('Point(abc def)'), null);
});

test('computes antipode client-side matching backend convention', () => {
  assert.deepEqual(antipodeOf(31.23, 121.47), { latitude: -31.23, longitude: -58.53 });
  assert.deepEqual(antipodeOf(-28.652, -152.769), { latitude: 28.652, longitude: 27.231 });
  assert.deepEqual(antipodeOf(0, 0), { latitude: 0, longitude: 180 });
  assert.ok(!Object.is(antipodeOf(0, 180).latitude, -0));
  assert.ok(!Object.is(antipodeOf(0, 180).longitude, -0));
});

test('formats coordinates with hemispheres', () => {
  assert.equal(formatCoord(-31.23, -58.53), '31.2300° S, 58.5300° W');
  assert.equal(formatCoord(28.652, 27.231), '28.6520° N, 27.2310° E');
  assert.equal(formatCoord(0, 0), '0.0000° N, 0.0000° E');
});

test('projects nearby points onto a local 10 km radar inset', () => {
  const center = { latitude: 0, longitude: 0 };
  // Center maps to exact center of 200x200 box (radius 84)
  assert.deepEqual(projectLocalOffset(center, center, 10, 200), { x: 100, y: 100 });
  // ~5.56 km north (0.05 deg lat at ~111.32 km/deg) -> y < 100, x === 100
  const north = projectLocalOffset(center, { latitude: 0.05, longitude: 0 }, 10, 200);
  assert.equal(north.x, 100);
  assert.ok(north.y < 100 && north.y > 16, `expected north y inside radar, got ${north.y}`);
  // East -> x > 100, y === 100
  const east = projectLocalOffset(center, { latitude: 0, longitude: 0.05 }, 10, 200);
  assert.ok(east.x > 100 && east.x < 184, `expected east x inside radar, got ${east.x}`);
  assert.equal(east.y, 100);
});
