import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitAntimeridianRing, parseSvgRings, ringsToPath } from '../tools/map-geometry.mjs';

test('leaves rings without antimeridian jumps untouched', () => {
  const ring = [[100, 100], [120, 100], [120, 120], [100, 120]];
  assert.deepEqual(splitAntimeridianRing(ring), [ring]);
});

test('splits an island crossing the antimeridian into two edge-clipped rings without horizontal jumps', () => {
  // Island spanning x=1435..1440 and x=0..5 around y=425
  const ring = [
    [2, 426],
    [1438, 427],
    [1435, 426],
    [1438, 424],
    [3, 424],
    [5, 425],
  ];
  const parts = splitAntimeridianRing(ring, 1440, 720);
  assert.equal(parts.length, 2);
  for (const part of parts) {
    assert.ok(part.length >= 3);
    for (let i = 0; i < part.length; i++) {
      const a = part[i];
      const b = part[(i + 1) % part.length];
      assert.ok(Math.abs(a[0] - b[0]) <= 720, `unexpected jump from ${a} to ${b}`);
    }
  }
});

test('closes a south-polar ring along the bottom border without jumping across the map', () => {
  const antarctica = [
    [0, 698],
    [400, 680],
    [900, 670],
    [1435, 697],
  ];
  const parts = splitAntimeridianRing(antarctica, 1440, 720);
  assert.equal(parts.length, 1);
  const ring = parts[0];
  assert.ok(ring.some(([x, y]) => x === 1440 && y === 720));
  assert.ok(ring.some(([x, y]) => x === 0 && y === 720));
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (a[1] === 720 && b[1] === 720) continue; // bottom pole border edge is valid
    assert.ok(Math.abs(a[0] - b[0]) <= 720, `unexpected interior jump from ${a} to ${b}`);
  }
});

test('public/assets/world.svg has no interior antimeridian streak artifacts', () => {
  const svg = readFileSync(new URL('../public/assets/world.svg', import.meta.url), 'utf8');
  const match = svg.match(/class="land"[^>]*d="([^"]+)"/);
  assert.ok(match, 'land path must exist in world.svg');
  const rings = parseSvgRings(match[1]);
  assert.ok(rings.length > 50, 'world.svg should contain land rings');
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const onPoleEdge = (a[1] === 720 && b[1] === 720) || (a[1] === 0 && b[1] === 0);
      if (onPoleEdge) continue;
      assert.ok(
        Math.abs(a[0] - b[0]) <= 720,
        `antimeridian streak found: (${a.join(',')}) -> (${b.join(',')})`
      );
    }
  }
});

test('ringsToPath formats valid SVG path commands', () => {
  const d = ringsToPath([[[1, 2], [3, 4], [5, 6]]]);
  assert.equal(d, 'M1 2L3 4L5 6Z');
});
