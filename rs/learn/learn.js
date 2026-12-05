/* Learn: remote sensing from first principles — Location Lab
   Vanilla JS + SVG/canvas. No external libraries. */
(function () {
'use strict';
const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
function S(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function T(parent, x, y, txt, attrs) {
  const e = S('text', Object.assign({ x, y, 'font-size': 18 }, attrs || {}), parent);
  e.textContent = txt;
  return e;
}
function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
function chips(box, items, onPick, activeIdx) {
  clear(box);
  const btns = items.map((it, i) => {
    const b = document.createElement('button');
    b.className = 'lx-btn' + (i === activeIdx ? ' on' : '');
    b.type = 'button';
    b.textContent = it.label;
    b.addEventListener('click', () => { if (!it.toggle) btns.forEach(x => x.classList.remove('on')); onPick(it, i, b); if (!it.toggle) b.classList.add('on'); });
    box.appendChild(b);
    return b;
  });
  return btns;
}
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function gauss(rng) { let u = 0, v = 0; while (u === 0) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const fmtN = (x, d) => x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
function sig(x, n) { if (x === 0) return '0'; const p = Math.floor(Math.log10(Math.abs(x))); const d = Math.max(0, n - 1 - p); return fmtN(x, Math.min(d, 6)); }
function sci(x, n) {
  if (x === 0) return '0';
  const p = Math.floor(Math.log10(Math.abs(x)));
  if (p >= -2 && p < 5) return sig(x, n);
  const m = x / Math.pow(10, p);
  return m.toFixed(n - 1) + ' × 10' + sup(p);
}
function sup(p) { const m = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' }; return String(p).split('').map(c => m[c]).join(''); }
function fmtLen(m) {
  if (m < 1e-6) return sig(m * 1e9, 3) + ' nm';
  if (m < 1e-3) return sig(m * 1e6, 3) + ' µm';
  if (m < 1e-2) return sig(m * 1e3, 3) + ' mm';
  if (m < 1) return sig(m * 1e2, 3) + ' cm';
  return sig(m, 3) + ' m';
}
function fmtFreq(f) {
  const u = [['PHz', 1e15], ['THz', 1e12], ['GHz', 1e9], ['MHz', 1e6]];
  for (const [n, v] of u) if (f >= v) return sig(f / v, 3) + ' ' + n;
  return sig(f, 3) + ' Hz';
}
const C = 2.99792458e8, Hpl = 6.62607015e-34, KB = 1.380649e-23, HEV = 4.135667696e-15;

/* ════════════════ 1. Electromagnetic spectrum ════════════════ */
const REGIONS = [
  [1e-8, 4e-7, 'Ultraviolet (UV)', '#e4dcf2', 'Gases in the air: ozone, nitrogen dioxide (NO₂). Mostly absorbed by ozone below 300 nm.'],
  [4e-7, 4.5e-7, 'Visible: violet', '#d9c8ef', 'Colour as the eye sees it; coastal water and aerosols (haze).'],
  [4.5e-7, 4.95e-7, 'Visible: blue', '#c6d7f5', 'Colour; water depth and quality; haze.'],
  [4.95e-7, 5.7e-7, 'Visible: green', '#cdeccd', 'Colour; peak reflectance of leaves; algae in water.'],
  [5.7e-7, 5.9e-7, 'Visible: yellow', '#f6f0b8', 'Colour.'],
  [5.9e-7, 6.2e-7, 'Visible: orange', '#f8dcb8', 'Colour.'],
  [6.2e-7, 7e-7, 'Visible: red', '#f6c8c8', 'Chlorophyll absorbs red: healthy plants look dark here.'],
  [7e-7, 1.3e-6, 'Near-infrared (NIR)', '#f3d6e6', 'Plant vigour: leaf cells reflect near-infrared strongly. Water is black.'],
  [1.3e-6, 3e-6, 'Shortwave infrared (SWIR)', '#efe2cc', 'Moisture in leaves and soil, minerals, burn scars, snow versus cloud.'],
  [3e-6, 8e-6, 'Mid-wave infrared (MWIR)', '#f4d9c4', 'Very hot things: fires, gas flares, lava, furnaces.'],
  [8e-6, 1.5e-5, 'Thermal infrared (TIR)', '#f6cfc0', 'Temperature of the ground: urban heat, cooling-water plumes, drought stress.'],
  [1.5e-5, 1e-3, 'Far infrared', '#e6e6e6', 'Absorbed by water vapour and carbon dioxide: unusable from orbit for surface imaging.'],
  [1e-3, 7.5e-3, 'Millimetre wave', '#dbe9e4', 'Weather radiometers: rain, water vapour, temperature profiles.'],
  [7.5e-3, 1.1e-2, 'Microwave: Ka-band', '#d5e8ee', 'Altimetry (SWOT), high-rate data links.'],
  [1.1e-2, 1.67e-2, 'Microwave: K-band', '#d5e8ee', 'Strongly affected by water vapour (22 GHz line).'],
  [1.67e-2, 2.5e-2, 'Microwave: Ku-band', '#d5e8ee', 'Radar altimeters, scatterometers (ocean winds), satellite TV.'],
  [2.5e-2, 3.75e-2, 'Radar: X-band', '#cfe3f3', 'Sharp images of ships, buildings, infrastructure (TerraSAR-X, ICEYE, Capella).'],
  [3.75e-2, 7.5e-2, 'Radar: C-band', '#cfe3f3', 'Floods, crops, sea ice, InSAR (Sentinel-1, RISAT-1A, RADARSAT).'],
  [7.5e-2, 0.15, 'Radar: S-band', '#cfe3f3', 'Crops and light vegetation, soil moisture (NISAR S-band, ISRO).'],
  [0.15, 0.3, 'Radar: L-band', '#cfe3f3', 'Ground motion (InSAR), forests, soil moisture (NISAR L-band, ALOS-2, SMAP).'],
  [0.3, 1.0001, 'Radar: P-band', '#cfe3f3', 'Forest biomass: sees trunks and ground (ESA BIOMASS).']
];
function regionOf(l) { for (const r of REGIONS) if (l >= r[0] && l < r[1]) return r; return REGIONS[REGIONS.length - 1]; }
// Sentinel-2 MSI bands: [name, centre nm, width nm, label]
const S2B = [['B1', 443, 21, 'Coastal aerosol'], ['B2', 490, 66, 'Blue'], ['B3', 560, 36, 'Green'], ['B4', 665, 31, 'Red'], ['B5', 705, 15, 'Red edge 1'], ['B6', 740, 15, 'Red edge 2'], ['B7', 783, 20, 'Red edge 3'], ['B8', 842, 106, 'Near-infrared (NIR)'], ['B8A', 865, 21, 'Narrow NIR'], ['B9', 945, 20, 'Water vapour'], ['B10', 1375, 31, 'Cirrus'], ['B11', 1610, 91, 'Shortwave infrared 1 (SWIR1)'], ['B12', 2190, 175, 'Shortwave infrared 2 (SWIR2)']];
const SENSORS = [
  { name: 'Sentinel-5P TROPOMI (gases)', bands: [[270e-9, 500e-9, 'UV–visible'], [675e-9, 775e-9, ''], [2305e-9, 2385e-9, 'methane']], col: '#b9a7dd' },
  { name: 'Sentinel-2 MSI (13 bands)', bands: S2B.map(b => [(b[1] - b[2] / 2) * 1e-9, (b[1] + b[2] / 2) * 1e-9, 'Sentinel-2 ' + b[0] + ' ' + b[3]]), col: '#6f9fd8', s2: true },
  { name: 'VIIRS active-fire channel I4', bands: [[3.55e-6, 3.93e-6, 'VIIRS I4 fire']], col: '#e39a6a' },
  { name: 'Landsat 8/9 thermal (TIRS)', bands: [[10.6e-6, 11.19e-6, 'Landsat band 10'], [11.5e-6, 12.51e-6, 'Landsat band 11']], col: '#e0827a' },
  { name: 'SMAP radiometer (soil moisture)', bands: [[0.205, 0.218, 'SMAP 1.41 GHz']], col: '#8cc0a0' },
  { name: 'Radar satellites', bands: [[0.029, 0.033, 'X 3.1 cm'], [0.054, 0.058, 'C 5.6 cm'], [0.092, 0.096, 'S 9.4 cm'], [0.23, 0.245, 'L 24 cm'], [0.66, 0.72, 'P 69 cm']], col: '#7f9cc0', radar: true }
];
const SENSOR_USE = [
  [270e-9, 500e-9, 'Sentinel-5P TROPOMI (NO₂, ozone)'], [2305e-9, 2385e-9, 'Sentinel-5P TROPOMI (methane)'],
  [3.55e-6, 3.93e-6, 'VIIRS and MODIS fire detection'], [10.6e-6, 11.19e-6, 'Landsat 8/9 band 10 (thermal)'], [11.5e-6, 12.51e-6, 'Landsat 8/9 band 11 (thermal)'],
  [0.205, 0.218, 'SMAP soil-moisture radiometer (1.41 GHz)'], [0.029, 0.033, 'X-band radar: TerraSAR-X, ICEYE, Capella (3.1 cm)'], [0.054, 0.058, 'C-band radar: Sentinel-1, RISAT-1A, RADARSAT (5.6 cm)'],
  [0.092, 0.096, 'S-band radar: NISAR (9.4 cm)'], [0.225, 0.25, 'L-band radar: NISAR, ALOS-2 (24 cm)'], [0.66, 0.72, 'P-band radar: ESA BIOMASS (69 cm)']
];
// approximate clear-sky vertical transmission knots [wavelength µm, fraction]
const TK = [[0.01, 0], [0.29, 0], [0.3, 0.04], [0.32, 0.3], [0.35, 0.5], [0.4, 0.65], [0.5, 0.78], [0.6, 0.82], [0.69, 0.85], [0.72, 0.76], [0.74, 0.86], [0.755, 0.86], [0.762, 0.35], [0.77, 0.88], [0.9, 0.88], [0.94, 0.35], [0.98, 0.88], [1.08, 0.9], [1.13, 0.45], [1.18, 0.88], [1.25, 0.9], [1.3, 0.8], [1.38, 0.02], [1.45, 0.4], [1.5, 0.88], [1.75, 0.9], [1.8, 0.4], [1.87, 0], [1.95, 0.3], [2.05, 0.8], [2.3, 0.85], [2.45, 0.7], [2.6, 0.2], [2.7, 0], [2.9, 0.05], [3.1, 0.4], [3.5, 0.8], [4.1, 0.75], [4.2, 0.3], [4.3, 0], [4.4, 0.2], [4.6, 0.6], [4.9, 0.55], [5.3, 0.2], [5.6, 0.04], [6.3, 0], [7.3, 0.04], [7.8, 0.3], [8.2, 0.75], [9.3, 0.8], [9.6, 0.4], [9.9, 0.8], [12.5, 0.75], [13.5, 0.4], [14.5, 0.04], [15, 0], [19, 0], [20, 0.04], [24, 0.03], [26, 0], [1000, 0], [1400, 0.15], [1640, 0], [2000, 0.35], [2540, 0.08], [3200, 0.72], [4600, 0.5], [5000, 0], [5400, 0.5], [8600, 0.86], [12000, 0.86], [13500, 0.74], [16000, 0.9], [30000, 0.97], [100000, 0.99], [1e6, 0.99]];
function trans(lm) { // lm in metres
  const u = lm * 1e6, lx = Math.log10(u);
  if (u <= TK[0][0]) return 0;
  for (let i = 1; i < TK.length; i++) if (u <= TK[i][0]) {
    const a = Math.log10(TK[i - 1][0]), b = Math.log10(TK[i][0]);
    return TK[i - 1][1] + (TK[i][1] - TK[i - 1][1]) * (lx - a) / (b - a);
  }
  return 0.99;
}
function visColour(nm) { // approximate colour of a visible wavelength, lightened
  let r = 0, g = 0, b = 0;
  if (nm < 440) { r = (440 - nm) / 60; b = 1; } else if (nm < 490) { g = (nm - 440) / 50; b = 1; } else if (nm < 510) { g = 1; b = (510 - nm) / 20; } else if (nm < 580) { r = (nm - 510) / 70; g = 1; } else if (nm < 645) { r = 1; g = (645 - nm) / 65; } else { r = 1; }
  const L = v => Math.round(255 * (0.45 + 0.55 * Math.max(0, Math.min(1, v))));
  return `rgb(${L(r)},${L(g)},${L(b)})`;
}
const EM = { x0: 80, x1: 975, lmin: -8, lmax: 0 };
const emX = l => EM.x0 + (Math.log10(l) - EM.lmin) / (EM.lmax - EM.lmin) * (EM.x1 - EM.x0);
let emMarker;
function drawEM() {
  const svg = $('em-svg'); clear(svg);
  const defs = S('defs', {}, svg);
  const gr = S('linearGradient', { id: 'vis', x1: 0, x2: 1, y1: 0, y2: 0 }, defs);
  for (let nm = 400; nm <= 700; nm += 20) S('stop', { offset: (nm - 400) / 300, 'stop-color': visColour(nm) }, gr);
  T(svg, 20, 26, 'The electromagnetic spectrum, what the atmosphere lets through, and which satellites look where', { 'font-size': 19, 'font-weight': 700 });
  // region bar
  const ry = 112, rh = 30;
  for (const r of REGIONS) {
    const xa = emX(r[0]), xb = emX(Math.min(r[1], 1));
    if (r[2].startsWith('Visible') && r[2] !== 'Visible: violet') continue;
    if (r[2] === 'Visible: violet') { S('rect', { x: xa, y: ry, width: emX(7e-7) - xa, height: rh, fill: 'url(#vis)', stroke: '#888' }, svg); continue; }
    S('rect', { x: xa, y: ry, width: xb - xa, height: rh, fill: r[3], stroke: '#888', 'stroke-width': 0.8 }, svg);
  }
  // labels inside the bar (wide regions)
  for (const [l, t] of [[1e-7 * 0.63, 'Ultraviolet'], [1.3e-4, 'Far infrared'], [2.7e-3, 'mm wave'], [3.1e-2, 'X'], [5.3e-2, 'C'], [0.106, 'S'], [0.212, 'L'], [0.55, 'P']])
    T(svg, emX(l), ry + 21, t, { 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 600 });
  // slanted labels for the narrow optical and infrared regions
  for (const [l, t] of [[5.5e-7, 'Visible'], [9.5e-7, 'Near-infrared'], [2e-6, 'Shortwave IR'], [4.9e-6, 'Mid-wave IR'], [1.1e-5, 'Thermal IR']]) {
    const x = emX(l);
    S('line', { x1: x, x2: x, y1: ry, y2: ry - 6, stroke: '#333' }, svg);
    T(svg, x + 2, ry - 9, t, { 'font-size': 16, 'font-weight': 600, transform: `rotate(-40 ${x + 2} ${ry - 9})` });
  }
  T(svg, emX(0.16), ry - 26, 'Radar bands', { 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 700 });
  S('path', { d: `M${emX(0.025)} ${ry - 6}V${ry - 18}H${emX(1)}V${ry - 6}`, fill: 'none', stroke: '#333' }, svg);
  T(svg, emX(1e-2 * 0.9), ry - 26, 'Microwave', { 'text-anchor': 'middle', 'font-size': 16 });
  // transmission plot
  const ty0 = 178, ty1 = 350;
  const ty = v => ty1 - v * (ty1 - ty0);
  for (const v of [0, 0.5, 1]) { S('line', { x1: EM.x0, x2: EM.x1, y1: ty(v), y2: ty(v), stroke: '#ddd' }, svg); T(svg, EM.x0 - 8, ty(v) + 6, (v * 100) + '%', { 'text-anchor': 'end', 'font-size': 16 }); }
  let d = '';
  for (let i = 0; i <= 900; i++) { const lg = EM.lmin + (EM.lmax - EM.lmin) * i / 900; const l = Math.pow(10, lg); d += (i ? 'L' : 'M') + emX(l).toFixed(1) + ' ' + ty(trans(l)).toFixed(1); }
  S('path', { d: d + `L${EM.x1} ${ty1} L${EM.x0} ${ty1}Z`, fill: '#dfe8f5', stroke: 'none' }, svg);
  S('path', { d, fill: 'none', stroke: '#2b4a80', 'stroke-width': 2 }, svg);
  T(svg, EM.x0 + 6, ty0 - 8, 'Share of sunlight or radiation that passes vertically through a clear atmosphere (approximate)', { 'font-size': 16, 'font-weight': 600 });
  T(svg, emX(2e-5) + 4, ty(0.5), 'blocked by water vapour', { 'font-size': 16, 'font-style': 'italic' });
  T(svg, emX(1.5e-8), ty(0.5), 'blocked by ozone', { 'font-size': 16, 'font-style': 'italic' });
  // x axis
  const ay = 368;
  S('line', { x1: EM.x0, x2: EM.x1, y1: ay, y2: ay, stroke: '#000' }, svg);
  const ticks = [[1e-8, '10 nm'], [1e-7, '100 nm'], [1e-6, '1 µm'], [1e-5, '10 µm'], [1e-4, '100 µm'], [1e-3, '1 mm'], [1e-2, '1 cm'], [1e-1, '10 cm'], [1, '1 m']];
  for (const [l, t] of ticks) { const x = emX(l); S('line', { x1: x, x2: x, y1: ay, y2: ay + 7, stroke: '#000' }, svg); T(svg, x, ay + 26, t, { 'text-anchor': 'middle', 'font-size': 17 }); }
  T(svg, (EM.x0 + EM.x1) / 2, ay + 50, 'Wavelength (logarithmic scale: each step is ten times longer)', { 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 600 });
  // sensors
  let sy = 448;
  for (const s of SENSORS) {
    const xs = s.bands.map(b => emX(b[0]));
    const xa = Math.min(...xs);
    let tx = s.radar ? emX(0.02) : xa;
    const anchor = tx > 700 && !s.radar ? 'end' : 'start';
    if (anchor === 'end') tx = Math.max(...s.bands.map(b => emX(b[1])));
    T(svg, tx, sy - 6, s.radar ? 'Radar satellites: X 3.1 cm · C 5.6 cm · S 9.4 cm · L 24 cm · P 69 cm' : s.name, { 'font-size': 16, 'font-weight': 700, 'text-anchor': s.radar ? 'end' : anchor, x: s.radar ? EM.x1 : tx });
    for (const b of s.bands) {
      const x0 = emX(b[0]), x1 = Math.max(emX(b[1]), x0 + 3);
      S('rect', { x: x0, y: sy, width: x1 - x0, height: 14, fill: s.col, stroke: '#333', 'stroke-width': 0.6 }, svg);
      if (s.radar) T(svg, (x0 + x1) / 2, sy + 31, b[2].split(' ')[0], { 'font-size': 16, 'font-weight': 700, 'text-anchor': 'middle' });
    }
    sy += 33;
  }
  emMarker = S('g', {}, svg);
}
function updEM() {
  const v = +$('em-s').value, lg = EM.lmin + (EM.lmax - EM.lmin) * v / 1000, l = Math.pow(10, lg);
  const r = regionOf(l), f = C / l, E = HEV * C / l, t = trans(l);
  $('em-lv').textContent = fmtLen(l);
  clear(emMarker);
  const x = emX(l);
  S('line', { x1: x, x2: x, y1: 100, y2: 655, stroke: '#c00000', 'stroke-width': 2.5, 'stroke-dasharray': '6 4' }, emMarker);
  S('circle', { cx: x, cy: 350 - t * 172, r: 7, fill: '#c00000' }, emMarker);
  const users = SENSOR_USE.filter(s => l >= s[0] && l <= s[1]).map(s => s[2]);
  S2B.forEach(b => { if (l >= (b[1] - b[2] / 2) * 1e-9 && l <= (b[1] + b[2] / 2) * 1e-9) users.push('Sentinel-2 ' + b[0] + ' (' + b[3] + ', ' + b[1] + ' nm)'); });
  const atm = t > 0.6 ? '<span class="lx-ok">Transparent: a window (about ' + Math.round(t * 100) + '% passes)</span>' : t > 0.2 ? 'Partly blocked (about ' + Math.round(t * 100) + '% passes)' : '<span class="lx-warn">Opaque: the air absorbs it (about ' + Math.round(t * 100) + '% passes)</span>';
  $('em-out').innerHTML = `<table>
    <tr><th>Band</th><td><b>${r[2]}</b></td></tr>
    <tr><th>Wavelength</th><td class="n">${fmtLen(l)}</td></tr>
    <tr><th>Frequency</th><td class="n">${fmtFreq(f)}</td></tr>
    <tr><th>Photon energy</th><td class="n">${sci(E, 3)} eV</td></tr>
    <tr><th>Atmosphere</th><td>${atm}</td></tr>
    <tr><th>Reveals</th><td>${r[4]}</td></tr>
    <tr><th>Who looks here</th><td>${users.length ? users.join('; ') : 'No major Earth-observation sensor at exactly this wavelength'}</td></tr></table>`;
}
function initEM() {
  drawEM();
  const toV = l => Math.round((Math.log10(l) - EM.lmin) / (EM.lmax - EM.lmin) * 1000);
  const pre = [['Blue 490 nm', 490e-9], ['Red 665 nm', 665e-9], ['Near-infrared 842 nm', 842e-9], ['Shortwave infrared 1.61 µm', 1.61e-6], ['Fire 3.7 µm', 3.74e-6], ['Thermal 10.9 µm', 10.9e-6], ['C-band radar 5.6 cm', 0.056], ['L-band radar 24 cm', 0.24]];
  chips($('em-pre'), pre.map(p => ({ label: p[0], l: p[1] })), it => { $('em-s').value = toV(it.l); updEM(); }, 2);
  $('em-s').value = toV(842e-9);
  $('em-s').addEventListener('input', updEM);
  updEM();
}

/* ════════════════ 2. Planck and Wien ════════════════ */
function planck(lm, T) { // W m-2 sr-1 µm-1
  const a = 2 * Hpl * C * C / Math.pow(lm, 5), x = Hpl * C / (lm * KB * T);
  if (x > 700) return 0;
  return a / (Math.expm1(x)) * 1e-6;
}
const PL = { x0: 100, x1: 970, y0: 60, y1: 520, lmin: -1, lmax: 2, bmin: -4, bmax: 8 };
const plX = um => PL.x0 + (Math.log10(um) - PL.lmin) / (PL.lmax - PL.lmin) * (PL.x1 - PL.x0);
const plY = b => PL.y1 - (Math.log10(Math.max(b, 1e-30)) - PL.bmin) / (PL.bmax - PL.bmin) * (PL.y1 - PL.y0);
const PL_PRE = [['Earth 300 K', 300], ['Forest fire 800 K', 800], ['Gas flare 1800 K', 1800], ['Sun 5778 K', 5778]];
function curvePath(T) {
  let d = '', started = false;
  for (let i = 0; i <= 500; i++) {
    const um = Math.pow(10, PL.lmin + (PL.lmax - PL.lmin) * i / 500), b = planck(um * 1e-6, T);
    if (b < Math.pow(10, PL.bmin)) { started = false; continue; }
    d += (started ? 'L' : 'M') + plX(um).toFixed(1) + ' ' + plY(b).toFixed(1); started = true;
  }
  return d;
}
let plDyn;
function drawPL() {
  const svg = $('pl-svg'); clear(svg);
  const defs = S('defs', {}, svg);
  const cp = S('clipPath', { id: 'plclip' }, defs); S('rect', { x: PL.x0, y: PL.y0, width: PL.x1 - PL.x0, height: PL.y1 - PL.y0 }, cp);
  const gr = S('linearGradient', { id: 'vis2', x1: 0, x2: 1, y1: 0, y2: 0 }, defs);
  for (let nm = 400; nm <= 700; nm += 20) S('stop', { offset: (nm - 400) / 300, 'stop-color': visColour(nm) }, gr);
  T(svg, 20, 30, 'Blackbody radiation: how strongly an object glows at each wavelength', { 'font-size': 19, 'font-weight': 700 });
  // windows
  const win = [[0.4, 0.7, 'url(#vis2)', 'Visible'], [3, 5, '#f6e3d3', 'Mid-wave IR window (fire)'], [8, 14, '#f8dcd2', 'Thermal IR window']];
  for (const [a, b, f, t] of win) { S('rect', { x: plX(a), y: PL.y0, width: plX(b) - plX(a), height: PL.y1 - PL.y0, fill: f, opacity: 0.8 }, svg); T(svg, (plX(a) + plX(b)) / 2, PL.y0 + 20, t, { 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 600 }); }
  // axes
  for (let p = PL.bmin; p <= PL.bmax; p += 2) { const y = plY(Math.pow(10, p)); S('line', { x1: PL.x0, x2: PL.x1, y1: y, y2: y, stroke: '#e3e3e3' }, svg); T(svg, PL.x0 - 8, y + 6, '10' + sup(p), { 'text-anchor': 'end', 'font-size': 17 }); }
  for (const [um, t] of [[0.1, '0.1'], [0.3, '0.3'], [1, '1'], [3, '3'], [10, '10'], [30, '30'], [100, '100']]) { const x = plX(um); S('line', { x1: x, x2: x, y1: PL.y1, y2: PL.y1 + 7, stroke: '#000' }, svg); T(svg, x, PL.y1 + 27, t, { 'text-anchor': 'middle', 'font-size': 17 }); }
  S('rect', { x: PL.x0, y: PL.y0, width: PL.x1 - PL.x0, height: PL.y1 - PL.y0, fill: 'none', stroke: '#000' }, svg);
  T(svg, (PL.x0 + PL.x1) / 2, PL.y1 + 54, 'Wavelength (micrometres, µm; logarithmic scale)', { 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 600 });
  T(svg, 22, (PL.y0 + PL.y1) / 2, 'Spectral radiance (W·m⁻²·sr⁻¹·µm⁻¹, log scale)', { 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 600, transform: `rotate(-90 22 ${(PL.y0 + PL.y1) / 2})` });
  const g = S('g', { 'clip-path': 'url(#plclip)' }, svg);
  for (const [n, Tk] of PL_PRE) {
    S('path', { d: curvePath(Tk), fill: 'none', stroke: '#9a9a9a', 'stroke-width': 1.6, 'stroke-dasharray': '7 5' }, g);
  }
  plDyn = S('g', {}, svg);
  // key
  const kx = 640, ky = 470;
  S('rect', { x: kx - 10, y: ky - 24, width: 320, height: 58, fill: '#fff', stroke: '#bbb' }, svg);
  S('line', { x1: kx, x2: kx + 40, y1: ky - 8, y2: ky - 8, stroke: '#1e3063', 'stroke-width': 4 }, svg); T(svg, kx + 50, ky - 2, 'Your temperature', { 'font-size': 16 });
  S('line', { x1: kx, x2: kx + 40, y1: ky + 18, y2: ky + 18, stroke: '#9a9a9a', 'stroke-width': 2, 'stroke-dasharray': '7 5' }, svg); T(svg, kx + 50, ky + 24, 'Reference objects', { 'font-size': 16 });
}
function updPL() {
  const Tk = +$('pl-t').value;
  $('pl-tv').textContent = Tk + ' K (' + Math.round(Tk - 273.15) + ' °C)';
  clear(plDyn);
  const cl = S('g', { 'clip-path': 'url(#plclip)' }, plDyn);
  S('path', { d: curvePath(Tk), fill: 'none', stroke: '#1e3063', 'stroke-width': 4 }, cl);
  for (const [n, Tr] of PL_PRE) {
    if (Math.abs(Tr - Tk) < 60) continue;
    const l2 = 2898 / Tr, b2 = planck(l2 * 1e-6, Tr);
    T(plDyn, plX(l2) + 8, Math.max(plY(b2) - 8, PL.y0 + 40), n, { 'font-size': 16, fill: '#333' });
  }
  const lp = 2898 / Tk, bp = planck(lp * 1e-6, Tk);
  if (lp >= 0.1 && lp <= 100) {
    S('line', { x1: plX(lp), x2: plX(lp), y1: plY(bp), y2: PL.y1, stroke: '#c00000', 'stroke-width': 2, 'stroke-dasharray': '5 4' }, plDyn);
    S('circle', { cx: plX(lp), cy: plY(bp), r: 7, fill: '#c00000' }, plDyn);
    const right = plX(lp) < 700;
    T(plDyn, plX(lp) + (right ? 12 : -12), Math.max(plY(bp) - 14, PL.y0 + 44), 'Peak at ' + sig(lp, 3) + ' µm', { 'font-size': 18, 'font-weight': 700, fill: '#c00000', 'text-anchor': right ? 'start' : 'end' });
  }
  const sb = 5.670374419e-8 * Math.pow(Tk, 4), sbE = 5.670374419e-8 * Math.pow(300, 4);
  const reg = regionOf(lp * 1e-6);
  $('pl-out').innerHTML = `<table>
   <tr><th>Peak wavelength (Wien)</th><td class="n">2898 / ${Tk} = <b>${sig(lp, 3)} µm</b></td></tr>
   <tr><th>Peak falls in</th><td>${reg[2]}</td></tr>
   <tr><th>Total power emitted (σT⁴)</th><td class="n">${sci(sb, 3)} W/m²</td></tr>
   <tr><th>Compared with Earth at 300 K</th><td class="n">${sig(sb / sbE, 3)} times more</td></tr></table>
   <div class="lx-note">σ = Stefan–Boltzmann constant, 5.67 × 10⁻⁸ W·m⁻²·K⁻⁴. Doubling the temperature multiplies total emitted power by 16.</div>`;
}
function initPL() {
  drawPL();
  chips($('pl-pre'), PL_PRE.map(p => ({ label: p[0], T: p[1] })), it => { $('pl-t').value = it.T; updPL(); }, 0);
  $('pl-t').addEventListener('input', updPL);
  updPL();
}

/* ════════════════ 3. Spectral signatures (real Sentinel-2 L2A pixels) ════════════════ */
// Band order: B1 B2 B3 B4 B5 B6 B7 B8 B8A B9 B11 B12 ; surface reflectance = (DN - 1000)/10000 (processing baseline >= 04.00)
const BANDS12 = [['B1', 443], ['B2', 490], ['B3', 560], ['B4', 665], ['B5', 705], ['B6', 740], ['B7', 783], ['B8', 842], ['B8A', 865], ['B9', 945], ['B11', 1610], ['B12', 2190]];
const SPEC = [
  { k: 'veg', name: 'Vegetation (wheat)', col: '#4f9a4f', dash: '', mk: 'circle', r: [0.0236, 0.023, 0.0421, 0.0212, 0.0626, 0.2747, 0.3645, 0.38, 0.374, 0.3934, 0.1139, 0.0488], place: 'Wheat field near Ludhiana, Punjab (30.95° N, 75.70° E)', date: '16 Feb 2024', scene: 'S2A_MSIL2A_20240216T053921_R005_T43REQ' },
  { k: 'soil', name: 'Bare soil (sand)', col: '#b8864a', dash: '10 5', mk: 'square', r: [0.0713, 0.0931, 0.1573, 0.1999, 0.2275, 0.2849, 0.3034, 0.3248, 0.3137, 0.3291, 0.3546, 0.2977], place: 'Sand dunes near Jaisalmer, Thar Desert (27.20° N, 70.80° E)', date: '11 Nov 2023', scene: 'S2A_MSIL2A_20231111T055051_R048_T42RXR' },
  { k: 'water', name: 'Water (reservoir)', col: '#3f73b8', dash: '3 4', mk: 'triangle', r: [0.0317, 0.0503, 0.0566, 0.0336, 0.0312, 0.0248, 0.023, 0.021, 0.0192, 0.0083, 0.0093, 0.0055], place: 'Pong Dam reservoir, Himachal Pradesh (32.00° N, 76.05° E)', date: '23 Nov 2023', scene: 'S2B_MSIL2A_20231123T054139_R005_T43SER' },
  { k: 'urban', name: 'Built-up (concrete, roofs)', col: '#6e6e6e', dash: '14 4 3 4', mk: 'diamond', r: [0.0567, 0.0944, 0.1257, 0.1408, 0.1352, 0.1669, 0.1749, 0.1888, 0.1962, 0.1922, 0.2488, 0.212], place: 'Terminal 3 area, Indira Gandhi International Airport, Delhi (28.56° N, 77.10° E)', date: '5 Dec 2023', scene: 'S2A_MSIL2A_20231205T053211_R105_T43RGM' },
  { k: 'snow', name: 'Snow', col: '#8a8fd0', dash: '2 3 8 3', mk: 'cross', r: [0.814, 0.8864, 0.878, 0.8684, 0.8432, 0.8241, 0.8046, 0.8324, 0.781, 0.7203, 0.1109, 0.1237], place: 'Snowfield, Lahaul, Himachal Pradesh (32.55° N, 77.60° E)', date: '19 Jan 2024', scene: 'S2B_MSIL2A_20240119T053149_R105_T43SGS' }
];
const IDX = {
  NDVI: { a: 7, b: 3, an: 'Near-infrared (B8)', bn: 'Red (B4)', full: 'Normalised Difference Vegetation Index' },
  NDWI: { a: 2, b: 7, an: 'Green (B3)', bn: 'Near-infrared (B8)', full: 'Normalised Difference Water Index' },
  NDBI: { a: 10, b: 7, an: 'Shortwave infrared 1 (B11)', bn: 'Near-infrared (B8)', full: 'Normalised Difference Built-up Index' },
  NBR: { a: 7, b: 11, an: 'Near-infrared (B8)', bn: 'Shortwave infrared 2 (B12)', full: 'Normalised Burn Ratio' }
};
const nd = (a, b) => (a + b) === 0 ? 0 : (a - b) / (a + b);
const spOn = { veg: true, soil: true, water: true, urban: true, snow: true };
let spIdx = 'NDVI';
const SP = { x0: 80, x1: 975, y0: 96, y1: 490, wmin: 400, wmax: 2300 };
const spX = nm => SP.x0 + (nm - SP.wmin) / (SP.wmax - SP.wmin) * (SP.x1 - SP.x0);
const spY = r => SP.y1 - r * (SP.y1 - SP.y0);
function marker(g, shape, x, y, col) {
  const s = 7;
  if (shape === 'circle') S('circle', { cx: x, cy: y, r: s, fill: col, stroke: '#000', 'stroke-width': 1 }, g);
  else if (shape === 'square') S('rect', { x: x - s, y: y - s, width: 2 * s, height: 2 * s, fill: col, stroke: '#000', 'stroke-width': 1 }, g);
  else if (shape === 'triangle') S('path', { d: `M${x} ${y - s - 1}L${x + s + 1} ${y + s}L${x - s - 1} ${y + s}Z`, fill: col, stroke: '#000', 'stroke-width': 1 }, g);
  else if (shape === 'diamond') S('path', { d: `M${x} ${y - s - 2}L${x + s + 2} ${y}L${x} ${y + s + 2}L${x - s - 2} ${y}Z`, fill: col, stroke: '#000', 'stroke-width': 1 }, g);
  else { S('path', { d: `M${x - s} ${y - s}L${x + s} ${y + s}M${x + s} ${y - s}L${x - s} ${y + s}`, stroke: col, 'stroke-width': 4 }, g); }
}
function drawSP() {
  const svg = $('sp-svg'); clear(svg);
  T(svg, 20, 30, 'Surface reflectance of five land covers, Sentinel-2 Level-2A (real pixels)', { 'font-size': 19, 'font-weight': 700 });
  const reg = [[400, 700, '#f2f2f2', 'Visible'], [700, 1300, '#fbeef4', 'Near-infrared'], [1300, 2300, '#f8f1e4', 'Shortwave infrared']];
  for (const [a, b, f, t] of reg) { S('rect', { x: spX(a), y: SP.y0, width: spX(b) - spX(a), height: SP.y1 - SP.y0, fill: f }, svg); T(svg, (spX(a) + spX(b)) / 2, SP.y0 + 22, t, { 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 600, fill: '#333' }); }
  // index highlight
  const ix = IDX[spIdx];
  for (const [bi, nm, lab] of [[ix.a, ix.an, 'A'], [ix.b, ix.bn, 'B']]) {
    const x = spX(BANDS12[bi][1]);
    S('rect', { x: x - 11, y: SP.y0 + 30, width: 22, height: SP.y1 - SP.y0 - 30, fill: '#fff1a8', stroke: '#c9a800' }, svg);
    T(svg, x, SP.y0 + 48, lab, { 'text-anchor': 'middle', 'font-size': 18, 'font-weight': 800 });
  }
  for (let r = 0; r <= 1.0001; r += 0.2) { S('line', { x1: SP.x0, x2: SP.x1, y1: spY(r), y2: spY(r), stroke: '#ddd' }, svg); T(svg, SP.x0 - 8, spY(r) + 6, r.toFixed(1), { 'text-anchor': 'end', 'font-size': 17 }); }
  S('rect', { x: SP.x0, y: SP.y0, width: SP.x1 - SP.x0, height: SP.y1 - SP.y0, fill: 'none', stroke: '#000' }, svg);
  for (const nm of [400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200]) { S('line', { x1: spX(nm), x2: spX(nm), y1: SP.y1, y2: SP.y1 + 6, stroke: '#000' }, svg); T(svg, spX(nm), SP.y1 + 25, nm, { 'text-anchor': 'middle', 'font-size': 16 }); }
  BANDS12.forEach((b, i) => { const x = spX(b[1]); const alt = [4, 6, 8].includes(i); S('line', { x1: x, x2: x, y1: SP.y1 + 30, y2: SP.y1 + (alt ? 56 : 36), stroke: '#777' }, svg); T(svg, x, SP.y1 + (alt ? 74 : 54), b[0], { 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 600 }); });
  T(svg, SP.x1, SP.y1 + 96, 'Wavelength (nanometres) and Sentinel-2 band numbers', { 'text-anchor': 'end', 'font-size': 17, 'font-weight': 600 });
  T(svg, 22, (SP.y0 + SP.y1) / 2, 'Surface reflectance (0 to 1)', { 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 600, transform: `rotate(-90 22 ${(SP.y0 + SP.y1) / 2})` });
  // curves
  for (const s of SPEC) {
    if (!spOn[s.k]) continue;
    const pts = s.r.map((v, i) => [spX(BANDS12[i][1]), spY(v)]);
    S('path', { d: 'M' + pts.map(p => p.join(' ')).join('L'), fill: 'none', stroke: s.col, 'stroke-width': 3.5, 'stroke-dasharray': s.dash }, svg);
    const g = S('g', {}, svg); pts.forEach(p => marker(g, s.mk, p[0], p[1], s.col));
  }
  // key (one row above the plot)
  let kx = SP.x0;
  for (const s of SPEC) {
    if (!spOn[s.k]) continue;
    const ky = 64;
    S('line', { x1: kx, x2: kx + 40, y1: ky, y2: ky, stroke: s.col, 'stroke-width': 3.5, 'stroke-dasharray': s.dash }, svg);
    marker(svg, s.mk, kx + 20, ky, s.col);
    const t = T(svg, kx + 48, ky + 6, s.name.replace(' (concrete, roofs)', ''), { 'font-size': 16 });
    kx += 58 + s.name.replace(' (concrete, roofs)', '').length * 8.2;
  }
}
function updSP() {
  drawSP();
  const ix = IDX[spIdx];
  const rows = SPEC.filter(s => spOn[s.k]).map(s => { const v = nd(s.r[ix.a], s.r[ix.b]); return `<tr><td>${s.name}</td><td class="n">${s.r[ix.a].toFixed(3)}</td><td class="n">${s.r[ix.b].toFixed(3)}</td><td class="n"><b>${v.toFixed(2)}</b></td></tr>`; }).join('');
  $('sp-out').innerHTML = `<div><b>${spIdx}</b> = ${ix.full} = (A − B) / (A + B), with A = ${ix.an}, B = ${ix.bn}</div>
   <table><tr><th>Land cover</th><th class="n">A</th><th class="n">B</th><th class="n">${spIdx}</th></tr>${rows || '<tr><td colspan=4>Choose at least one land cover.</td></tr>'}</table>`;
}
function initSP() {
  chips($('sp-cls'), SPEC.map(s => ({ label: s.name, k: s.k, toggle: true })), (it, i, b) => { spOn[it.k] = !spOn[it.k]; b.classList.toggle('on', spOn[it.k]); updSP(); });
  $('sp-cls').querySelectorAll('button').forEach(b => b.classList.add('on'));
  chips($('sp-idx'), Object.keys(IDX).map(k => ({ label: k, k })), it => { spIdx = it.k; updSP(); }, 0);
  $('sp-credit').innerHTML = '<b>Sentinel-2 bands:</b> B1 coastal aerosol 443 nm, B2 blue 490, B3 green 560, B4 red 665, B5–B7 red edge 705/740/783, B8 near-infrared 842, B8A narrow near-infrared 865, B9 water vapour 945, B11 shortwave infrared 1610, B12 shortwave infrared 2190 nm. <b>Source:</b> contains modified Copernicus Sentinel-2 Level-2A data, read via Microsoft Planetary Computer; median of a 30–60 m box around each point. ' + SPEC.map(s => `${s.name}: ${s.place}, ${s.date}`).join('; ') + '.';
  updSP();
}

/* ════════════════ 4. Index calculator ════════════════ */
const IXB = [['g', 'Green (B3, 560 nm)', 2], ['r', 'Red (B4, 665 nm)', 3], ['n', 'Near-infrared, NIR (B8, 842 nm)', 7], ['s1', 'Shortwave infrared 1, SWIR1 (B11, 1610 nm)', 10], ['s2', 'Shortwave infrared 2, SWIR2 (B12, 2190 nm)', 11]];
const IXV = { g: 0.05, r: 0.04, n: 0.35, s1: 0.15, s2: 0.07 };
const IXDEF = [
  { k: 'NDVI', f: v => nd(v.n, v.r), cols: ['#c7b299', '#f2efe6', '#cfe3b8', '#7fb36e'], stops: [-1, 0, 0.3, 1], interp: x => x < 0 ? 'Water, snow or cloud (no vegetation)' : x < 0.2 ? 'Bare soil, rock or built-up' : x < 0.5 ? 'Sparse, young or stressed vegetation' : 'Dense, healthy green vegetation' },
  { k: 'NDWI', f: v => nd(v.g, v.n), cols: ['#c9b48f', '#f2efe6', '#bcd6ef', '#6a9ad1'], stops: [-1, 0, 0.2, 1], interp: x => x > 0.2 ? 'Open water' : x > 0 ? 'Wet surface or mixed water and land' : 'Dry land or vegetation' },
  { k: 'NDBI', f: v => nd(v.s1, v.n), cols: ['#7fb36e', '#f2efe6', '#d8c9c9', '#9b8c8c'], stops: [-1, 0, 0.1, 1], interp: x => x > 0 ? 'Built-up or bare soil (both are positive: check NDVI and context)' : 'Vegetation or water (not built-up)' },
  { k: 'NBR', f: v => nd(v.n, v.s2), cols: ['#b26b5a', '#f2efe6', '#cfe3b8', '#7fb36e'], stops: [-1, 0, 0.3, 1], interp: x => x > 0.4 ? 'Healthy vegetation (unburnt)' : x > 0.1 ? 'Sparse vegetation or partly burnt' : x > -0.1 ? 'Bare ground' : 'Burnt or charred surface' }
];
function initIX() {
  const box = $('ix-sl');
  for (const [k, lab] of IXB) {
    const d = document.createElement('div'); d.className = 'lx-ctl c';
    d.innerHTML = `<label><span>${lab}</span><output id="ix-${k}v"></output></label><input type="range" id="ix-${k}" min="0" max="1" step="0.005" value="${IXV[k]}">`;
    box.appendChild(d);
    d.querySelector('input').addEventListener('input', e => { IXV[k] = +e.target.value; updIX(); });
  }
  const pre = SPEC.map(s => ({ label: s.name, v: { g: s.r[2], r: s.r[3], n: s.r[7], s1: s.r[10], s2: s.r[11] } }));
  pre.push({ label: 'Burnt forest (illustrative)', v: { g: 0.05, r: 0.06, n: 0.12, s1: 0.2, s2: 0.19 } });
  chips($('ix-pre'), pre, it => { Object.assign(IXV, it.v); for (const [k] of IXB) $('ix-' + k).value = IXV[k]; updIX(); }, 0);
  Object.assign(IXV, pre[0].v); for (const [k] of IXB) $('ix-' + k).value = IXV[k];
  // bars svg
  const svg = S('svg', { viewBox: '0 0 1000 560', class: 'lx-fig', id: 'ix-svg', role: 'img', 'aria-label': 'Index values on colour bars' });
  $('ix-bars').appendChild(svg);
  updIX();
}
function updIX() {
  for (const [k] of IXB) $('ix-' + k + 'v').textContent = IXV[k].toFixed(3);
  const svg = $('ix-svg'); clear(svg);
  const defs = S('defs', {}, svg);
  T(svg, 20, 30, 'Index values for the reflectances on the left (scale −1 to +1)', { 'font-size': 19, 'font-weight': 700 });
  const x0 = 60, x1 = 940, xs = v => x0 + (v + 1) / 2 * (x1 - x0);
  IXDEF.forEach((d, i) => {
    const y = 70 + i * 122;
    const gr = S('linearGradient', { id: 'ixg' + i, x1: 0, x2: 1, y1: 0, y2: 0 }, defs);
    d.stops.forEach((s, j) => S('stop', { offset: (s + 1) / 2, 'stop-color': d.cols[j] }, gr));
    const v = d.f(IXV);
    T(svg, x0, y + 6, d.k + ' = ' + v.toFixed(2), { 'font-size': 22, 'font-weight': 800 });
    T(svg, x0 + 190, y + 6, d.interp(v), { 'font-size': 17 });
    S('rect', { x: x0, y: y + 18, width: x1 - x0, height: 30, fill: `url(#ixg${i})`, stroke: '#555' }, svg);
    for (const t of [-1, -0.5, 0, 0.5, 1]) { S('line', { x1: xs(t), x2: xs(t), y1: y + 48, y2: y + 55, stroke: '#000' }, svg); T(svg, xs(t), y + 74, (t > 0 ? '+' : '') + t, { 'text-anchor': 'middle', 'font-size': 16 }); }
    const mx = xs(Math.max(-1, Math.min(1, v)));
    S('path', { d: `M${mx} ${y + 50}L${mx - 11} ${y + 66}L${mx + 11} ${y + 66}Z`, fill: '#c00000', stroke: '#fff' }, svg);
    S('line', { x1: mx, x2: mx, y1: y + 14, y2: y + 52, stroke: '#000', 'stroke-width': 3 }, svg);
  });
}

window.__learn1 = { initEM, initPL, initSP, initIX };
window.__learnH = { $, S, T, clear, chips, mulberry32, gauss, fmtN, sig, sci, sup, fmtLen, regionOf, nd, SPEC };
})();
