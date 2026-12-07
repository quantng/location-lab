// Location Lab · Remote sensing — live Sentinel-2 / Sentinel-1 / Landsat / land cover / night lights in the browser.
// Data: Microsoft Planetary Computer data API (TiTiler-pgSTAC mosaics: server-side median composites, band maths, colour maps) and NASA GIBS.
import { GIFEncoder, quantize, applyPalette } from '../lib/gifenc.esm.js';
import { CFG } from './cfg.js?v=4';
import { readWindow, readMosaic, aefTiles, pcaRGB, cosineChange, utm } from './aef.js?v=2';


const PC = 'https://planetarycomputer.microsoft.com/api/data/v1', STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const tick = () => new Promise(r => setTimeout(r, 0));
const busy = (on, msg) => { const b = $('#busy'); b.hidden = !on; if (msg) b.textContent = msg; };
const FC = f => ({ type: 'FeatureCollection', features: f });
const sw = (c, l) => `<div class="sw"><i style="background:${c}"></i>${l}</div>`;
const fmt = (v, d = 2) => v == null || !isFinite(v) ? '–' : (+v).toFixed(d);
const fmtHa = ha => ha >= 1e6 ? (ha / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 }) + ' km²' : Math.round(ha).toLocaleString('en-IN') + ' ha';
function legend(h) { const L = $('#legend'); if (!h) { L.hidden = true; return; } L.innerHTML = h; L.hidden = false; }
const iso = d => d.toISOString().slice(0, 10);
const TODAY = new Date(), YNOW = TODAY.getUTCFullYear();
const LASTFULL = TODAY.getUTCMonth() >= 6 ? YNOW : YNOW - 1; // latest year with a complete dry season

// ---------- bands ----------
const BANDS = [
  ['B01', 'Coastal aerosol', 443, 60], ['B02', 'Blue', 490, 10], ['B03', 'Green', 560, 10], ['B04', 'Red', 665, 10],
  ['B05', 'Red edge 1', 705, 20], ['B06', 'Red edge 2', 740, 20], ['B07', 'Red edge 3', 783, 20], ['B08', 'Near-infrared (NIR)', 842, 10],
  ['B8A', 'Narrow NIR', 865, 20], ['B09', 'Water vapour', 945, 60], ['B11', 'Short-wave infrared 1 (SWIR)', 1610, 20], ['B12', 'Short-wave infrared 2 (SWIR)', 2190, 20]];
const BUSE = { B01: 'aerosols, coastal water', B02: 'water, haze, true colour', B03: 'true colour, plant peak', B04: 'plants absorb it: dark plants, bright soil and roofs', B05: 'plant stress', B06: 'plant stress', B07: 'plant structure', B08: 'plants reflect it strongly: bright plants, dark water', B8A: 'plant structure', B09: 'water vapour in the air', B11: 'moisture in soil and leaves; burns; built-up', B12: 'burns, minerals, built-up' };
const INDEX = {
  ndvi: { n: 'NDVI', f: 'Normalised difference vegetation index', a: 'B08', b: 'B04', lo: -0.2, hi: 0.9, pal: 'rdylgn', what: 'green plants' },
  ndwi: { n: 'NDWI', f: 'Normalised difference water index', a: 'B03', b: 'B08', lo: -0.6, hi: 0.4, pal: 'rdylbu', what: 'open water (above 0)' },
  ndbi: { n: 'NDBI', f: 'Normalised difference built-up index', a: 'B11', b: 'B08', lo: -0.5, hi: 0.3, pal: 'magma', what: 'built-up and bare ground' },
  ndmi: { n: 'NDMI', f: 'Normalised difference moisture index', a: 'B08', b: 'B11', lo: -0.3, hi: 0.6, pal: 'rdylbu', what: 'water in leaves and soil' },
  nbr: { n: 'NBR', f: 'Normalised burn ratio', a: 'B08', b: 'B12', lo: -0.3, hi: 0.8, pal: 'rdylgn', what: 'healthy plants high, burnt ground low' }};
const COMP = { tc: ['B04', 'B03', 'B02'], fc: ['B08', 'B04', 'B03'], sw: ['B12', 'B8A', 'B04'], ag: ['B11', 'B08', 'B02'] };
const COMPN = { tc: 'True colour (Red, Green, Blue)', fc: 'False colour: NIR as red, Red as green, Green as blue', sw: 'SWIR composite: SWIR 2, narrow NIR, Red', ag: 'Agriculture: SWIR 1, NIR, Blue' };
// offset-safe reflectance: after processing baseline 04.00 (25 Jan 2022) L2A digital numbers carry +1000
// off = 1000 for scenes processed with baseline 04.00+ (from 25 Jan 2022), else 0
const R = (b, off) => off ? `(${b}-${off})` : b;
const ndExpr = (a, b, off) => `(${R(a, off)}-${R(b, off)})/(${R(a, off)}+${R(b, off)})`;
const offFor = (d0, d1) => (Date.parse(d0) + Date.parse(d1)) / 2 >= Date.parse('2022-01-25') ? 1000 : 0;

// ---------- presets ----------
const PRESETS = [
  { k: 'eu', n: 'Songadh (XYZ Paper Co.)', b: CFG.euBox, d: [`${LASTFULL}-02-01`, `${LASTFULL}-04-30`] },
  { k: 'mdi', n: 'Gurugram (MDI)', b: [76.98, 28.40, 77.16, 28.52] },
  { k: 'del', n: 'Delhi Airport', b: [77.03, 28.52, 77.17, 28.60] },
  { k: 'kaz', n: 'Kaziranga', b: [93.10, 26.52, 93.62, 26.78] },
  { k: 'piv', n: 'Desert pivots (Egypt)', b: [28.45, 22.35, 28.85, 22.65] },
  { k: 'mum', n: 'Mumbai', b: [72.78, 18.88, 73.02, 19.12] },
  { k: 'lud', n: 'Ludhiana farms (Punjab)', b: [75.60, 30.72, 75.78, 30.84] },
  { k: 'nmia', n: 'Navi Mumbai airport', b: [73.03, 18.96, 73.12, 19.03] },
  { k: 'bha', n: 'Bhadla solar park', b: [71.85, 27.47, 72.02, 27.60] },
  { k: 'pal', n: 'Palisades fire (Los Angeles)', b: [-118.62, 34.02, -118.50, 34.10], d: ['2025-01-12', '2025-01-31'] }];
const S = { bbox: PRESETS[0].b, d0: PRESETS[0].d[0], d1: PRESETS[0].d[1], cloud: 20, agg: 'first', tab: 'area', last: null, view: null };

