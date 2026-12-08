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

const MAX_VALUE_CHARS = 64;

function truncate(text, max = MAX_VALUE_CHARS) {
  const str = String(text);
  if (str.length <= max) return str;
  return `${str.slice(0, max - 1).trimEnd()}…`;
}

function esc(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderCard(fields, { fonts = [] } = {}) {
  const fontFaces = fonts.map((font) =>
    `@font-face{font-family:'IBM Plex Mono';font-weight:${font.weight};src:url(data:font/woff2;base64,${font.base64}) format('woff2');}`
  ).join('');
  const defs = fontFaces ? `<defs><style>${fontFaces}</style></defs>` : '';
  const rows = fields.map((field, index) => {
    const y = 200 + index * 88;
    return [
      `<text x="80" y="${y}" font-family="${FONT}" font-size="11" letter-spacing="1.32" fill="${TOKENS['--k-label']}" font-weight="600">${esc(field.label)}</text>`,
      `<text x="80" y="${y + 34}" font-family="${FONT}" font-size="24" fill="${TOKENS['--k-data']}">${esc(truncate(field.value))}</text>`,
    ].join('');
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
${defs}
<rect width="1200" height="630" fill="${TOKENS['--k-bg']}"/>
<rect x="16" y="16" width="1168" height="598" fill="none" stroke="${TOKENS['--k-border-strong']}" stroke-width="1"/>
<text x="80" y="96" font-family="${FONT}" font-size="11" letter-spacing="1.32" fill="${TOKENS['--k-label']}" font-weight="600">OPPOSITE ENTITY</text>
<text x="80" y="148" font-family="${FONT}" font-size="28" font-weight="700" fill="${TOKENS['--k-body']}">What is on the other side of the Earth?</text>
${rows}
<text x="80" y="576" font-family="${FONT}" font-size="12" fill="${TOKENS['--k-dim-text']}">opposite.akriya.co.in · data from Wikidata (CC0)</text>
</svg>
`;
}
