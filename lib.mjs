import { execFileSync } from 'child_process';

export const OUT = new URL('./assets/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

/**
 * Monochrome, matching assets/header.svg: true-black panels, one hairline grey,
 * white and grey type. The accent names are kept so callers read the same, but
 * every accent is a step on the grey ramp.
 */
export const INK = '#050505';      // page-level black
export const SURFACE = '#050505';  // card fill
export const RAISED = '#111111';   // inner wells
export const LINE = '#262626';     // hairlines
export const TEXT = '#FFFFFF';     // primary type
export const MUTE = '#8A8A8A';     // secondary type
export const FAINT = '#6B6B6B';    // tertiary type

export const INDIGO = '#D4D4D4';
export const MINT = '#FFFFFF';
export const CORAL = '#A3A3A3';
export const AMBER = '#BDBDBD';
export const VIOLET = '#8A8A8A';

export const MONO = 'ui-monospace, Menlo, Consolas, monospace';
export const DISPLAY = 'Arial, Helvetica, sans-serif';

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * GraphQL through the gh CLI rather than a bare fetch: it already holds the
 * credential locally and reads GH_TOKEN inside Actions, so the same script runs
 * in both places without a second auth path to keep working.
 */
export function gql(query) {
  const raw = execFileSync('gh', ['api', 'graphql', '-f', `query=${query}`], {
    maxBuffer: 1 << 26,
    env: process.env,
  }).toString();
  const json = JSON.parse(raw);
  if (json.errors) throw new Error('GraphQL: ' + JSON.stringify(json.errors));
  return json.data;
}

/**
 * The shared panel: black fill and a single hairline at the header's 12px radius.
 */
export const RADIUS = 12;

export function card(w, h, inner, { label = '' } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" role="img"${label ? ` aria-label="${esc(label)}"` : ''}>
  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="${RADIUS}" fill="${SURFACE}" stroke="${LINE}"/>
${inner}</svg>
`;
}