// ---------- map ----------
let map; const ROWS = [];
// fetch with a time limit; also stops when the map no longer needs the tile
async function fetchT(url, ms = 12000, outer = null) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms), stop = () => c.abort();
  if (outer) { if (outer.aborted) c.abort(); else outer.addEventListener('abort', stop, { once: true }); }
  try { return await fetch(url, { signal: c.signal }); } finally { clearTimeout(t); if (outer) outer.removeEventListener('abort', stop); }
}
const quick = u => u.replace(/&skipcovered=false|&exitwhenfull=false|&items_limit=\d+/g, '');
// map tiles from Planetary Computer mosaics go through this handler: one try (12 s limit), then one retry of the quicker mosaic, so the map never waits long or shows a hole
maplibregl.addProtocol('pcm', async (req, ac) => {
  const u = req.url.replace('pcm://', 'https://');
  for (const url of [u, quick(u)]) {
    try { const r = await fetchT(url, 12000, ac.signal); if (r.status === 404 || r.status === 204) return { data: new ArrayBuffer(0) }; if (r.ok) return { data: await r.arrayBuffer() }; } catch (e) { if (ac.signal.aborted) throw e; }
  }
  throw new Error('tile failed');
});
function initMap() {
  map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/positron', center: [73.58, 21.17], zoom: 9.5, attributionControl: { compact: false }, preserveDrawingBuffer: true, maxZoom: 17.5 });
  window.__map = map;
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
  map.on('load', () => {
    const firstSym = map.getStyle().layers.find(l => l.type === 'symbol')?.id; S.below = firstSym;
    map.addSource('hr', { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Esri World Imagery: Esri, Maxar, Earthstar Geographics' });
    map.addLayer({ id: 'hr', type: 'raster', source: 'hr', layout: { visibility: 'none' } }, firstSym);
    for (const s of ['aoi', 'foot', 'pts', 'rings', 'mill']) map.addSource(s, { type: 'geojson', data: FC([]) });
    map.addLayer({ id: 'foot-fill', type: 'fill', source: 'foot', paint: { 'fill-color': ['get', 'col'], 'fill-opacity': 0.04 } });
    map.addLayer({ id: 'foot', type: 'line', source: 'foot', paint: { 'line-color': ['get', 'col'], 'line-width': 1.6 } });
    ctxLayers();
    map.addLayer({ id: 'rings', type: 'line', source: 'rings', paint: { 'line-color': '#c00000', 'line-width': 2, 'line-dasharray': [3, 2] } });
    map.addLayer({ id: 'rings-lab', type: 'symbol', source: 'rings', layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 13 }, paint: { 'text-color': '#c00000', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
    map.addLayer({ id: 'aoi', type: 'line', source: 'aoi', paint: { 'line-color': '#ffd400', 'line-width': 2.5 } });
    map.addLayer({ id: 'aoi2', type: 'line', source: 'aoi', paint: { 'line-color': '#1e3063', 'line-width': 1, 'line-dasharray': [2, 2] } });
    map.addLayer({ id: 'pts', type: 'circle', source: 'pts', paint: { 'circle-radius': 7, 'circle-color': ['get', 'col'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'pts-lab', type: 'symbol', source: 'pts', layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-offset': [0.9, 0], 'text-anchor': 'left' }, paint: { 'text-color': '#14213d', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
    map.addLayer({ id: 'mill', type: 'circle', source: 'mill', paint: { 'circle-radius': 9, 'circle-color': '#c00000', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
    map.addLayer({ id: 'mill-lab', type: 'symbol', source: 'mill', layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-offset': [1, 0], 'text-anchor': 'left' }, paint: { 'text-color': '#c00000', 'text-halo-color': '#fff', 'text-halo-width': 2.2 } });
    map.on('click', onMapClick); map.on('moveend', () => zoomHelp());
    setAOI(S.bbox, true);
    exampleChips(); window.__ready = true;
  });
}
// raster slots (name -> layer id) kept below the place labels
const nativeZ = u => /naip/.test(u) ? 18 : /sentinel-2|sentinel-1|alos|hls/.test(u) ? 14 : /landsat|cop-dem|esa-worldcover|io-lulc/.test(u) ? 13 : /viirs|modis|sentinel-5p|black-marble/.test(u) ? 10 : 18;
function setTiles(slot, url, opts = {}) {
  const id = 'r-' + slot; if (slot === 'main') { S.main = url || ''; S.mainKey = URLKEY.get(url) || 'other'; }
  if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id);
  if (!url) return;
  map.addSource(id, { type: 'raster', tiles: [url.includes('/mosaic/') && url.startsWith(PC) ? url.replace('https://', 'pcm://') : url], tileSize: 256, minzoom: opts.minzoom ?? (url.includes('planetarycomputer') ? (url.includes('sentinel-2') ? 9 : url.includes('sentinel-1') || url.includes('landsat') || url.includes('cop-dem') ? 8 : 4) : 0), maxzoom: opts.maxzoom ?? nativeZ(url), attribution: opts.attr || 'Contains modified Copernicus Sentinel data · Microsoft Planetary Computer', ...(opts.bounds ? { bounds: opts.bounds } : {}) });
  map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': opts.opacity ?? 1, 'raster-fade-duration': opts.fade ?? 200 } }, opts.before || beforeId(slot));
}
const ORDER = ['main', 'img', 'over'];
const URLKEY = new Map(); const mainKey = () => JSON.stringify([S.bbox, S.d0, S.d1, S.cloud]); // a mosaic belongs to one box and one period: if either changed, it must be redrawn
const isTCmos = () => (S.main || '').includes('color_formula') && (S.main || '').includes('/mosaic/') && S.mainKey === mainKey();
const isS2Main = () => map.getLayer('r-main') && (S.main || '').includes('sentinel-2') && (!(S.main || '').includes('/mosaic/') || S.mainKey === mainKey());
function beforeId(slot) { const i = ORDER.indexOf(slot); for (const s of ORDER.slice(i + 1)) if (map.getLayer('r-' + s)) return 'r-' + s; return map.getLayer('hr') && map.getLayoutProperty('hr', 'visibility') === 'visible' && slot !== 'over' && slot !== 'img' ? 'hr' : 'foot-fill'; }
function setImage(slot, canvas, grid, opacity = 0.85) {
  const id = 'r-' + slot;
  if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id);
  if (!canvas) return;
  const [w, s, e, n] = gridBounds(grid); S.imgPx = grid.bbox ? pxSize(grid) : null; zoomHelp();
  map.addSource(id, { type: 'image', url: canvas.toDataURL('image/png'), coordinates: [[w, n], [e, n], [e, s], [w, s]] });
  map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': opacity, 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } }, map.getLayer('r-over') ? 'r-over' : 'foot-fill');
}
// show a rendered canvas as a map image (webp blob: fast to encode, keeps transparency)
async function setImageBlob(slot, canvas, g, opacity = 1) {
  const id = 'r-' + slot; if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/webp', 0.92)); const url = URL.createObjectURL(blob); const [w, s, e, n] = gridBounds(g);
  map.addSource(id, { type: 'image', url, coordinates: [[w, n], [e, n], [e, s], [w, s]] });
  map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': opacity, 'raster-resampling': 'linear', 'raster-fade-duration': 0 } }, map.getLayer('r-over') ? 'r-over' : 'foot-fill');
  return url;
}
// fetch display tiles for a grid once and paint them into one canvas: the picture is then fully in memory
async function renderView(tpl, g, prog) {
  const c = document.createElement('canvas'); c.width = g.W; c.height = g.H; const x = c.getContext('2d'); const tiles = [];
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) tiles.push([i, j]);
  let got = 0, done = 0;
  await pool(tiles, 6, async ([i, j]) => {
    const url = tpl.replace('{z}', g.z).replace('{x}', g.x0 + i).replace('{y}', g.y0 + j).replace('@1x.', '@2x.');
    let bmp = null; for (let t = 0; t < 2 && !bmp; t++) { try { const r = await fetchT(t ? quick(url) : url, 15000); if (r.status === 404 || r.status === 204) break; if (!r.ok) throw 0; bmp = await createImageBitmap(await r.blob()); } catch (e) { await new Promise(r => setTimeout(r, 300)); } }
    if (bmp) { x.drawImage(bmp, i * TS, j * TS, TS, TS); got++; } done++; prog && prog(done, tiles.length);
  });
  return { canvas: c, got, n: tiles.length };
}
function clearSlots(...slots) { for (const s of slots) setTiles(s, null); }
function aerial(on) { S.aerial = on; map.setLayoutProperty('hr', 'visibility', on ? 'visible' : 'none'); if (on) map.moveLayer('hr', map.getLayer('r-img') ? 'r-img' : map.getLayer('r-over') ? 'r-over' : 'foot-fill'); }

// ---------- context: what is where (open data lines and areas; named places from Google with the user's key) ----------
const CTXBOX = { eu: CFG.euBox, mdi: [76.98, 28.40, 77.16, 28.52], del: [77.03, 28.52, 77.17, 28.60], kaz: [93.10, 26.52, 93.62, 26.78], piv: [28.45, 22.35, 28.85, 22.65], mum: [72.78, 18.88, 73.02, 19.12], lud: [75.60, 30.72, 75.78, 30.84], nmia: [73.03, 18.96, 73.12, 19.03], bha: [71.85, 27.47, 72.02, 27.60], pal: [-118.62, 34.02, -118.50, 34.10], sgp: [103.70, 1.13, 103.95, 1.28], jnpt: [72.78, 18.82, 72.98, 18.98], mun: [69.62, 22.66, 69.80, 22.80], suez: [32.45, 29.75, 32.65, 29.92], cush: [-96.765, 35.925, -96.705, 35.965] };
const CTXQ = { eu: ['Ukai Dam', 'Songadh railway station', 'Vyara', 'Ukai Thermal Power Station'], mdi: ['Management Development Institute Gurgaon', 'DLF CyberHub', 'Ambience Mall Gurugram', 'Aravalli Biodiversity Park'], del: ['Terminal 3 Indira Gandhi International Airport', 'Terminal 1 Delhi Airport', 'Aerocity', 'Dwarka Sector 21 metro station'], kaz: ['Kaziranga National Park', 'Kohora', 'Bokakhat', 'Biswanath Ghat'], piv: ['East Owainat'], mum: ['Chhatrapati Shivaji Maharaj International Airport', 'Bandra Worli Sea Link', 'Dharavi', 'Gateway of India', 'Mumbai Port'], lud: ['grain market', 'railway station', 'cold storage'], nmia: ['Navi Mumbai International Airport', 'Ulwe', 'Panvel'], bha: ['Bhadla Solar Park', 'substation'], pal: ['Pacific Palisades', 'Getty Villa', 'Will Rogers State Historic Park', 'Palisades Village'], sgp: ['Pasir Panjang Terminal', 'Sentosa', 'Tanjong Pagar', 'Jurong Island'], jnpt: ['Jawaharlal Nehru Port', 'Mumbai Port', 'Elephanta Caves'], mun: ['Mundra Port', 'Mundra Thermal Power Station'], suez: ['Port Tawfik'], cush: ['Cushing Oklahoma'] };
const CTXCOL = { road: '#e66101', road2: '#f1a340', rail: '#333333', metro: '#7b3294', river: '#2166ac', canal: '#4393c3', runway: '#555555', lane: '#c51b7d', dam: '#08306b', airport: '#6a51a3', plant: '#d95f0e', protected: '#1b7837', park: '#5aae61', water: '#2166ac', industrial: '#8c510a', port: '#8c510a', town: '#14213d', gplace: '#14213d' };
const CTXN = { road: 'Highway', road2: 'Main road', rail: 'Railway', metro: 'Metro', river: 'River', canal: 'Canal', runway: 'Runway', lane: 'Shipping lane', dam: 'Dam', airport: 'Airport', plant: 'Power plant', protected: 'Protected area', park: 'Park', water: 'Lake / reservoir', industrial: 'Industrial area', port: 'Port area', town: 'Town', gplace: 'Named place (Google)' };
const CTX = { on: { g: true, o: true }, key: null, osm: {}, goo: {} };
function ctxLayers() {
  map.addSource('ctx', { type: 'geojson', data: FC([]), attribution: '' }); map.addSource('ctxp', { type: 'geojson', data: FC([]) });
  const col = ['match', ['get', 'k'], ...Object.entries(CTXCOL).flat(), '#333'];
  map.addLayer({ id: 'ctx-fill', type: 'fill', source: 'ctx', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': col, 'fill-opacity': 0.10 } });
  map.addLayer({ id: 'ctx-edge', type: 'line', source: 'ctx', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': col, 'line-width': 2, 'line-dasharray': [3, 1.5] } });
  map.addLayer({ id: 'ctx-case', type: 'line', source: 'ctx', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'k'], 'road']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 5, 'line-opacity': 0.75 } });
  map.addLayer({ id: 'ctx-line', type: 'line', source: 'ctx', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!', ['in', ['get', 'k'], ['literal', ['rail', 'lane']]]]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': col, 'line-width': ['match', ['get', 'k'], 'road', 2.6, 'road2', 1.4, 'river', 2.2, 'canal', 2, 'runway', 4, 'metro', 2, 2] } });
  map.addLayer({ id: 'ctx-dash', type: 'line', source: 'ctx', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['in', ['get', 'k'], ['literal', ['rail', 'lane']]]], paint: { 'line-color': col, 'line-width': 2.2, 'line-dasharray': [2, 1.6] } });
  map.addLayer({ id: 'ctx-lab', type: 'symbol', source: 'ctx', filter: ['all', ['!=', ['get', 'n'], ''], ['==', ['geometry-type'], 'LineString']], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 12.5, 'symbol-spacing': 420 }, paint: { 'text-color': col, 'text-halo-color': '#fff', 'text-halo-width': 2 } });
  map.addLayer({ id: 'ctx-lab2', type: 'symbol', source: 'ctx', filter: ['all', ['!=', ['get', 'n'], ''], ['==', ['geometry-type'], 'Point']], layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 12.5, 'text-max-width': 9 }, paint: { 'text-color': col, 'text-halo-color': '#fff', 'text-halo-width': 2 } });
  map.addLayer({ id: 'ctx-pt', type: 'circle', source: 'ctxp', paint: { 'circle-radius': 5.5, 'circle-color': col, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'ctx-pt-lab', type: 'symbol', source: 'ctxp', layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-offset': [0.8, 0], 'text-anchor': 'left', 'text-max-width': 12 }, paint: { 'text-color': '#14213d', 'text-halo-color': '#fff', 'text-halo-width': 2.2 } });
  const el = document.createElement('div'); el.id = 'ctxbox'; el.className = 'rs-ctx'; $('.ga-mapwrap').appendChild(el); ctxPanel();
}
function ctxMatch(b) { let best = null, bv = 0; const ar = x => (x[2] - x[0]) * (x[3] - x[1]);
  for (const [k, c] of Object.entries(CTXBOX)) { const ix = Math.max(0, Math.min(b[2], c[2]) - Math.max(b[0], c[0])) * Math.max(0, Math.min(b[3], c[3]) - Math.max(b[1], c[1])); const v = Math.min(ix / ar(b), ix / ar(c)); if (v > bv) { bv = v; best = k; } }
  return bv >= 0.25 ? best : null; }
async function loadContext() {
  if (!map.getSource('ctx')) return; const k = ctxMatch(S.bbox); CTX.key = k;
  if (!k) { map.getSource('ctx').setData(FC([])); map.getSource('ctxp').setData(FC([])); return ctxPanel(); }
  if (!CTX.osm[k]) CTX.osm[k] = fetch(`context/${k}.geojson?v=2`).then(r => r.json()).catch(() => FC([]));
  const osm = await CTX.osm[k]; if (CTX.key !== k) return;
  const wide = (CTXBOX[k][2] - CTXBOX[k][0]) > 0.15; map.getSource('ctx').setData(CTX.on.o ? FC(osm.features.filter(f => (f.geometry.type !== 'Point' || f.properties.lab) && !(wide && f.properties.k === 'road2'))) : FC([]));
  let pts = osm.features.filter(f => f.geometry.type === 'Point' && !f.properties.lab && f.properties.k !== 'dam');
  if (GKEY && CTX.on.g) { if (!CTX.goo[k]) CTX.goo[k] = googleContext(k).catch(e => { console.warn(e); return null; }); const g = await CTX.goo[k]; if (CTX.key !== k) return; if (g && g.length) pts = g; }
  map.getSource('ctxp').setData(CTX.on.g || CTX.on.o ? FC(CTX.on.g ? pts : pts.filter(f => f.properties.k !== 'gplace')) : FC([])); ctxPanel();
}
async function googleContext(k) { // a few named places, asked live with the user's own key; kept in memory for this tab only
  const [w, s, e, n] = CTXBOX[k], out = [], seen = new Set();
  for (const q of CTXQ[k] || []) {
    const r = await fetch('https://places.googleapis.com/v1/places:searchText', { method: 'POST', headers: { 'content-type': 'application/json', 'X-Goog-Api-Key': GKEY, 'X-Goog-FieldMask': 'places.id,places.displayName,places.location' }, body: JSON.stringify({ textQuery: q, pageSize: 1, locationRestriction: { rectangle: { low: { latitude: s, longitude: w }, high: { latitude: n, longitude: e } } } }) });
    if (!r.ok) throw new Error('Google Places ' + r.status); const p = ((await r.json()).places || [])[0];
    if (p && !seen.has(p.id) && !/\bJK\b|J\.K\./i.test(p.displayName?.text || '')) { seen.add(p.id); out.push({ type: 'Feature', properties: { k: 'gplace', n: p.displayName.text.slice(0, 40) }, geometry: { type: 'Point', coordinates: [p.location.longitude, p.location.latitude] } }); }
  }
  return out;
}
function ctxPanel() {
  const el = $('#ctxbox'); if (!el) return; const k = CTX.key, gp = k && GKEY && CTX.on.g && CTX.goo[k];
  el.innerHTML = `<b>Context</b><label><input type="checkbox" id="ctx-o" ${CTX.on.o ? 'checked' : ''}> Roads, rail, water, areas</label><label><input type="checkbox" id="ctx-g" ${CTX.on.g ? 'checked' : ''}> Named places${GKEY ? ' (Google)' : ''}</label>${!GKEY && k ? '<a href="#" id="ctx-key">Add Google key for named places</a>' : ''}${!k ? '<div class="ga-small">No ready context for this box: draw near a listed place.</div>' : ''}<div class="ga-small rs-ctxsrc">${k ? '© OpenStreetMap contributors' : ''}${gp ? ' · Places: Google Maps' : ''}</div>`;
  $('#ctx-o').onchange = e => { CTX.on.o = e.target.checked; loadContext(); }; $('#ctx-g').onchange = e => { CTX.on.g = e.target.checked; loadContext(); };
  const a = $('#ctx-key'); if (a) a.onclick = async ev => { ev.preventDefault(); if (await needKey()) { keyStatus(); loadContext(); } };
}

// ---------- area of interest ----------
function setAOI(b, fit = false) {
  S.bbox = b.map(v => +(+v).toFixed(4)); const [w, s, e, n] = S.bbox;
  map.getSource('aoi').setData(FC([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } }]));
  if (fit) { map.fitBounds([[w, s], [e, n]], { padding: 40, duration: 0 }); if (map.getZoom() < 9) map.setZoom(9); }
  const km = bboxKm(S.bbox); $('#aoi-info').innerHTML = `Box ${km[0].toFixed(1)} × ${km[1].toFixed(1)} km · ${w.toFixed(3)}, ${s.toFixed(3)} to ${e.toFixed(3)}, ${n.toFixed(3)}`;
  S.view = null; loadContext();
}
function bboxKm([w, s, e, n]) { const lat = (s + n) / 2 * Math.PI / 180; return [(e - w) * 111.32 * Math.cos(lat), (n - s) * 110.57]; }
const poly = ([w, s, e, n]) => ({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
let drawing = null;
function startDraw() {
  $('#draw').textContent = 'Click two opposite corners…'; drawing = []; map.getCanvas().style.cursor = 'crosshair';
}
function drawClick(ll) {
  drawing.push([ll.lng, ll.lat]);
  if (drawing.length === 2) { const [a, b] = drawing; drawing = null; map.getCanvas().style.cursor = ''; $('#draw').textContent = '✎ Draw a box on the map'; setAOI([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]); show('area'); }
}

// ---------- Planetary Computer mosaics ----------
const REG = new Map();
async function mosaic(col, d0, d1, { cloud = null, bbox = S.bbox, orbit = null, sortCloud = false, extra = [] } = {}) {
  const key = JSON.stringify([col, d0, d1, cloud, bbox, orbit, sortCloud, extra]); if (REG.has(key)) return REG.get(key);
  const args = [{ op: '=', args: [{ property: 'collection' }, col] }, { op: 't_intersects', args: [{ property: 'datetime' }, { interval: [`${d0}T00:00:00Z`, `${d1}T23:59:59Z`] }] }, { op: 's_intersects', args: [{ property: 'geometry' }, poly(bbox)] }];
  if (cloud != null) args.push({ op: '<=', args: [{ property: 'eo:cloud_cover' }, cloud] });
  if (orbit) args.push({ op: '=', args: [{ property: 'sat:orbit_state' }, orbit] });
  args.push(...extra);
  const body = { 'filter-lang': 'cql2-json', filter: { op: 'and', args }, sortby: [sortCloud ? { field: 'eo:cloud_cover', direction: 'asc' } : { field: 'datetime', direction: 'desc' }] };
  const p = fetch(PC + '/mosaic/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => { if (!r.ok) throw new Error('Planetary Computer did not accept the search (' + r.status + ')'); return r.json(); }).then(j => j.id);
  REG.set(key, p); p.catch(() => REG.delete(key)); return p;
}
const qs = o => Object.entries(o).flatMap(([k, v]) => v == null ? [] : Array.isArray(v) ? v.map(x => `${k}=${encodeURIComponent(x)}`) : [`${k}=${encodeURIComponent(v)}`]).join('&');
const mosaicURL = (id, params, fmt = 'webp') => `${PC}/mosaic/${id}/tiles/WebMercatorQuad/{z}/{x}/{y}@1x.${fmt}?${qs(params)}`;
const itemURL = (col, item, params) => `${PC}/item/tiles/WebMercatorQuad/{z}/{x}/{y}@1x.webp?${qs({ collection: col, item, ...(typeof params === 'function' ? params(0) : params) })}`;
// render recipes for Sentinel-2 (params without collection / pixel_selection)
const s2 = {
  tc: () => off => ({ assets: ['B04', 'B03', 'B02'], rescale: Array(3).fill(`${off},${off + 2300}`), color_formula: 'Gamma RGB 1.25', nodata: 0 }),
  rgb: (bs, resc) => off => ({ assets: bs, rescale: bs.map((b, i) => (resc ? resc[i] : CFG.rescale[b] || '0,3500').split(',').map(v => +v + off).join(',')), nodata: 0 }),
  band: (b, lo, hi) => off => ({ assets: [b], rescale: `${lo + off},${hi + off}`, nodata: 0 }),
  idx: (k, lo, hi, pal) => off => ({ expression: ndExpr(INDEX[k].a, INDEX[k].b, off), asset_as_band: true, rescale: `${lo},${hi}`, colormap_name: pal, nodata: 0 }),
  idxRaw: k => off => ({ expression: ndExpr(INDEX[k].a, INDEX[k].b, off), asset_as_band: true, rescale: '-1,1', nodata: 0 })};
async function s2URL(params, { d0 = S.d0, d1 = S.d1, cloud = S.cloud, agg = S.agg, bbox = S.bbox } = {}) {
  const id = await mosaic('sentinel-2-l2a', d0, d1, { cloud, bbox, sortCloud: true }); // clearest scenes first; 'first' paints the least cloudy scene and fills gaps from the next (fast); a median or mean uses at most 6 scenes per tile (several seconds per tile)
  const p = typeof params === 'function' ? params(offFor(d0, d1)) : params;
  const u = mosaicURL(id, { collection: 'sentinel-2-l2a', ...p, pixel_selection: agg, ...(agg === 'first' ? {} : { skipcovered: 'false', exitwhenfull: 'false', items_limit: 6 }) });
  URLKEY.set(u, JSON.stringify([bbox, d0, d1, cloud])); return u;
}
const aggTxt = (n, a = S.agg) => a === 'first' ? `least-cloudy view from ${n} scene${n === 1 ? '' : 's'}` : `${a} of ${n} scene${n === 1 ? '' : 's'} (up to 6 per spot)`;
async function stacSearch(col, { bbox = S.bbox, d0 = S.d0, d1 = S.d1, cloud = null, max = 500, intersects = null } = {}) {
  const out = []; let body = { collections: [col], datetime: `${d0}T00:00:00Z/${d1}T23:59:59Z`, limit: 250, ...(intersects ? { intersects } : { bbox }), ...(cloud != null ? { query: { 'eo:cloud_cover': { lte: cloud } } } : {}) };
  let url = STAC + '/search';
  for (let page = 0; page < 6 && out.length < max; page++) {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error('STAC search failed (' + r.status + ')');
    const j = await r.json(); out.push(...j.features); const nx = (j.links || []).find(l => l.rel === 'next'); if (!nx) break; url = nx.href; body = nx.body || body; }
  return out;
}

// ---------- reading pixels (PNG tiles decoded to numbers) ----------
const lon2x = (lon, z) => (lon + 180) / 360 * 2 ** z, lat2y = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
const x2lon = (x, z) => x / 2 ** z * 360 - 180, y2lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
function planGrid(bbox, maxTiles = 64, zmax = 14) {
  for (let z = zmax; z >= 8; z--) { const x0 = Math.floor(lon2x(bbox[0], z)), x1 = Math.floor(lon2x(bbox[2], z)), y0 = Math.floor(lat2y(bbox[3], z)), y1 = Math.floor(lat2y(bbox[1], z)); const nx = x1 - x0 + 1, ny = y1 - y0 + 1; if (nx * ny <= maxTiles || z === 8) return { z, x0, y0, nx, ny, W: nx * TS, H: ny * TS, bbox }; }
}
function tooBig(g) { if (g.z === 8 && g.nx * g.ny > 25) throw new Error('your box is too large for pixel analysis. Keep it under about 100 km a side (draw a smaller box in tab 0)'); return g; }
function gridBounds(g) { return [x2lon(g.x0, g.z), y2lat(g.y0 + g.ny, g.z), x2lon(g.x0 + g.nx, g.z), y2lat(g.y0, g.z)]; }
const pxArea = g => { const lat = (g.bbox[1] + g.bbox[3]) / 2 * Math.PI / 180; const m = 40075016.686 * Math.cos(lat) / 2 ** (g.z + ZO); return m * m; }; // m² per pixel
const pxSize = g => Math.sqrt(pxArea(g));
function inBox(g) { // mask of pixels inside the AOI box
  const m = new Uint8Array(g.W * g.H), z = g.z + ZO; const c0 = Math.max(0, Math.floor(lon2x(g.bbox[0], z) - g.x0 * TS)), c1 = Math.min(g.W, Math.ceil(lon2x(g.bbox[2], z) - g.x0 * TS)), r0 = Math.max(0, Math.floor(lat2y(g.bbox[3], z) - g.y0 * TS)), r1 = Math.min(g.H, Math.ceil(lat2y(g.bbox[1], z) - g.y0 * TS));
  for (let r = r0; r < r1; r++) m.fill(1, r * g.W + c0, r * g.W + c1); return m;
}
const pixLL = (g, i) => { const c = i % g.W, r = (i / g.W) | 0, z = g.z + ZO; return [x2lon(g.x0 * TS + c + 0.5, z), y2lat(g.y0 * TS + r + 0.5, z)]; };
const llPix = (g, lon, lat) => { const z = g.z + ZO, c = Math.floor(lon2x(lon, z) - g.x0 * TS), r = Math.floor(lat2y(lat, z) - g.y0 * TS); return c < 0 || r < 0 || c >= g.W || r >= g.H ? -1 : r * g.W + c; };
async function pool(items, n, fn) { let i = 0; const run = async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }; await Promise.all(Array.from({ length: n }, run)); }
const TS = 512, ZO = 9; // analysis tiles are requested @2x: 512 px per Web Mercator tile
const cv = document.createElement('canvas'); cv.width = cv.height = TS; const cx = cv.getContext('2d', { willReadFrequently: true });
// tpl: tile URL template; ranges: [[lo,hi], ...] one per output channel (1 = grey, 3 = rgb). Returns {g, ch:[Float32Array], ok:Uint8Array}
async function readGrid(tpl, ranges, g, prog) {
  const nb = ranges.length, ch = ranges.map(() => new Float32Array(g.W * g.H).fill(NaN)), ok = new Uint8Array(g.W * g.H); const tiles = [];
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) tiles.push([i, j]);
  let done = 0, fails = 0;
  await pool(tiles, 6, async ([i, j]) => {
    const url = tpl.replace('{z}', g.z).replace('{x}', g.x0 + i).replace('{y}', g.y0 + j).replace('@1x.webp', '@2x.png').replace('@1x.png', '@2x.png');
    let bmp = null; for (let t = 0; t < 2 && !bmp; t++) { try { const r = await fetchT(url, 20000); if (r.status === 404 || r.status === 204) break; if (!r.ok) throw 0; bmp = await createImageBitmap(await r.blob()); } catch (e) { await new Promise(r => setTimeout(r, 400)); } }
    if (!bmp) { fails++; done++; return; }
    cx.clearRect(0, 0, TS, TS); cx.drawImage(bmp, 0, 0, TS, TS); const d = cx.getImageData(0, 0, TS, TS).data;
    for (let r = 0; r < TS; r++) for (let c = 0; c < TS; c++) { const p = (r * TS + c) * 4, a = d[p + 3]; if (!a) continue; const k = (j * TS + r) * g.W + i * TS + c; ok[k] = 1;
      for (let b = 0; b < nb; b++) { const v = nb === 1 ? d[p] : d[p + b]; ch[b][k] = ranges[b][0] + v / 255 * (ranges[b][1] - ranges[b][0]); } }
    done++; prog && prog(done, tiles.length);
  });
  const box = inBox(g); for (let k = 0; k < ok.length; k++) ok[k] &= box[k];
  return { g, ch, ok, fails };
}
function paintGrid(R, colorOf) { // colorOf(k) -> [r,g,b,a] or null
  const { g } = R, c = document.createElement('canvas'); c.width = g.W; c.height = g.H; const x = c.getContext('2d'), im = x.createImageData(g.W, g.H), d = im.data;
  for (let k = 0; k < g.W * g.H; k++) { if (!R.ok[k]) continue; const col = colorOf(k); if (!col) continue; d[k * 4] = col[0]; d[k * 4 + 1] = col[1]; d[k * 4 + 2] = col[2]; d[k * 4 + 3] = col[3] ?? 255; }
  x.putImageData(im, 0, 0); return c;
}
const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
function rampC(stops, t) { t = Math.max(0, Math.min(1, isFinite(t) ? t : 0)); const k = (stops.length - 1) * t, i = Math.min(stops.length - 2, Math.floor(k)), a = hex(stops[i]), b = hex(stops[i + 1]), f = k - i; return a.map((v, j) => Math.round(v + (b[j] - v) * f)); }
const PALS = { rdylgn: ['#a50026', '#f46d43', '#fee08b', '#d9ef8b', '#66bd63', '#006837'], greens: ['#f7fcf5', '#c7e9c0', '#74c476', '#238b45', '#00441b'], viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'], spectral: ['#9e0142', '#f46d43', '#fee08b', '#e6f598', '#66c2a5', '#5e4fa2'], gray: ['#000000', '#ffffff'], rdylbu: ['#a50026', '#f46d43', '#fee090', '#e0f3f8', '#74add1', '#313695'], magma: ['#000004', '#51127c', '#b73779', '#fc8961', '#fcfdbf'], rdbu: ['#b2182b', '#ef8a62', '#fddbc7', '#f7f7f7', '#d1e5f0', '#67a9cf', '#2166ac'] };
const rampCSS = p => `linear-gradient(90deg,${PALS[p].join(',')})`;
function quant(arr, q) { const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))]; }
function validVals(R, b = 0) { const v = []; for (let k = 0; k < R.ok.length; k++) if (R.ok[k] && isFinite(R.ch[b][k])) v.push(R.ch[b][k]); return v; }

// ---------- tab switching ----------
const TABFN = {};
function show(t) {
  S.tab = t; $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); $$('.ga-pane').forEach(p => p.hidden = p.id !== 'p-' + t);
  if (!window.__ready) return; if (t === 'exp') return;
  legend(null); if (!['nl', 'sens'].includes(t)) setTiles('over', null); if (t !== 'res' && map.getSource('pgrid')) pixelGrid(null); if (!['yards', 'pm'].includes(t) && map.getSource('case')) map.getSource('case').setData(FC([]));
  const vb = map.getBounds(), offBox = vb.getEast() < S.bbox[0] || vb.getWest() > S.bbox[2] || vb.getNorth() < S.bbox[1] || vb.getSouth() > S.bbox[3];
  if (!['scenes', 'nl', 'insar', 'vhr', 'yards', 'pm', 'res', 'sens', 'exp'].includes(t) && (map.getZoom() < 8.6 || offBox)) { const [w, s, e, n] = S.bbox; map.fitBounds([[w, s], [e, n]], { padding: 40, duration: 0 }); if (map.getZoom() < 9) map.setZoom(9); } $('#swatch').hidden = true; stopPlay();
  if (t !== 'tl') hideFrames(); if (t !== 'scenes') map.getSource('foot').setData(FC([])); if (t !== 'ts' && t !== 'cls') map.getSource('pts').setData(FC([]));
  if (t === 'ts') drawTsPts(); if (t === 'cls') drawClsPts();
  if (!['cls', 'eu'].includes(t)) aerial(false);
  if (!['chg', 'cls', 'eu', 'exp'].includes(t)) setImage('img', null);
  (TABFN[t] || (() => {}))(); zoomHelp();
}
async function guard(fn, out) { try { await fn(); } catch (e) { console.error(e); busy(false); if (out) $(out).innerHTML = `<b>Could not load:</b> ${e.message || e}. Check your internet connection, then try again (the satellite server can be slow for large boxes or long periods).`; } }
function onMapClick(e) {
  if (drawing) return drawClick(e.lngLat);
  const ll = [e.lngLat.lng, e.lngLat.lat];
  if (S.tab === 'bands') return guard(() => spectrum(ll), '#bd-out');
  if (S.tab === 'idx' || S.tab === 'eu') return guard(() => pointIndex(ll), S.tab === 'idx' ? '#ix-out' : '#eu-out');
  if (S.tab === 'ts') return addTsPoint(ll);
  if (S.tab === 'emb') return embClick(ll);
  if (S.tab === 'insar') return isClick(ll);
  if (S.tab === 'cls') return addTrain(ll);
  if (S.tab === 'scenes') { const f = map.queryRenderedFeatures(e.point, { layers: ['foot-fill'] }); if (f.length) return showScene(f[f.length - 1].properties.id); }
}

// ---------- 0 area ----------
function seasonChips() {
  const y = LASTFULL, Q = [[`Dry season ${y} (Feb–Apr)`, `${y}-02-01`, `${y}-04-30`], [`Post-monsoon ${y - 1} (Oct–Nov)`, `${y - 1}-10-01`, `${y - 1}-11-30`], [`Whole year ${y - 1}`, `${y - 1}-01-01`, `${y - 1}-12-31`], ['Last 3 months', iso(new Date(Date.now() - 92 * 864e5)), iso(TODAY)]];
  $('#quick').innerHTML = Q.map(([n, a, b]) => `<button class="ga-chip" data-a="${a}" data-b="${b}">${n}</button>`).join('');
  $$('#quick button').forEach(b => b.onclick = () => { $('#d0').value = b.dataset.a; $('#d1').value = b.dataset.b; readForm(); });
}
function readForm() { S.d0 = $('#d0').value; S.d1 = $('#d1').value; S.cloud = +$('#cloud').value; }
TABFN.area = () => guard(async () => { readForm(); busy(true, 'Combining scenes…'); const url = await s2URL(s2.tc()); setTiles('main', url); busy(false);
  const n = await countScenes(); $('#area-out').innerHTML = `<b>True colour</b>, ${S.agg === 'first' ? 'least cloudy scene on top, gaps filled from the next' : S.agg + ' of the clearest scenes (slower)'}; <b>${n}</b> Sentinel-2 scene${n === 1 ? '' : 's'} from ${S.d0} to ${S.d1} with at most ${S.cloud}% cloud. Zoom in to see 10 m pixels.`; legend(`<b>Sentinel-2 true colour</b>${aggTxt(n)} · ${S.d0} to ${S.d1}`); }, '#area-out');
async function countScenes(cloud = S.cloud, col = 'sentinel-2-l2a') { const it = await stacSearch(col, { cloud, max: 500 }); return it.length; }

// ---------- 1 scenes & coverage ----------
let SC = { items: [], sat: 'sentinel-2-l2a', ext: 'aoi' };
TABFN.scenes = () => { if (SC.items.length) drawFoot(); };
async function findScenes() {
  readForm(); busy(true, 'Searching the catalogue…'); $('#sc-prog').textContent = '';
  let bb = S.bbox; if (SC.ext === 'wide') { const cx_ = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2, dx = 2.3 / Math.cos(cy * Math.PI / 180); bb = [cx_ - dx, cy - 2.25, cx_ + dx, cy + 2.25]; }
  const d1 = SC.ext === 'wide' ? iso(new Date(Math.min(Date.parse(S.d1), Date.parse(S.d0) + 16 * 864e5))) : S.d1;
  const it = await stacSearch(SC.sat, { bbox: bb, d0: S.d0, d1, max: 600 }); busy(false);
  it.sort((a, b) => Date.parse(a.properties.datetime) - Date.parse(b.properties.datetime)); SC.items = it; SC.t0 = it.length ? Date.parse(it[0].properties.datetime.slice(0, 10)) : 0;
  const days = it.length ? Math.round((Date.parse(it[it.length - 1].properties.datetime.slice(0, 10)) - SC.t0) / 864e5) + 1 : 1;
  $('#sc-day').max = days; $('#sc-day').value = days; drawFoot();
  if (SC.ext === 'wide') map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: 30, duration: 600 });
}
function drawFoot() {
  const days = +$('#sc-day').value, it = SC.items, S1 = SC.sat === 'sentinel-1-rtc', D = +$('#sc-day').max || 1;
  const feats = it.filter(f => (Date.parse(f.properties.datetime.slice(0, 10)) - SC.t0) / 864e5 < days).map(f => { const p = f.properties, d = Math.round((Date.parse(p.datetime.slice(0, 10)) - SC.t0) / 864e5); const col = S1 ? (p['sat:orbit_state'] === 'ascending' ? '#c00000' : '#1f78b4') : `rgb(${rampC(PALS.viridis, d / Math.max(1, D - 1)).join(',')})`; return { type: 'Feature', properties: { id: f.id, col }, geometry: f.geometry }; });
  map.getSource('foot').setData(FC(feats)); $('#sc-dayv').textContent = `${days} day${days > 1 ? 's' : ''}`;
  const cc = it.map(f => f.properties['eo:cloud_cover']).filter(v => v != null);
  legend(S1 ? `<b>Sentinel-1 scenes</b>${sw('#c00000', 'Ascending pass (south to north, evening)')}${sw('#1f78b4', 'Descending pass (north to south, morning)')}` : `<b>Scene date</b><div class="ramp" style="background:${rampCSS('viridis')}"></div><div class="rl"><span>first day</span><span>day ${D}</span></div>`);
  const rows = it.filter(f => (Date.parse(f.properties.datetime.slice(0, 10)) - SC.t0) / 864e5 < days).slice(-12).reverse();
  $('#sc-out').innerHTML = `<b>${it.length}</b> scenes found${cc.length ? `; cloud cover from ${Math.min(...cc).toFixed(0)}% to ${Math.max(...cc).toFixed(0)}%` : ''}. Showing <b>${feats.length}</b> after ${days} day${days > 1 ? 's' : ''}. Click an outline to see that one scene.<table><tr><th>Date</th><th>${S1 ? 'Pass' : 'Cloud'}</th><th>Satellite</th></tr>${rows.map(f => `<tr><td>${f.properties.datetime.slice(0, 10)}</td><td>${S1 ? f.properties['sat:orbit_state'] : fmt(f.properties['eo:cloud_cover'], 0) + '%'}</td><td>${f.properties.platform || ''}</td></tr>`).join('')}</table>`;
}
function showScene(id) {
  const col = SC.sat; let p;
  const it = SC.items.find(x => x.id === id); if (col === 'sentinel-2-l2a') p = s2.tc()(it && it.properties['s2:processing_baseline'] >= '04.00' ? 1000 : 0); else if (col === 'sentinel-1-rtc') p = CFG.s1.vvItem; else p = CFG.landsat.tc;
  setTiles('main', itemURL(col, id, p), { attr: 'Copernicus Sentinel / USGS Landsat · Microsoft Planetary Computer' });
  const f = SC.items.find(x => x.id === id); map.getSource('foot').setData(FC(f ? [{ type: 'Feature', properties: { id, col: '#ffd400' }, geometry: f.geometry }] : []));
  $('#sc-prog').innerHTML = `Showing one scene: <b>${f ? f.properties.datetime.slice(0, 10) : ''}</b>${f && f.properties['eo:cloud_cover'] != null ? ', ' + fmt(f.properties['eo:cloud_cover'], 0) + '% cloud' : ''}. Press Find scenes to see all outlines again.`;
}

// ---------- 2 clouds ----------
let CL = { v: 'comp' };
TABFN.clouds = () => guard(async () => {
  const cl = +$('#cl-cloud').value; busy(true, 'Searching scenes…');
  const pre = CL.v === 'comp' ? s2URL(s2.tc(), { cloud: cl }).then(u => (setTiles('main', u), u)) : null; // composite: draw first, count in parallel
  const all = await stacSearch('sentinel-2-l2a', { max: 500 }); busy(false);
  const pass = all.filter(f => f.properties['eo:cloud_cover'] <= cl), srt = [...all].sort((a, b) => a.properties['eo:cloud_cover'] - b.properties['eo:cloud_cover']);
  if (!all.length) { $('#cl-out').textContent = 'No scenes in these dates. Widen the dates in tab 0.'; return; }
  let html = `<b>${all.length}</b> scenes cover your box between ${S.d0} and ${S.d1}; <b>${pass.length}</b> have at most ${cl}% cloud.`;
  if (CL.v === 'comp') { if (!pass.length) { $('#cl-out').innerHTML = html + ' Raise the limit.'; return; } await pre; html += S.agg === 'first' ? `<br>Showing a composite of those ${pass.length} scenes: the least cloudy scene goes on top and any gap is filled from the next clearest, so passing clouds drop out. For a per-pixel median choose Median in tab 0 (slower).` : `<br>Showing the <b>${S.agg}</b> of those scenes (up to 6 clearest per spot): each pixel takes the ${S.agg === 'median' ? 'middle' : 'average'} value of its clear looks, so passing clouds drop out.`; legend(`<b>Composite</b>${aggTxt(pass.length)} ≤ ${cl}% cloud`); }
  else { const cloudy = srt.filter(f => f.properties['eo:cloud_cover'] <= 85), f = CL.v === 'worst' ? (cloudy.length ? cloudy[cloudy.length - 1] : srt[srt.length - 1]) : srt[0]; setTiles('main', itemURL('sentinel-2-l2a', f.id, s2.tc())); html += `<br>Showing one scene: <b>${f.properties.datetime.slice(0, 10)}</b>, ${fmt(f.properties['eo:cloud_cover'], 0)}% cloud over the whole scene (${f.properties['s2:mgrs_tile'] || ''}).`; legend(`<b>Single scene</b>${f.properties.datetime.slice(0, 10)} · ${fmt(f.properties['eo:cloud_cover'], 0)}% cloud`); }
  $('#cl-out').innerHTML = html + '<p class="ga-small">Fewer scenes pass a strict limit; a cloudy region needs a longer period to collect enough clear pixels.</p>';
}, '#cl-out');

// ---------- 3 bands ----------
let BD = { b: 'B04', spectra: [] };
TABFN.bands = () => guard(async () => {
  const b = BANDS.find(x => x[0] === BD.b); setTiles('main', await s2URL(s2.band(BD.b, +$('#bd-lo').value, +$('#bd-hi').value)));
  $('#bd-info').innerHTML = `<h3>${b[0]} · ${b[1]}</h3>Wavelength <b>${b[2]} nm</b> · pixel <b>${b[3]} m</b> · ${BUSE[b[0]]}.`;
  legend(`<b>${b[0]} ${b[1]} (${b[2]} nm)</b><div class="ramp" style="background:linear-gradient(90deg,#000,#fff)"></div><div class="rl"><span>dark: absorbs</span><span>bright: reflects</span></div>`);
  drawSpectra();
}, '#bd-info');
async function itemPoint(col, item, ll, assets) {
  const r = await fetch(`${PC}/item/point/${ll[0]},${ll[1]}?${qs({ collection: col, item, assets })}`); if (!r.ok) return null; const j = await r.json();
  const o = {}; (j.band_names || []).forEach((n, i) => o[n.replace(/_b1$/, '')] = j.values[i]); return o;
}
const BADSCL = [0, 1, 3, 8, 9, 10, 11]; // no data, saturated, cloud shadow, cloud (medium, high), cirrus, snow
// reflectance (×10,000, offset removed) at a point: median over the clear scenes in the dates
async function pointValues(ll, assets, { d0 = S.d0, d1 = S.d1, cloud = S.cloud } = {}) {
  const it = (await stacSearch('sentinel-2-l2a', { intersects: { type: 'Point', coordinates: ll }, d0, d1, cloud, max: 60 })).slice(0, 16);
  const rows = []; await pool(it, 8, async f => { const v = await itemPoint('sentinel-2-l2a', f.id, ll, [...assets, 'SCL']).catch(() => null); if (!v || BADSCL.includes(v.SCL)) return; const off = f.properties['s2:processing_baseline'] >= '04.00' ? 1000 : 0; const o = {}; assets.forEach(a => o[a] = v[a] - off); rows.push(o); });
  if (!rows.length) return null; const out = { n: rows.length }; assets.forEach(a => { const s = rows.map(r => r[a]).filter(isFinite).sort((x, y) => x - y); out[a] = s.length ? s[s.length >> 1] : null; }); return out;
}
const SPC = ['#c00000', '#1f78b4', '#33a02c', '#ff7f00'];
async function spectrum(ll) {
  busy(true, 'Reading all bands at this pixel…'); const bands = BANDS.map(b => b[0]); const v = await pointValues(ll, bands); busy(false);
  if (!v) { $('#bd-out').textContent = 'No clear value here in these dates.'; return; }
  const refl = bands.map(b => v[b] == null ? null : v[b] / 10000);
  BD.spectra.push({ ll, refl }); if (BD.spectra.length > 4) BD.spectra.shift();
  map.getSource('pts').setData(FC(BD.spectra.map((s, i) => ({ type: 'Feature', properties: { col: SPC[i], n: 'Pixel ' + (i + 1) }, geometry: { type: 'Point', coordinates: s.ll } }))));
  drawSpectra();
}
function drawSpectra() {
  const c = $('#bd-c'); if (!BD.spectra.length) { c.hidden = true; $('#bd-out').textContent = 'Click up to four pixels: a field, a tree, a roof, water.'; return; } c.hidden = false;
  const g = c.getContext('2d'), W = c.width, H = c.height, P = { l: 70, r: 20, t: 20, b: 62 }; g.clearRect(0, 0, W, H);
  const X = nm => P.l + (nm - 400) / (2300 - 400) * (W - P.l - P.r), mx = Math.max(0.3, ...BD.spectra.flatMap(s => s.refl.filter(v => v != null))) * 1.05, Y = v => H - P.b - v / mx * (H - P.t - P.b);
  g.font = '15px Segoe UI, Arial'; g.fillStyle = '#4a5568'; g.textAlign = 'right';
  for (let k = 0; k <= 4; k++) { const v = mx * k / 4; g.strokeStyle = '#e5e5e5'; g.beginPath(); g.moveTo(P.l, Y(v)); g.lineTo(W - P.r, Y(v)); g.stroke(); g.fillText(v.toFixed(2), P.l - 6, Y(v) + 5); }
  [[400, 700, 'visible', '#f4f0ff'], [700, 1300, 'near-infrared', '#fff4f0'], [1300, 2300, 'short-wave infrared', '#f4f8ff']].forEach(([a, b, n, col]) => { g.fillStyle = col; g.fillRect(X(a), P.t, X(b) - X(a), H - P.t - P.b); g.fillStyle = '#4a5568'; g.textAlign = 'center'; g.fillText(n, (X(a) + X(b)) / 2, P.t + 16); });
  g.textAlign = 'center'; [['B02', 'Blue'], ['B04', 'Red'], ['B08', 'NIR'], ['B11', 'SWIR 1'], ['B12', 'SWIR 2']].forEach(([k, nm]) => { const b = BANDS.find(x => x[0] === k); g.fillStyle = '#14213d'; g.fillText(nm, X(b[2]), H - P.b + 20); g.strokeStyle = '#999'; g.beginPath(); g.moveTo(X(b[2]), H - P.b); g.lineTo(X(b[2]), H - P.b + 5); g.stroke(); });
  g.fillText('Wavelength: 400 to 2,300 nanometres', (P.l + W - P.r) / 2, H - 12);
  g.save(); g.translate(18, (P.t + H - P.b) / 2); g.rotate(-Math.PI / 2); g.fillText('Reflectance (share of light)', 0, 0); g.restore();
  BD.spectra.forEach((s, i) => { g.strokeStyle = SPC[i]; g.fillStyle = SPC[i]; g.lineWidth = 3; g.beginPath(); let on = false; BANDS.forEach((b, j) => { const v = s.refl[j]; if (v == null || ['B01', 'B09'].includes(b[0])) return; on ? g.lineTo(X(b[2]), Y(v)) : g.moveTo(X(b[2]), Y(v)); on = true; }); g.stroke(); BANDS.forEach((b, j) => { const v = s.refl[j]; if (v == null || ['B01', 'B09'].includes(b[0])) return; g.beginPath(); g.arc(X(b[2]), Y(v), 4, 0, 7); g.fill(); }); g.textAlign = 'left'; g.font = 'bold 15px Segoe UI, Arial'; g.fillText('Pixel ' + (i + 1), W - P.r - 90, P.t + 40 + i * 20); g.font = '15px Segoe UI, Arial'; });
  g.lineWidth = 1;
  const s = BD.spectra[BD.spectra.length - 1], red = s.refl[3], nir = s.refl[7];
  $('#bd-out').innerHTML = `Pixel ${BD.spectra.length}: Red ${fmt(red, 3)}, NIR ${fmt(nir, 3)} → NDVI <b>${fmt((nir - red) / (nir + red))}</b>. Plants: low red, a jump at the red edge, high NIR. Water: low everywhere. Soil and roofs: rising slowly.`;
}

// ---------- 4 composites ----------
let CP = { p: 'tc' };
TABFN.comp = () => guard(async () => {
  const bs = CP.p === 'custom' ? [$('#cp-r').value, $('#cp-g').value, $('#cp-b').value] : COMP[CP.p];
  if (CP.p !== 'custom') { $('#cp-r').value = bs[0]; $('#cp-g').value = bs[1]; $('#cp-b').value = bs[2]; }
  setTiles('main', await s2URL(CP.p === 'tc' ? s2.tc() : s2.rgb(bs)));
  const nm = b => BANDS.find(x => x[0] === b)[1];
  legend(`<b>${CP.p === 'custom' ? 'Custom composite' : COMPN[CP.p]}</b>${sw('#e41a1c', 'Red channel: ' + bs[0] + ' ' + nm(bs[0]))}${sw('#4daf4a', 'Green channel: ' + bs[1] + ' ' + nm(bs[1]))}${sw('#377eb8', 'Blue channel: ' + bs[2] + ' ' + nm(bs[2]))}`);
  $('#cp-out').innerHTML = { tc: 'What your eye would see: plants green, soil brown, water dark, roofs grey or white.', fc: '<b>Healthy plants are bright red</b> (they reflect near-infrared strongly); water is black; towns are blue-grey; bare soil is pink-brown. Dense, healthy plantations look deep, even red.', sw: 'Short-wave infrared responds to moisture in soil and leaves: built-up and bare ground in magenta-brown, plants green, water black, fresh burn scars dark red.', ag: 'Crops and trees in bright green, bare fields in magenta-brown: a quick view of farmland.', custom: 'Your own choice: any band can go into any screen colour.' }[CP.p];
}, '#cp-out');

// ---------- 5 indices ----------
let IX = { i: 'ndvi', R: null };
TABFN.idx = () => guard(async () => { const I = INDEX[IX.i]; setTiles('main', await s2URL(s2.idx(IX.i, +$('#ix-lo').value, +$('#ix-hi').value, $('#ix-pal').value))); idxLegend(); if (IX.R && IX.R.k === IX.i) histogram(); else { $('#ix-out').innerHTML = `<b>${I.n}</b>: ${I.f} = (${I.a} − ${I.b}) / (${I.a} + ${I.b}). High values: ${I.what}. Click the map for a value, or press Measure my area.`; $('#ix-c').hidden = true; } }, '#ix-out');
function idxLegend() { const I = INDEX[IX.i]; legend(`<b>${I.n} · ${S.d0} to ${S.d1}</b><div class="ramp" style="background:${rampCSS($('#ix-pal').value)}"></div><div class="rl"><span>${$('#ix-lo').value}</span><span>${((+$('#ix-lo').value + +$('#ix-hi').value) / 2).toFixed(2)}</span><span>${$('#ix-hi').value}</span></div>`); }
async function readIndex(k, opts = {}, maxTiles = 16, prog) {
  const g = tooBig(planGrid(opts.bbox || S.bbox, maxTiles, 13)); const url = await s2URL(s2.idxRaw(k), opts);
  return readGrid(url, [[-1, 1]], g, prog);
}
async function measureIdx() {
  busy(true, 'Reading every pixel in your box…'); const R = await readIndex(IX.i, {}, 16, (d, n) => $('#ix-prog').textContent = `${d} of ${n} tiles`); busy(false); $('#ix-prog').textContent = '';
  R.k = IX.i; IX.R = R; S.last = { R, name: INDEX[IX.i].n + '_' + S.d0 + '_' + S.d1, band: 0 }; histogram();
}
function histogram() {
  const R = IX.R, v = validVals(R); if (!v.length) { $('#ix-out').textContent = 'No clear pixels: widen the dates or raise the cloud limit.'; return; }
  const ha = pxArea(R.g) / 1e4, I = INDEX[IX.i], lo = -1, hi = 1, nb = 80, h = new Array(nb).fill(0); v.forEach(x => h[Math.min(nb - 1, Math.max(0, Math.floor((x - lo) / (hi - lo) * nb)))]++);
  const c = $('#ix-c'); c.hidden = false; const g = c.getContext('2d'), W = c.width, H = c.height, P = { l: 60, r: 16, t: 16, b: 50 }, mx = Math.max(...h);
  g.clearRect(0, 0, W, H); const pal = $('#ix-pal').value, a = +$('#ix-lo').value, b = +$('#ix-hi').value;
  h.forEach((n, i) => { const x0 = P.l + i / nb * (W - P.l - P.r), w = (W - P.l - P.r) / nb, val = lo + (i + 0.5) / nb * (hi - lo); g.fillStyle = `rgb(${rampC(PALS[pal], (val - a) / (b - a)).join(',')})`; const hh = n / mx * (H - P.t - P.b); g.fillRect(x0, H - P.b - hh, w - 1, hh); });
  g.fillStyle = '#14213d'; g.font = '15px Segoe UI, Arial'; g.textAlign = 'center'; for (let t = -1; t <= 1.001; t += 0.5) g.fillText(t.toFixed(1), P.l + (t - lo) / (hi - lo) * (W - P.l - P.r), H - P.b + 20);
  g.fillText(`${I.n} value`, (P.l + W - P.r) / 2, H - 8); g.save(); g.translate(16, (P.t + H - P.b) / 2); g.rotate(-Math.PI / 2); g.fillText('Number of pixels', 0, 0); g.restore();
  const mean = v.reduce((s, x) => s + x, 0) / v.length;
  let tab = '';
  if (IX.i === 'ndvi') { const C = [['Water (below 0)', -1, 0], ['Bare soil, built-up (0 to 0.1)', 0, 0.1], ['Sparse or stressed plants (0.1 to 0.3)', 0.1, 0.3], ['Moderate vegetation (0.3 to 0.6)', 0.3, 0.6], ['Dense green vegetation (above 0.6)', 0.6, 1.01]]; tab = `<table><tr><th>NDVI class</th><th class="n">Share</th><th class="n">Area</th></tr>${C.map(([n, x, y]) => { const k = v.filter(t => t >= x && t < y).length; return `<tr><td>${n}</td><td class="n">${(k / v.length * 100).toFixed(1)}%</td><td class="n">${fmtHa(k * ha)}</td></tr>`; }).join('')}</table>`; }
  $('#ix-out').innerHTML = `<b>${I.n}</b> over ${v.length.toLocaleString('en-IN')} pixels of ${pxSize(R.g).toFixed(0)} m (${fmtHa(v.length * ha)}): mean <b>${fmt(mean)}</b>, 5th–95th percentile ${fmt(quant(v, 0.05))} to ${fmt(quant(v, 0.95))}.${tab}`;
}
async function pointIndex(ll) {
  const k = S.tab === 'eu' ? 'ndvi' : IX.i, I = INDEX[k]; const v = await pointValues(ll, [I.a, I.b]); if (!v) return;
  const a = v[I.a], b = v[I.b], val = (a - b) / (a + b);
  new maplibregl.Popup({ maxWidth: '260px' }).setLngLat(ll).setHTML(`<b>${I.n} = ${fmt(val)}</b><br>${I.a} ${Math.round(a)} · ${I.b} ${Math.round(b)} (median of ${v.n} clear looks)<br><span class="ga-small">${ll[1].toFixed(4)}, ${ll[0].toFixed(4)}</span>`).addTo(map);
}

// ---------- 6 time-lapse ----------
let TL = { m: 'year', v: 'tc', frames: [], i: 0, timer: null };
const yearsSel = (a, b, y0, y1) => { const o = []; for (let y = CFG.firstYear; y <= YNOW; y++) o.push(`<option>${y}</option>`); $(a).innerHTML = o.join(''); $(b).innerHTML = o.join(''); $(a).value = y0; $(b).value = y1; };
TABFN.tl = () => { $('#tl-seas').textContent = TL.m === 'year' ? `each year, ${S.d0.slice(5)} to ${S.d1.slice(5)} (season from tab 0)` : `each month of ${$('#tl-y1').value}`; if (TL.frames.length) { showFrame(TL.i); } else $('#tl-out').innerHTML = 'Choose the years and press Build frames.'; };
function periods() {
  const out = []; const y0 = +$('#tl-y0').value, y1 = +$('#tl-y1').value;
  if (TL.m === 'year') { const a = S.d0.slice(4), b = S.d1.slice(4), wrap = S.d1 < S.d0.slice(0, 4) + b ? 0 : (+S.d1.slice(0, 4) - +S.d0.slice(0, 4)); for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) out.push([`${y}${a}`, `${y + wrap}${b}`, String(y)]); }
  else { const y = y1; for (let m = 1; m <= 12; m++) { const e = new Date(Date.UTC(y, m, 0)); if (Date.UTC(y, m - 1, 1) > Date.now()) break; out.push([`${y}-${String(m).padStart(2, '0')}-01`, iso(e), e.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }) + ' ' + y]); } }
  return out;
}
async function buildFrames() {
  hideFrames(true); stopPlay(); const P = periods(); busy(true, 'Building frames…'); TL.frames = [];
  const params = TL.v === 'tc' ? s2.tc() : TL.v === 'fc' ? s2.rgb(COMP.fc) : s2.idx('ndvi', -0.2, 0.9, 'rdylgn');
  const cloud = Math.max(S.cloud, TL.m === 'month' ? 60 : 30); const g = tooBig(planGrid(S.bbox, 16, 14)); TL.g = g;
  $('#tl-play').disabled = $('#tl-gif').disabled = true; clearSlots('main'); TL.i = 0;
  $('#tl-out').innerHTML = `Each frame is fetched in full (${g.nx * g.ny} tiles, ${Math.round(pxSize(g))} m pixels) and kept in memory, so playback never waits for the server.`;
  TL.frames = P.map((q, k) => ({ lab: q[2], slot: 'f' + k, ready: false })); $('#tl-f').max = P.length - 1; let nReady = 0;
  await pool(P.map((q, k) => k), 4, async k => { // four frames at a time, each fetched in full before it can be shown
    const [a, b] = P[k]; const url = await s2URL(params, { d0: a, d1: b, cloud, agg: 'first' }); const R = await renderView(url, g);
    const f = TL.frames[k]; f.url = url; f.empty = !R.got; f.blob = await setImageBlob(f.slot, R.canvas, g, 0); f.ready = true; nReady++;
    $('#tl-prog').textContent = `${nReady} of ${P.length} frames ready`; if (k === TL.i || nReady === 1) showFrame(k); if (nReady > 1) $('#tl-play').disabled = false;
  });
  busy(false); $('#tl-prog').textContent = ''; $('#tl-f').value = 0; $('#tl-gif').disabled = !TL.frames.length; showFrame(0); S.imgPx = pxSize(g); zoomHelp();
  const nE = TL.frames.filter(f => f.empty).length;
  $('#tl-out').innerHTML = `${TL.frames.length} frames ready, each the least cloudy scene of its period (gaps filled from the next) (cloud ≤ ${cloud}%), ${Math.round(pxSize(g))} m pixels. Press Play, or drag the frame slider.${nE ? ` ${nE} period(s) had no clear scene and are marked “no clear scene”.` : ''} Zoomed in? Use “Redo for this view” on the map for finer pixels.`;
  legend((TL.v === 'ndvi' ? `<b>NDVI</b><div class="ramp" style="background:${rampCSS('rdylgn')}"></div><div class="rl"><span>−0.2</span><span>0.9</span></div>` : `<b>${TL.v === 'tc' ? 'True colour' : 'False colour (NIR red)'}</b>one frame per ${TL.m}`) + '<div class="ga-small">Contains modified Copernicus Sentinel-2 data</div>');
}
function frameTag(t) { let el = $('#frame'); if (!el) { el = document.createElement('div'); el.id = 'frame'; el.className = 'rs-frame'; $('.ga-mapwrap').appendChild(el); } el.hidden = !t; el.textContent = t || ''; }
function showFrame(i) { TL.i = i; TL.frames.forEach((f, k) => { if (map.getLayer('r-' + f.slot)) map.setPaintProperty('r-' + f.slot, 'raster-opacity', k === i ? 1 : 0); }); const f = TL.frames[i]; $('#tl-f').value = i; $('#tl-fv').textContent = f ? f.lab : ''; frameTag(f ? f.lab + (f.ready === false ? ' · loading' : f.empty ? ' · no clear scene' : '') : ''); }
function hideFrames(remove = false) { TL.frames.forEach(f => { if (remove) { setTiles(f.slot, null); if (f.blob) URL.revokeObjectURL(f.blob); } else if (map.getLayer('r-' + f.slot)) map.setPaintProperty('r-' + f.slot, 'raster-opacity', 0); }); frameTag(''); if (remove) TL.frames = []; }
function stopPlay() { if (TL.timer) { clearInterval(TL.timer); TL.timer = null; $('#tl-play').textContent = '▶ Play'; } }
function play() { if (TL.timer) return stopPlay(); $('#tl-play').textContent = '❚❚ Pause'; TL.timer = setInterval(() => { let k = TL.i; for (let n = 0; n < TL.frames.length; n++) { k = (k + 1) % TL.frames.length; if (TL.frames[k].ready) break; } showFrame(k); }, 1100); }
const idle = () => new Promise(r => { if (map.loaded() && map.areTilesLoaded()) setTimeout(r, 150); else map.once('idle', () => setTimeout(r, 150)); setTimeout(r, 15000); });
async function exportGif() {
  if (!TL.frames.length) { $('#ex-out').textContent = 'Build a time-lapse in tab 6 first.'; return; }
  stopPlay(); busy(true, 'Recording frames…'); const can = map.getCanvas(), sc = Math.min(1, 900 / can.width), w = Math.round(can.width * sc), h = Math.round(can.height * sc);
  const oc = document.createElement('canvas'); oc.width = w; oc.height = h; const o = oc.getContext('2d', { willReadFrequently: true }); const enc = GIFEncoder();
  for (let i = 0; i < TL.frames.length; i++) { showFrame(i); await idle(); o.drawImage(can, 0, 0, w, h); o.fillStyle = 'rgba(20,33,61,.9)'; o.fillRect(w - 170, 12, 158, 44); o.fillStyle = '#fff'; o.font = 'bold 26px Segoe UI, Arial'; o.textAlign = 'center'; o.fillText(TL.frames[i].lab, w - 91, 44);
    const d = o.getImageData(0, 0, w, h).data, pal = quantize(d, 256), idx = applyPalette(d, pal); enc.writeFrame(idx, w, h, { palette: pal, delay: 900 }); $('#tl-gprog').textContent = `frame ${i + 1} of ${TL.frames.length}`; await tick(); }
  enc.finish(); busy(false); $('#tl-gprog').textContent = 'GIF saved.'; download('timelapse.gif', new Blob([enc.bytes()], { type: 'image/gif' }));
}

// ---------- 7 time series at a point ----------
let TSS = { pts: [], i: 'ndvi' };
const TSC = ['#c00000', '#1f78b4', '#33a02c', '#ff7f00'];
function drawTsPts() { map.getSource('pts').setData(FC(TSS.pts.map((p, i) => ({ type: 'Feature', properties: { col: TSC[i], n: 'Place ' + (i + 1) }, geometry: { type: 'Point', coordinates: p.ll } })))); }
TABFN.ts = () => { drawTsChart(); if (!isS2Main()) guard(async () => setTiles('main', await s2URL(s2.tc())), '#ts-out'); };
async function addTsPoint(ll) {
  if (TSS.pts.length >= 4) TSS.pts.shift(); const p = { ll, s: [], done: false }; TSS.pts.push(p); drawTsPts(); drawTsChart();
  await guard(async () => {
    const y0 = +$('#ts-y0').value, y1 = +$('#ts-y1').value, pt = { type: 'Point', coordinates: ll };
    $('#ts-prog').textContent = 'Finding clear scenes…'; const it = await stacSearch('sentinel-2-l2a', { intersects: pt, d0: `${Math.min(y0, y1)}-01-01`, d1: `${Math.max(y0, y1)}-12-31`, cloud: 60, max: 1500 });
    const seen = new Set(), uniq = it.filter(f => { const d = f.properties.datetime.slice(0, 10); if (seen.has(d)) return false; seen.add(d); return true; });
    let n = 0; await pool(uniq, 8, async f => { try { const v = await itemPoint('sentinel-2-l2a', f.id, ll, ['B04', 'B08', 'B11', 'SCL']); n++; $('#ts-prog').textContent = `scene ${n} of ${uniq.length}`;
      if (!v || BADSCL.includes(v.SCL)) return; const off = f.properties['s2:processing_baseline'] >= '04.00' ? 1000 : 0; const r = v.B04 - off, nir = v.B08 - off, sw1 = v.B11 - off;
      p.s.push({ t: Date.parse(f.properties.datetime), ndvi: (nir - r) / (nir + r), ndmi: (nir - sw1) / (nir + sw1), id: f.id, off }); if (n % 10 === 0) drawTsChart(); } catch (e) { n++; } });
    p.s.sort((a, b) => a.t - b.t); p.done = true; $('#ts-prog').textContent = ''; drawTsChart();
  }, '#ts-out');
}
function drawTsChart() {
  const c = $('#ts-c'), g = c.getContext('2d'), W = c.width, H = c.height, P = { l: 64, r: 16, t: 18, b: 52 }; g.clearRect(0, 0, W, H);
  const y0 = Math.min(+$('#ts-y0').value, +$('#ts-y1').value), y1 = Math.max(+$('#ts-y0').value, +$('#ts-y1').value), t0 = Date.UTC(y0, 0, 1), t1 = Date.UTC(y1 + 1, 0, 1), lo = TSS.i === 'ndvi' ? -0.2 : -0.4, hi = 1;
  const X = t => P.l + (t - t0) / (t1 - t0) * (W - P.l - P.r), Y = v => H - P.b - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (H - P.t - P.b);
  for (let y = y0; y <= y1; y++) { g.fillStyle = '#fff3e0'; g.fillRect(X(Date.UTC(y, 1, 1)), P.t, X(Date.UTC(y, 4, 1)) - X(Date.UTC(y, 1, 1)), H - P.t - P.b); g.fillStyle = '#e8f1fb'; g.fillRect(X(Date.UTC(y, 6, 1)), P.t, X(Date.UTC(y, 9, 1)) - X(Date.UTC(y, 6, 1)), H - P.t - P.b); g.fillStyle = '#14213d'; g.font = '15px Segoe UI, Arial'; g.textAlign = 'center'; g.fillText(y, X(Date.UTC(y, 6, 1)), H - P.b + 20); }
  g.textAlign = 'right'; g.fillStyle = '#4a5568'; for (let v = lo < 0 ? 0 : lo; v <= hi + 1e-9; v += 0.2) { g.strokeStyle = '#e2e2e2'; g.beginPath(); g.moveTo(P.l, Y(v)); g.lineTo(W - P.r, Y(v)); g.stroke(); g.fillText(v.toFixed(1), P.l - 6, Y(v) + 5); }
  g.save(); g.translate(16, (P.t + H - P.b) / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText(INDEX[TSS.i].n, 0, 0); g.restore();
  g.textAlign = 'left'; g.font = '13px Segoe UI, Arial'; g.fillStyle = '#b26a00'; g.fillText('■ dry season (Feb–Apr)', P.l + 4, H - 10); g.fillStyle = '#1f5fa8'; g.fillText('■ monsoon (Jul–Sep)', P.l + 190, H - 10);
  TSS.pts.forEach((p, i) => { const s = p.s.filter(x => isFinite(x[TSS.i]) && x.t >= t0 && x.t < t1); g.strokeStyle = TSC[i]; g.fillStyle = TSC[i]; g.lineWidth = 2; g.beginPath(); s.forEach((x, k) => k ? g.lineTo(X(x.t), Y(x[TSS.i])) : g.moveTo(X(x.t), Y(x[TSS.i]))); g.stroke(); s.forEach(x => { g.beginPath(); g.arc(X(x.t), Y(x[TSS.i]), 3, 0, 7); g.fill(); }); g.font = 'bold 14px Segoe UI, Arial'; g.fillText(`Place ${i + 1}${p.done ? '' : ' …'}`, W - P.r - 90, P.t + 18 + i * 18); });
  g.lineWidth = 1; if (TSV.i >= 0 && TSV.list[TSV.i]) { const xs = X(TSV.list[TSV.i].t); g.setLineDash([5, 4]); g.strokeStyle = '#14213d'; g.beginPath(); g.moveTo(xs, P.t); g.lineTo(xs, H - P.b); g.stroke(); g.setLineDash([]); }
  if (TSS.pts.length) $('#ts-out').innerHTML = TSS.pts.map((p, i) => { const s = p.s.filter(x => isFinite(x[TSS.i])); if (!s.length) return `<div><b style="color:${TSC[i]}">Place ${i + 1}</b>: ${p.done ? 'no clear scenes' : 'loading…'}</div>`; const dry = s.filter(x => [1, 2, 3].includes(new Date(x.t).getUTCMonth())).map(x => x[TSS.i]), wet = s.filter(x => [8, 9, 10].includes(new Date(x.t).getUTCMonth())).map(x => x[TSS.i]); const md = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN; let drop = 0; for (let k = 5; k < s.length - 2; k++) { const before = md(s.slice(k - 5, k).map(x => x[TSS.i])), after = md(s.slice(k, k + 3).map(x => x[TSS.i])); if (before >= 0.55) drop = Math.min(drop, after - before); } return `<div><b style="color:${TSC[i]}">Place ${i + 1}</b>: ${s.length} clear looks · dry-season median ${fmt(md(dry))} · post-monsoon median ${fmt(md(wet))}${drop < -0.3 ? ` · <b>sustained drop of ${fmt(-drop)}</b> from a green level (harvest or clearing?)` : ''}</div>`; }).join('');
}

// see the actual scene behind any point on the chart (each scene is rendered once and kept, neighbours fetched ahead)
const TSV = { list: [], i: -1, cache: new Map() };
function tsScenes() { const m = new Map(); TSS.pts.forEach(p => p.s.forEach(x => { if (isFinite(x[TSS.i]) && !m.has(x.id)) m.set(x.id, x); })); return [...m.values()].sort((a, b) => a.t - b.t); }
function viewBox() { const b = map.getBounds(); const v = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]; return [Math.max(v[0], S.bbox[0] - 0.05), Math.max(v[1], S.bbox[1] - 0.05), Math.min(v[2], S.bbox[2] + 0.05), Math.min(v[3], S.bbox[3] + 0.05)]; }
async function tsRender(x, g) {
  const key = x.id + '|' + g.z + '|' + g.x0 + '|' + g.y0; if (TSV.cache.has(key)) return TSV.cache.get(key);
  const pr = renderView(itemURL('sentinel-2-l2a', x.id, s2.tc()(x.off)), g); TSV.cache.set(key, pr); if (TSV.cache.size > 24) TSV.cache.delete(TSV.cache.keys().next().value); return pr;
}
async function tsShow(i) {
  TSV.list = tsScenes(); if (!TSV.list.length) return; i = Math.max(0, Math.min(TSV.list.length - 1, i)); TSV.i = i; const x = TSV.list[i], g = planGrid(viewBox(), 12, 14);
  $('#ts-scene').textContent = `Loading the scene of ${iso(new Date(x.t))}…`; const R = await tsRender(x, g);
  if (TSV.i !== i) return; await setImageBlob('img', R.canvas, g, 1); S.imgPx = null; zoomHelp(); frameTag(iso(new Date(x.t)));
  $('#ts-scene').innerHTML = `Showing the Sentinel-2 scene of <b>${iso(new Date(x.t))}</b> (scene ${i + 1} of ${TSV.list.length}); the dashed line on the chart marks it. ◀ ▶ step through scenes, already-loaded ones appear at once.`; drawTsChart();
  [i + 1, i - 1, i + 2].forEach(k => { if (TSV.list[k]) tsRender(TSV.list[k], g); });
}
function tsChartClick(e) {
  const c = $('#ts-c'), r = c.getBoundingClientRect(), px = (e.clientX - r.left) * c.width / r.width, P = { l: 64, r: 16 };
  const y0 = Math.min(+$('#ts-y0').value, +$('#ts-y1').value), y1 = Math.max(+$('#ts-y0').value, +$('#ts-y1').value), t0 = Date.UTC(y0, 0, 1), t1 = Date.UTC(y1 + 1, 0, 1);
  const t = t0 + (px - P.l) / (c.width - P.l - P.r) * (t1 - t0); const L = tsScenes(); if (!L.length) return;
  let best = 0; L.forEach((x, k) => { if (Math.abs(x.t - t) < Math.abs(L[best].t - t)) best = k; }); guard(() => tsShow(best), '#ts-out');
}

// ---------- zoom helper: say what zooming in can and cannot show, and offer to recompute for the view ----------
const RERUN = { chg: '#ch-run', tl: '#tl-build', sar: '#sr-run', cls: '#cs-run', eu: '#eu-run' };
function zoomHelp() {
  let el = $('#zhelp'); if (!el) { el = document.createElement('div'); el.id = 'zhelp'; el.className = 'rs-zhelp'; el.hidden = true; $('.ga-mapwrap').appendChild(el); }
  if (!window.__ready) return; const z = map.getZoom(), b = map.getBounds(), A = S.bbox;
  const ix = Math.max(0, Math.min(b.getEast(), A[2]) - Math.max(b.getWest(), A[0])) * Math.max(0, Math.min(b.getNorth(), A[3]) - Math.max(b.getSouth(), A[1])), frac = ix / ((A[2] - A[0]) * (A[3] - A[1]));
  const imgOn = (map.getLayer('r-img') || (S.tab === 'tl' && TL.frames.length)) && S.imgPx, parts = [];
  if (imgOn && S.imgPx > 12 && RERUN[S.tab] && frac < 0.45 && ix > 0) parts.push(`This layer was computed for your whole box at <b>${Math.round(S.imgPx)} m</b> pixels, so it looks blocky up close. <button id="zh-redo" class="ga-chip">Redo for this view</button>`);
  const satOn = (map.getLayer('r-main') && /sentinel|landsat|hls/.test(S.main || '')) || (S.tab === 'tl' && TL.frames.length) || (S.tab === 'ts' && map.getLayer('r-img'));
  if (z >= 14.6 && satOn && !parts.length) parts.push(`Satellite pixels here are ${/landsat/.test(S.main || '') ? 30 : 10} m: zooming further only enlarges them. <button id="zh-hr" class="ga-chip">${S.aerial ? 'Back to satellite' : 'Compare with sharp aerial photo'}</button>`);
  el.hidden = !parts.length; el.innerHTML = parts.join('<div style="height:6px"></div>');
  const r = $('#zh-redo'); if (r) r.onclick = () => { const v = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(x => +x.toFixed(4)); setAOI([Math.max(v[0], A[0]), Math.max(v[1], A[1]), Math.min(v[2], A[2]), Math.min(v[3], A[3])]); el.hidden = true; $(RERUN[S.tab]).click(); };
  const h = $('#zh-hr'); if (h) h.onclick = () => { aerial(!S.aerial); zoomHelp(); };
}

// ---------- 8 change ----------
TABFN.chg = () => { if (S.lastChg) { setImage('img', S.lastChg.canvas, S.lastChg.R.g); chgLegend(); } else if (!isS2Main()) guard(async () => setTiles('main', await s2URL(s2.tc())), '#ch-out'); };
function chgLegend() { const t = $('#ch-t').value; legend(`<b>Change in ${INDEX[S.lastChg.k].n} (period B − period A)</b>${sw('#d7191c', S.lastChg.k === 'ndbi' ? 'More built-up (rise ≥ ' + t + ')' : 'Lost green cover (drop ≥ ' + t + ')')}${sw('#1a9641', S.lastChg.k === 'ndbi' ? 'Less built-up' : 'Gained green cover (rise ≥ ' + t + ')')}`); }
async function runChange() {
  const k = $('#ch-i .on').dataset.i, t = +$('#ch-t').value, A = [$('#ch-a0').value, $('#ch-a1').value], B = [$('#ch-b0').value, $('#ch-b1').value];
  busy(true, 'Reading period A…'); const g = tooBig(planGrid(S.bbox, 16, 13));
  const ra = await readGrid(await s2URL(s2.idxRaw(k), { d0: A[0], d1: A[1], cloud: Math.max(S.cloud, 30) }), [[-1, 1]], g, (d, n) => $('#ch-prog').textContent = `A: ${d} of ${n}`);
  busy(true, 'Reading period B…'); const rb = await readGrid(await s2URL(s2.idxRaw(k), { d0: B[0], d1: B[1], cloud: Math.max(S.cloud, 30) }), [[-1, 1]], g, (d, n) => $('#ch-prog').textContent = `B: ${d} of ${n}`);
  busy(false); $('#ch-prog').textContent = '';
  const D = new Float32Array(g.W * g.H).fill(NaN), ok = new Uint8Array(g.W * g.H); let loss = 0, gain = 0, n = 0;
  for (let i = 0; i < D.length; i++) if (ra.ok[i] && rb.ok[i]) { ok[i] = 1; D[i] = rb.ch[0][i] - ra.ch[0][i]; n++; if (D[i] <= -t) loss++; else if (D[i] >= t) gain++; }
  const R = { g, ch: [D], ok }, inv = k === 'ndbi'; const canvas = paintGrid(R, i => { const d = D[i]; if (Math.abs(d) < t) return null; return (inv ? -d : d) < 0 ? [215, 25, 28, 255] : [26, 150, 65, 255]; });
  S.lastChg = { R, canvas, k }; S.last = { R, name: `change_${k}_${A[0]}_${B[0]}`, band: 0 }; setImage('img', canvas, g, 0.9); chgLegend();
  const ha = pxArea(g) / 1e4;
  const [L1, L2] = inv ? ['More built-up', 'Less built-up'] : ['Lost green cover', 'Gained green cover'], [n1, n2] = inv ? [gain, loss] : [loss, gain];
  $('#ch-out').innerHTML = `Compared ${n.toLocaleString('en-IN')} pixels (${pxSize(g).toFixed(0)} m). <b>${L1}</b> (change ≥ ${t}): <b>${fmtHa(n1 * ha)}</b> (${(n1 / n * 100).toFixed(1)}%). <b>${L2}</b>: ${fmtHa(n2 * ha)} (${(n2 / n * 100).toFixed(1)}%).<br><span class="ga-small">Compare the same season in both periods, or crops will look like change. For eucalyptus, a dry-season loss patch with straight edges is usually a harvest (clear-cut).</span>`;
}

// ---------- 9 radar ----------
let SR = { v: 'vv', o: 'any' };
async function s1URL(params) { const id = await mosaic('sentinel-1-rtc', S.d0, S.d1, { orbit: SR.o === 'any' ? null : SR.o }); return mosaicURL(id, { collection: 'sentinel-1-rtc', ...params, pixel_selection: 'median', skipcovered: 'false', exitwhenfull: 'false', items_limit: 6 }); }
TABFN.sar = () => guard(async () => {
  busy(true, 'Combining radar scenes…'); setTiles('main', await s1URL(CFG.s1[SR.v]), { attr: 'Contains modified Copernicus Sentinel-1 data · Microsoft Planetary Computer (RTC)' }); busy(false);
  const L = { vv: '<b>VV backscatter (dB)</b><div class="ramp" style="background:linear-gradient(90deg,#000,#fff)"></div><div class="rl"><span>−25 dark: smooth water</span><span>0 bright: buildings</span></div>', vh: '<b>VH backscatter (dB)</b><div class="ramp" style="background:linear-gradient(90deg,#000,#fff)"></div><div class="rl"><span>−30 smooth</span><span>−5 canopy, volume</span></div>', rgb: `<b>Radar composite</b>${sw('#e41a1c', 'Red: VV')}${sw('#4daf4a', 'Green: VH (trees, crops)')}${sw('#377eb8', 'Blue: VV ÷ VH')}`, water: `<b>Water from radar</b>${sw('#005aff', 'VH below −20 dB: open water')}` };
  legend(L[SR.v]); const it = await stacSearch('sentinel-1-rtc', { max: 200 }), na = it.filter(f => f.properties['sat:orbit_state'] === 'ascending').length, nd = it.length - na;
  $('#sr-out').innerHTML = `Median of ${SR.o === 'any' ? it.length : SR.o === 'ascending' ? na : nd} Sentinel-1 radar scenes, ${S.d0} to ${S.d1} (${na} ascending, ${nd} descending passes over your box). Clouds and night make no difference. Try the monsoon months for floods: set the dates in tab 0.${(SR.o === 'ascending' && !na) || (SR.o === 'descending' && !nd) ? '<br><b>No ' + SR.o + ' passes here in these dates</b>: choose Both.' : ''}`;
}, '#sr-out');
async function radarWater() {
  busy(true, 'Reading radar pixels…'); const g = tooBig(planGrid(S.bbox, 16, 13)); const R = await readGrid(await s1URL(CFG.s1.vhDbRaw), [[-35, 5]], g, (d, n) => $('#sr-prog').textContent = `${d} of ${n}`); busy(false); $('#sr-prog').textContent = '';
  let w = 0, n = 0; const W = new Float32Array(g.W * g.H).fill(NaN); for (let i = 0; i < W.length; i++) if (R.ok[i]) { n++; W[i] = R.ch[0][i] < -20 ? 1 : 0; if (W[i]) w++; }
  const RR = { g, ch: [W], ok: R.ok }; S.last = { R: RR, name: `s1_water_${S.d0}_${S.d1}`, band: 0 }; setImage('img', paintGrid(RR, i => W[i] ? [0, 80, 255, 230] : null), g, 0.9);
  $('#sr-out').innerHTML = `Open water (VH below −20 dB): <b>${fmtHa(w * pxArea(g) / 1e4)}</b>, ${(w / n * 100).toFixed(1)}% of your box (${pxSize(g).toFixed(0)} m pixels). Compare a dry-season and a monsoon period to map floods.`;
}


// ---------- ships: bright metal on dark sea in ONE radar pass (a median would erase moving ships) ----------
const PORTS = [{ n: 'Singapore Strait', b: [103.70, 1.13, 103.95, 1.28] }, { n: 'Mumbai / JNPT anchorage', b: [72.78, 18.82, 72.98, 18.98] }, { n: 'Mundra', b: [69.62, 22.66, 69.80, 22.80] }, { n: 'Suez approach', b: [32.45, 29.75, 32.65, 29.92] }];
async function findShips() {
  const its = await stacSearch('sentinel-1-rtc', { d0: iso(new Date(Date.now() - 40 * 864e5)), d1: iso(TODAY), max: 50 });
  if (!its.length) throw new Error('no Sentinel-1 pass over this box in the last 40 days');
  const it = its.sort((a, b) => b.properties.datetime.localeCompare(a.properties.datetime))[0];
  busy(true, 'Reading one radar pass…'); const g = tooBig(planGrid(S.bbox, 24, 14));
  const R = await readGrid(itemURL('sentinel-1-rtc', it.id, CFG.s1.vvDbRaw).replace('@1x.webp', '@1x.png'), [[-35, 5]], g, (d, n) => $('#sr-prog').textContent = `${d} of ${n}`); busy(false); $('#sr-prog').textContent = '';
  const W = g.W, H = g.H, V = R.ch[0], N = W * H, r = 12;
  // integral images of sea pixels (VV < -12 dB) for a local background mean and spread (CFAR idea)
  const I = new Float64Array((W + 1) * (H + 1)), I2 = new Float64Array((W + 1) * (H + 1)), C = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, v = V[i], sea = R.ok[i] && v < -12 ? 1 : 0, k = (y + 1) * (W + 1) + x + 1; I[k] = I[k - 1] + I[k - W - 1] - I[k - W - 2] + (sea ? v : 0); I2[k] = I2[k - 1] + I2[k - W - 1] - I2[k - W - 2] + (sea ? v * v : 0); C[k] = C[k - 1] + C[k - W - 1] - C[k - W - 2] + sea; }
  const box = (A, x0, y0, x1, y1) => A[y1 * (W + 1) + x1] - A[y0 * (W + 1) + x1] - A[y1 * (W + 1) + x0] + A[y0 * (W + 1) + x0];
  const hit = new Uint8Array(N); let seaN = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!R.ok[i]) continue; const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1), c = box(C, x0, y0, x1, y1); if (c < 0.92 * (x1 - x0) * (y1 - y0)) continue; seaN++; const m = box(I, x0, y0, x1, y1) / c, sd = Math.sqrt(Math.max(0.25, box(I2, x0, y0, x1, y1) / c - m * m)); if (V[i] > -10 && V[i] > m + 5 * sd) hit[i] = 1; }
  const seen = new Uint8Array(N), ships = [];
  for (let i = 0; i < N; i++) { if (!hit[i] || seen[i]) continue; const st = [i]; seen[i] = 1; let n = 0, sx = 0, sy = 0, mx = -99; while (st.length) { const k = st.pop(), x = k % W, y = (k / W) | 0; n++; sx += x; sy += y; mx = Math.max(mx, V[k]); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const xx = x + dx, yy = y + dy, kk = yy * W + xx; if (xx >= 0 && yy >= 0 && xx < W && yy < H && hit[kk] && !seen[kk]) { seen[kk] = 1; st.push(kk); } } } if (n >= 1) ships.push({ ll: pixLL(g, Math.round(sy / n) * W + Math.round(sx / n)), n, mx }); }
  map.getSource('pts').setData(FC(ships.map(s => ({ type: 'Feature', properties: { col: '#ff2d55', n: '' }, geometry: { type: 'Point', coordinates: s.ll } }))));
  setTiles('main', itemURL('sentinel-1-rtc', it.id, CFG.s1.vv), { attr: 'Contains modified Copernicus Sentinel-1 data · Microsoft Planetary Computer (RTC)' });
  legend(`<b>One radar pass: ${it.properties.datetime.slice(0, 16).replace('T', ' ')} UTC</b>${sw('#ff2d55', 'Bright target on dark sea (likely ship)')}`);
  const big = ships.filter(s => s.n * pxSize(g) ** 2 > 2000).length;
  $('#sr-out').innerHTML = `<b>${ships.length}</b> bright targets at sea in one Sentinel-1 pass (${it.properties.datetime.slice(0, 10)}, ${pxSize(g).toFixed(0)} m pixels); ${big} larger than about 2,000 m². ${seaN ? '' : 'No open sea found in your box.'}<br><span class="ga-small"><b>How:</b> a ship's steel hull and deck form corner reflectors (double bounce), so it shines against calm sea. For each sea pixel we compare it with its neighbourhood (about 250 m around): brighter than the local mean by 5 standard deviations and above −10 dB counts as a target. This is the idea of CFAR (constant false-alarm rate) detectors used by maritime agencies. Oil platforms, buoys and breakwaters also light up; matching with ship transponder (AIS) data separates "dark" ships that switched theirs off.</span>`;
}

