// AlphaEarth Foundations (Google DeepMind) satellite embeddings: live window reads from the open COGs on Source Cooperative.
// Shared with the GeoFM module (geofm/js/geofm.js); needs globals GeoTIFF and fzstd.
const AEF = 'https://data.source.coop/tge-labs/aef/v1/annual/';
let decoderOn = false;
function ensureDecoder() { if (decoderOn) return; GeoTIFF.addDecoder(50000, () => Promise.resolve(class extends GeoTIFF.BaseDecoder { decodeBlock(buf) { return fzstd.decompress(new Uint8Array(buf)).buffer; } })); decoderOn = true; }
function utm(zone, north) { // forward/inverse WGS84 <-> UTM (Krüger series, sufficient at metre level)
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, lon0 = (zone - 1) * 6 - 180 + 3, n = f / (2 - f), A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
  const al = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240], be = [n / 2 - 2 * n * n / 3 + 37 * n ** 3 / 96, n * n / 48 + n ** 3 / 15, 17 * n ** 3 / 480], de = [2 * n - 2 * n * n / 3 - 2 * n ** 3, 7 * n * n / 3 - 8 * n ** 3 / 5, 56 * n ** 3 / 15];
  const N0 = north ? 0 : 1e7, r = Math.PI / 180;
  return {
    fwd(lon, lat) { const φ = lat * r, λ = (lon - lon0) * r, t = Math.sinh(Math.atanh(Math.sin(φ)) - 2 * Math.sqrt(n) / (1 + n) * Math.atanh(2 * Math.sqrt(n) / (1 + n) * Math.sin(φ))); const ξp = Math.atan(t / Math.cos(λ)), ηp = Math.atanh(Math.sin(λ) / Math.sqrt(1 + t * t)); let ξ = ξp, η = ηp; for (let j = 1; j <= 3; j++) { ξ += al[j - 1] * Math.sin(2 * j * ξp) * Math.cosh(2 * j * ηp); η += al[j - 1] * Math.cos(2 * j * ξp) * Math.sinh(2 * j * ηp); } return [500000 + k0 * A * η, N0 + k0 * A * ξ]; },
    inv(x, y) { const ξ = (y - N0) / (k0 * A), η = (x - 500000) / (k0 * A); let ξp = ξ, ηp = η; for (let j = 1; j <= 3; j++) { ξp -= be[j - 1] * Math.sin(2 * j * ξ) * Math.cosh(2 * j * η); ηp -= be[j - 1] * Math.cos(2 * j * ξ) * Math.sinh(2 * j * η); } const χ = Math.asin(Math.sin(ξp) / Math.cosh(ηp)); let φ = χ; for (let j = 1; j <= 3; j++) φ += de[j - 1] * Math.sin(2 * j * χ); const λ = Math.atan(Math.sinh(ηp) / Math.cos(ξp)); return [lon0 + λ / r, φ / r]; }
  };
}
function deq(v) { return v === -128 ? NaN : Math.sign(v) * (Math.abs(v) / 127.5) ** 2; }
function symEig(M, k) { // top-k eigenvectors of symmetric matrix by orthogonal power iteration
  const n = M.length; let V = Array.from({ length: k }, (_, i) => Array.from({ length: n }, (_, j) => Math.sin(i * 7.1 + j * 1.3)));
  const mul = v => { const o = new Array(n).fill(0); for (let i = 0; i < n; i++) { let s = 0; const Mi = M[i]; for (let j = 0; j < n; j++) s += Mi[j] * v[j]; o[i] = s; } return o; };
  for (let it = 0; it < 60; it++) { V = V.map(mul); for (let i = 0; i < k; i++) { for (let j = 0; j < i; j++) { let d = 0; for (let t = 0; t < n; t++) d += V[i][t] * V[j][t]; for (let t = 0; t < n; t++) V[i][t] -= d * V[j][t]; } let nn = Math.sqrt(V[i].reduce((s, x) => s + x * x, 0)) || 1; V[i] = V[i].map(x => x / nn); } }
  return V;
}
function pcaRGB(X, D_) { // X: Float32Array[n*D], returns rgb Uint8ClampedArray and the basis
  const n = X.length / D_; const mu = new Float64Array(D_), sd = new Float64Array(D_); let cnt = 0;
  for (let i = 0; i < n; i++) { if (Number.isNaN(X[i * D_])) continue; cnt++; for (let d = 0; d < D_; d++) mu[d] += X[i * D_ + d]; }
  for (let d = 0; d < D_; d++) mu[d] /= Math.max(1, cnt);
  for (let i = 0; i < n; i++) { if (Number.isNaN(X[i * D_])) continue; for (let d = 0; d < D_; d++) { const z = X[i * D_ + d] - mu[d]; sd[d] += z * z; } }
  for (let d = 0; d < D_; d++) sd[d] = Math.sqrt(sd[d] / Math.max(1, cnt)) || 1;
  const C = Array.from({ length: D_ }, () => new Array(D_).fill(0)); const step = Math.max(1, Math.floor(n / 20000));
  for (let i = 0; i < n; i += step) { if (Number.isNaN(X[i * D_])) continue; const z = new Float64Array(D_); for (let d = 0; d < D_; d++) z[d] = (X[i * D_ + d] - mu[d]) / sd[d]; for (let a = 0; a < D_; a++) { const Ca = C[a], za = z[a]; for (let b = a; b < D_; b++) Ca[b] += za * z[b]; } }
  for (let a = 0; a < D_; a++) for (let b = 0; b < a; b++) C[a][b] = C[b][a];
  const V = symEig(C, 3); const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { let s = 0; if (Number.isNaN(X[i * D_])) { P[i * 3 + c] = NaN; continue; } for (let d = 0; d < D_; d++) s += V[c][d] * (X[i * D_ + d] - mu[d]) / sd[d]; P[i * 3 + c] = s; }
  const rgb = new Uint8ClampedArray(n * 4); const lo = [0, 0, 0], hi = [0, 0, 0];
  for (let c = 0; c < 3; c++) { const vals = []; for (let i = 0; i < n; i += step) if (!Number.isNaN(P[i * 3 + c])) vals.push(P[i * 3 + c]); vals.sort((a, b) => a - b); lo[c] = vals[Math.floor(vals.length * 0.02)] ?? 0; hi[c] = vals[Math.floor(vals.length * 0.98)] ?? 1; }
  for (let i = 0; i < n; i++) { if (Number.isNaN(P[i * 3])) { rgb[i * 4 + 3] = 0; continue; } for (let c = 0; c < 3; c++) rgb[i * 4 + c] = 255 * Math.min(1, Math.max(0, (P[i * 3 + c] - lo[c]) / (hi[c] - lo[c] || 1))); rgb[i * 4 + 3] = 255; }
  return { rgb, V, mu, sd };
}
function cosineChange(A, B, D_) { const n = A.length / D_; const out = new Float32Array(n); for (let i = 0; i < n; i++) { let ab = 0, aa = 0, bb = 0; const a0 = A[i * D_], b0 = B[i * D_]; if (Number.isNaN(a0) || Number.isNaN(b0)) { out[i] = NaN; continue; } for (let d = 0; d < D_; d++) { const x = A[i * D_ + d], y = B[i * D_ + d]; ab += x * y; aa += x * x; bb += y * y; } out[i] = 1 - ab / (Math.sqrt(aa * bb) || 1); } return out; }
export async function readWindow(rel, box, resM) {
  ensureDecoder();
  const tiff = await GeoTIFF.fromUrl(AEF + rel, { allowFullFile: false }); const img0 = await tiff.getImage(0); const keys = img0.getGeoKeys(); const epsg = keys.ProjectedCSTypeGeoKey; const zone = epsg % 100, north = Math.floor(epsg / 100) === 326; const P = utm(zone, north);
  const [x0, y0] = P.fwd(box[0], box[1]), [x1, y1] = P.fwd(box[2], box[3]); const xmin = Math.min(x0, x1), xmax = Math.max(x0, x1), ymin = Math.min(y0, y1), ymax = Math.max(y0, y1);
  const count = await tiff.getImageCount(); const MT = img0.fileDirectory.ModelTransformation; let ox, oy, rx0, ry0; if (MT) { ox = MT[3]; oy = MT[7]; rx0 = MT[0]; ry0 = MT[5]; } else { [ox, oy] = img0.getOrigin(); [rx0, ry0] = img0.getResolution(); } const W0 = img0.getWidth(); let level = 0; // AEF tiles use ModelTransformation with +y scale (bottom-up rows)
  for (let i = 0; i < count; i++) { const im = await tiff.getImage(i); const sc = W0 / im.getWidth(); if (Math.abs(rx0) * sc <= resM * 1.01) level = i; else break; }
  const img = await tiff.getImage(level); const W = img.getWidth(), H = img.getHeight(); const sc = W0 / W; const rx = rx0 * sc, ry = ry0 * sc; // overviews carry no geotransform: derive from level 0
  const col = x => Math.floor((x - ox) / rx), row = y => Math.floor((y - oy) / ry); let c0 = col(xmin), c1 = col(xmax), r0 = row(ymax), r1 = row(ymin); if (r0 > r1) [r0, r1] = [r1, r0]; if (c0 > c1) [c0, c1] = [c1, c0];
  c0 = Math.max(0, c0); r0 = Math.max(0, r0); c1 = Math.min(W, c1 + 1); r1 = Math.min(H, r1 + 1); if (c1 - c0 < 2 || r1 - r0 < 2) throw new Error('box does not overlap this tile at this resolution');
  const ras = await img.readRasters({ window: [c0, r0, c1, r1], interleave: false }); const w = c1 - c0, h = r1 - r0, Dn = ras.length; const X = new Float32Array(w * h * Dn);
  for (let d = 0; d < Dn; d++) { const b = ras[d]; for (let i = 0; i < w * h; i++) X[i * Dn + d] = deq(b[i]); }
  // geographic bounds of the window (handle bottom-up rasters where ry > 0)
  const xa = ox + c0 * rx, xb = ox + c1 * rx, ya = oy + r0 * ry, yb = oy + r1 * ry; const corners = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]].map(([x, y]) => P.inv(x, y)); const flip = ry > 0;
  return { X, w, h, D: Dn, corners, flip, zone, north, origin: [ox, oy], res: [rx, ry], c0, r0, P };
}

