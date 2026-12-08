const round1 = (n) => Math.round(n * 10) / 10;

function dedupeConsecutive(points) {
  const out = [];
  for (const pt of points) {
    const prev = out[out.length - 1];
    if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) out.push(pt);
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) out.pop();
  }
  return out;
}

function seamY(a, b, width) {
  // Interpolate the y-coordinate where the wrapped segment (a -> b) crosses the antimeridian.
  const bUnwrappedX = a[0] > b[0] ? b[0] + width : b[0] - width;
  const edgeX = a[0] > b[0] ? width : 0;
  const denom = bUnwrappedX - a[0];
  if (denom === 0) return round1((a[1] + b[1]) / 2);
  const t = (edgeX - a[0]) / denom;
  return round1(a[1] + t * (b[1] - a[1]));
}

export function splitAntimeridianRing(rawPoints, width = 1440, height = 720) {
  const pts = dedupeConsecutive(rawPoints);
  if (pts.length < 3) return [];

  const half = width / 2;
  const jumpIndices = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (Math.abs(a[0] - b[0]) > half) jumpIndices.push(i);
  }

  if (jumpIndices.length === 0) return [pts];

  // Single crossing: polar ring (e.g., Antarctica) wrapping all 360°
  if (jumpIndices.length === 1) {
    const j = jumpIndices[0];
    const rotated = [...pts.slice(j + 1), ...pts.slice(0, j + 1)];
    const start = rotated[0];
    const end = rotated[rotated.length - 1];
    const yCross = seamY(end, start, width);
    const avgY = rotated.reduce((sum, p) => sum + p[1], 0) / rotated.length;
    const poleY = avgY > height / 2 ? height : 0;
    const endEdgeX = end[0] > half ? width : 0;
    const startEdgeX = start[0] > half ? width : 0;
    const closed = dedupeConsecutive([
      ...rotated,
      [endEdgeX, yCross],
      [endEdgeX, poleY],
      [startEdgeX, poleY],
      [startEdgeX, yCross],
    ]);
    return closed.length >= 3 ? [closed] : [];
  }

  // Two or more crossings: split into open chains at each seam crossing
  const chains = [];
  let current = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    current.push(a);
    if (Math.abs(a[0] - b[0]) > half) {
      const yCross = seamY(a, b, width);
      const exitX = a[0] > half ? width : 0;
      const enterX = b[0] > half ? width : 0;
      current.push([exitX, yCross]);
      chains.push(current);
      current = [[enterX, yCross]];
    }
  }
  if (current.length) {
    // Wrap the trailing segment back onto the start of the first chain
    chains[0] = [...current, ...chains[0]];
  }

  return chains
    .map((chain) => dedupeConsecutive(chain))
    .filter((ring) => ring.length >= 3);
}

export function parseSvgRings(d) {
  return d
    .split('Z')
    .filter(Boolean)
    .map((segment) => {
      const cleaned = segment.startsWith('M') ? segment.slice(1) : segment;
      return cleaned.split('L').map((pair) => pair.trim().split(/\s+/).map(Number));
    });
}

export function ringsToPath(rings) {
  return rings
    .filter((ring) => ring.length >= 3)
    .map((ring) => `M${ring.map((p) => p.join(' ')).join('L')}Z`)
    .join('');
}