// ---------- 10 night lights ----------
TABFN.nl = () => { const v = $('#nl-v .on').dataset.v, d = $('#nl-d').value; setTiles('over', CFG.gibs(v, d), { maxzoom: CFG.gibsMax[v], attr: 'NASA GIBS / Black Marble (NASA Earth Observatory), VIIRS', opacity: +$('#nl-a').value / 100 }); legend(`<b>${{ bm2012: 'Black Marble 2012', bm2016: 'Black Marble 2016', dnb: 'VIIRS night image, ' + d }[v]}</b><div class="ramp" style="background:linear-gradient(90deg,#000,#ffe08a,#fff)"></div><div class="rl"><span>dark</span><span>bright: towns, industry</span></div>`); $('#nl-out').innerHTML = 'Bright clusters are towns, highways and factories. Compare 2012 and 2016 to see new lights (growth, electrification). Pixels are about 500 m: good for regions, not single buildings.'; };

// ---------- 11 land cover ----------
let LC = { v: 'wc' };
TABFN.lc = () => guard(async () => {
  $('#lc-yr').hidden = LC.v !== 'io'; const c = CFG.lc[LC.v]; const yr = +$('#lc-y').value;
  const id = await mosaic(c.col, ...(LC.v === 'io' ? [`${yr}-01-01`, `${yr}-12-31`] : c.dates), {});
  setTiles('main', mosaicURL(id, { collection: c.col, ...c.render }), { attr: c.attr, maxzoom: c.maxzoom || 18 });
  legend(`<b>${c.name}${LC.v === 'io' ? ' ' + yr : ''}</b>` + (c.classes ? c.classes.map(([k, n, col]) => sw(col, n)).join('') : `<div class="ramp" style="background:${c.ramp}"></div><div class="rl"><span>${c.rl[0]}</span><span>${c.rl[1]}</span></div>`));
  $('#lc-out').innerHTML = c.note;
}, '#lc-out');
async function lcArea() {
  const c = CFG.lc[LC.v]; if (!c.classes) { $('#lc-out').innerHTML = c.note + '<br>Area by class needs a class map: choose WorldCover or Land use.'; return; }
  busy(true, 'Counting pixels…'); const yr = +$('#lc-y').value; const id = await mosaic(c.col, ...(LC.v === 'io' ? [`${yr}-01-01`, `${yr}-12-31`] : c.dates), {});
  const g = tooBig(planGrid(S.bbox, 16, 13)); const R = await readGrid(mosaicURL(id, { collection: c.col, ...c.raw }, 'png'), [[0, 255]], g, (d, n) => $('#lc-prog').textContent = `${d} of ${n}`); busy(false); $('#lc-prog').textContent = '';
  const cnt = {}; let n = 0; for (let i = 0; i < R.ok.length; i++) if (R.ok[i]) { const k = Math.round(R.ch[0][i]); cnt[k] = (cnt[k] || 0) + 1; n++; }
  const ha = pxArea(g) / 1e4; S.last = { R, name: `${LC.v}_classes`, band: 0, int: true };
  $('#lc-out').innerHTML = `<table><tr><th>Class</th><th class="n">Share</th><th class="n">Area</th></tr>${c.classes.filter(([k]) => cnt[k]).sort((a, b) => cnt[b[0]] - cnt[a[0]]).map(([k, nm, col]) => `<tr><td><i style="display:inline-block;width:11px;height:11px;border-radius:3px;background:${col}"></i> ${nm}</td><td class="n">${(cnt[k] / n * 100).toFixed(1)}%</td><td class="n">${fmtHa(cnt[k] * ha)}</td></tr>`).join('')}</table><p class="ga-small">${pxSize(g).toFixed(0)} m pixels in your box. ${c.note}</p>`;
}