let IDX = null;
export async function aefTiles(year, box) {
  if (!IDX) IDX = await (await fetch('aef_india.json')).json();
  return IDX.filter(r => r[0] === year && r[2] <= box[2] && r[4] >= box[0] && r[3] <= box[3] && r[5] >= box[1]).map(r => ({ rel: r[1], overlap: Math.max(0, Math.min(r[4], box[2]) - Math.max(r[2], box[0])) * Math.max(0, Math.min(r[5], box[3]) - Math.max(r[3], box[1])) })).sort((a, b) => b.overlap - a.overlap);
}
// read every AlphaEarth tile that touches the box and place them on one grid (the first tile's UTM grid)
export async function readMosaic(year, box, resM, prog = () => {}) {
  const T = await aefTiles(year, box); if (!T.length) throw new Error(`no AlphaEarth tile covers this box in ${year}`);
  prog(`tile 1 of ${T.length}`); const R0 = await readWindow(T[0].rel, box, resM); if (T.length === 1) return R0;
  const { P, origin: [ox, oy], res: [rx, ry], D } = R0; const pts = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].map(([a, b]) => P.fwd(a, b));
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); let c0 = Math.floor((Math.min(...xs) - ox) / rx), c1 = Math.floor((Math.max(...xs) - ox) / rx), r0 = Math.floor((Math.max(...ys) - oy) / ry), r1 = Math.floor((Math.min(...ys) - oy) / ry);
  if (r0 > r1) [r0, r1] = [r1, r0]; if (c0 > c1) [c0, c1] = [c1, c0]; c1++; r1++; const w = c1 - c0, h = r1 - r0; const X = new Float32Array(w * h * D).fill(NaN);
  const put = R => { const same = R.zone === R0.zone && R.north === R0.north; for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const o = (r * w + c) * D; if (!isNaN(X[o])) continue; let x = ox + (c0 + c + 0.5) * rx, y = oy + (r0 + r + 0.5) * ry; if (!same) { const ll = P.inv(x, y); [x, y] = R.P.fwd(ll[0], ll[1]); } const cc = Math.floor((x - R.origin[0]) / R.res[0]) - R.c0, rr = Math.floor((y - R.origin[1]) / R.res[1]) - R.r0; if (cc < 0 || rr < 0 || cc >= R.w || rr >= R.h) continue; const k = (rr * R.w + cc) * D; if (isNaN(R.X[k])) continue; for (let d = 0; d < D; d++) X[o + d] = R.X[k + d]; } };
  put(R0); for (let i = 1; i < T.length; i++) { prog(`tile ${i + 1} of ${T.length}`); try { put(await readWindow(T[i].rel, box, resM)); } catch (e) { } }
  const xa = ox + c0 * rx, xb = ox + c1 * rx, ya = oy + r0 * ry, yb = oy + r1 * ry; const corners = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]].map(([x, y]) => P.inv(x, y));
  return { ...R0, X, w, h, corners, c0, r0, tiles: T.length };
}
export { pcaRGB, cosineChange, utm };
