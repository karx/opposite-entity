import { latLngToSvg, projectLocalOffset } from './coords.mjs';

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

export const TOKENS = {
  '--k-bg': '#000000',
  '--k-panel': '#080800',
  '--k-card': '#101008',
  '--k-border': '#1e1e00',
  '--k-border-strong': '#3a3a14',
  '--k-label': '#ffaa00',
  '--k-data': '#e8e000',
  '--k-select': '#00cccc',
  '--k-geo': '#00ff88',
  '--k-err': '#ff5555',
  '--k-body': '#ccccaa',
  '--k-dim-text': '#7d8a76',
  '--k-dim': '#445544',
  '--k-accent': '#ff6600',
  '--k-accent-ink': '#000000',
};

const FONT = "'IBM Plex Mono', 'Courier New', monospace";

function charColumns(ch) {
  const cp = ch.codePointAt(0);
  if (
    (cp >= 0x1100 && cp <= 0x115f)
    || (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f)
    || (cp >= 0xac00 && cp <= 0xd7a3)
    || (cp >= 0xf900 && cp <= 0xfaff)
    || (cp >= 0xfe10 && cp <= 0xfe6f)
    || (cp >= 0xff00 && cp <= 0xff60)
    || (cp >= 0xffe0 && cp <= 0xffe6)
    || cp >= 0x1f000
  ) {
    return 2;
  }
  return 1;
}

export function truncate(text, maxCols = 48) {
  const str = String(text);
  let total = 0;
  for (const ch of str) total += charColumns(ch);
  if (total <= maxCols) return str;

  const budget = Math.max(1, maxCols - 1);
  let cols = 0;
  let out = '';
  for (const ch of str) {
    const w = charColumns(ch);
    if (cols + w > budget) break;
    out += ch;
    cols += w;
  }
  return `${out.trimEnd()}…`;
}

function esc(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function crosshairPath(x, y, arm) {
  const rx = Math.round(x * 100) / 100;
  const ry = Math.round(y * 100) / 100;
  return `M${rx} ${ry - arm}V${ry + arm}M${rx - arm} ${ry}H${rx + arm}`;
}

export function extractWorldMapPaths(worldSvgText) {
  if (typeof worldSvgText !== 'string') return null;
  const graticuleMatch = worldSvgText.match(/<path[^>]*class="graticule"[^>]*\bd="([^"]+)"/);
  const landMatch = worldSvgText.match(/<path[^>]*class="land"[^>]*\bd="([^"]+)"/);
  if (!landMatch) return null;
  return {
    graticule: graticuleMatch ? graticuleMatch[1] : '',
    land: landMatch[1],
  };
}

function renderBackgroundMap(worldMap, markers) {
  if (!worldMap || !worldMap.land) return '';

  const graticuleEl = worldMap.graticule
    ? `<path d="${esc(worldMap.graticule)}" fill="none" stroke="${TOKENS['--k-border']}" stroke-opacity="0.8" stroke-width="1" vector-effect="non-scaling-stroke"/>`
    : '';

  const landEl = `<path d="${esc(worldMap.land)}" fill="${TOKENS['--k-card']}" fill-rule="evenodd" fill-opacity="0.92" stroke="${TOKENS['--k-border-strong']}" stroke-opacity="0.65" stroke-width="1" vector-effect="non-scaling-stroke"/>`;

  let markersEl = '';
  if (markers?.point && markers?.antipode) {
    const p = latLngToSvg(markers.point.latitude, markers.point.longitude);
    const a = latLngToSvg(markers.antipode.latitude, markers.antipode.longitude);
    const px = Math.round(p.x * 100) / 100;
    const py = Math.round(p.y * 100) / 100;
    const ax = Math.round(a.x * 100) / 100;
    const ay = Math.round(a.y * 100) / 100;

    markersEl = [
      `<line x1="${px}" y1="${py}" x2="${ax}" y2="${ay}" stroke="${TOKENS['--k-dim-text']}" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="6 6" vector-effect="non-scaling-stroke"/>`,
      `<circle cx="${px}" cy="${py}" r="18" fill="none" stroke="${TOKENS['--k-geo']}" stroke-opacity="0.45" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`,
      `<path d="${crosshairPath(px, py, 13)}" fill="none" stroke="${TOKENS['--k-geo']}" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`,
      `<circle cx="${ax}" cy="${ay}" r="18" fill="none" stroke="${TOKENS['--k-select']}" stroke-opacity="0.45" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`,
      `<path d="${crosshairPath(ax, ay, 13)}" fill="none" stroke="${TOKENS['--k-select']}" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`,
    ].join('');
  }

  return `<g clip-path="url(#card-frame)">
<svg x="16" y="23" width="1168" height="584" viewBox="0 0 1440 720" preserveAspectRatio="xMidYMid meet">
${graticuleEl}
${landEl}
${markersEl}
</svg>
<rect x="17" y="17" width="1166" height="596" fill="url(#card-scrim)"/>
</g>`;
}