// ---------- 12 classification ----------
const DEFCLS = [['Eucalyptus plantation', '#c00000'], ['Other trees (teak, forest, orchards)', '#1b7837'], ['Sugarcane and other crops', '#e6ab02'], ['Bare, fallow or built-up', '#8c510a'], ['Water', '#2166ac']];
let CS = { cls: DEFCLS.map(x => [...x]), c: 0, pts: [], R: null, map: null };
function drawClsButtons() { $('#cs-c').innerHTML = CS.cls.map(([n, col], i) => `<button data-c="${i}" class="${i === CS.c ? 'on' : ''}"><i style="background:${col}"></i>${n}</button>`).join(''); $$('#cs-c button').forEach(b => b.onclick = () => { CS.c = +b.dataset.c; drawClsButtons(); }); }
function drawClsPts() { map.getSource('pts').setData(FC(CS.pts.map(p => ({ type: 'Feature', properties: { col: CS.cls[p.c][1], n: '' }, geometry: { type: 'Point', coordinates: p.ll } })))); clsCount(); }
function clsCount() { if (CS.map) return; const n = CS.cls.map((_, i) => CS.pts.filter(p => p.c === i).length); $('#cs-out').innerHTML = `Examples: ${CS.cls.map(([nm, col], i) => `<span style="color:${col};font-weight:700">${nm.split(' (')[0]}</span> ${n[i]}`).join(' · ')}. ${n.filter(x => x >= 3).length < 2 ? 'Add at least 3 examples for two or more classes.' : 'Press Train and classify when ready.'}`; }
function addTrain(ll) { CS.pts.push({ ll, c: CS.c }); CS.map = null; drawClsPts(); }
TABFN.cls = () => guard(async () => { if (!nearEU()) setAOI(CFG.euBox, true); drawClsButtons(); drawClsPts(); const bg = $('#cs-bg .on').dataset.b; aerial(bg === 'hr'); if (!isS2Main()) setTiles('main', await s2URL(s2.tc())); if (CS.canvas) { setImage('img', CS.canvas, CS.R.g, +$('#cs-a').value / 100); clsLegend(); } else setImage('img', null); }, '#cs-out');
function seasons() { const y = +(S.d1 || '').slice(0, 4) || LASTFULL; const yy = Math.min(y, LASTFULL); return { dry: [`${yy}-02-01`, `${yy}-04-30`], wet: [`${yy - 1}-10-01`, `${yy - 1}-12-15`] }; }
async function featureStack(g, prog, useS1) {
  const { dry, wet } = seasons(), cl = Math.max(S.cloud, 30), L = [];
  const parts = [
    ['dry B02 B03 B04', dry, ['B02', 'B03', 'B04'], ['0,2500', '0,2500', '0,3000']],
    ['dry B08 B11 B12', dry, ['B08', 'B11', 'B12'], ['0,5000', '0,5000', '0,4500']],
    ['dry B05 B06 B07', dry, ['B05', 'B06', 'B07'], ['0,3500', '0,4500', '0,5000']],
    ['wet B04 B08 B11', wet, ['B04', 'B08', 'B11'], ['0,3000', '0,5000', '0,5000']]];
  const names = [];
  for (const [nm, [a, b], assets, resc] of parts) { prog(`reading ${nm}…`); const url = await s2URL(s2.rgb(assets, resc), { d0: a, d1: b, cloud: cl, agg: 'median' }); const R = await readGrid(url, resc.map(r => r.split(',').map(Number)), g); L.push(R); names.push(...nm.split(' ').slice(1).map(x => nm.split(' ')[0] + ' ' + x)); }
  if (useS1) { prog('reading radar VH…'); const id = await mosaic('sentinel-1-rtc', dry[0], dry[1], {}); const R = await readGrid(mosaicURL(id, { collection: 'sentinel-1-rtc', ...CFG.s1.vhDbRaw, pixel_selection: 'median', skipcovered: 'false', exitwhenfull: 'false' }), [[-35, 5]], g); L.push(R); names.push('radar VH dB'); }
  // assemble features: bands + NDVI dry/wet + NDMI dry
  const N = g.W * g.H, F = [], ok = new Uint8Array(N).fill(1); L.forEach(R => { R.ch.forEach(c => F.push(c)); for (let i = 0; i < N; i++) ok[i] &= R.ok[i]; });
  const nd = (a, b) => { const o = new Float32Array(N); for (let i = 0; i < N; i++) o[i] = (a[i] - b[i]) / (a[i] + b[i] + 1e-6); return o; };
  const [B02, B03, B04, B08, B11, B12] = [F[0], F[1], F[2], F[3], F[4], F[5]], wR = F[9], wN = F[10];
  F.push(nd(B08, B04), nd(wN, wR), nd(B08, B11)); names.push('NDVI dry', 'NDVI post-monsoon', 'NDMI dry');
  if ($('#cs-emb') && $('#cs-emb').checked) { const E = await embFeatures(g, prog); E.F.forEach(f => { F.push(f); for (let i = 0; i < N; i++) if (isNaN(f[i])) ok[i] = 0; }); names.push(...E.names); }
  return { F, ok, names };
}
// --- small random forest classifier (Gini), features binned to 32 levels
function rfTrain(X, y, nc, { trees = 60, depth = 12, minLeaf = 2, seed = 7 } = {}) {
  let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; const n = y.length, p = X[0].length, mtry = Math.max(2, Math.round(Math.sqrt(p))); const imp = new Float64Array(p);
  const gini = c => { let t = 0, q = 0; for (const v of c) t += v; if (!t) return 0; for (const v of c) q += (v / t) ** 2; return 1 - q; };
  const grow = (idx, d) => {
    const cnt = new Array(nc).fill(0); idx.forEach(i => cnt[y[i]]++); const maj = cnt.indexOf(Math.max(...cnt));
    if (d >= depth || idx.length < 2 * minLeaf || cnt[maj] === idx.length) return { leaf: maj, dist: cnt };
    let best = null; const par = gini(cnt) * idx.length; const fs = new Set(); while (fs.size < mtry) fs.add(Math.floor(rnd() * p));
    for (const f of fs) { const vals = [...new Set(idx.map(i => X[i][f]))].sort((a, b) => a - b); if (vals.length < 2) continue; const step = Math.max(1, Math.floor(vals.length / 24));
      for (let k = step; k < vals.length; k += step) { const thr = (vals[k - 1] + vals[k]) / 2, L = new Array(nc).fill(0), Rr = new Array(nc).fill(0); let nl = 0; idx.forEach(i => { if (X[i][f] <= thr) { L[y[i]]++; nl++; } else Rr[y[i]]++; }); const nr = idx.length - nl; if (nl < minLeaf || nr < minLeaf) continue; const gain = par - gini(L) * nl - gini(Rr) * nr; if (!best || gain > best.gain) best = { gain, f, thr }; } }
    if (!best || best.gain <= 1e-9) return { leaf: maj, dist: cnt };
    imp[best.f] += best.gain; const li = [], ri = []; idx.forEach(i => (X[i][best.f] <= best.thr ? li : ri).push(i));
    return { f: best.f, thr: best.thr, l: grow(li, d + 1), r: grow(ri, d + 1) };
  };
  const T = []; for (let t = 0; t < trees; t++) { const b = Array.from({ length: n }, () => Math.floor(rnd() * n)); T.push(grow(b, 0)); }
  const tot = imp.reduce((a, b) => a + b, 0) || 1; return { T, nc, imp: Array.from(imp, v => v / tot) };
}
function rfPredict(M, x) { const v = new Array(M.nc).fill(0); for (const t of M.T) { let n = t; while (n.leaf == null) n = x[n.f] <= n.thr ? n.l : n.r; v[n.leaf]++; } return v.indexOf(Math.max(...v)); }
async function runClassify() {
  const used = [...new Set(CS.pts.map(p => p.c))]; if (used.filter(c => CS.pts.filter(p => p.c === c).length >= 3).length < 2) { $('#cs-out').textContent = 'Add at least 3 examples for at least two classes first.'; return; }
  const g = tooBig(planGrid(S.bbox, 12, 13)); busy(true, 'Reading two seasons of bands…');
  const st = await featureStack(g, m => $('#cs-prog').textContent = m, $('#cs-s1').checked);
  // training samples: 3x3 window around each click
  const Xs = [], ys = [], gid = []; CS.pts.forEach((p, pi) => { const k0 = llPix(g, p.ll[0], p.ll[1]); if (k0 < 0) return; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const k = k0 + dr * g.W + dc; if (k < 0 || k >= g.W * g.H || !st.ok[k]) continue; Xs.push(st.F.map(f => f[k])); ys.push(p.c); gid.push(pi); } });
  if (Xs.length < 10) { busy(false); $('#cs-out').textContent = 'Your examples are outside the box or on missing pixels. Click inside the yellow box.'; return; }
  // accuracy: 5-fold, folds by example point (so the 9 pixels of one click stay together)
  busy(true, 'Checking accuracy on held-out examples…'); $('#cs-prog').textContent = 'cross-validation…'; await tick();
  const nc = CS.cls.length, folds = 5;
  const cv = async pf => { const conf = Array.from({ length: nc }, () => new Array(nc).fill(0)); for (let f = 0; f < folds; f++) { const tr = [], te = []; gid.forEach((g_, i) => (pf[g_] === f ? te : tr).push(i)); if (!te.length || !tr.length) continue; const M = rfTrain(tr.map(i => Xs[i]), tr.map(i => ys[i]), nc, { trees: 30 }); const byPt = new Map(); te.forEach(i => { const pr = rfPredict(M, Xs[i]); const k = gid[i]; if (!byPt.has(k)) byPt.set(k, new Array(nc).fill(0)); byPt.get(k)[pr]++; }); byPt.forEach((v, k) => conf[CS.pts[k].c][v.indexOf(Math.max(...v))]++); await tick(); } return conf; };
  const conf = await cv(CS.pts.map((_, i) => i % folds));
  // spatial blocks: examples in the same 2 km square always fall in the same fold
  const bk = CS.pts.map(p => `${Math.floor(p.ll[0] * 111.32 * Math.cos(p.ll[1] * Math.PI / 180) / 2)}_${Math.floor(p.ll[1] * 110.57 / 2)}`), ub = [...new Set(bk)];
  let sh = 11; const perm = ub.map(b => [b, (sh = (sh * 16807) % 2147483647)]).sort((a, b) => a[1] - b[1]).map(x => x[0]); const bf = new Map(perm.map((b, i) => [b, i % folds]));
  $('#cs-prog').textContent = 'spatial-block cross-validation…'; const confB = ub.length >= folds ? await cv(bk.map(b => bf.get(b))) : null;
  busy(true, 'Labelling every pixel…'); $('#cs-prog').textContent = 'training the final model…'; await tick();
  const M = rfTrain(Xs, ys, nc, { trees: 60 }); const N = g.W * g.H, out = new Uint8Array(N).fill(255), x = new Array(st.F.length);
  for (let i = 0; i < N; i++) { if (!st.ok[i]) continue; for (let f = 0; f < x.length; f++) x[f] = st.F[f][i]; out[i] = rfPredict(M, x); if (i % 40000 === 0) { $('#cs-prog').textContent = `labelling ${Math.round(i / N * 100)}%`; await tick(); } }
  busy(false); $('#cs-prog').textContent = '';
  const ok = st.ok, R = { g, ch: [Float32Array.from(out, v => v === 255 ? NaN : v)], ok }; const cols = CS.cls.map(c => hex(c[1]));
  CS.R = R; CS.out = out; CS.canvas = paintGrid(R, i => out[i] === 255 ? null : cols[out[i]]); CS.map = true; S.last = { R, name: 'classified_' + seasons().dry[0].slice(0, 4), band: 0, int: true, classes: CS.cls.map(c => c[0]) };
  setImage('img', CS.canvas, g, +$('#cs-a').value / 100); clsLegend();
  const ha = pxArea(g) / 1e4, cnt = new Array(nc).fill(0); let n = 0; for (let i = 0; i < N; i++) if (ok[i] && out[i] !== 255) { cnt[out[i]]++; n++; }
  const tot = conf.flat().reduce((a, b) => a + b, 0), corr = conf.reduce((s, r, i) => s + r[i], 0);
  const accB = confB ? confB.reduce((s, r, i) => s + r[i], 0) / Math.max(1, confB.flat().reduce((a, b) => a + b, 0)) : null;
  // error-adjusted area (Olofsson et al. 2014): weights = mapped share of each class, confusion rows = reference, columns = map
  const nT = cnt.reduce((a, b) => a + b, 0) || 1, Wm = cnt.map(c => c / nT), nmap = Array.from({ length: nc }, (_, j) => conf.reduce((s, r) => s + r[j], 0));
  const adj = Array.from({ length: nc }, (_, r) => { let p = 0, v = 0; for (let j = 0; j < nc; j++) { if (!nmap[j]) continue; const q = conf[r][j] / nmap[j]; p += Wm[j] * q; if (nmap[j] > 1) v += Wm[j] ** 2 * q * (1 - q) / (nmap[j] - 1); } return [p * n * ha, 1.96 * Math.sqrt(v) * n * ha]; });
  const imp = M.imp.map((v, i) => [st.names[i], v]).sort((a, b) => b[1] - a[1]).slice(0, 6);
  CS.result = { cnt, ha, conf, names: CS.cls.map(c => c[0]) };
  $('#cs-out').innerHTML = `<div class="ga-big">${tot ? Math.round(corr / tot * 100) : '–'}% correct</div><div class="ga-small">on examples held out of training (5-fold, ${tot} examples) · ${pxSize(g).toFixed(0)} m pixels</div>${accB != null ? `<div class="ga-small"><b>${Math.round(accB * 100)}%</b> when whole 2 km squares are held out (spatial-block check: the fairer test for a new area)</div>` : ''}
  <table><tr><th>Class</th><th class="n">Area</th><th class="n">Share</th><th class="n">Adjusted area ± 95%</th></tr>${CS.cls.map(([nm, col], i) => cnt[i] || adj[i][0] ? `<tr><td><i style="display:inline-block;width:11px;height:11px;border-radius:3px;background:${col}"></i> ${nm}</td><td class="n">${fmtHa(cnt[i] * ha)}</td><td class="n">${(cnt[i] / n * 100).toFixed(1)}%</td><td class="n">${fmtHa(adj[i][0])} ± ${fmtHa(adj[i][1])}</td></tr>` : '').join('')}</table><div class="ga-small">Adjusted area corrects the pixel count for the mistakes seen in the held-out examples (Olofsson et al., 2014): if 10% of pixels mapped as eucalyptus are really cropland, that area moves to cropland, with a 95% range.</div>
  <h3 style="margin-top:8px">Which examples were confused (rows: your label, columns: model)</h3><table><tr><th></th>${CS.cls.map((c, i) => `<th class="n" style="color:${c[1]}">${i + 1}</th>`).join('')}</tr>${conf.map((r, i) => r.some(v => v) ? `<tr><td style="color:${CS.cls[i][1]}">${i + 1} ${CS.cls[i][0].split(' (')[0]}</td>${r.map(v => `<td class="n">${v}</td>`).join('')}</tr>` : '').join('')}</table>
  <h3 style="margin-top:8px">Most useful inputs</h3><div class="ga-bars">${imp.map(([n, v]) => `<span>${n}</span><div class="ga-bar" style="width:${Math.min(100, v * 250)}%;background:#1e3063"></div><span>${Math.round(v * 100)}%</span>`).join('')}</div>`;
}
function clsLegend() { legend('<b>Classified map</b>' + CS.cls.map(([n, c]) => sw(c, n)).join('') + '<div class="ga-small">dots: your examples</div>'); }

