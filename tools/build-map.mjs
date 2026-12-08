// Builds public/assets/world.svg from the public-domain world-atlas 110m land
// topology (Natural Earth, via https://github.com/topojson/world-atlas).
// No runtime dependencies: the TopoJSON arc decoding is inline.
//
// Usage: node tools/build-map.mjs [input.json]   (defaults to fetching the CDN copy)

import { writeFileSync } from 'node:fs';
import { splitAntimeridianRing, ringsToPath } from './map-geometry.mjs';

const W = 1440;
const H = 720;

const input = process.argv[2]
  ? JSON.parse((await import('node:fs')).readFileSync(process.argv[2], 'utf8'))
  : await (await fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json')).json();

const { scale: [sx, sy], translate: [tx, ty] } = input.transform;

function decodeArc(arc) {
  const points = [];
  let qx = 0;
  let qy = 0;
  for (const [dx, dy] of arc) {
    qx += dx;
    qy += dy;
    points.push([tx + sx * qx, ty + sy * qy]);
  }
  return points;
}

const arcs = input.arcs.map(decodeArc);

function ringFromArcIndices(indices) {
  const ring = [];
  for (const index of indices) {
    const reversed = index < 0;
    const arc = reversed ? [...arcs[~index]].reverse() : arcs[index];
    for (const point of arc) {
      const last = ring[ring.length - 1];
      if (!last || last[0] !== point[0] || last[1] !== point[1]) ring.push(point);
    }
  }
  return ring;
}

const project = ([lng, lat]) => [
  Math.round(((lng + 180) / 360) * W * 10) / 10,
  Math.round(((90 - lat) / 180) * H * 10) / 10,
];

function ringToPath(ring) {
  if (ring.length < 3) return '';
  const projected = ring.map(project);
  return ringsToPath(splitAntimeridianRing(projected, W, H));
}

const landPaths = [];
for (const polygon of input.objects.land.geometries[0].arcs) {
  for (const ringIndices of polygon) {
    landPaths.push(ringToPath(ringFromArcIndices(ringIndices)));
  }
}

const graticule = [];
for (let lng = -150; lng <= 150; lng += 30) {
  const x = ((lng + 180) / 360) * W;
  graticule.push(`M${x} 0V${H}`);
}
for (let lat = -60; lat <= 60; lat += 30) {
  const y = ((90 - lat) / 180) * H;
  graticule.push(`M0 ${y}H${W}`);
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
<path class="graticule" d="${graticule.join('')}"/>
<path class="land" fill-rule="evenodd" d="${landPaths.join('')}"/>
</svg>
`;

writeFileSync('public/assets/world.svg', svg);
console.log(`wrote public/assets/world.svg (${(svg.length / 1024).toFixed(1)} KB, ${landPaths.length} rings)`);