function renderRadarInset(radar, hasMarkers) {
  if (!radar?.antipode) return '';

  const cx = 972;
  const cy = 278;
  const outerR = 128;
  const innerR = 64;
  const boxSize = 288; // half=144, maxR=144-16=128
  const offsetX = cx - boxSize / 2;
  const offsetY = cy - boxSize / 2;
  const items = Array.isArray(radar.items) ? radar.items : [];

  const dots = items.map((item, index) => {
    if (!item.point) return '';
    const pos = projectLocalOffset(radar.antipode, item.point, 10, boxSize);
    const dx = Math.round((offsetX + pos.x) * 100) / 100;
    const dy = Math.round((offsetY + pos.y) * 100) / 100;
    if (index === 0) {
      return [
        `<circle cx="${dx}" cy="${dy}" r="9" fill="none" stroke="${TOKENS['--k-data']}" stroke-opacity="0.55" stroke-width="1.25"/>`,
        `<circle cx="${dx}" cy="${dy}" r="4.5" fill="${TOKENS['--k-data']}"/>`,
      ].join('');
    }
    return `<circle cx="${dx}" cy="${dy}" r="3.5" fill="${TOKENS['--k-data']}" fill-opacity="0.85"/>`;
  }).join('');

  const caption = items.length === 0 ? '10 KM RADAR · OPEN WATER' : '10 KM RADAR · NORTH UP';
  const legend = hasMarkers
    ? `<g>
<path d="${crosshairPath(882, 472, 5)}" fill="none" stroke="${TOKENS['--k-geo']}" stroke-width="1.75"/>
<text x="894" y="476" font-family="${FONT}" font-size="10" letter-spacing="1.1" fill="${TOKENS['--k-dim-text']}">YOUR POINT</text>
<path d="${crosshairPath(998, 472, 5)}" fill="none" stroke="${TOKENS['--k-select']}" stroke-width="1.75"/>
<text x="1010" y="476" font-family="${FONT}" font-size="10" letter-spacing="1.1" fill="${TOKENS['--k-dim-text']}">ANTIPODE</text>
</g>`
    : '';

  return `<g>
<circle cx="${cx}" cy="${cy}" r="142" fill="${TOKENS['--k-bg']}" fill-opacity="0.76" stroke="${TOKENS['--k-border-strong']}" stroke-width="1"/>
<path d="M${cx} ${cy - outerR - 8}V${cy + outerR + 8}M${cx - outerR - 8} ${cy}H${cx + outerR + 8}" fill="none" stroke="${TOKENS['--k-border']}" stroke-width="1"/>
<circle cx="${cx}" cy="${cy}" r="${innerR}" fill="none" stroke="${TOKENS['--k-border-strong']}" stroke-width="1"/>
<circle cx="${cx}" cy="${cy}" r="${outerR}" fill="none" stroke="${TOKENS['--k-border-strong']}" stroke-width="1"/>
<text x="${cx}" y="${cy - 149}" text-anchor="middle" font-family="${FONT}" font-size="10" font-weight="600" fill="${TOKENS['--k-label']}">N</text>
<text x="${cx + 5}" y="${cy - innerR - 4}" font-family="${FONT}" font-size="10" fill="${TOKENS['--k-dim-text']}">5 km</text>
<text x="${cx + 5}" y="${cy - outerR + 13}" font-family="${FONT}" font-size="10" fill="${TOKENS['--k-dim-text']}">10 km</text>
<path d="${crosshairPath(cx, cy, 8)}" fill="none" stroke="${TOKENS['--k-select']}" stroke-width="2"/>
${dots}
<text x="${cx}" y="446" text-anchor="middle" font-family="${FONT}" font-size="11" letter-spacing="1.32" fill="${TOKENS['--k-dim-text']}">${caption}</text>
${legend}
</g>`;
}