// ---------- ★ EUCA Detect ----------
const EU = CFG.eu;
function ringsGeo(km) { return km.map(r => { const c = []; for (let a = 0; a <= 360; a += 4) { const t = a * Math.PI / 180; c.push([EU.lon + r / (111.32 * Math.cos(EU.lat * Math.PI / 180)) * Math.sin(t), EU.lat + r / 110.57 * Math.cos(t)]); } return { type: 'Feature', properties: { n: r + ' km' }, geometry: { type: 'LineString', coordinates: c } }; }); }
const rings = () => $('#eu-r').value.split(/[ ,;]+/).map(Number).filter(v => v > 0 && v <= 150).sort((a, b) => a - b);
function drawRings() { map.getSource('rings').setData(FC(ringsGeo(rings()))); map.getSource('mill').setData(FC([{ type: 'Feature', properties: { n: EU.name }, geometry: { type: 'Point', coordinates: [EU.lon, EU.lat] } }])); }
const EUSTEPS = [
  ['Go to the mill and draw the catchment rings.', 'Go', () => { const r = 25, dx = r / (111.32 * Math.cos(EU.lat * Math.PI / 180)), dy = r / 110.57; setAOI([EU.lon - dx, EU.lat - dy, EU.lon + dx, EU.lat + dy], true); drawRings(); }],
  ['Look at the land in the dry season (Feb–Apr): fields are bare, plantations stay green.', 'True colour', () => { setDates(seasons().dry); show('area'); }],
  ['False colour: plantations are even, deep-red blocks with straight edges.', 'False colour', () => { setDates(seasons().dry); CP.p = 'fc'; segOn('#cp-p', 'fc'); show('comp'); }],
  ['Dry-season NDVI, then post-monsoon NDVI: what stays green all year?', 'NDVI', () => { setDates(seasons().dry); IX.i = 'ndvi'; segOn('#ix-i', 'ndvi'); show('idx'); }],
  ['Screen for evergreen tree cover with two thresholds (below), area by ring.', 'Run below', () => runEU()],
  ['Click candidate blocks to read their NDVI calendar: eucalyptus stays high in the dry season (Feb–Apr) and drops sharply at harvest.', 'Time series', () => show('ts')],
  ['Confirm in sharp aerial imagery: straight rows, uniform crowns. Zoom in on a pink block.', 'Aerial on/off', () => { aerial(!S.aerial); }],
  ['Teach the map: label examples of each class, classify, read the accuracy.', 'Classify', () => show('cls')],
  ['Find harvests: dry-season NDVI loss between two years.', 'Change', () => { const y = LASTFULL; $('#ch-a0').value = `${y - 1}-02-01`; $('#ch-a1').value = `${y - 1}-04-30`; $('#ch-b0').value = `${y}-02-01`; $('#ch-b1').value = `${y}-04-30`; show('chg'); }],
  ['Export maps and numbers for XYZ Paper Co.', 'Export', () => show('exp')]];
// ---------- one worked example per tab: the place where that concept shows best ----------
const P_ = k => PRESETS.find(p => p.k === k);
const EXAMPLES = {
  scenes: [{ n: 'Songadh, one month of passes', k: 'eu', d: [`${YNOW}-01-01`, `${YNOW}-01-31`], run: '#sc-run' }],
  clouds: [{ n: 'Ludhiana in the monsoon (Jul–Sep 2025)', k: 'lud', d: ['2025-07-01', '2025-09-30'] }],
  bands: [{ n: 'Ludhiana wheat (Feb–Mar)', k: 'lud', d: [`${YNOW}-02-01`, `${YNOW}-03-31`], pt: [75.743, 30.776] }],
  comp: [{ n: 'Palisades fire, Jan 2025 (SWIR)', k: 'pal', set: () => { CP.p = 'sw'; segOn('#cp-p', 'sw'); } }, { n: 'Ludhiana wheat (false colour)', k: 'lud', d: [`${YNOW}-02-01`, `${YNOW}-03-31`], set: () => { CP.p = 'fc'; segOn('#cp-p', 'fc'); } }],
  idx: [{ n: 'Ludhiana wheat (NDVI)', k: 'lud', d: [`${YNOW}-02-01`, `${YNOW}-03-31`], run: '#ix-run' }, { n: 'Palisades burn scar (NBR)', k: 'pal', set: () => $('#ix-i [data-i="nbr"]')?.click() }],
  tl: [{ n: 'Navi Mumbai airport being built (2017–now)', k: 'nmia', d: ['2017-01-01', '2017-04-30'], set: () => { $('#tl-y0').value = 2017; $('#tl-y1').value = YNOW; }, run: '#tl-build' }, { n: 'Bhadla solar park growing (2017–now)', k: 'bha', d: ['2017-01-01', '2017-04-30'], set: () => { $('#tl-y0').value = 2017; $('#tl-y1').value = YNOW; }, run: '#tl-build' }],
  ts: [{ n: 'Ludhiana: a wheat–paddy field', k: 'lud', set: () => { $('#ts-y0').value = YNOW - 2; $('#ts-y1').value = YNOW; }, pt: [75.743, 30.776] }],
  chg: [{ n: 'Navi Mumbai airport: 2017 vs now', k: 'nmia', set: () => { $('#ch-a0').value = '2017-01-01'; $('#ch-a1').value = '2017-04-30'; $('#ch-b0').value = `${YNOW}-01-01`; $('#ch-b1').value = `${YNOW}-04-30`; $('#ch-i [data-i="ndbi"]')?.click(); }, run: '#ch-run' }],
  sar: [{ n: 'Kaziranga flood, July 2024', k: 'kaz', d: ['2024-07-01', '2024-07-31'], run: '#sr-run' }],
  nl: [{ n: 'Delhi NCR at night (zoomed out)', k: 'mdi', after: () => map.jumpTo({ center: [77.15, 28.55], zoom: 8.2 }) }],
  lc: [{ n: 'Gurugram: city meets the Aravallis', k: 'mdi', run: '#lc-run' }],
  emb: [{ n: 'Bhadla solar park (2018 vs now)', k: 'bha', run: '#em-run' }],
  places: [{ n: 'Gurugram', k: 'mdi' }] };
function exampleChips() {
  for (const [t, L] of Object.entries(EXAMPLES)) { const pane = $('#p-' + t); if (!pane || pane.querySelector('.rs-ex')) continue; const d = document.createElement('div'); d.className = 'ga-row rs-ex';
    d.innerHTML = '<span class="ga-lab">Example</span>' + L.map((x, i) => `<button class="ga-chip" data-i="${i}">${x.n}</button>`).join(''); pane.querySelector('h2').after(d);
    d.querySelectorAll('button').forEach(b => b.onclick = () => runExample(t, L[+b.dataset.i])); }
}
async function runExample(t, x) {
  const p = P_(x.k); setTiles('main', null); setImage('img', null); setAOI(p.b, true); setDates(x.d || p.d || [S.d0, S.d1]); if (x.set) x.set(); show(t);
  if (x.pt && t === 'ts') { TSS.pts = []; addTsPoint(x.pt); } else if (x.pt && t === 'bands') guard(() => spectrum(x.pt), '#bd-out');
  if (x.after) x.after(); if (x.run && $(x.run)) setTimeout(() => $(x.run).click(), 400);
}
function setDates([a, b]) { $('#d0').value = a; $('#d1').value = b; readForm(); }
function segOn(sel, v) { $$(sel + ' button').forEach(b => b.classList.toggle('on', Object.values(b.dataset)[0] === v)); }
const nearEU = () => { const b = S.bbox, c = CFG.euBox; return Math.min(b[2], c[2]) > Math.max(b[0], c[0]) && Math.min(b[3], c[3]) > Math.max(b[1], c[1]); };
TABFN.eu = () => { if (!nearEU()) setAOI(CFG.euBox, true); drawRings(); if (!isTCmos()) guard(async () => setTiles('main', await s2URL(s2.tc())), '#eu-out'); if (S.euCanvas) { setImage('img', S.euCanvas, S.euR.g, 0.9); euLegend(); } else { setImage('img', null); $('#eu-out').innerHTML = `The mill: <b>${EU.name}</b> (${EU.lat.toFixed(3)}, ${EU.lon.toFixed(3)}). ${EU.note}`; } };
function euLegend() { legend(`<b>Evergreen tree cover (candidate eucalyptus)</b>${sw('#ff00aa', 'Green in the dry season and after the monsoon')}<div class="ga-small">background: dry-season true colour · dashed: distance rings from the mill</div>`); }
async function runEU() {
  show('eu'); const t1 = +$('#eu-t1').value, t2 = +$('#eu-t2').value, { dry, wet } = seasons(), g = tooBig(planGrid(S.bbox, 16, 13));
  busy(true, 'Reading dry-season NDVI…'); const A = await readGrid(await s2URL(s2.idxRaw('ndvi'), { d0: dry[0], d1: dry[1], cloud: 30 }), [[-1, 1]], g, (d, n) => $('#eu-prog').textContent = `dry: ${d} of ${n}`);
  busy(true, 'Reading post-monsoon NDVI…'); const B = await readGrid(await s2URL(s2.idxRaw('ndvi'), { d0: wet[0], d1: wet[1], cloud: 40 }), [[-1, 1]], g, (d, n) => $('#eu-prog').textContent = `post-monsoon: ${d} of ${n}`);
  busy(false); $('#eu-prog').textContent = '';
  const N = g.W * g.H, cls = new Float32Array(N).fill(NaN), ok = new Uint8Array(N), rk = rings(), area = rk.map(() => [0, 0]), ha = pxArea(g) / 1e4; let tot = 0, ev = 0;
  for (let i = 0; i < N; i++) { if (!A.ok[i] || !B.ok[i]) continue; ok[i] = 1; tot++; const e = A.ch[0][i] >= t1 && B.ch[0][i] >= t2 ? 2 : B.ch[0][i] >= t2 ? 1 : 0; cls[i] = e; if (e === 2) ev++;
    if (e === 2) { const [lo, la] = pixLL(g, i), dk = Math.hypot((lo - EU.lon) * 111.32 * Math.cos(EU.lat * Math.PI / 180), (la - EU.lat) * 110.57); const j = rk.findIndex(r => dk <= r); if (j >= 0) area[j][0]++; } }
  const R = { g, ch: [cls], ok }; S.euR = R; S.euCanvas = paintGrid(R, i => cls[i] === 2 ? [255, 0, 170, 255] : null); S.last = { R, name: `evergreen_screen_${dry[0].slice(0, 4)}`, band: 0, int: true };
  if (!isTCmos()) setTiles('main', await s2URL(s2.tc(), { d0: dry[0], d1: dry[1], cloud: 30 }));
  setImage('img', S.euCanvas, g, 0.9); drawRings(); euLegend();
  const bx = S.bbox, kx = 111.32 * Math.cos(EU.lat * Math.PI / 180), maxR = Math.min((EU.lon - bx[0]) * kx, (bx[2] - EU.lon) * kx, (EU.lat - bx[1]) * 110.57, (bx[3] - EU.lat) * 110.57);
  let cum = 0; const rows = rk.map((r, j) => { cum += area[j][0]; return `<tr><td>within ${r} km${r > maxR + 0.5 ? ' <span class="ga-small">(only the part inside your box)</span>' : ''}</td><td class="n">${fmtHa(cum * ha)}</td></tr>`; }).join('');
  $('#eu-out').innerHTML = `Dry season ${dry[0]} to ${dry[1]} (NDVI ≥ ${t1}) and post-monsoon ${wet[0]} to ${wet[1]} (NDVI ≥ ${t2}).<br>Evergreen tree cover in your box: <b>${fmtHa(ev * ha)}</b> (${(ev / tot * 100).toFixed(1)}% of ${pxSize(g).toFixed(0)} m pixels).<table><tr><th>Distance from the mill</th><th class="n">Evergreen tree cover</th></tr>${rows}</table><p class="ga-small">Next: confirm pink blocks in aerial imagery (step 7) and separate eucalyptus from orchards, sugarcane and evergreen forest with the classifier (tab 12).</p>`;
}

// ---------- export ----------
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
async function exportPNG() {
  await idle(); const can = map.getCanvas(), o = document.createElement('canvas'); o.width = can.width; o.height = can.height; const g = o.getContext('2d'); g.drawImage(can, 0, 0);
  const L = $('#legend'); if (!L.hidden) { const txt = L.innerText.split('\n').filter(Boolean).slice(0, 10), dpr = can.width / can.clientWidth; g.font = `${14 * dpr}px Segoe UI, Arial`; const w = Math.max(...txt.map(t => g.measureText(t).width)) + 24 * dpr, h = (txt.length * 20 + 16) * dpr; g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(10 * dpr, o.height - h - 30 * dpr, w, h); g.fillStyle = '#14213d'; txt.forEach((t, i) => g.fillText(t, 22 * dpr, o.height - h - 30 * dpr + (i + 1) * 20 * dpr)); }
  g.font = `${12 * can.width / can.clientWidth}px Segoe UI, Arial`; g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(0, 0, o.width, 22 * can.width / can.clientWidth); g.fillStyle = '#14213d'; g.fillText(`Location Lab · Remote sensing · ${S.d0} to ${S.d1} · Contains modified Copernicus Sentinel data`, 8, 15 * can.width / can.clientWidth);
  o.toBlob(b => download('location_lab_map.png', b), 'image/png'); $('#ex-out').textContent = 'Map saved as PNG.';
}
// minimal GeoTIFF writer: one float32 band, uncompressed, Web Mercator (EPSG:3857), no-data −9999
function writeTiff(arr, w, h, res, x0, y0) {
  const nod = '-9999\0', geo = [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 3857];
  const E = [[256, 4, 1, w], [257, 4, 1, h], [258, 3, 1, 32], [259, 3, 1, 1], [262, 3, 1, 1], [273, 4, 1, 0], [277, 3, 1, 1], [278, 4, 1, h], [279, 4, 1, w * h * 4], [284, 3, 1, 1], [339, 3, 1, 3],
    [33550, 12, 3, [res, res, 0]], [33922, 12, 6, [0, 0, 0, x0, y0, 0]], [34735, 3, geo.length, geo], [42113, 2, nod.length, nod]];
  const ifdOff = 8, ifdLen = 2 + E.length * 12 + 4; let extra = ifdOff + ifdLen; const extOff = {};
  const size = (t, n) => ({ 2: 1, 3: 2, 4: 4, 12: 8 }[t] * n);
  E.forEach(e => { if (size(e[1], e[2]) > 4) { extOff[e[0]] = extra; extra += size(e[1], e[2]); extra += extra % 2; } });
  const dataOff = extra + (8 - extra % 8) % 8, buf = new ArrayBuffer(dataOff + w * h * 4), dv = new DataView(buf);
  dv.setUint16(0, 0x4949); dv.setUint16(2, 42, true); dv.setUint32(4, ifdOff, true); dv.setUint16(ifdOff, E.length, true);
  E.forEach((e, i) => { const p = ifdOff + 2 + i * 12, [tag, type, n, v] = e; dv.setUint16(p, tag, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, n, true);
    const val = tag === 273 ? dataOff : v, at = size(type, n) > 4 ? extOff[tag] : p + 8; if (size(type, n) > 4) dv.setUint32(p + 8, at, true);
    const vals = typeof val === 'string' ? [...val].map(c => c.charCodeAt(0)) : Array.isArray(val) ? val : [val];
    vals.forEach((x, k) => { if (type === 2) dv.setUint8(at + k, x); else if (type === 3) dv.setUint16(at + k * 2, x, true); else if (type === 4) dv.setUint32(at + k * 4, x, true); else dv.setFloat64(at + k * 8, x, true); }); });
  dv.setUint32(ifdOff + 2 + E.length * 12, 0, true); new Float32Array(buf, dataOff, w * h).set(arr); return buf;
}
async function exportTIF() {
  const L = S.last; if (!L) { $('#ex-out').innerHTML = 'No result yet: run Measure (tab 5), Change (8), Water (9), Area by class (11), Classify (12) or the EUCA screen first.'; return; }
  const { g, ch, ok } = L.R, z = g.z + ZO, res = 2 * Math.PI * 6378137 / 2 ** z, ox = g.x0 * TS * res - Math.PI * 6378137, oy = Math.PI * 6378137 - g.y0 * TS * res;
  // crop to the AOI box
  const c0 = Math.max(0, Math.floor(lon2x(g.bbox[0], z) - g.x0 * TS)), c1 = Math.min(g.W, Math.ceil(lon2x(g.bbox[2], z) - g.x0 * TS)), r0 = Math.max(0, Math.floor(lat2y(g.bbox[3], z) - g.y0 * TS)), r1 = Math.min(g.H, Math.ceil(lat2y(g.bbox[1], z) - g.y0 * TS)), w = c1 - c0, h = r1 - r0;
  const arr = new Float32Array(w * h); for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const k = (r + r0) * g.W + c + c0; arr[r * w + c] = ok[k] ? ch[L.band][k] : -9999; }
  const buf = writeTiff(arr, w, h, res, ox + c0 * res, oy - r0 * res); download(L.name + '.tif', new Blob([buf], { type: 'image/tiff' }));
  $('#ex-out').innerHTML = `Saved <b>${L.name}.tif</b>: ${w} × ${h} pixels of ${res.toFixed(1)} m (Web Mercator, EPSG:3857), no-data −9999.${L.classes ? '<br>Class codes: ' + L.classes.map((c, i) => `${i} = ${c}`).join(', ') : ''}`;
}
function exportCSV() { if (!TSS.pts.some(p => p.s.length)) { $('#ex-out').textContent = 'Click places in tab 7 first.'; return; } const rows = ['place,lat,lon,date,ndvi,ndmi']; TSS.pts.forEach((p, i) => p.s.forEach(x => rows.push([i + 1, p.ll[1].toFixed(5), p.ll[0].toFixed(5), new Date(x.t).toISOString().slice(0, 10), x.ndvi.toFixed(4), x.ndmi.toFixed(4)].join(',')))); download('ndvi_time_series.csv', new Blob([rows.join('\n')], { type: 'text/csv' })); $('#ex-out').textContent = 'Time series saved as CSV.'; }
function exportPts() { if (!CS.pts.length) { $('#ex-out').textContent = 'Add examples in tab 12 first.'; return; } download('training_points.geojson', new Blob([JSON.stringify(FC(CS.pts.map(p => ({ type: 'Feature', properties: { class: CS.cls[p.c][0], class_id: p.c }, geometry: { type: 'Point', coordinates: p.ll } }))))], { type: 'application/geo+json' })); $('#ex-out').textContent = 'Training points saved as GeoJSON.'; }


// ======================================================================
// Managers' toolkit: resolution, sensors, cloud-native speed, open data, Places, embeddings, cases
// ======================================================================
let GKEY = null, GSESS = null; // Google key lives only in this variable (never stored)
function askKey() { return new Promise(res => { const m = $('#keybox'); m.hidden = false; $('#kb-in').value = ''; $('#kb-in').focus(); const done = v => { m.hidden = true; $('#kb-ok').onclick = $('#kb-cancel').onclick = null; res(v); }; $('#kb-ok').onclick = () => { const v = $('#kb-in').value.trim(); $('#kb-in').value = ''; if (v) { GKEY = v; GSESS = null; keyStatus(); CTX.goo = {}; setTimeout(loadContext, 0); } done(GKEY); }; $('#kb-cancel').onclick = () => done(GKEY); }); }
function keyStatus() { $('#pl-ks').textContent = GKEY ? 'Key held in this tab only (until reload).' : 'No key in this tab.'; }
async function needKey() { return GKEY || await askKey(); }
async function googleTiles() {
  if (!await needKey()) throw new Error('a Google Maps Platform key is needed for Google imagery');
  if (!GSESS) { const r = await fetch(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(GKEY)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mapType: 'satellite', language: 'en-US', region: 'IN' }) }); const j = await r.json(); if (!r.ok) throw new Error('Google refused the key: ' + (j.error?.message || r.status)); GSESS = j.session; }
  return `https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${GSESS}&key=${encodeURIComponent(GKEY)}`;
}
const GOOATTR = 'Imagery © Google, Google Maps Platform (view only)';
const SITES = [{ n: 'Car yard, Chennai', ll: [80.0086, 12.9957], z: 16.4 }, { n: 'Maruti Manesar plant', ll: [76.9000, 28.3640], z: 15.6 }, { n: 'Mill, Songadh', ll: [73.5745, 21.2085], z: 15.6 }, { n: 'DLF Cyber City', ll: [77.0888, 28.4950], z: 15.8 }, { n: 'Mundra port', ll: [69.7155, 22.7420], z: 14.8 }];
function siteChips(sel, after) { $(sel).innerHTML = SITES.map((s, i) => `<button class="ga-chip" data-i="${i}">${s.n}</button>`).join(''); $$(sel + ' button').forEach(b => b.onclick = () => { const s = SITES[+b.dataset.i]; const d = 0.03; setAOI([s.ll[0] - d, s.ll[1] - d, s.ll[0] + d, s.ll[1] + d]); map.jumpTo({ center: s.ll, zoom: s.z }); after && after(); }); }
async function landsatURL(params, { d0 = S.d0, d1 = S.d1, cloud = 30 } = {}) { const id = await mosaic('landsat-c2-l2', d0, d1, { cloud, extra: [{ op: 'in', args: [{ property: 'platform' }, ['landsat-8', 'landsat-9']] }] }); return mosaicURL(id, { collection: 'landsat-c2-l2', ...params, pixel_selection: 'median', skipcovered: 'false', exitwhenfull: 'false', items_limit: 6 }); }
function pixelGrid(m) { // grid of the sensor's pixels around the map centre
  if (!map.getSource('pgrid')) { map.addSource('pgrid', { type: 'geojson', data: FC([]) }); map.addLayer({ id: 'pgrid', type: 'line', source: 'pgrid', paint: { 'line-color': '#ffd400', 'line-width': 0.9, 'line-opacity': 0.6 } }); }
  if (!m) { map.getSource('pgrid').setData(FC([])); return; }
  const c = map.getCenter(), kx = 111320 * Math.cos(c.lat * Math.PI / 180), ky = 110570, n = Math.min(14, Math.max(4, Math.round(420 / m))), x0 = Math.floor(c.lng * kx / m) * m, y0 = Math.floor(c.lat * ky / m) * m, L = [];
  for (let i = -n; i <= n; i++) { L.push([[(x0 + i * m) / kx, (y0 - n * m) / ky], [(x0 + i * m) / kx, (y0 + n * m) / ky]]); L.push([[(x0 - n * m) / kx, (y0 + i * m) / ky], [(x0 + n * m) / kx, (y0 + i * m) / ky]]); }
  map.getSource('pgrid').setData(FC(L.map(co => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: co } }))));
}

