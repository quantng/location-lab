// Location Lab · Remote sensing — live Sentinel-2 / Sentinel-1 / Landsat / land cover / night lights in the browser.
// Data: Microsoft Planetary Computer data API (TiTiler-pgSTAC mosaics: server-side median composites, band maths, colour maps) and NASA GIBS.
import { GIFEncoder, quantize, applyPalette } from '../lib/gifenc.esm.js';
import { CFG } from './cfg.js?v=3';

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
  { k: 'mum', n: 'Mumbai', b: [72.78, 18.88, 73.02, 19.12] }];
const S = { bbox: PRESETS[0].b, d0: PRESETS[0].d[0], d1: PRESETS[0].d[1], cloud: 20, agg: 'median', tab: 'area', last: null, view: null };

// ---------- map ----------
let map; const ROWS = [];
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
    map.addLayer({ id: 'rings', type: 'line', source: 'rings', paint: { 'line-color': '#c00000', 'line-width': 2, 'line-dasharray': [3, 2] } });
    map.addLayer({ id: 'rings-lab', type: 'symbol', source: 'rings', layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 13 }, paint: { 'text-color': '#c00000', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
    map.addLayer({ id: 'aoi', type: 'line', source: 'aoi', paint: { 'line-color': '#ffd400', 'line-width': 2.5 } });
    map.addLayer({ id: 'aoi2', type: 'line', source: 'aoi', paint: { 'line-color': '#1e3063', 'line-width': 1, 'line-dasharray': [2, 2] } });
    map.addLayer({ id: 'pts', type: 'circle', source: 'pts', paint: { 'circle-radius': 7, 'circle-color': ['get', 'col'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'pts-lab', type: 'symbol', source: 'pts', layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-offset': [0.9, 0], 'text-anchor': 'left' }, paint: { 'text-color': '#14213d', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
    map.addLayer({ id: 'mill', type: 'circle', source: 'mill', paint: { 'circle-radius': 9, 'circle-color': '#c00000', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
    map.addLayer({ id: 'mill-lab', type: 'symbol', source: 'mill', layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-offset': [1, 0], 'text-anchor': 'left' }, paint: { 'text-color': '#c00000', 'text-halo-color': '#fff', 'text-halo-width': 2.2 } });
    map.on('click', onMapClick);
    setAOI(S.bbox, true);
    window.__ready = true;
  });
}
// raster slots (name -> layer id) kept below the place labels
function setTiles(slot, url, opts = {}) {
  const id = 'r-' + slot; if (slot === 'main') S.main = url || '';
  if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id);
  if (!url) return;
  map.addSource(id, { type: 'raster', tiles: [url], tileSize: 256, minzoom: opts.minzoom ?? (url.includes('planetarycomputer') ? (url.includes('sentinel-2') ? 9 : url.includes('sentinel-1') || url.includes('landsat') || url.includes('cop-dem') ? 8 : 4) : 0), maxzoom: opts.maxzoom ?? 18, attribution: opts.attr || 'Contains modified Copernicus Sentinel data · Microsoft Planetary Computer', ...(opts.bounds ? { bounds: opts.bounds } : {}) });
  map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': opts.opacity ?? 1, 'raster-fade-duration': opts.fade ?? 200 } }, opts.before || beforeId(slot));
}
const ORDER = ['main', 'img', 'over'];
const isTCmos = () => (S.main || '').includes('color_formula') && (S.main || '').includes('/mosaic/');
const isS2Main = () => map.getLayer('r-main') && (S.main || '').includes('sentinel-2');
function beforeId(slot) { const i = ORDER.indexOf(slot); for (const s of ORDER.slice(i + 1)) if (map.getLayer('r-' + s)) return 'r-' + s; return map.getLayer('hr') && map.getLayoutProperty('hr', 'visibility') === 'visible' && slot !== 'over' && slot !== 'img' ? 'hr' : 'foot-fill'; }
function setImage(slot, canvas, grid, opacity = 0.85) {
  const id = 'r-' + slot;
  if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id);
  if (!canvas) return;
  const [w, s, e, n] = gridBounds(grid);
  map.addSource(id, { type: 'image', url: canvas.toDataURL('image/png'), coordinates: [[w, n], [e, n], [e, s], [w, s]] });
  map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': opacity, 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } }, map.getLayer('r-over') ? 'r-over' : 'foot-fill');
}
function clearSlots(...slots) { for (const s of slots) setTiles(s, null); }
function aerial(on) { S.aerial = on; map.setLayoutProperty('hr', 'visibility', on ? 'visible' : 'none'); if (on) map.moveLayer('hr', map.getLayer('r-img') ? 'r-img' : map.getLayer('r-over') ? 'r-over' : 'foot-fill'); }

// ---------- area of interest ----------
function setAOI(b, fit = false) {
  S.bbox = b.map(v => +(+v).toFixed(4)); const [w, s, e, n] = S.bbox;
  map.getSource('aoi').setData(FC([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } }]));
  if (fit) { map.fitBounds([[w, s], [e, n]], { padding: 40, duration: 0 }); if (map.getZoom() < 9) map.setZoom(9); }
  const km = bboxKm(S.bbox); $('#aoi-info').innerHTML = `Box ${km[0].toFixed(1)} × ${km[1].toFixed(1)} km · ${w.toFixed(3)}, ${s.toFixed(3)} to ${e.toFixed(3)}, ${n.toFixed(3)}`;
  S.view = null;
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
  const id = await mosaic('sentinel-2-l2a', d0, d1, { cloud, bbox, sortCloud: agg === 'first' });
  const p = typeof params === 'function' ? params(offFor(d0, d1)) : params;
  return mosaicURL(id, { collection: 'sentinel-2-l2a', ...p, pixel_selection: agg, ...(agg === 'first' ? {} : { skipcovered: 'false', exitwhenfull: 'false' }) });
}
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
    let bmp = null; for (let t = 0; t < 3 && !bmp; t++) { try { const r = await fetch(url); if (r.status === 404 || r.status === 204) break; if (!r.ok) throw 0; bmp = await createImageBitmap(await r.blob()); } catch (e) { await new Promise(r => setTimeout(r, 600 * (t + 1))); } }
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
  legend(null); if (t !== 'nl') setTiles('over', null);
  if (!['scenes', 'nl'].includes(t) && map.getZoom() < 8.6) { const [w, s, e, n] = S.bbox; map.fitBounds([[w, s], [e, n]], { padding: 40, duration: 0 }); if (map.getZoom() < 9) map.setZoom(9); } $('#swatch').hidden = true; stopPlay();
  if (t !== 'tl') hideFrames(); if (t !== 'scenes') map.getSource('foot').setData(FC([])); if (t !== 'ts' && t !== 'cls') map.getSource('pts').setData(FC([]));
  if (t === 'ts') drawTsPts(); if (t === 'cls') drawClsPts();
  if (!['cls', 'eu'].includes(t)) aerial(false);
  if (!['chg', 'cls', 'eu', 'exp'].includes(t)) setImage('img', null);
  (TABFN[t] || (() => {}))();
}
async function guard(fn, out) { try { await fn(); } catch (e) { console.error(e); busy(false); if (out) $(out).innerHTML = `<b>Could not load:</b> ${e.message || e}. Check your internet connection, then try again (the satellite server can be slow for large boxes or long periods).`; } }
function onMapClick(e) {
  if (drawing) return drawClick(e.lngLat);
  const ll = [e.lngLat.lng, e.lngLat.lat];
  if (S.tab === 'bands') return guard(() => spectrum(ll), '#bd-out');
  if (S.tab === 'idx' || S.tab === 'eu') return guard(() => pointIndex(ll), S.tab === 'idx' ? '#ix-out' : '#eu-out');
  if (S.tab === 'ts') return addTsPoint(ll);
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
  const n = await countScenes(); $('#area-out').innerHTML = `<b>True colour</b>, ${S.agg} of <b>${n}</b> Sentinel-2 scene${n === 1 ? '' : 's'} from ${S.d0} to ${S.d1} with at most ${S.cloud}% cloud. Zoom in to see 10 m pixels.`; legend(`<b>Sentinel-2 true colour</b>${S.agg} of ${n} scenes · ${S.d0} to ${S.d1}`); }, '#area-out');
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
  if (col === 'sentinel-2-l2a') p = s2.tc(); else if (col === 'sentinel-1-rtc') p = CFG.s1.vvItem; else p = CFG.landsat.tc;
  setTiles('main', itemURL(col, id, p), { attr: 'Copernicus Sentinel / USGS Landsat · Microsoft Planetary Computer' });
  const f = SC.items.find(x => x.id === id); map.getSource('foot').setData(FC(f ? [{ type: 'Feature', properties: { id, col: '#ffd400' }, geometry: f.geometry }] : []));
  $('#sc-prog').innerHTML = `Showing one scene: <b>${f ? f.properties.datetime.slice(0, 10) : ''}</b>${f && f.properties['eo:cloud_cover'] != null ? ', ' + fmt(f.properties['eo:cloud_cover'], 0) + '% cloud' : ''}. Press Find scenes to see all outlines again.`;
}

// ---------- 2 clouds ----------
let CL = { v: 'comp' };
TABFN.clouds = () => guard(async () => {
  const cl = +$('#cl-cloud').value; busy(true, 'Searching scenes…');
  const all = await stacSearch('sentinel-2-l2a', { max: 500 }); busy(false);
  const pass = all.filter(f => f.properties['eo:cloud_cover'] <= cl), srt = [...all].sort((a, b) => a.properties['eo:cloud_cover'] - b.properties['eo:cloud_cover']);
  if (!all.length) { $('#cl-out').textContent = 'No scenes in these dates. Widen the dates in tab 0.'; return; }
  let html = `<b>${all.length}</b> scenes cover your box between ${S.d0} and ${S.d1}; <b>${pass.length}</b> have at most ${cl}% cloud.`;
  if (CL.v === 'comp') { if (!pass.length) { $('#cl-out').innerHTML = html + ' Raise the limit.'; return; } setTiles('main', await s2URL(s2.tc(), { cloud: cl })); html += `<br>Showing the <b>${S.agg}</b> of those ${pass.length} scenes: each pixel takes the middle value of its clear looks, so passing clouds drop out.`; legend(`<b>Composite</b>${S.agg} of ${pass.length} scenes ≤ ${cl}% cloud`); }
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
  const cloud = Math.max(S.cloud, TL.m === 'month' ? 60 : 30);
  for (let k = 0; k < P.length; k++) { const [a, b, lab] = P[k]; $('#tl-prog').textContent = `frame ${k + 1} of ${P.length}`; const url = await s2URL(params, { d0: a, d1: b, cloud }); TL.frames.push({ lab, url, slot: 'f' + k }); setTiles('f' + k, url, { opacity: 0, fade: 0, before: 'foot-fill' }); }
  busy(false); $('#tl-prog').textContent = ''; $('#tl-f').max = TL.frames.length - 1; $('#tl-f').value = 0; $('#tl-play').disabled = $('#tl-gif').disabled = !TL.frames.length; clearSlots('main'); showFrame(0);
  $('#tl-out').innerHTML = `${TL.frames.length} frames, each the ${S.agg} of the scenes in its period (cloud ≤ ${cloud}%). Press Play, or drag the frame slider. Empty frame = no clear scene that period.`;
  legend(TL.v === 'ndvi' ? `<b>NDVI</b><div class="ramp" style="background:${rampCSS('rdylgn')}"></div><div class="rl"><span>−0.2</span><span>0.9</span></div>` : `<b>${TL.v === 'tc' ? 'True colour' : 'False colour (NIR red)'}</b>one frame per ${TL.m}`);
}
function frameTag(t) { let el = $('#frame'); if (!el) { el = document.createElement('div'); el.id = 'frame'; el.className = 'rs-frame'; $('.ga-mapwrap').appendChild(el); } el.hidden = !t; el.textContent = t || ''; }
function showFrame(i) { TL.i = i; TL.frames.forEach((f, k) => { if (map.getLayer('r-' + f.slot)) map.setPaintProperty('r-' + f.slot, 'raster-opacity', k === i ? 1 : 0); }); const f = TL.frames[i]; $('#tl-f').value = i; $('#tl-fv').textContent = f ? f.lab : ''; frameTag(f ? f.lab : ''); }
function hideFrames(remove = false) { TL.frames.forEach(f => { if (remove) setTiles(f.slot, null); else if (map.getLayer('r-' + f.slot)) map.setPaintProperty('r-' + f.slot, 'raster-opacity', 0); }); frameTag(''); if (remove) TL.frames = []; }
function stopPlay() { if (TL.timer) { clearInterval(TL.timer); TL.timer = null; $('#tl-play').textContent = '▶ Play'; } }
function play() { if (TL.timer) return stopPlay(); $('#tl-play').textContent = '❚❚ Pause'; TL.timer = setInterval(() => showFrame((TL.i + 1) % TL.frames.length), 1100); }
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
      p.s.push({ t: Date.parse(f.properties.datetime), ndvi: (nir - r) / (nir + r), ndmi: (nir - sw1) / (nir + sw1) }); if (n % 10 === 0) drawTsChart(); } catch (e) { n++; } });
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
  g.lineWidth = 1;
  if (TSS.pts.length) $('#ts-out').innerHTML = TSS.pts.map((p, i) => { const s = p.s.filter(x => isFinite(x[TSS.i])); if (!s.length) return `<div><b style="color:${TSC[i]}">Place ${i + 1}</b>: ${p.done ? 'no clear scenes' : 'loading…'}</div>`; const dry = s.filter(x => [1, 2, 3].includes(new Date(x.t).getUTCMonth())).map(x => x[TSS.i]), wet = s.filter(x => [8, 9, 10].includes(new Date(x.t).getUTCMonth())).map(x => x[TSS.i]); const md = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN; let drop = 0; for (let k = 5; k < s.length - 2; k++) { const before = md(s.slice(k - 5, k).map(x => x[TSS.i])), after = md(s.slice(k, k + 3).map(x => x[TSS.i])); if (before >= 0.55) drop = Math.min(drop, after - before); } return `<div><b style="color:${TSC[i]}">Place ${i + 1}</b>: ${s.length} clear looks · dry-season median ${fmt(md(dry))} · post-monsoon median ${fmt(md(wet))}${drop < -0.3 ? ` · <b>sustained drop of ${fmt(-drop)}</b> from a green level (harvest or clearing?)` : ''}</div>`; }).join('');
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
async function s1URL(params) { const id = await mosaic('sentinel-1-rtc', S.d0, S.d1, { orbit: SR.o === 'any' ? null : SR.o }); return mosaicURL(id, { collection: 'sentinel-1-rtc', ...params, pixel_selection: 'median', skipcovered: 'false', exitwhenfull: 'false' }); }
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
TABFN.cls = () => guard(async () => { drawClsButtons(); drawClsPts(); const bg = $('#cs-bg .on').dataset.b; aerial(bg === 'hr'); if (!isS2Main()) setTiles('main', await s2URL(s2.tc())); if (CS.canvas) { setImage('img', CS.canvas, CS.R.g, +$('#cs-a').value / 100); clsLegend(); } else setImage('img', null); }, '#cs-out');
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
  const nc = CS.cls.length, folds = 5, conf = Array.from({ length: nc }, () => new Array(nc).fill(0)), pf = CS.pts.map((_, i) => i % folds);
  for (let f = 0; f < folds; f++) { const tr = [], te = []; gid.forEach((g_, i) => (pf[g_] === f ? te : tr).push(i)); if (!te.length || !tr.length) continue; const M = rfTrain(tr.map(i => Xs[i]), tr.map(i => ys[i]), nc, { trees: 30 }); const byPt = new Map(); te.forEach(i => { const pr = rfPredict(M, Xs[i]); const k = gid[i]; if (!byPt.has(k)) byPt.set(k, new Array(nc).fill(0)); byPt.get(k)[pr]++; }); byPt.forEach((v, k) => conf[CS.pts[k].c][v.indexOf(Math.max(...v))]++); await tick(); }
  busy(true, 'Labelling every pixel…'); $('#cs-prog').textContent = 'training the final model…'; await tick();
  const M = rfTrain(Xs, ys, nc, { trees: 60 }); const N = g.W * g.H, out = new Uint8Array(N).fill(255), x = new Array(st.F.length);
  for (let i = 0; i < N; i++) { if (!st.ok[i]) continue; for (let f = 0; f < x.length; f++) x[f] = st.F[f][i]; out[i] = rfPredict(M, x); if (i % 40000 === 0) { $('#cs-prog').textContent = `labelling ${Math.round(i / N * 100)}%`; await tick(); } }
  busy(false); $('#cs-prog').textContent = '';
  const ok = st.ok, R = { g, ch: [Float32Array.from(out, v => v === 255 ? NaN : v)], ok }; const cols = CS.cls.map(c => hex(c[1]));
  CS.R = R; CS.out = out; CS.canvas = paintGrid(R, i => out[i] === 255 ? null : cols[out[i]]); CS.map = true; S.last = { R, name: 'classified_' + seasons().dry[0].slice(0, 4), band: 0, int: true, classes: CS.cls.map(c => c[0]) };
  setImage('img', CS.canvas, g, +$('#cs-a').value / 100); clsLegend();
  const ha = pxArea(g) / 1e4, cnt = new Array(nc).fill(0); let n = 0; for (let i = 0; i < N; i++) if (ok[i] && out[i] !== 255) { cnt[out[i]]++; n++; }
  const tot = conf.flat().reduce((a, b) => a + b, 0), corr = conf.reduce((s, r, i) => s + r[i], 0);
  const imp = M.imp.map((v, i) => [st.names[i], v]).sort((a, b) => b[1] - a[1]).slice(0, 6);
  CS.result = { cnt, ha, conf, names: CS.cls.map(c => c[0]) };
  $('#cs-out').innerHTML = `<div class="ga-big">${tot ? Math.round(corr / tot * 100) : '–'}% correct</div><div class="ga-small">on examples held out of training (5-fold, ${tot} examples) · ${pxSize(g).toFixed(0)} m pixels</div>
  <table><tr><th>Class</th><th class="n">Area</th><th class="n">Share</th></tr>${CS.cls.map(([nm, col], i) => cnt[i] ? `<tr><td><i style="display:inline-block;width:11px;height:11px;border-radius:3px;background:${col}"></i> ${nm}</td><td class="n">${fmtHa(cnt[i] * ha)}</td><td class="n">${(cnt[i] / n * 100).toFixed(1)}%</td></tr>` : '').join('')}</table>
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
function setDates([a, b]) { $('#d0').value = a; $('#d1').value = b; readForm(); }
function segOn(sel, v) { $$(sel + ' button').forEach(b => b.classList.toggle('on', Object.values(b.dataset)[0] === v)); }
TABFN.eu = () => { drawRings(); if (!isTCmos()) guard(async () => setTiles('main', await s2URL(s2.tc())), '#eu-out'); if (S.euCanvas) { setImage('img', S.euCanvas, S.euR.g, 0.9); euLegend(); } else { setImage('img', null); $('#eu-out').innerHTML = `The mill: <b>${EU.name}</b> (${EU.lat.toFixed(3)}, ${EU.lon.toFixed(3)}). ${EU.note}`; } };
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

// ---------- wiring ----------
function seg(sel, fn) { $$(sel + ' button').forEach(b => b.onclick = () => { $$(sel + ' button').forEach(x => x.classList.toggle('on', x === b)); fn(b); }); }
function wire() {
  $$('#nav button').forEach(b => b.onclick = () => show(b.dataset.t));
  $('#presets').innerHTML = PRESETS.map(p => `<button class="ga-chip" data-k="${p.k}">${p.n}</button>`).join('');
  $$('#presets button').forEach(b => b.onclick = () => { const p = PRESETS.find(x => x.k === b.dataset.k); setAOI(p.b, true); if (p.d) setDates(p.d); if (p.k === 'eu') drawRings(); else { map.getSource('rings').setData(FC([])); map.getSource('mill').setData(FC([])); } TABFN.area(); });
  $('#draw').onclick = startDraw; $('#useview').onclick = () => { const b = map.getBounds(); setAOI([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); };
  $('#d0').value = S.d0; $('#d1').value = S.d1; seasonChips(); $('#d0').onchange = $('#d1').onchange = readForm;
  $('#cloud').oninput = e => { $('#cloudv').textContent = e.target.value + '%'; readForm(); };
  seg('#agg', b => S.agg = b.dataset.a); $('#go').onclick = () => TABFN.area();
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
  yearsSel('#ts-y0', '#ts-y1', LASTFULL - 3, YNOW); seg('#ts-i', b => { TSS.i = b.dataset.i; drawTsChart(); }); $('#ts-clr').onclick = () => { TSS.pts = []; drawTsPts(); drawTsChart(); $('#ts-out').textContent = 'Click a place on the map.'; }; $('#ts-y0').onchange = $('#ts-y1').onchange = drawTsChart;
  const y = LASTFULL; $('#ch-a0').value = `${y - 1}-02-01`; $('#ch-a1').value = `${y - 1}-04-30`; $('#ch-b0').value = `${y}-02-01`; $('#ch-b1').value = `${y}-04-30`;
  seg('#ch-i', () => {}); $('#ch-t').oninput = e => $('#ch-tv').textContent = e.target.value; $('#ch-run').onclick = () => guard(runChange, '#ch-out');
  seg('#sr-v', b => { SR.v = b.dataset.v; TABFN.sar(); }); seg('#sr-o', b => { SR.o = b.dataset.o; TABFN.sar(); }); $('#sr-run').onclick = () => guard(radarWater, '#sr-out');
  $('#nl-d').value = iso(new Date(Date.now() - 3 * 864e5)); seg('#nl-v', () => TABFN.nl()); $('#nl-d').onchange = () => TABFN.nl(); $('#nl-a').oninput = e => map.getLayer('r-over') && map.setPaintProperty('r-over', 'raster-opacity', +e.target.value / 100);
  $('#lc-y').innerHTML = CFG.lc.io.years.map(v => `<option>${v}</option>`).join(''); $('#lc-y').value = CFG.lc.io.years[CFG.lc.io.years.length - 1]; seg('#lc-v', b => { LC.v = b.dataset.v; TABFN.lc(); }); $('#lc-y').onchange = () => TABFN.lc(); $('#lc-run').onclick = () => guard(lcArea, '#lc-out');
  seg('#cs-bg', b => aerial(b.dataset.b === 'hr')); $('#cs-undo').onclick = () => { CS.pts.pop(); CS.map = null; drawClsPts(); }; $('#cs-clr').onclick = () => { CS.pts = []; CS.map = null; CS.canvas = null; setImage('img', null); drawClsPts(); legend(null); };
  $('#cs-run').onclick = () => guard(runClassify, '#cs-out'); $('#cs-a').oninput = e => map.getLayer('r-img') && map.setPaintProperty('r-img', 'raster-opacity', +e.target.value / 100);
  $('#eu-steps').innerHTML = EUSTEPS.map(([t, b], i) => `<li>${t}<button data-i="${i}">${b}</button></li>`).join(''); $$('#eu-steps button').forEach(b => b.onclick = () => guard(async () => EUSTEPS[+b.dataset.i][2](), '#eu-out'));
  $('#eu-ring').onclick = drawRings; ['t1', 't2'].forEach(k => $('#eu-' + k).oninput = e => $(`#eu-${k}v`).textContent = (+e.target.value).toFixed(2)); $('#eu-run').onclick = () => guard(runEU, '#eu-out');
  $('#ex-png').onclick = () => guard(exportPNG, '#ex-out'); $('#ex-tif').onclick = () => guard(exportTIF, '#ex-out'); $('#ex-gif').onclick = () => guard(exportGif, '#ex-out'); $('#ex-csv').onclick = exportCSV; $('#ex-pts').onclick = exportPts;
  // deep link: #eu, #ndvi etc.
  let h = location.hash.slice(1); if (h === 'jk' || h === 'euca') h = 'eu'; if (!$(`#nav [data-t="${h}"]`)) h = 'area';
  map.once('load', () => setTimeout(() => { if (h === 'area') TABFN.area(); else show(h); }, 300));
}
initMap(); wire();
window.__rs = { S, show, TABFN, CS, TSS, TL, runClassify, runEU, runChange, measureIdx, radarWater, lcArea, findScenes, buildFrames, exportTIF, exportPNG };