export function renderCard(fields, { fonts = [], worldMap = null, radar = null, markers = null } = {}) {
  const fontFaces = fonts.map((font) =>
    `@font-face{font-family:'IBM Plex Mono';font-weight:${font.weight};src:url(data:font/woff2;base64,${font.base64}) format('woff2');}`
  ).join('');
  const styleBlock = fontFaces ? `<style>${fontFaces}</style>` : '';

  const hasRadar = Boolean(radar?.antipode);
  const hasMarkers = Boolean(markers?.point && markers?.antipode);
  const pointField = fields.find((f) => f.key === 'point');
  const antipodeField = fields.find((f) => f.key === 'antipode-point');
  const pairCoords = Boolean(pointField && antipodeField);
  const primaryFields = pairCoords
    ? fields.filter((f) => f.key !== 'point' && f.key !== 'antipode-point')
    : fields;

  const dividerRight = hasRadar ? 776 : 1136;
  const maxMainCols = hasRadar ? 42 : 62;
  const maxSubCols = hasRadar ? 64 : 88;

  let y = 186;
  const rows = primaryFields.map((field) => {
    if (field.key === 'results') {
      const out = [
        `<text x="64" y="${y}" font-family="${FONT}" font-size="11" letter-spacing="1.32" fill="${TOKENS['--k-label']}" font-weight="600">${esc(field.label)}</text>`,
        `<text x="64" y="${y + 38}" font-family="${FONT}" font-size="28" font-weight="700" fill="${TOKENS['--k-data']}">${esc(truncate(field.value, maxMainCols - 4))}</text>`,
      ].join('');
      y += 90;
      return out;
    }

    if (field.key === 'nearest') {
      const parts = [
        `<text x="64" y="${y}" font-family="${FONT}" font-size="11" letter-spacing="1.32" fill="${TOKENS['--k-label']}" font-weight="600">${esc(field.label)}</text>`,
        `<text x="64" y="${y + 34}" font-family="${FONT}" font-size="24" font-weight="600" fill="${TOKENS['--k-data']}">${esc(truncate(field.value, maxMainCols))}</text>`,
      ];
      if (field.meta) {
        parts.push(
          `<text x="64" y="${y + 60}" font-family="${FONT}" font-size="15" fill="${TOKENS['--k-body']}">${esc(truncate(field.meta, maxSubCols))}</text>`
        );
        y += 100;
      } else {
        y += 82;
      }
      return parts.join('');
    }

    if (field.key === 'nearby') {
      const out = [
        `<text x="64" y="${y}" font-family="${FONT}" font-size="11" letter-spacing="1.32" fill="${TOKENS['--k-label']}" font-weight="600">${esc(field.label)}</text>`,
        `<text x="64" y="${y + 24}" font-family="${FONT}" font-size="14" fill="${TOKENS['--k-dim-text']}">${esc(truncate(field.value, maxSubCols + 4))}</text>`,
      ].join('');
      y += 62;
      return out;
    }

    const out = [
      `<text x="64" y="${y}" font-family="${FONT}" font-size="11" letter-spacing="1.32" fill="${TOKENS['--k-label']}" font-weight="600">${esc(field.label)}</text>`,
      `<text x="64" y="${y + 34}" font-family="${FONT}" font-size="22" fill="${TOKENS['--k-data']}">${esc(truncate(field.value, maxMainCols))}</text>`,
    ].join('');
    y += 84;
    return out;
  }).join('');

  let coordRow = '';
  if (pairCoords) {
    const coordY = Math.max(y + 18, 468);
    coordRow = [
      `<line x1="64" y1="${coordY - 26}" x2="${dividerRight}" y2="${coordY - 26}" stroke="${TOKENS['--k-border-strong']}" stroke-width="1"/>`,
      `<text x="64" y="${coordY}" font-family="${FONT}" font-size="11" letter-spacing="1.32" fill="${TOKENS['--k-geo']}" font-weight="600">${esc(pointField.label)}</text>`,
      `<text x="64" y="${coordY + 28}" font-family="${FONT}" font-size="18" fill="${TOKENS['--k-body']}">${esc(truncate(pointField.value, 26))}</text>`,
      `<text x="412" y="${coordY}" font-family="${FONT}" font-size="11" letter-spacing="1.32" fill="${TOKENS['--k-select']}" font-weight="600">${esc(antipodeField.label)}</text>`,
      `<text x="412" y="${coordY + 28}" font-family="${FONT}" font-size="18" fill="${TOKENS['--k-select']}">${esc(truncate(antipodeField.value, 26))}</text>`,
    ].join('');
  }

  const privacyNote = (pointField || antipodeField)
    ? 'COORDS COARSENED ~11 KM'
    : 'NO COORDINATES INCLUDED';

  const bgMap = renderBackgroundMap(worldMap, hasMarkers ? markers : null);
  const radarInset = renderRadarInset(radar, hasMarkers);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">
<defs>
${styleBlock}
<clipPath id="card-frame"><rect x="17" y="17" width="1166" height="596"/></clipPath>
<linearGradient id="card-scrim" x1="0" y1="0" x2="1" y2="0">
<stop offset="0%" stop-color="${TOKENS['--k-bg']}" stop-opacity="0.72"/>
<stop offset="56%" stop-color="${TOKENS['--k-bg']}" stop-opacity="0.48"/>
<stop offset="100%" stop-color="${TOKENS['--k-bg']}" stop-opacity="0.18"/>
</linearGradient>
</defs>
<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="${TOKENS['--k-bg']}"/>
${bgMap}
<rect x="16" y="16" width="1168" height="598" fill="none" stroke="${TOKENS['--k-border-strong']}" stroke-width="1"/>
<text x="64" y="76" font-family="${FONT}" font-size="12" letter-spacing="1.8" fill="${TOKENS['--k-label']}" font-weight="600">OPPOSITE ENTITY</text>
<text x="64" y="118" font-family="${FONT}" font-size="25" font-weight="700" fill="${TOKENS['--k-body']}">What is on the other side of the Earth?</text>
<line x1="64" y1="142" x2="${dividerRight}" y2="142" stroke="${TOKENS['--k-border-strong']}" stroke-width="1"/>
${rows}
${coordRow}
${radarInset}
<line x1="64" y1="544" x2="1136" y2="544" stroke="${TOKENS['--k-border']}" stroke-width="1"/>
<text x="64" y="582" font-family="${FONT}" font-size="12" fill="${TOKENS['--k-dim-text']}">karx.github.io/opposite-entity · data from Wikidata (CC0)</text>
<text x="1136" y="582" text-anchor="end" font-family="${FONT}" font-size="11" letter-spacing="1.2" fill="${TOKENS['--k-dim-text']}">${privacyNote}</text>
</svg>
`;
}