// ---------- 13 resolution ----------
let RE = { s: 's2' };
const RES = {
  ls: { m: 30, n: 'Landsat 8/9 (NASA/USGS)', t: 'Every 8 days with two satellites, free since 1972 (archive), 11 bands incl. thermal.', tell: 'A yard is a grey block; you can see that it exists and roughly its size, not what is parked in it.' },
  s2: { m: 10, n: 'Sentinel-2 (ESA)', t: 'Every 5 days, free, 13 bands.', tell: 'You can see rows of parked vehicles as texture and measure how much of the yard is filled, but not count cars.' },
  esri: { m: 0.5, n: 'Esri World Imagery (Maxar and others)', t: 'A mosaic of the best sub-metre images, often one or more years old; dates vary by place.', tell: 'Individual vehicles, buildings and trucks are visible: you could count cars by eye, at one moment in time.' },
  goo: { m: 0.3, n: 'Google satellite (Maxar, Airbus and others)', t: 'Mixed dates; viewing only under Google terms: no tracing or machine learning on it.', tell: 'Cars, colours, rooftops and shadows are sharp. Use it to check and illustrate, then measure with open data.' } };
TABFN.res = () => guard(async () => {
  const r = RES[RE.s], my = RE.tok = (RE.tok || 0) + 1; let url, attr;
  if (RE.s === 'ls') url = await landsatURL({ assets: ['red', 'green', 'blue'], rescale: Array(3).fill('7273,16364'), nodata: 0 }, { cloud: 40 });
  else if (RE.s === 's2') url = await s2URL(s2.tc());
  else if (RE.s === 'esri') { url = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'; attr = 'Esri World Imagery: Esri, Maxar, Earthstar Geographics'; }
  else { url = await googleTiles(); attr = GOOATTR; }
  if (my !== RE.tok) return; setTiles('main', url, { attr, maxzoom: RE.s === 'goo' || RE.s === 'esri' ? 20 : 18, minzoom: 0 });
  pixelGrid($('#re-grid').checked && r.m >= 10 ? r.m : null);
  legend(`<b>${r.n}</b>pixel ≈ ${r.m} m${r.m >= 10 ? '<br><span style="color:#b08900">■</span> yellow grid = this sensor\'s pixels' : ''}`);
  $('#re-out').innerHTML = `<b>${r.n}</b> · pixel about <b>${r.m} m</b>. ${r.t}<br><b>What a manager can tell here:</b> ${r.tell}<br><span class="ga-small">At 10 m one pixel covers 100 m²: two parked cars. At 0.3 m a car is about 15 × 6 pixels.</span>`;
}, '#re-out');

// ---------- 14 sensors ----------
let SE = { s: 'tc' };
const SENS = {
  tc: ['True colour (visible light)', 'What the eye sees: Sentinel-2 red, green, blue.', 'Site checks, construction progress, yard fill, competitor sites, insurance before/after.'],
  nir: ['Near-infrared (NIR)', 'Plants reflect NIR strongly; shown as red.', 'Crop health and yield forecasts (agri-input firms, lenders), plantation and forest supply, green cover of campuses.'],
  swir: ['Short-wave infrared (SWIR)', 'Water in leaves and soil, minerals, burn scars, built-up surfaces.', 'Irrigation and drought stress, mining, fire damage claims, urban sprawl and construction materials.'],
  lst: ['Thermal infrared: land surface temperature', 'Heat given off by the ground (Landsat band 10), in °C.', 'Factory and furnace activity, urban heat (worker health, cooling loads, real estate), crop water stress, data-centre siting.'],
  nl: ['Night lights (VIIRS)', 'Visible light emitted at night by towns, roads and industry.', 'Economic activity and electrification where statistics are thin; retail expansion, occupancy of new townships, outage detection.'],
  sar: ['Radar (Sentinel-1 synthetic aperture radar)', 'Microwaves it sends itself: works through clouds, day and night; metal and buildings are bright.', 'Monsoon flood extent, parked vehicles and containers, ships, construction progress, ground movement (with interferometry).'],
  no2: ['Nitrogen dioxide (Sentinel-5P TROPOMI)', 'Air pollution from fuel burning, about 5 km pixels, daily.', 'Nowcasting industrial and traffic activity (economists used it in COVID lockdowns), ESG and compliance monitoring.'] };
TABFN.sens = () => guard(async () => {
  setImage('img', null); $$('#se-fx button').forEach(b => b.classList.remove('on'));
  const k = SE.s, my = SE.tok = (SE.tok || 0) + 1; $('#se-drow').hidden = !['no2', 'nl'].includes(k); let leg = '';
  const z = map.getZoom(); if (k === 'nl' && z > 10) map.setZoom(9.5); else if (k === 'no2' && z > 7) map.setZoom(6.5); else if (!['nl', 'no2'].includes(k) && z < 10) map.setZoom(13);
  const stale = () => my !== SE.tok; const _set = setTiles; const setTiles_ = (a, b, c) => { if (!stale()) _set(a, b, c); };
  if (['nl', 'no2'].includes(k)) _set('main', null); else _set('over', null);
  if (k === 'tc') { setTiles_('main', await s2URL(s2.tc())); leg = '<b>True colour</b>Sentinel-2'; }
  if (k === 'nir') { setTiles_('main', await s2URL(s2.rgb(COMP.fc))); leg = `<b>Near-infrared false colour</b>${sw('#d7301f', 'Healthy plants (high NIR)')}${sw('#4a6fa5', 'Built-up')}${sw('#111', 'Water')}`; }
  if (k === 'swir') { setTiles_('main', await s2URL(s2.rgb(COMP.sw))); leg = `<b>Short-wave infrared composite</b>${sw('#c2569c', 'Built-up, bare, dry')}${sw('#4caf50', 'Vegetation')}${sw('#111', 'Water')}`; }
  if (k === 'lst') { const y = +S.d1.slice(0, 4); setTiles_('main', await landsatURL({ expression: 'lwir11*0.00341802+149.0-273.15', asset_as_band: true, rescale: '20,55', colormap_name: 'inferno', nodata: 0 }, { d0: `${y}-04-01`, d1: `${y}-05-31`, cloud: 20 }), { attr: 'Landsat 8/9 Collection 2 surface temperature, NASA/USGS · Microsoft Planetary Computer' }); leg = `<b>Land surface temperature, Apr–May ${y}</b><div class="ramp" style="background:linear-gradient(90deg,#000004,#56106e,#bb3754,#f98c0a,#fcffa4)"></div><div class="rl"><span>20 °C</span><span>37 °C</span><span>55 °C</span></div>`; }
  if (k === 'nl') { const d = $('#se-d').value; setTiles_('over', CFG.gibs(d ? 'dnb' : 'bm2016', d), { maxzoom: 8, attr: 'NASA Black Marble / VIIRS via NASA GIBS', opacity: 0.95 }); leg = `<b>Night lights ${d || '2016'}</b><div class="ramp" style="background:linear-gradient(90deg,#000,#ffe08a,#fff)"></div><div class="rl"><span>dark</span><span>bright</span></div>`; }
  if (k === 'sar') { const id = await mosaic('sentinel-1-rtc', S.d0, S.d1, {}); setTiles_('main', mosaicURL(id, { collection: 'sentinel-1-rtc', ...CFG.s1.vv, pixel_selection: 'median', skipcovered: 'false', exitwhenfull: 'false', items_limit: 6 }), { attr: 'Contains modified Copernicus Sentinel-1 data · Microsoft Planetary Computer (RTC)' }); leg = '<b>Radar VV (dB)</b><div class="ramp" style="background:linear-gradient(90deg,#000,#fff)"></div><div class="rl"><span>−25 smooth</span><span>0 metal, buildings</span></div>'; }
  if (k === 'no2') { const d = $('#se-d').value || '2024-11-20'; setTiles_('over', `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/TROPOMI_L2_Nitrogen_Dioxide_Tropospheric_Column/default/${d}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`, { maxzoom: 6, attr: 'Copernicus Sentinel-5P TROPOMI NO₂ via NASA GIBS', opacity: 0.75 }); leg = `<b>Tropospheric NO₂, ${d}</b><div class="ramp" style="background:linear-gradient(90deg,#fff7bc,#fec44f,#ec7014,#cc4c02,#8c2d04)"></div><div class="rl"><span>low</span><span>high</span></div><div class="ga-small">daily overpass; gaps = cloud or no data</div>`; }
  if (stale()) return; legend(leg); const [t, m, v] = SENS[k];
  $('#se-out').innerHTML = `<b>${t}</b><br><b>Measures:</b> ${m}<br><b>Business value:</b> ${v}`;
}, '#se-out');


// ---------- 14b beyond-optical ready-made layers ----------
const FXRAMP = { YlOrRd: '#ffffcc,#fed976,#fd8d3c,#e31a1c,#800026', magma: '#000004,#51127c,#b73779,#fc8961,#fcfdbf', RdBu: '#b2182b,#ef8a62,#f7f7f7,#67a9cf,#2166ac', YlGnBu: '#ffffd9,#c7e9b4,#41b6c4,#225ea8,#081d58', Greens: '#f7fcf5,#c7e9c0,#74c476,#238b45,#00441b' };
const FX = [
  ['no2_tropomi_india_2024-01', 'NO₂ over India, Jan 2024', 'Nitrogen dioxide in the lower air, measured by Sentinel-5P TROPOMI from how the gas absorbs blue light. Hot spots mark coal power (Singrauli, Korba, Talcher) and city traffic (Delhi). Business use: emissions monitoring, ESG screening, verifying a plant is running.', 'Tropospheric NO₂ (10¹⁵ molecules/cm²)', ['0', '12+']],
  ['night_lights_india_2014_jan-mar', 'Night lights 2014', 'VIIRS Day/Night Band, median of about 25 moonlight-corrected nights, Jan–Mar 2014. Compare with 2024.', 'Radiance (nW/cm²/sr, log scale)', ['0.5', '40+']],
  ['night_lights_india_2024_jan-mar', 'Night lights 2024', 'The same view ten years later: new light along highways, in eastern Uttar Pradesh and Bihar, and around industrial corridors. Business use: proxy for electrification, economic activity and new settlements where statistics are slow.', 'Radiance (nW/cm²/sr, log scale)', ['0.5', '40+']],
  ['grace_tws_trend_2003-2021_nw_india', 'Groundwater loss (GRACE)', 'GRACE and GRACE-FO weigh water by measuring tiny changes in Earth\'s gravity between two satellites. Red = water lost each year, 2003–2021; Punjab and Haryana lose several centimetres of water a year. Business use: water risk for agriculture, beverages, textiles, data centres.', 'Trend in total water storage (cm per year)', ['−4', '+4']],
  ['smap_rootzone_soil_moisture_2024-05-31', 'Soil moisture, 31 May 2024', 'SMAP listens to microwaves the soil gives off; wet soil is "colder". End of the dry season: most of north and central India is dry.', 'Root-zone soil moisture (m³/m³)', ['0.05', '0.45']],
  ['smap_rootzone_soil_moisture_2024-08-31', 'Soil moisture, 31 Aug 2024', 'Three months later the monsoon has soaked the same ground. Business use: crop insurance triggers, sowing advice, commodity forecasts.', 'Root-zone soil moisture (m³/m³)', ['0.05', '0.45']],
  ['delhi_lst_landsat8_2024-05-27', 'Delhi heat, 27 May 2024', 'Landsat 8 thermal band turned into land surface temperature during the May 2024 heatwave. Bare land, airports and factory roofs reach 50–56 °C; the Yamuna and tree-lined Lutyens\' Delhi stay 4–15 °C cooler. Business use: cooling demand, heat risk for workers and insurers, siting cold chains.', 'Land surface temperature (°C)', ['38', '56']],
  ['gedi_canopy_height_rh100_sabah', 'Tree height by laser (GEDI)', 'GEDI on the Space Station fires laser pulses and times the echo from the canopy top and the ground. Sabah, Borneo: rainforest stands 2–3 times taller than oil palm next to it. Business use: forest carbon, deforestation-free supply chains (EUDR).', 'Canopy height (m)', ['0', '45']],
  ['canopy_height_1m_tabin_sabah', 'Tree height at 1 m (Tabin)', 'A 1 m global canopy-height map trained on airborne laser, zoomed on the edge of Tabin Wildlife Reserve and oil palm estates.', 'Canopy height (m)', ['0', '45']]];
let FXM = null;
async function showFx(i) {
  if (!FXM) FXM = Object.fromEntries((await (await fetch('frontier/manifest.json?v=1')).json()).map(e => [e.file, e]));
  const [f, t, txt, lab, rng] = FX[i], m = FXM[f + '.png'], c = m.corners_lonlat, b = m.bbox, id = 'r-img';
  setTiles('over', null); if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id);
  map.addSource(id, { type: 'image', url: 'frontier/' + f + '.png?v=1', coordinates: [c.nw, c.ne, c.se, c.sw] });
  map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0.9, 'raster-resampling': 'linear', 'raster-fade-duration': 0 } }, map.getLayer('r-over') ? 'r-over' : 'foot-fill');
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, duration: 0 });
  legend(`<b>${lab}</b><div class="ramp" style="background:linear-gradient(90deg,${FXRAMP[m.colormap] || '#000,#fff'})"></div><div class="rl"><span>${rng[0]}</span><span>${rng[1]}</span></div>`);
  $$('#se-fx button').forEach(x => x.classList.toggle('on', +x.dataset.i === i)); $$('#se-s button').forEach(x => x.classList.remove('on'));
  $('#se-out').innerHTML = `<b>${t}</b><br>${txt}<br><span class="ga-small">Source: ${m.credit}</span>`;
}
// ---------- 15 cloud-native speed ----------
async function speedTest() {
  const [w, s, e, n] = S.bbox, cx_ = (w + e) / 2, cy = (s + n) / 2, dx = 2.5 / (111.32 * Math.cos(cy * Math.PI / 180)), dy = 2.5 / 110.57, box = [cx_ - dx, cy - dy, cx_ + dx, cy + dy];
  const R = []; const out = $('#sp-out'); busy(true, 'Searching the catalogue…');
  let t = performance.now(); const sr = await fetch('https://earth-search.aws.element84.com/v1/search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ collections: ['sentinel-2-l2a'], intersects: { type: 'Point', coordinates: [cx_, cy] }, datetime: `${iso(new Date(Date.now() - 120 * 864e5))}T00:00:00Z/${iso(TODAY)}T23:59:59Z`, limit: 1, query: { 'eo:cloud_cover': { lt: 15 } }, sortby: [{ field: 'properties.datetime', direction: 'desc' }] }) });
  const stxt = await sr.text(); R.push(['STAC search (find the scene)', performance.now() - t, stxt.length, 'cn']); const it = JSON.parse(stxt).features[0]; if (!it) throw new Error('no clear scene in the last 120 days here');
  const bands = ['red', 'green', 'blue', 'nir'], hrefs = bands.map(b => it.assets[b].href);
  busy(true, 'Asking file sizes…'); const sizes = await Promise.all(hrefs.map(async h => +(await fetch(h, { method: 'HEAD' })).headers.get('content-length')));
  const total = sizes.reduce((a, b) => a + b, 0);
  busy(true, 'Measuring your download speed (8 MB)…'); t = performance.now(); const smp = await (await fetch(hrefs[0], { headers: { Range: 'bytes=0-8388607' } })).arrayBuffer(); const mbps = smp.byteLength / ((performance.now() - t) / 1000);
  R.push(['Traditional: download 4 full band files', total / mbps * 1000, total, 'tr']);
  busy(true, 'Reading only my box from the cloud-optimised files…'); let bytes = 0; const of = window.fetch; window.fetch = async (u, o) => { const r = await of(u, o); if (String(u).includes('sentinel-cogs')) { const c = r.clone(); c.arrayBuffer().then(b => bytes += b.byteLength).catch(() => {}); } return r; };
  t = performance.now(); let px = 0;
  try { for (const h of hrefs) { const tif = await GeoTIFF.fromUrl(h, { allowFullFile: false }); const img = await tif.getImage(0); const epsg = img.getGeoKeys().ProjectedCSTypeGeoKey, P = utm(epsg % 100, Math.floor(epsg / 100) === 326); const [ox, oy] = img.getOrigin(), [rx, ry] = img.getResolution(); const [x0, y0] = P.fwd(box[0], box[1]), [x1, y1] = P.fwd(box[2], box[3]); const c0 = Math.max(0, Math.floor((Math.min(x0, x1) - ox) / rx)), c1 = Math.min(img.getWidth(), Math.ceil((Math.max(x0, x1) - ox) / rx)), r0 = Math.max(0, Math.floor((Math.max(y0, y1) - oy) / ry)), r1 = Math.min(img.getHeight(), Math.ceil((Math.min(y0, y1) - oy) / ry)); const ras = await img.readRasters({ window: [c0, r0, c1, r1] }); px = ras.width * ras.height; } }
  finally { window.fetch = of; }
  await new Promise(r => setTimeout(r, 300)); R.push(['Cloud-native: read only my box (4 bands)', performance.now() - t, bytes, 'cn']);
  busy(true, 'Asking a tile server for the same box…'); const g = planGrid(box, 6, 14); const tpl = await s2URL(s2.tc(), { bbox: box }); let tb = 0; t = performance.now(); const tiles = []; for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) tiles.push(tpl.replace('{z}', g.z).replace('{x}', g.x0 + i).replace('{y}', g.y0 + j).replace('@1x.webp', '@2x.webp'));
  await pool(tiles, 6, async u => { const b = await (await fetch(u)).arrayBuffer(); tb += b.byteLength; }); R.push(['Tile server: a ready picture of my box', performance.now() - t, tb, 'ts']);
  busy(false); drawSpeed(R, it, px, total, mbps);
}
function drawSpeed(R, it, px, total, mbps) {
  const col = { tr: '#c00000', cn: '#1f78b4', ts: '#33a02c' }, fb = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : (b / 1e3).toFixed(0) + ' kB', ft = ms => ms > 1000 ? (ms / 1000).toFixed(1) + ' s' : ms.toFixed(0) + ' ms';
  const bars = (k, f, title) => { const mx = Math.log10(Math.max(...R.map(r => r[k])) * 1.3); return `<h3>${title}</h3>` + R.map(r => `<div class="sp-l">${r[0]}</div><div class="sp-b"><i style="width:${Math.max(2, Math.log10(Math.max(1, r[k])) / mx * 100)}%;background:${col[r[3]]}"></i><span>${f(r[k])}</span></div>`).join(''); };
  $('#sp-c').innerHTML = bars(1, ft, 'Time to get the data (log scale)') + bars(2, fb, 'Bytes moved over the internet (log scale)');
  const tr = R.find(r => r[3] === 'tr'), cn = R.find(r => r[0].startsWith('Cloud-native'));
  $('#sp-out').innerHTML = `Scene ${it.id} (${it.properties.datetime.slice(0, 10)}). Your measured speed: <b>${(mbps * 8 / 1e6).toFixed(1)} Mbit/s</b>.<br>Traditional: 4 full files, <b>${fb(total)}</b>, about <b>${ft(tr[1])}</b> (estimated from your speed). Cloud-native: <b>${fb(cn[2])}</b> in <b>${ft(cn[1])}</b> for ${px.toLocaleString('en-IN')} pixels per band — about <b>${Math.round(total / Math.max(1, cn[2]))}×</b> fewer bytes.<br><span class="ga-small">How: the Cloud-Optimized GeoTIFF stores the image in small internal tiles with an index at the start, so an HTTP range request fetches just the tiles under your box. STAC is the shared catalogue standard that tells you which file to open.</span>`;
}
TABFN.speed = () => { const [w, s, e, n] = S.bbox; $('#sp-box').textContent = `5 km × 5 km at ${((s + n) / 2).toFixed(3)}, ${((w + e) / 2).toFixed(3)} (centre of your area)`; };

// ---------- 16 open data ----------
let OD = null;
TABFN.data = () => guard(async () => { if (!OD) OD = await (await fetch('opendata.json?v=2')).json(); drawData(); }, '#da-out');
function drawData() { const q = ($('#da-q').value || '').toLowerCase(); const L = OD.filter(d => !q || JSON.stringify(d).toLowerCase().includes(q)); $('#da-out').innerHTML = `<p class="ga-small">${L.length} of ${OD.length} sources. <span class="rs-tag2">browser-ready</span> = a web page can read it directly (open CORS, no key).</p>` + L.map(d => `<div class="rs-dcard"><b>${d.name}</b>${d.browser ? '<span class="rs-tag2">browser-ready</span>' : '<span class="rs-tag2 no">needs code or key</span>'}<br>${d.what}<br><span class="ga-small">${d.res || ''}${d.years ? ' · ' + d.years : ''}${d.licence ? ' · ' + d.licence : ''}${d.where ? ' · ' + d.where : ''}</span>${d.access ? `<br><code>${d.access}</code>` : ''}${d.note ? `<br><span class="ga-small">${d.note}${d.tested ? ' · checked ' + d.tested.slice(0, 10) : ''}</span>` : ''}</div>`).join(''); }

