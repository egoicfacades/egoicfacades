/**
 * Static identity banner, built locally with node build.mjs.
 * Live metrics remain generated separately by refresh.mjs.
 */
import { writeFileSync } from 'fs';
import { OUT } from './lib.mjs';

const header = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="220" viewBox="0 0 1200 220" fill="none" role="img" aria-label="egoicfacades">
  <rect width="1200" height="220" fill="#050505"/>
  <rect x="40" y="39" width="1120" height="142" rx="12" fill="#050505" stroke="#262626"/>
  <circle cx="78" cy="110" r="7" fill="#FFFFFF"/>
  <text x="104" y="124" fill="#FFFFFF" font-family="Arial, Helvetica, sans-serif" font-size="70" font-weight="700" letter-spacing="-3">egoicfacades</text>
  <text x="106" y="158" fill="#8A8A8A" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="15" font-weight="600" letter-spacing="3">WEB / DESKTOP / SECURITY</text>
</svg>
`;

writeFileSync(`${OUT}/header.svg`, header);
console.log('Built egoicfacades identity banner; live cards unchanged.');