// ---------- 17 Places + imagery ----------
const PLC = ['#c00000', '#1f78b4', '#33a02c', '#ff7f00', '#6a3d9a', '#b15928'];
let PL = { res: [] };
async function placesSearch() {
  if (!await needKey()) { $('#pl-out').textContent = 'A Google Maps Platform key is needed (Places API enabled).'; return; }
  const q = $('#pl-q').value.trim() || 'car dealer'; const [w, s, e, n] = S.bbox; busy(true, 'Asking Google Places…'); let out = [], tok = null;
  for (let p = 0; p < 3; p++) {
    const body = { textQuery: q, pageSize: 20, locationRestriction: { rectangle: { low: { latitude: s, longitude: w }, high: { latitude: n, longitude: e } } }, ...(tok ? { pageToken: tok } : {}) };
    const r = await fetch('https://places.googleapis.com/v1/places:searchText', { method: 'POST', headers: { 'content-type': 'application/json', 'X-Goog-Api-Key': GKEY, 'X-Goog-FieldMask': 'places.id,places.displayName,places.location,places.primaryTypeDisplayName,places.rating,places.userRatingCount,places.formattedAddress,nextPageToken' }, body: JSON.stringify(body) });
    const j = await r.json(); if (!r.ok) { busy(false); throw new Error('Google Places: ' + (j.error?.message || r.status)); }
    out.push(...(j.places || [])); tok = j.nextPageToken; if (!tok) break; await new Promise(r => setTimeout(r, 600));
  }
  busy(false); PL.res = out.map(p => ({ id: p.id, n: p.displayName?.text || '?', ll: [p.location.longitude, p.location.latitude], type: p.primaryTypeDisplayName?.text || '', rating: p.rating, cnt: p.userRatingCount || 0, addr: p.formattedAddress || '' })); PL.q = q; drawPlaces();
}
function drawPlaces() {
  const R = PL.res; map.getSource('pts').setData(FC(R.map((p, i) => ({ type: 'Feature', properties: { col: p.ndbi != null ? (p.ndbi > 0 ? '#c00000' : p.ndvi > 0.4 ? '#1b7837' : '#ff7f00') : '#c00000', n: i < 25 ? p.n.slice(0, 28) : '' }, geometry: { type: 'Point', coordinates: p.ll } }))));
  const types = {}; R.forEach(p => types[p.type || 'other'] = (types[p.type || 'other'] || 0) + 1);
  const km2 = bboxKm(S.bbox).reduce((a, b) => a * b, 1), rated = R.filter(p => p.rating), avg = rated.length ? rated.reduce((s, p) => s + p.rating, 0) / rated.length : NaN;
  legend(`<b>Google Places: “${PL.q}”</b>${R.some(p => p.ndbi != null) ? sw('#c00000', 'Built-up around it (NDBI > 0)') + sw('#ff7f00', 'Mixed') + sw('#1b7837', 'Green around it (NDVI > 0.4)') : sw('#c00000', 'Place')}`);
  $('#pl-out').innerHTML = `<b>${R.length}</b> places in ${km2.toFixed(0)} km² (${(R.length / km2).toFixed(2)} per km²); average rating ${fmt(avg, 1)} from ${R.reduce((s, p) => s + p.cnt, 0).toLocaleString('en-IN')} reviews. ${Object.entries(types).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${v}`).join(' · ')}
  <div class="ga-row"><button id="pl-score" class="ga-ghostbtn">Score each place from the satellite (NDVI, NDBI)</button></div>
  <table><tr><th>Place</th><th class="n">Rating</th><th class="n">Reviews</th>${R.some(p => p.ndbi != null) ? '<th class="n">NDVI</th><th class="n">NDBI</th>' : ''}</tr>${R.slice(0, 20).map(p => `<tr><td>${p.n}<br><span class="ga-small">${p.type}</span></td><td class="n">${fmt(p.rating, 1)}</td><td class="n">${p.cnt}</td>${p.ndbi != null ? `<td class="n">${fmt(p.ndvi)}</td><td class="n">${fmt(p.ndbi)}</td>` : ''}</tr>`).join('')}</table>
  <p class="ga-small">Places data © Google. Fusion idea: Places tells you what each site is; the satellite tells you how built-up, green or busy its surroundings are, and how that changes over time.</p>`;
  $('#pl-score').onclick = () => guard(scorePlaces, '#pl-out');
}
async function scorePlaces() {
  const R = PL.res.slice(0, 20); let n = 0; busy(true, 'Reading Sentinel-2 at each place…');
  await pool(R, 4, async p => { const v = await pointValues(p.ll, ['B04', 'B08', 'B11'], { cloud: 30 }).catch(() => null); n++; $('#pl-prog').textContent = `${n} of ${R.length}`; if (v) { p.ndvi = (v.B08 - v.B04) / (v.B08 + v.B04); p.ndbi = (v.B11 - v.B08) / (v.B11 + v.B08); } });
  busy(false); $('#pl-prog').textContent = ''; drawPlaces();
}
TABFN.places = () => { keyStatus(); if (PL.res.length) drawPlaces(); if (!isS2Main() && !$('#pl-goo').checked) guard(async () => setTiles('main', await s2URL(s2.tc())), '#pl-out'); };

// ---------- 18 embeddings ----------
let EM = { v: 'pca' };
function embRes(bbox, want) { const [kx, ky] = bboxKm(bbox); let r = want; while ((kx * 1000 / r) * (ky * 1000 / r) > 2.6e5) r *= 2; return r; }
async function readEmb(year, bbox, res) { return readMosaic(year, bbox, res, m => busy(true, `Reading ${year} embeddings (${m})…`)); }
function cornersOf(R) { const C = R.corners; return R.flip ? [C[3], C[2], C[1], C[0]] : [C[0], C[1], C[2], C[3]]; }
function showEmbCanvas(rgba, R) {
  const cvs = document.createElement('canvas'); cvs.width = R.w; cvs.height = R.h; const x = cvs.getContext('2d'); const im = x.createImageData(R.w, R.h); im.data.set(rgba); x.putImageData(im, 0, 0);
  if (R.flip) { const c2 = document.createElement('canvas'); c2.width = R.w; c2.height = R.h; const y = c2.getContext('2d'); y.translate(0, R.h); y.scale(1, -1); y.drawImage(cvs, 0, 0); x.clearRect(0, 0, R.w, R.h); x.drawImage(c2, 0, 0); }
  const id = 'r-img'; if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id);
  map.addSource(id, { type: 'image', url: cvs.toDataURL(), coordinates: cornersOf(R) }); map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0.9, 'raster-resampling': 'nearest' } }, map.getLayer('r-over') ? 'r-over' : 'foot-fill');
}
async function runEmb() {
  const ya = +$('#em-a').value, yb = +$('#em-b').value, res = embRes(S.bbox, +$('#em-r').value); busy(true, `Reading ${ya} embeddings…`); const t0 = performance.now();
  const A = await readEmb(ya, S.bbox, res); busy(true, `Reading ${yb} embeddings…`); const B = await readEmb(yb, S.bbox, res); busy(false);
  const w = Math.min(A.w, B.w), h = Math.min(A.h, B.h), crop = R => { if (R.w === w && R.h === h) return R.X; const Y = new Float32Array(w * h * R.D); for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) for (let d = 0; d < R.D; d++) Y[(r * w + c) * R.D + d] = R.X[(r * R.w + c) * R.D + d]; return Y; };
  const XA = crop(A), XB = crop(B); A.X = null; B.X = null; EM = { ...EM, B: { ...B, w, h }, XA, XB, w, h, D: B.D, ya, yb, res, secs: (performance.now() - t0) / 1000 }; EM.pca = pcaRGB(EM.XB, EM.D); EM.chg = cosineChange(EM.XA, EM.XB, EM.D); EM.sim = null; drawEmb();
}
function drawEmb() {
  if (!EM.XB) return; const n = EM.w * EM.h, rgba = new Uint8ClampedArray(n * 4);
  if (EM.v === 'pca') rgba.set(EM.pca.rgb);
  else { const arr = EM.v === 'chg' ? EM.chg : EM.sim; if (!arr) { $('#em-out').innerHTML = 'Click a place on the map: every pixel is coloured by how much it looks like that place, in all 64 dimensions.'; return; } const vals = Array.from(arr).filter(v => !isNaN(v)).sort((a, b) => a - b), lo = EM.v === 'sim' ? vals[Math.floor(vals.length * 0.05)] : 0, hi = EM.v === 'chg' ? Math.max(0.05, vals[Math.floor(vals.length * 0.98)]) : vals[vals.length - 1]; const pal = EM.v === 'chg' ? PALS.magma : PALS.viridis;
    for (let i = 0; i < n; i++) { const v = arr[i]; if (isNaN(v)) continue; const t = (v - lo) / (hi - lo || 1), c = rampC(EM.v === 'chg' ? [...pal].reverse() : pal, t); rgba[i * 4] = c[0]; rgba[i * 4 + 1] = c[1]; rgba[i * 4 + 2] = c[2]; rgba[i * 4 + 3] = 235; } }
  showEmbCanvas(rgba, EM.B);
  const vals = Array.from(EM.chg).filter(v => !isNaN(v)).sort((a, b) => a - b), q = p => vals[Math.floor(vals.length * p)], ha = EM.res * EM.res / 1e4;
  legend({ pca: `<b>AlphaEarth ${EM.yb}: three summaries as colour</b>similar colour = similar place (all seasons, optical + radar)`, chg: `<b>Change ${EM.ya} → ${EM.yb} (1 − cosine similarity)</b><div class="ramp" style="background:linear-gradient(90deg,#fcfdbf,#fc8961,#b73779,#51127c,#000004)"></div><div class="rl"><span>same</span><span>very different</span></div>`, sim: `<b>Look-alikes of the clicked place</b><div class="ramp" style="background:${rampCSS('viridis')}"></div><div class="rl"><span>unlike</span><span>most alike</span></div>` }[EM.v]);
  $('#em-out').innerHTML = `${EM.w} × ${EM.h} pixels of ${EM.res} m × 64 numbers × 2 years, read straight from the open files in ${EM.secs.toFixed(1)} s${EM.res > +$('#em-r').value ? ` (pixel enlarged from ${$('#em-r').value} m to keep the download small; draw a smaller box for more detail)` : ''}.<br>Change ${EM.ya}→${EM.yb}: median ${fmt(q(0.5), 3)}; <b>${fmtHa(vals.filter(v => v > 0.3).length * ha)}</b> changed strongly (above 0.3).${EM.simTxt ? '<br>' + EM.simTxt : ''}<br><span class="ga-small"><b>Why it matters for a KPI:</b> an index like NDVI captures one property (greenness). A business outcome (sales, inventory, plantation yield, project progress) depends on many. Embeddings carry those many properties at once, so a model built on them usually explains more of the KPI than indices alone. Test it: tab 12, tick “add embeddings”.</span>`;
}
function embClick(ll) {
  if (!EM.XB) return; const R = EM.B, [x, y] = R.P.fwd(ll[0], ll[1]), c = Math.floor((x - R.origin[0]) / R.res[0]) - R.c0, r = Math.floor((y - R.origin[1]) / R.res[1]) - R.r0; if (c < 0 || r < 0 || c >= EM.w || r >= EM.h) return;
  const i = r * EM.w + c, D = EM.D, X = EM.XB, s = new Float32Array(EM.w * EM.h); for (let k = 0; k < s.length; k++) { let ab = 0, aa = 0, bb = 0; if (isNaN(X[k * D])) { s[k] = NaN; continue; } for (let d = 0; d < D; d++) { ab += X[k * D + d] * X[i * D + d]; aa += X[k * D + d] ** 2; bb += X[i * D + d] ** 2; } s[k] = ab / Math.sqrt(aa * bb); }
  EM.sim = s; const n90 = Array.from(s).filter(v => v > 0.9).length; EM.simTxt = `Look-alikes (similarity above 0.9): <b>${fmtHa(n90 * EM.res * EM.res / 1e4)}</b> in your box.`; EM.v = 'sim'; segOn('#em-v', 'sim');
  map.getSource('pts').setData(FC([{ type: 'Feature', properties: { col: '#ffd400', n: 'reference' }, geometry: { type: 'Point', coordinates: ll } }])); drawEmb();
}
TABFN.emb = () => { if (EM.XB) drawEmb(); else if (!isS2Main()) guard(async () => setTiles('main', await s2URL(s2.tc())), '#em-out'); };
// embeddings as classifier inputs: first 8 principal components sampled onto the analysis grid
async function embFeatures(g, prog) {
  const yr = Math.min(2025, +seasons().dry[0].slice(0, 4)), res = embRes(g.bbox, 20); prog(`reading AlphaEarth ${yr} at ${res} m…`); const R = await readEmb(yr, g.bbox, res);
  const n = R.w * R.h, D = R.D, K = 8; const mu = new Float64Array(D); let cnt = 0; for (let i = 0; i < n; i++) { if (isNaN(R.X[i * D])) continue; cnt++; for (let d = 0; d < D; d++) mu[d] += R.X[i * D + d]; } for (let d = 0; d < D; d++) mu[d] /= Math.max(1, cnt);
  const C = Array.from({ length: D }, () => new Array(D).fill(0)), step = Math.max(1, Math.floor(n / 15000)); for (let i = 0; i < n; i += step) { if (isNaN(R.X[i * D])) continue; for (let a = 0; a < D; a++) { const za = R.X[i * D + a] - mu[a]; for (let b = a; b < D; b++) C[a][b] += za * (R.X[i * D + b] - mu[b]); } } for (let a = 0; a < D; a++) for (let b = 0; b < a; b++) C[a][b] = C[b][a];
  const V = symEigK(C, K); const PC = Array.from({ length: K }, () => new Float32Array(n)); for (let i = 0; i < n; i++) for (let k = 0; k < K; k++) { let s_ = 0; for (let d = 0; d < D; d++) s_ += V[k][d] * (R.X[i * D + d] - mu[d]); PC[k][i] = s_; }
  prog('placing embeddings on the analysis grid…'); await tick(); const N = g.W * g.H, F = Array.from({ length: K }, () => new Float32Array(N).fill(NaN));
  for (let i = 0; i < N; i++) { const [lo, la] = pixLL(g, i), [x, y] = R.P.fwd(lo, la), c = Math.floor((x - R.origin[0]) / R.res[0]) - R.c0, r = Math.floor((y - R.origin[1]) / R.res[1]) - R.r0; if (c < 0 || r < 0 || c >= R.w || r >= R.h) continue; const j = r * R.w + c; for (let k = 0; k < K; k++) F[k][i] = PC[k][j]; }
  return { F, names: Array.from({ length: K }, (_, k) => `embedding summary ${k + 1}`) };
}
function symEigK(M, k) { const n = M.length; let V = Array.from({ length: k }, (_, i) => Array.from({ length: n }, (_, j) => Math.sin(i * 7.1 + j * 1.3 + 0.3))); const mul = v => { const o = new Array(n).fill(0); for (let i = 0; i < n; i++) { let s_ = 0; for (let j = 0; j < n; j++) s_ += M[i][j] * v[j]; o[i] = s_; } return o; }; for (let it = 0; it < 80; it++) { V = V.map(mul); for (let i = 0; i < k; i++) { for (let j = 0; j < i; j++) { let d = 0; for (let t = 0; t < n; t++) d += V[i][t] * V[j][t]; for (let t = 0; t < n; t++) V[i][t] -= d * V[j][t]; } const nn = Math.sqrt(V[i].reduce((s_, x) => s_ + x * x, 0)) || 1; V[i] = V[i].map(x => x / nn); } } return V; }

// ---------- AOI from an uploaded GeoJSON ----------
async function loadBoundary(file) {
  const gj = JSON.parse(await file.text()); const feats = gj.type === 'FeatureCollection' ? gj.features : gj.type === 'Feature' ? [gj] : [{ type: 'Feature', geometry: gj, properties: {} }];
  const rings = []; feats.forEach(f => { const g = f.geometry; if (!g) return; if (g.type === 'Polygon') rings.push(...g.coordinates); if (g.type === 'MultiPolygon') g.coordinates.forEach(p => rings.push(...p)); });
  if (!rings.length) throw new Error('no polygon in this file');
  let w = 180, s = 90, e = -180, n = -90; rings.forEach(r => r.forEach(([x, y]) => { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }));
  setAOI([w, s, e, n], true); S.poly = rings; map.getSource('aoi').setData(FC(rings.map(r => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [r] } }))));
  $('#aoi-info').innerHTML += ` · <b>${file.name}</b>: ${rings.length} ring${rings.length > 1 ? 's' : ''}; analyses count only pixels inside it.`;
}


// ---------- C1 competitor yards and C2 project monitoring (case data in cases/) ----------
const CASE = { yards: { d: null, i: 0, q: null, v: 'tc' }, pm: { d: null, i: 5, q: null, v: 'tc' } };
const qRange = q => { const y = +q.slice(0, 4), k = +q[5]; const m0 = (k - 1) * 3 + 1, m1 = m0 + 2, last = new Date(Date.UTC(y, m1, 0)).getUTCDate(); return [`${y}-${String(m0).padStart(2, '0')}-01`, `${y}-${String(m1).padStart(2, '0')}-${last}`]; };
function caseLayer(fc) {
  if (!map.getSource('case')) { map.addSource('case', { type: 'geojson', data: FC([]) }); map.addLayer({ id: 'case-line', type: 'line', source: 'case', paint: { 'line-color': ['coalesce', ['get', 'col'], '#ffd400'], 'line-width': ['coalesce', ['get', 'w'], 3], 'line-dasharray': [2, 1] } }); map.addLayer({ id: 'case-lab', type: 'symbol', source: 'case', layout: { 'text-field': ['coalesce', ['get', 'n'], ''], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-offset': [0, -1.2] }, paint: { 'text-color': '#fff', 'text-halo-color': '#14213d', 'text-halo-width': 1.6 } }); }
  map.getSource('case').setData(fc);
}
function polyBBox(rings) { let w = 180, s = 90, e = -180, n = -90; rings.flat(Infinity).forEach((v, i, a) => { if (i % 2) return; const x = a[i], y = a[i + 1]; w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }); return [w, s, e, n]; }
async function caseImagery(C, ll, pad) {
  const q = C.q, [d0, d1] = qRange(q), b = [ll[0] - pad, ll[1] - pad, ll[0] + pad, ll[1] + pad]; let leg = '';
  if (C.v === 'tc') { setTiles('main', await s2URL(s2.tc(), { d0, d1, cloud: 60, agg: 'first', bbox: b })); leg = `<b>Sentinel-2 true colour, ${q}</b>least cloudy scene of the quarter, gaps filled from the next`; }
  if (C.v === 'sar') { const id = await mosaic('sentinel-1-rtc', d0, d1, { bbox: b }); setTiles('main', mosaicURL(id, { collection: 'sentinel-1-rtc', ...CFG.s1.vv, pixel_selection: 'median', skipcovered: 'false', exitwhenfull: 'false', items_limit: 6 }), { attr: 'Contains modified Copernicus Sentinel-1 data · Microsoft Planetary Computer (RTC)' }); leg = `<b>Radar VV, ${q}</b><div class="ramp" style="background:linear-gradient(90deg,#000,#fff)"></div><div class="rl"><span>smooth, empty</span><span>metal, parked cars</span></div>`; }
  if (C.v === 'goo') { setTiles('main', await googleTiles(), { attr: GOOATTR, maxzoom: 20, minzoom: 0 }); leg = '<b>Google satellite</b>undated; for viewing only'; }
  return leg;
}
function lineChart(cv, xs, series, { y0 = null, y1 = null, fmtY = v => v.toFixed(2), title = '', mark = null } = {}) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, L = 92, R = 20, T = 54, B = 62; g.clearRect(0, 0, W, H); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const all = series.flatMap(s => s.v.filter(v => v != null && isFinite(v))); let lo = y0 ?? Math.min(...all), hi = y1 ?? Math.max(...all); if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
  const X = i => L + (W - L - R) * (xs.length > 1 ? i / (xs.length - 1) : 0.5), Y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  g.font = 'bold 24px Segoe UI, Arial'; g.fillStyle = '#14213d'; g.textAlign = 'left'; g.fillText(title, 8, 28);
  g.strokeStyle = '#e3e6ee'; g.lineWidth = 1; g.font = '19px Segoe UI, Arial'; g.fillStyle = '#555'; g.textAlign = 'right';
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, y = Y(v); g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke(); g.fillText(fmtY(v), L - 8, y + 6); }
  g.textAlign = 'center'; const st = Math.ceil(xs.length / 6); xs.forEach((x, i) => { if (i % st === 0 || i === xs.length - 1) g.fillText(x, X(i), H - B + 28); });
  if (mark != null) { g.strokeStyle = '#14213d'; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(X(mark), T); g.lineTo(X(mark), H - B); g.stroke(); g.setLineDash([]); }
  series.forEach(s => { g.strokeStyle = s.c; g.lineWidth = s.w || 3.5; if (s.dash) g.setLineDash(s.dash); g.beginPath(); let on = false; s.v.forEach((v, i) => { if (v == null || !isFinite(v)) { on = false; return; } on ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)); on = true; }); g.stroke(); g.setLineDash([]); });
  let lx = L; g.font = 'bold 19px Segoe UI, Arial'; g.textAlign = 'left'; series.forEach(s => { g.fillStyle = s.c; g.fillRect(lx, H - 22, 22, 8); g.fillStyle = '#14213d'; g.fillText(s.n, lx + 28, H - 12); lx += 40 + g.measureText(s.n).width; });
}
const OEMCOL = { maruti: '#1f4e9c', hyundai: '#0aa', kia: '#b15928', tata: '#6a3d9a', mahindra: '#c00000', toyota: '#e6ab02' };
async function loadCase(k, f) { if (!CASE[k].d) CASE[k].d = await (await fetch(`cases/${f}?v=1`)).json(); return CASE[k].d; }
TABFN.yards = () => guard(async () => {
  const D = await loadCase('yards', 'msil.json'), C = CASE.yards;
  if (!$('#yd-list').children.length) { $('#yd-list').innerHTML = D.yards.map((y, i) => `<button class="ga-chip" data-i="${i}" style="border-color:${OEMCOL[y.oem] || '#999'}">${y.name.replace(/\s*\(.*\)/, '')}</button>`).join(''); $$('#yd-list button').forEach(b => b.onclick = () => { C.i = +b.dataset.i; TABFN.yards(); }); $('#yd-q').innerHTML = D.quarters.map(q => `<option>${q}</option>`).join(''); C.q = D.quarters[D.quarters.length - 1]; $('#yd-q').value = C.q; $('#yd-q').onchange = e => { C.q = e.target.value; TABFN.yards(); }; seg('#yd-v', b => { C.v = b.dataset.v; TABFN.yards(); }); }
  $$('#yd-list button').forEach(b => b.classList.toggle('on', +b.dataset.i === C.i));
  const y = D.yards[C.i], ll = [y.lon, y.lat], feats = [];
  const P = y.polygon; ['yard', 'campus_ring'].forEach(k => (P[k] || []).forEach(rings => feats.push({ type: 'Feature', properties: { col: k === 'yard' ? '#ffd400' : '#ffffff', w: k === 'yard' ? 3 : 1.5, n: k === 'yard' ? 'finished-vehicle yard' : '' }, geometry: { type: 'Polygon', coordinates: rings } })));
  (y.earlier_pins || []).forEach((p, j) => { feats.push({ type: 'Feature', properties: { col: '#ff3b30', w: 2, n: `earlier pin: ${y.offset_km[j]} km off` }, geometry: { type: 'LineString', coordinates: [[p.lon, p.lat], ll] } }); });
  caseLayer(FC(feats)); map.getSource('pts').setData(FC((y.earlier_pins || []).map(p => ({ type: 'Feature', properties: { col: '#ff3b30', n: '' }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } }))));
  const bb = polyBBox(P.campus_ring || P.yard); map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: 60, duration: 0, maxZoom: 16.5 });
  busy(true, 'Loading the quarter…'); const leg = await caseImagery(C, ll, 0.03); busy(false); legend(leg + sw('#ffd400', 'Yard outline') + sw('#ffffff', 'Plant campus') + ((y.earlier_pins || []).length ? sw('#ff3b30', 'Pin used in the March 2026 notebook') : ''));
  const Q = y.quarterly, qi = D.quarters.indexOf(C.q), kp = D.kpi[y.oem] || {}, kk = Object.keys(kp).find(k => k !== 'plant_inventory_change' && k !== 'production'), kv = kk ? D.quarters.map(q => kp[kk][q] ?? null) : null;
  const norm = a => { const v = a.filter(x => x != null && isFinite(x)), m = v.reduce((s, x) => s + x, 0) / v.length, sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length) || 1; return a.map(x => x == null || !isFinite(x) ? null : (x - m) / sd); };
  const ser = [{ n: 'Radar fill (VV p90)', c: '#1f4e9c', v: norm(Q.yard_vv_p90) }, { n: 'Parked-vehicle share', c: '#e6ab02', v: norm(Q.yard_veh_share) }]; if (kv) ser.push({ n: 'Company dispatches', c: '#c00000', v: norm(kv), dash: [8, 5] });
  lineChart($('#yd-c'), D.quarters.map(q => q.replace('20', "'")), ser, { title: 'Quarter by quarter (each line scaled to its own average)', fmtY: v => (v > 0 ? '+' : '') + v.toFixed(1) + ' sd', mark: qi });
  const e = y.embedding_change_2022_2025 || {}, fl = Q.anomaly_flag.map((f, i) => f ? D.quarters[i] : null).filter(Boolean);
  $('#yd-out').innerHTML = `<b>${y.name}</b> · ${y.company}<br>${y.note}<br>Yard <b>${y.yard_area_ha} ha</b>. In ${C.q}: <b>${Q.s2_clear_scenes[qi]}</b> clear optical scenes, <b>${Q.s1_scenes[qi]}</b> radar scenes; parked-vehicle share ${fmt(Q.yard_veh_share[qi] * 100, 0)}%, radar VV p90 ${fmt(Q.yard_vv_p90[qi], 1)} dB.${(y.offset_km || []).length ? `<br><b style="color:#c00000">The pin used in March 2026 is ${y.offset_km.join(', ')} km from this yard.</b> Check the location before you trust any number.` : ''}<br>Embedding change 2022→2025: ${fmt((e.yard_share_above_0_3 || 0) * 100, 0)}% of the yard changed strongly${e.yard_share_above_0_3 > 0.3 ? ' (new capacity being built)' : ''}.${fl.length ? `<br>Unusual quarters flagged: ${fl.join(', ')}.` : ''}
  <br><span class="ga-small">Across 58 company-quarters, fuller yards on radar went with slower dispatch growth (r = −0.30). Treat it as a lead to investigate, not a forecast: radar is the backbone in the monsoon, when clear optical scenes drop to about 2 per quarter.</span>`;
}, '#yd-out');
TABFN.pm = () => guard(async () => {
  const D = await loadCase('pm', 'pm.json'), C = CASE.pm, FLC = { green: '#1b7837', amber: '#e6ab02', red: '#c00000' };
  const qs = D.projects[0].series.q;
  if (!$('#pm-list').children.length) { $('#pm-list').innerHTML = D.projects.map((p, i) => `<button class="ga-chip" data-i="${i}"><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${FLC[p.flag]};margin-right:5px"></i>${p.name.replace(/^DLF /, '').replace(/\s*\(.*\)/, '')}</button>`).join(''); $$('#pm-list button').forEach(b => b.onclick = () => { C.i = +b.dataset.i; TABFN.pm(); }); $('#pm-q').innerHTML = qs.map(q => `<option>${q}</option>`).join(''); C.q = qs[qs.length - 2]; $('#pm-q').value = C.q; $('#pm-q').onchange = e => { C.q = e.target.value; TABFN.pm(); }; seg('#pm-v', b => { C.v = b.dataset.v; TABFN.pm(); }); }
  $$('#pm-list button').forEach(b => b.classList.toggle('on', +b.dataset.i === C.i));
  const p = D.projects[C.i], ll = [p.lon, p.lat], rings = Array.isArray(p.polygon[0][0]) ? (Array.isArray(p.polygon[0][0][0]) ? p.polygon[0] : p.polygon) : [p.polygon];
  caseLayer(FC([{ type: 'Feature', properties: { col: FLC[p.flag], w: 3.5, n: p.name.replace(/^DLF /, '').replace(/\s*\(.*\)/, '') }, geometry: { type: 'Polygon', coordinates: rings } }]));
  const bb = polyBBox(rings); map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: 90, duration: 0, maxZoom: 16 });
  busy(true, 'Loading the quarter…'); const leg = await caseImagery(C, ll, 0.025); busy(false); legend(leg + sw(FLC[p.flag], `Site outline · status ${p.flag}`));
  const S_ = p.series, qi = S_.q.indexOf(C.q);
  lineChart($('#pm-c'), S_.q.map(q => q.replace('20', "'")), [{ n: 'Planned (RERA filing)', c: '#888', v: S_.pv, dash: [8, 5] }, { n: 'Earned (from satellite)', c: FLC[p.flag], v: S_.ev, w: 4.5 }, { n: 'Structure', c: '#1f4e9c', v: S_.sp, w: 2.5 }], { y0: 0, y1: 1, fmtY: v => Math.round(v * 100) + '%', title: 'Progress: plan versus what the satellite sees', mark: qi });
  const a = p.amenities_1km || {}, ms = p.milestones || {};
  $('#pm-out').innerHTML = `<b>${p.name}</b> · <b style="color:${FLC[p.flag]}">${p.flag.toUpperCase()}</b><br>${p.status}. ${p.early_warning && p.early_warning !== 'none' ? '<b>Early warning:</b> ' + p.early_warning + '.' : ''}
  <br>Works start filed ${p.documented_start}; satellite saw excavation in ${ms.excavation || '–'}, structure rising ${ms.structure_rise || '–'}${ms.structure_complete ? ', structure complete ' + ms.structure_complete : ''}. Committed completion ${p.committed_completion}${p.forecast_structure_complete ? `; structure forecast ${p.forecast_structure_complete.slice(0, 7)}` : ''}${p.earned_schedule_variance_months != null ? `; schedule variance <b>${p.earned_schedule_variance_months > 0 ? '+' : ''}${p.earned_schedule_variance_months} months</b>` : ''}.
  <br>In ${C.q}: radar VV ${fmt(S_.vv[qi], 1)} dB, NDVI ${fmt(S_.ndvi[qi])}, earned ${S_.ev[qi] != null ? Math.round(S_.ev[qi] * 100) + '%' : '–'} vs planned ${S_.pv[qi] != null ? Math.round(S_.pv[qi] * 100) + '%' : '–'}.
  <br>Within 1 km (Google Places): ${a.schools ?? '–'} schools, ${a.hospitals ?? '–'} hospitals, ${a.malls ?? '–'} malls, ${a.metro_stations ?? '–'} metro stations → readiness <b>${p.readiness_score}/100</b>. Speculation Index percentile ${fmt(p.si_percentile, 0)} (${p.risk_category}).
  <br><span class="ga-small">Registration: ${p.rera}</span>`;
}, '#pm-out');


// ---------- ★ case answer: checked eucalyptus map ----------
let EUC = null;
const EUCOL = { E: '#c00000', T: '#1b7837', C: '#e6ab02', B: '#8c510a', W: '#2166ac' };
async function euCase(showPts) {
  if (!EUC) EUC = await (await fetch('cases/euca.json?v=1')).json();
  const D = EUC, c = D.map_overlay.corners_lonlat_nw_ne_se_sw, id = 'r-img';
  if (!showPts) { if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id); map.addSource(id, { type: 'image', url: 'cases/euca_map.png?v=2', coordinates: c }); map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 1, 'raster-resampling': 'nearest' } }, map.getLayer('r-over') ? 'r-over' : 'foot-fill'); map.fitBounds([[73.40, 21.04], [73.76, 21.37]], { padding: 30, duration: 0 }); drawRings(); }
  else map.getSource('pts').setData(FC(D.points.map(p => ({ type: 'Feature', properties: { col: EUCOL[p[2]], n: '' }, geometry: { type: 'Point', coordinates: [p[1], p[0]] } }))));
  const A = D.area_by_ring.filter(a => a.definition.startsWith('confident')), G = D.green_screen_ha, acc = D.accuracy, tot = A.find(a => /circle|0-25|total/i.test(a.ring)) || A[A.length - 1];
  legend(showPts ? '<b>Labelled points (photo-interpreted)</b>' + Object.entries(D.classes).map(([k, v]) => sw(EUCOL[k], v)).join('') : `<b>Eucalyptus plantation, 2025 (case map)</b>${sw('#c00000', 'Mapped eucalyptus (enlarged to be visible)')}<div class="ga-small">rings: 10 and 25 km from the mill</div>`);
  $('#eu-cout').hidden = false;
  $('#eu-cout').innerHTML = `<table><tr><th>Ring</th><th class="n">Mapped</th><th class="n">Adjusted (95% range)</th></tr>${A.map(a => `<tr><td>${a.ring}</td><td class="n">${fmt(a.map_pixel_count_ha, 0)} ha</td><td class="n"><b>${fmt(a.error_adjusted_ha, 0)} ha</b> (${fmt(a.ci95_low_ha, 0)}–${fmt(a.ci95_high_ha, 0)})</td></tr>`).join('')}</table>
  The evergreen screen above finds ${G.within_25km_lab.toLocaleString('en-IN')} ha within 25 km; of 160 random points on it, 74 were sugarcane or other crops, 71 other trees and 9 eucalyptus.<br>Accuracy on held-out 2 km squares: <b>${Math.round(acc.spatial_cv_overall * 100)}%</b>. Labelling 3 × 3 pixel patches and testing on a random split would have reported ${Math.round(acc.patch_leakage_random * 100)}%.<br>Most eucalyptus sits 5–15 km west and north-west of the mill, along the Tapi; about 27 ha will be old enough to fell by end 2028 on a 5–7 year rotation.`;
}


// ---------- 19 InSAR (precomputed real interferograms: COMET LiCSAR, Sentinel-1) ----------
const IS = { man: null, k: 'turkey_2023', v: 'wrap', grids: {}, prof: null, pts: [] };
const ISCASE = {
  turkey_2023: { n: 'Türkiye earthquakes, Feb 2023', layers: { wrap: 'wrapped_phase', disp: 'los_cm', coh: 'coherence', off: 'range_offset_m' }, gridKey: 'los_cm', z: 7.6 },
  joshimath_2023: { n: 'Joshimath sinking, Jan 2023', layers: { wrap: 'wrapped_phase', disp: 'los_cm', coh: 'coherence' }, gridKey: 'los_cm', z: 12.2 },
  mexico_city: { n: 'Mexico City subsidence, 2023–24', layers: { wrap: 'rewrapped_total_phase', disp: 'velocity_cm_per_yr', coh: 'mean_coherence' }, gridKey: 'velocity_cm_yr', z: 9.6 } };
const RAMP = { twilight: 'linear-gradient(90deg,#e2d9e2,#7e9cc2,#3a3b8f,#2f1436,#8b2a3a,#c88e6f,#e2d9e2)', RdBu: 'linear-gradient(90deg,#67001f,#d6604d,#fddbc7,#f7f7f7,#d1e5f0,#4393c3,#053061)', gray: 'linear-gradient(90deg,#000,#fff)' };
async function isLoad() { if (!IS.man) IS.man = await (await fetch('insar/insar_manifest.json?v=1')).json(); return IS.man; }
async function isGrid(k, file) { const key = k + file; if (!IS.grids[key]) IS.grids[key] = await (await fetch('insar/' + file + '?v=1')).json(); return IS.grids[key]; }
function isShow(m, L) {
  const id = 'r-img', c = m.corners; if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id);
  map.addSource(id, { type: 'image', url: 'insar/' + L.file + '?v=1', coordinates: [c.nw, c.ne, c.se, c.sw] });
  map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': +$('#is-a').value / 100, 'raster-resampling': 'linear' } }, map.getLayer('r-over') ? 'r-over' : 'foot-fill');
}
TABFN.insar = () => guard(async () => {
  const M = await isLoad(), C = ISCASE[IS.k], m = M[IS.k];
  if (!$('#is-case').children.length) { $('#is-case').innerHTML = Object.entries(ISCASE).filter(([k]) => M[k]).map(([k, c]) => `<button class="ga-chip" data-k="${k}">${c.n}</button>`).join(''); $$('#is-case button').forEach(b => b.onclick = () => { IS.k = b.dataset.k; IS.v = 'wrap'; segOn('#is-v', 'wrap'); IS.prof = null; $('#is-c').hidden = true; TABFN.insar(); isFit(); }); isFit(); }
  $$('#is-case button').forEach(b => b.classList.toggle('on', b.dataset.k === IS.k));
  $('#is-v [data-v=off]').hidden = !C.layers.off;
  const L = m[C.layers[IS.v]]; if (!L) { $('#is-out').textContent = 'This layer is not available for this case.'; return; }
  isShow(m, L); setTiles('main', 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attr: 'Esri World Imagery · InSAR: ' + m.credit, maxzoom: 18 });
  const lab = { wrap: 'Wrapped phase: one colour cycle = one fringe', disp: IS.k === 'mexico_city' ? 'Vertical velocity (cm per year)' : 'Ground motion towards (+) or away from (−) the satellite, cm', coh: 'Coherence: 1 = same ground, 0 = changed or noisy', off: 'Range offset (m), from matching image patches' }[IS.v];
  const rng = L.range || [0, 1];
  legend(`<b>${lab}</b><div class="ramp" style="background:${RAMP[L.colormap] || RAMP.gray}"></div><div class="rl"><span>${IS.v === 'wrap' ? '−π' : rng[0]}</span><span>${IS.v === 'wrap' ? '+π' : rng[1]}</span></div><div class="ga-small">${L.units || ''}</div>`);
  const d = m.dates ? `${m.dates[0]} → ${m.dates[m.dates.length - 1]}` : '';
  $('#is-out').innerHTML = isIntro(IS.k, m, d) + `<br><span class="ga-small">Click the map to read the value; for Mexico City, clicking shows the ground's whole history.</span>`;
}, '#is-out');
function isFit() { const m = IS.man[IS.k], b = m.bbox; map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, duration: 0 }); }
function isIntro(k, m, d) {
  if (k === 'turkey_2023') return `<b>Two Sentinel-1 passes 12 days apart (${d}) bracket the M7.8 and M7.5 earthquakes of 6 February 2023.</b> Dense fringes crowd around the ruptures: each cycle is 2.8 cm of motion along the radar's line of sight. Near the faults the ground moved metres, coherence collapses and fringes break up; there, matching image patches (range offsets) measures the jump instead.`;
  if (k === 'joshimath_2023') return `<b>Joshimath, Uttarakhand (${d}).</b> A short-interval Sentinel-1 pair over the town that cracked in January 2023. ISRO's analysis reported up to 5.4 cm of sinking in 12 days. Coherence is low on snow, forest and steep slopes, so trust only the bright (coherent) built-up areas.`;
  return `<b>Mexico City, ${m.n_interferograms} consecutive 12-day Sentinel-1 interferograms (${d}).</b> Pumping groundwater from the old lake-bed clays makes parts of the city sink more than 30 cm a year, one of the fastest rates on Earth. The fringes are the total motion re-wrapped at C-band: each cycle is 2.8 cm. NISAR's L-band mapped the same bowl from mid-2025.`;
}
async function isClick(ll) {
  const M = await isLoad(), m = M[IS.k], C = ISCASE[IS.k]; const G = await isGrid(IS.k, m.grid.file);
  const val = (grid, arr) => { const [w, s, e, n] = grid.bbox, nr = +grid.nrows, nc = +grid.ncols, r = Math.floor((n - ll[1]) / (n - s) * nr), c = Math.floor((ll[0] - w) / (e - w) * nc); if (r < 0 || c < 0 || r >= nr || c >= nc) return null; return arr[r][c]; };
  if (IS.prof) { IS.pts.push(ll); map.getSource('pts').setData(FC(IS.pts.map(p => ({ type: 'Feature', properties: { col: '#ffd400', n: '' }, geometry: { type: 'Point', coordinates: p } })))); if (IS.pts.length === 2) { await isProfile(G); IS.prof = null; } return; }
  map.getSource('pts').setData(FC([{ type: 'Feature', properties: { col: '#ffd400', n: '' }, geometry: { type: 'Point', coordinates: ll } }]));
  const v = val(G, G[C.gridKey]), coh = G.coherence ? val(G, G.coherence) : null;
  let html = v == null ? 'No value here (outside the scene, or masked where the signal is too noisy).' : IS.k === 'mexico_city' ? `<b>${fmt(v, 1)} cm per year</b> vertical (negative = sinking).` : `<b>${fmt(v, 1)} cm</b> along the line of sight (${v > 0 ? 'towards' : 'away from'} the satellite)${coh != null ? `, coherence ${fmt(coh, 2)}` : ''}.`;
  if (IS.k === 'mexico_city' && G.timeseries) {
    const T = G.timeseries, [w, s, e, n] = T.bbox, r = Math.floor((n - ll[1]) / (n - s) * T.nrows), c = Math.floor((ll[0] - w) / (e - w) * T.ncols);
    if (r >= 0 && c >= 0 && r < T.nrows && c < T.ncols) { const ser = T.values[r][c]; if (ser && ser.some(x => x != null)) { $('#is-c').hidden = false; lineChart($('#is-c'), T.dates.map(d => d.slice(2, 7)), [{ n: 'Cumulative vertical motion (cm)', c: '#c00000', v: ser }], { title: 'This spot, every 12 days since Dec 2022', fmtY: v => v.toFixed(0) + ' cm' }); const last = ser.filter(x => x != null).pop(); html += ` Total since Dec 2022: <b>${fmt(last, 0)} cm</b>.`; } }
  }
  $('#is-out').innerHTML = html + `<br><span class="ga-small">${isIntro(IS.k, m, m.dates ? m.dates[0] + ' → ' + m.dates[m.dates.length - 1] : '')}</span>`;
}
async function isProfile(G) {
  const C = ISCASE[IS.k], A = G[C.gridKey], [a, b] = IS.pts, [w, s, e, n] = G.bbox, nr = +G.nrows, nc = +G.ncols, N = 160, xs = [], ys = [];
  const km = Math.hypot((b[0] - a[0]) * 111.32 * Math.cos(a[1] * Math.PI / 180), (b[1] - a[1]) * 110.57);
  for (let i = 0; i < N; i++) { const t = i / (N - 1), lo = a[0] + t * (b[0] - a[0]), la = a[1] + t * (b[1] - a[1]), r = Math.floor((n - la) / (n - s) * nr), c = Math.floor((lo - w) / (e - w) * nc); ys.push(r >= 0 && c >= 0 && r < nr && c < nc ? A[r][c] : null); xs.push((t * km).toFixed(1)); }
  $('#is-c').hidden = false; lineChart($('#is-c'), xs, [{ n: IS.k === 'mexico_city' ? 'Velocity (cm/yr)' : 'Line-of-sight motion (cm)', c: '#1f4e9c', v: ys }], { title: `Profile, ${km.toFixed(1)} km (distance in km)`, fmtY: v => v.toFixed(0) });
  const vv = ys.filter(v => v != null); $('#is-out').innerHTML = vv.length ? `Along your ${km.toFixed(1)} km line the motion ranges from <b>${fmt(Math.min(...vv), 1)}</b> to <b>${fmt(Math.max(...vv), 1)}</b> ${IS.k === 'mexico_city' ? 'cm/yr' : 'cm'}. A sharp step marks a fault or a sinking edge; a smooth bowl marks subsidence.` : 'The line crosses no valid pixels.';
}

// ---------- 20 very high resolution: Cushing oil tanks (NAIP 0.6 m, public domain) ----------
let VH = { d: null, v: 'naip' };
TABFN.vhr = () => guard(async () => {
  const tanks = VH.d ? null : fetch('vhr/cushing_tanks.geojson?v=1').then(r => r.json()).catch(() => null); // fetched while the imagery is requested
  const b = [-96.765, 35.925, -96.705, 35.965];
  if (S.tab === 'vhr' && map.getZoom() < 13) map.jumpTo({ center: [-96.735, 35.947], zoom: 14.3 });
  if (VH.v === 'naip') { const id = await mosaic('naip', '2019-01-01', '2024-12-31', { bbox: b }); setTiles('main', mosaicURL(id, { collection: 'naip', assets: 'image', asset_bidx: 'image|1,2,3', nodata: 0 }), { attr: 'NAIP, USDA Farm Service Agency (public domain) · Microsoft Planetary Computer', maxzoom: 19 }); }
  else setTiles('main', await s2URL(s2.tc(), { bbox: b }), {});
  if (tanks) VH.d = await tanks;
  const F = VH.d ? VH.d.features : [];
  map.getSource('pts').setData(FC(F.map(f => ({ type: 'Feature', properties: { col: f.properties.fill_pct == null ? '#ffd400' : f.properties.fill_pct > 66 ? '#1a9641' : f.properties.fill_pct > 33 ? '#fdae61' : '#d7191c', n: '' }, geometry: { type: 'Point', coordinates: f.geometry.type === 'Point' ? f.geometry.coordinates : [f.properties.lon, f.properties.lat] } }))));
  legend(`<b>${VH.v === 'naip' ? 'NAIP aerial image, 0.6 m' : 'Sentinel-2, 10 m'}</b>${F.length ? sw('#1a9641', 'Tank more than two-thirds full') + sw('#fdae61', 'One- to two-thirds full') + sw('#d7191c', 'Under one-third full') + sw('#ffd400', 'Tank found, fill not estimated') : ''}`);
  const est = F.filter(f => f.properties.fill_pct != null);
  $('#vh-out').innerHTML = (F.length ? `<b>${F.length}</b> floating-roof tanks found automatically in this NAIP image (circle detection); fill estimated for ${est.length} from shadows.` : 'Tank detections will appear here.') + `<br><b>The geometry:</b> the sun casts the wall's shadow onto the floating roof. Inner shadow length = (wall height − oil level) ÷ tan(sun elevation); outer shadow = wall height ÷ tan(sun elevation). So fill = 1 − inner ÷ outer, without knowing the wall height. <b>Business:</b> analysts sold weekly tank-fill estimates to commodity traders before the official US government inventory report. Switch to Sentinel-2: at 10 m the tanks become blobs and the shadow trick is impossible: this is why very high resolution is bought.`;
}, '#vh-out');

// ---------- wiring ----------
function seg(sel, fn) { $$(sel + ' button').forEach(b => b.onclick = () => { $$(sel + ' button').forEach(x => x.classList.toggle('on', x === b)); fn(b); }); }
function wire() {
  $$('#nav button').forEach(b => b.onclick = () => show(b.dataset.t));
  $('#presets').innerHTML = PRESETS.map(p => `<button class="ga-chip" data-k="${p.k}">${p.n}</button>`).join('');
  $$('#presets button').forEach(b => b.onclick = () => { const p = PRESETS.find(x => x.k === b.dataset.k); setAOI(p.b, true); if (p.d) setDates(p.d); if (p.k === 'eu') drawRings(); else { map.getSource('rings').setData(FC([])); map.getSource('mill').setData(FC([])); } TABFN.area(); });
  $('#draw').onclick = startDraw; $('#useview').onclick = () => { const b = map.getBounds(); setAOI([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); };
  $('#d0').value = S.d0; $('#d1').value = S.d1; seasonChips(); $('#d0').onchange = $('#d1').onchange = readForm;
  $('#cloud').oninput = e => { $('#cloudv').textContent = e.target.value + '%'; readForm(); };
  seg('#agg', b => { S.agg = b.dataset.a; $('#area-prog').textContent = S.agg === 'first' ? '' : `${b.textContent.split(' (')[0]} is slower: each map tile combines up to 6 scenes on the server (several seconds per tile). Press Show true colour.`; }); $('#go').onclick = () => TABFN.area();
  seg('#sc-sat', b => { SC.sat = b.dataset.s; SC.items = []; map.getSource('foot').setData(FC([])); }); seg('#sc-ext', b => SC.ext = b.dataset.e); $('#sc-run').onclick = () => guard(findScenes, '#sc-out'); $('#sc-day').oninput = drawFoot;
  seg('#cl-v', b => { CL.v = b.dataset.v; TABFN.clouds(); }); $('#cl-cloud').oninput = e => $('#cl-cloudv').textContent = e.target.value + '%'; $('#cl-cloud').onchange = () => TABFN.clouds();
  $('#bd-b').innerHTML = BANDS.map(b => `<button data-b="${b[0]}" class="${b[0] === 'B04' ? 'on' : ''}" title="${b[1]}, ${b[2]} nm">${b[0]}</button>`).join(''); seg('#bd-b', b => { BD.b = b.dataset.b; const def = { B08: 5000, B8A: 5000, B07: 5000, B06: 4500, B11: 4500, B12: 3500 }[BD.b] || 3000; $('#bd-hi').value = def; TABFN.bands(); }); $('#bd-lo').onchange = $('#bd-hi').onchange = () => TABFN.bands();
  const opts = BANDS.map(b => `<option value="${b[0]}">${b[0]} ${b[1]}</option>`).join(''); ['#cp-r', '#cp-g', '#cp-b'].forEach(s => { $(s).innerHTML = opts; $(s).onchange = () => { CP.p = 'custom'; $$('#cp-p button').forEach(x => x.classList.remove('on')); TABFN.comp(); }; });
  seg('#cp-p', b => { CP.p = b.dataset.p; TABFN.comp(); });
  seg('#ix-i', b => { IX.i = b.dataset.i; const I = INDEX[IX.i]; $('#ix-lo').value = I.lo; $('#ix-hi').value = I.hi; $('#ix-pal').value = I.pal; TABFN.idx(); }); $('#ix-pal').onchange = $('#ix-lo').onchange = $('#ix-hi').onchange = () => TABFN.idx();
  $('#ix-full').onclick = () => { $('#ix-lo').value = -1; $('#ix-hi').value = 1; TABFN.idx(); }; $('#ix-auto').onclick = () => guard(async () => { if (!IX.R || IX.R.k !== IX.i) await measureIdx(); const v = validVals(IX.R); $('#ix-lo').value = quant(v, 0.02).toFixed(2); $('#ix-hi').value = quant(v, 0.98).toFixed(2); TABFN.idx(); }, '#ix-out');
  $('#ix-run').onclick = () => guard(measureIdx, '#ix-out');
  yearsSel('#tl-y0', '#tl-y1', Math.max(CFG.firstYear, LASTFULL - 7), LASTFULL); seg('#tl-m', b => { TL.m = b.dataset.m; TABFN.tl(); }); seg('#tl-v', b => TL.v = b.dataset.v); $('#tl-y1').onchange = () => TABFN.tl();
  $('#tl-build').onclick = () => guard(buildFrames, '#tl-out'); $('#tl-play').onclick = play; $('#tl-f').oninput = e => { stopPlay(); showFrame(+e.target.value); }; $('#tl-gif').onclick = () => guard(exportGif, '#tl-out');
  yearsSel('#ts-y0', '#ts-y1', LASTFULL - 3, YNOW); seg('#ts-i', b => { TSS.i = b.dataset.i; drawTsChart(); }); $('#ts-prev').onclick = () => guard(() => tsShow(TSV.i < 0 ? 0 : TSV.i - 1), '#ts-out'); $('#ts-next').onclick = () => guard(() => tsShow(TSV.i + 1), '#ts-out'); $('#ts-c').onclick = tsChartClick; $('#ts-c').style.cursor = 'pointer'; $('#ts-clr').onclick = () => { TSV.i = -1; setImage('img', null); frameTag(''); TSS.pts = []; drawTsPts(); drawTsChart(); $('#ts-out').textContent = 'Click a place on the map.'; }; $('#ts-y0').onchange = $('#ts-y1').onchange = drawTsChart;
  const y = LASTFULL; $('#ch-a0').value = `${y - 1}-02-01`; $('#ch-a1').value = `${y - 1}-04-30`; $('#ch-b0').value = `${y}-02-01`; $('#ch-b1').value = `${y}-04-30`;
  seg('#ch-i', () => {}); $('#ch-t').oninput = e => $('#ch-tv').textContent = e.target.value; $('#ch-run').onclick = () => guard(runChange, '#ch-out');
  seg('#sr-v', b => { SR.v = b.dataset.v; TABFN.sar(); }); seg('#sr-o', b => { SR.o = b.dataset.o; TABFN.sar(); }); $('#sr-run').onclick = () => guard(radarWater, '#sr-out'); $('#sr-ship').onclick = () => guard(findShips, '#sr-out'); $('#sr-go').innerHTML = PORTS.map((p, i) => `<button class="ga-chip" data-i="${i}">${p.n}</button>`).join(''); $$('#sr-go button').forEach(b => b.onclick = () => { const p = PORTS[+b.dataset.i]; setAOI(p.b); map.fitBounds([[p.b[0], p.b[1]], [p.b[2], p.b[3]]], { padding: 30, duration: 0 }); });
  $('#nl-d').value = iso(new Date(Date.now() - 3 * 864e5)); seg('#nl-v', () => TABFN.nl()); $('#nl-d').onchange = () => TABFN.nl(); $('#nl-a').oninput = e => map.getLayer('r-over') && map.setPaintProperty('r-over', 'raster-opacity', +e.target.value / 100);
  $('#lc-y').innerHTML = CFG.lc.io.years.map(v => `<option>${v}</option>`).join(''); $('#lc-y').value = CFG.lc.io.years[CFG.lc.io.years.length - 1]; seg('#lc-v', b => { LC.v = b.dataset.v; TABFN.lc(); }); $('#lc-y').onchange = () => TABFN.lc(); $('#lc-run').onclick = () => guard(lcArea, '#lc-out');
  seg('#cs-bg', b => aerial(b.dataset.b === 'hr')); $('#cs-undo').onclick = () => { CS.pts.pop(); CS.map = null; drawClsPts(); }; $('#cs-clr').onclick = () => { CS.pts = []; CS.map = null; CS.canvas = null; setImage('img', null); drawClsPts(); legend(null); };
  $('#cs-run').onclick = () => guard(runClassify, '#cs-out'); $('#cs-a').oninput = e => map.getLayer('r-img') && map.setPaintProperty('r-img', 'raster-opacity', +e.target.value / 100);
  $('#eu-steps').innerHTML = EUSTEPS.map(([t, b], i) => `<li>${t}<button data-i="${i}">${b}</button></li>`).join(''); $$('#eu-steps button').forEach(b => b.onclick = () => guard(async () => EUSTEPS[+b.dataset.i][2](), '#eu-out'));
  $('#eu-ring').onclick = drawRings; $('#eu-case').onclick = () => guard(() => euCase(false), '#eu-cout'); $('#eu-pts').onclick = () => guard(() => euCase(true), '#eu-cout'); ['t1', 't2'].forEach(k => $('#eu-' + k).oninput = e => $(`#eu-${k}v`).textContent = (+e.target.value).toFixed(2)); $('#eu-run').onclick = () => guard(runEU, '#eu-out');
  $('#ex-png').onclick = () => guard(exportPNG, '#ex-out'); $('#ex-tif').onclick = () => guard(exportTIF, '#ex-out'); $('#ex-gif').onclick = () => guard(exportGif, '#ex-out'); $('#ex-csv').onclick = exportCSV; $('#ex-pts').onclick = exportPts;
  siteChips('#re-go', () => TABFN.res()); seg('#re-s', b => { RE.s = b.dataset.s; TABFN.res(); }); $('#re-grid').onchange = () => TABFN.res();
  map.on('moveend', () => { if (S.tab === 'res') pixelGrid($('#re-grid').checked && RES[RE.s].m >= 10 ? RES[RE.s].m : null); });
  siteChips('#se-go', () => TABFN.sens()); $('#se-fx').innerHTML = FX.map((x, i) => `<button class="ga-chip" data-i="${i}">${x[1]}</button>`).join(''); $$('#se-fx button').forEach(b => b.onclick = () => guard(() => showFx(+b.dataset.i), '#se-out')); seg('#se-s', b => { SE.s = b.dataset.s; if (SE.s === 'no2') $('#se-d').value = '2024-11-20'; else if (SE.s === 'nl') $('#se-d').value = ''; TABFN.sens(); }); $('#se-d').onchange = () => TABFN.sens();
  $('#sp-run').onclick = () => guard(speedTest, '#sp-out'); $('#da-q').oninput = () => OD && drawData();
  $('#pl-key').onclick = askKey; $('#pl-forget').onclick = () => { GKEY = null; GSESS = null; CTX.goo = {}; keyStatus(); loadContext(); if ((S.main || '').includes('googleapis')) setTiles('main', null); };
  $('#kb-in').onkeydown = e => { if (e.key === 'Enter') $('#kb-ok').click(); if (e.key === 'Escape') $('#kb-cancel').click(); };
  $('#pl-chips').innerHTML = ['car dealer', 'warehouse', 'hospital', 'school', 'shopping mall', 'petrol pump'].map(q => `<button class="ga-chip">${q}</button>`).join(''); $$('#pl-chips button').forEach(b => b.onclick = () => { $('#pl-q').value = b.textContent; });
  $('#pl-run').onclick = () => guard(placesSearch, '#pl-out'); $('#pl-goo').onchange = e => guard(async () => { if (e.target.checked) setTiles('main', await googleTiles(), { attr: GOOATTR, maxzoom: 20, minzoom: 0 }); else setTiles('main', await s2URL(s2.tc())); }, '#pl-out');
  const ys = []; for (let y = 2017; y <= 2025; y++) ys.push(y); $('#em-a').innerHTML = $('#em-b').innerHTML = ys.map(y => `<option>${y}</option>`).join(''); $('#em-a').value = 2018; $('#em-b').value = 2025;
  $('#em-run').onclick = () => guard(runEmb, '#em-out'); seg('#em-v', b => { EM.v = b.dataset.v; drawEmb(); });
  seg('#is-v', b => { IS.v = b.dataset.v; TABFN.insar(); }); $('#is-a').oninput = () => { if (map.getLayer('r-img')) map.setPaintProperty('r-img', 'raster-opacity', +$('#is-a').value / 100); }; $('#is-prof').onclick = () => { IS.prof = true; IS.pts = []; $('#is-out').textContent = 'Click the start, then the end of your profile line.'; };
  seg('#vh-v', b => { VH.v = b.dataset.v; TABFN.vhr(); }); $('#vh-go').onclick = () => { map.jumpTo({ center: [-96.735, 35.947], zoom: 14.3 }); TABFN.vhr(); };
  $('#aoi-file').onchange = e => e.target.files[0] && guard(() => loadBoundary(e.target.files[0]), '#aoi-info');
  // deep link: #eu, #ndvi etc.
  let h = location.hash.slice(1); if (h === 'jk' || h === 'euca') h = 'eu'; if (!$(`#nav [data-t="${h}"]`)) h = 'area';
  map.once('load', () => setTimeout(() => { if (h === 'area') TABFN.area(); else show(h); }, 300));
}
initMap(); wire();
window.__rs = { S, show, TABFN, CS, TSS, TL, runClassify, runEU, runChange, measureIdx, radarWater, lcArea, findScenes, buildFrames, exportTIF, exportPNG };
