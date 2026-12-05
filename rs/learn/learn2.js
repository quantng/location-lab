/* Learn: remote sensing from first principles — part 2 (sections 5–11) */
(function () {
'use strict';
const { $, S, T, clear, chips, mulberry32, gauss, fmtN, sig, sci, sup } = window.__learnH;

/* ════════════════ 5. Orbits and revisit ════════════════ */
const R_E = 6371, GM = 398600.4418, WE = 7.2921159e-5, OMD = 2 * Math.PI / (365.2422 * 86400), EQ = 40075;
const OR = { H: 786, W: 290, N: 2, radar: false, t: 0, play: true, preset: 0 };
const OR_PRE = [
  { label: 'Sentinel-2 (2 satellites)', H: 786, W: 290, N: 2, radar: false, pub: '5 days (10 each)' },
  { label: 'Landsat 8 + 9', H: 705, W: 185, N: 2, radar: false, pub: '8 days (16 each)' },
  { label: 'PlanetScope (approx. 200)', H: 500, W: 32, N: 200, radar: false, pub: 'near-daily' },
  { label: 'NISAR (radar)', H: 747, W: 240, N: 1, radar: true, pub: '12-day repeat' }
];
const SPEEDS = [0.05, 0.25, 1, 2, 4];
let orCov, orCovN, orFirst, orTrack, orBase, orCovCv, orP, orLast = 0, orMilestones;
function orbitParams(H) {
  const a = R_E + H, n = Math.sqrt(GM / (a * a * a)), T = 2 * Math.PI / n;
  const ci = -Math.pow(a / 12352, 3.5), inc = Math.acos(Math.max(-1, Math.min(1, ci)));
  return { a, n, T, inc };
}
function satPos(k, t) {
  const p = orP, u = 2 * Math.PI * k / OR.N + p.n * t;
  const lat = Math.asin(Math.sin(p.inc) * Math.sin(u));
  let lon = Math.atan2(Math.cos(p.inc) * Math.sin(u), Math.cos(u)) + (OMD - WE) * t + 1.3;
  lon = ((lon + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return [lat, lon, Math.cos(u) < 0];
}
function orReset() {
  orP = orbitParams(OR.H);
  OR.t = 0; orCov = new Uint8Array(360 * 180); orCovN = 0; orFirst = {}; orTrack = [];
  orMilestones = { 50: null, 90: null, 99: null };
  updOrOut();
}
const BAND_CELLS = 120 * 360;
function markCov(latr, lonr) {
  const la = latr * 180 / Math.PI, lo = lonr * 180 / Math.PI;
  if (la < -90 || la >= 90) return;
  const r = Math.floor(la + 90), c = ((Math.floor(lo + 180) % 360) + 360) % 360, i = r * 360 + c;
  if (!orCov[i]) { orCov[i] = 1; if (la >= -60 && la < 60) orCovN++; }
}
function orStep(t0, t1) {
  const dt = OR.N <= 10 ? 5 : 10;
  const half = OR.W / 2, nS = Math.max(1, Math.ceil(OR.W / 25)), stepKm = OR.W / nS;
  for (let t = t0; t < t1; t += dt) {
    for (let k = 0; k < OR.N; k++) {
      const [la, lo, desc] = satPos(k, t);
      if (!OR.radar && !desc) continue;
      const [la2, lo2] = satPos(k, t + 1);
      let dE = (lo2 - lo); if (dE > Math.PI) dE -= 2 * Math.PI; if (dE < -Math.PI) dE += 2 * Math.PI;
      dE *= Math.cos(la); const dN = la2 - la; const m = Math.hypot(dE, dN) || 1;
      const pE = dN / m, pN = -dE / m, cl = Math.max(0.05, Math.cos(la));
      for (let s = -half; s <= half + 1e-6; s += stepKm) {
        const off = s / R_E;
        markCov(la + pN * off, lo + pE * off / cl);
      }
    }
  }
  const frac = orCovN / BAND_CELLS;
  for (const m of [50, 90, 99]) if (orMilestones[m] === null && frac * 100 >= m) orMilestones[m] = t1 / 86400;
}
function orDrawBase() {
  orBase = document.createElement('canvas'); orBase.width = 1000; orBase.height = 500;
  const g = orBase.getContext('2d');
  g.fillStyle = '#f7f9fc'; g.fillRect(0, 0, 1000, 500);
  g.fillStyle = '#e2e2e2'; g.strokeStyle = '#8a8a8a'; g.lineWidth = 1;
  for (const ring of window.WORLD110 || []) {
    g.beginPath();
    for (let i = 0; i < ring.length; i += 2) { const x = (ring[i] + 180) / 360 * 1000, y = (90 - ring[i + 1]) / 180 * 500; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.closePath(); g.fill(); g.stroke();
  }
  orCovCv = document.createElement('canvas'); orCovCv.width = 360; orCovCv.height = 180;
}
function orDraw() {
  const cv = $('or-cv'), g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1000, 560);
  g.drawImage(orBase, 0, 0);
  // coverage
  const cg = orCovCv.getContext('2d'), im = cg.createImageData(360, 180);
  for (let r = 0; r < 180; r++) for (let c = 0; c < 360; c++) {
    if (!orCov[r * 360 + c]) continue;
    const j = ((179 - r) * 360 + c) * 4; im.data[j] = 70; im.data[j + 1] = 125; im.data[j + 2] = 205; im.data[j + 3] = 105;
  }
  cg.putImageData(im, 0, 0);
  g.imageSmoothingEnabled = false; g.drawImage(orCovCv, 0, 0, 1000, 500);
  // graticule
  g.strokeStyle = '#555'; g.setLineDash([6, 5]); g.lineWidth = 1;
  for (const la of [60, 0, -60]) { const y = (90 - la) / 180 * 500; g.beginPath(); g.moveTo(0, y); g.lineTo(1000, y); g.stroke(); }
  g.setLineDash([]);
  g.fillStyle = '#000'; g.font = '600 16px Segoe UI, Arial';
  g.fillText('60° N', 6, (30 / 180) * 500 - 5); g.fillText('Equator', 6, 245); g.fillText('60° S', 6, (150 / 180) * 500 - 5);
  // tracks
  const P = orP, nTr = Math.min(OR.N, 3);
  g.lineWidth = 2;
  for (let k = 0; k < nTr; k++) {
    g.strokeStyle = '#c00000'; g.beginPath(); let px = null;
    for (let s = -P.T * 1.05; s <= 0; s += 45) {
      const [la, lo] = satPos(k, OR.t + s); const x = (lo * 180 / Math.PI + 180) / 360 * 1000, y = (90 - la * 180 / Math.PI) / 180 * 500;
      if (px === null || Math.abs(x - px) > 500) g.moveTo(x, y); else g.lineTo(x, y); px = x;
    }
    g.stroke();
  }
  // satellites and swath
  for (let k = 0; k < OR.N; k++) {
    const [la, lo, desc] = satPos(k, OR.t);
    const x = (lo * 180 / Math.PI + 180) / 360 * 1000, y = (90 - la * 180 / Math.PI) / 180 * 500;
    const active = OR.radar || desc;
    if (OR.N <= 12) {
      const hw = OR.W / 2 / 111.32 / Math.max(0.2, Math.cos(la)) / 360 * 1000;
      g.strokeStyle = active ? 'rgba(30,48,99,0.9)' : 'rgba(120,120,120,0.6)'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(x - hw, y); g.lineTo(x + hw, y); g.stroke();
    }
    g.fillStyle = active ? '#c00000' : '#888'; g.beginPath(); g.arc(x, y, OR.N > 20 ? 3 : 6, 0, 2 * Math.PI); g.fill();
  }
  // status strip
  const day = OR.t / 86400, frac = orCovN / BAND_CELLS;
  g.fillStyle = '#fff'; g.fillRect(0, 500, 1000, 60);
  g.fillStyle = '#000'; g.font = '700 22px Segoe UI, Arial';
  g.fillText(`Day ${day.toFixed(1)}`, 14, 538);
  g.font = '600 20px Segoe UI, Arial';
  g.fillText(`Imaged at least once between 60° S and 60° N: ${(frac * 100).toFixed(1)}%`, 140, 538);
  const rv = revisitDays();
  g.fillText(`Formula revisit: ${rv < 1 ? sig(rv, 2) : rv.toFixed(1)} days`, 720, 538);
}
function revisitDays() { const Nd = 86400 / orP.T; return EQ / (Nd * OR.W * OR.N); }
function updOrOut() {
  const P = orP, Nd = 86400 / P.T, rv = revisitDays();
  $('or-hv').textContent = OR.H + ' km'; $('or-wv').textContent = OR.W + ' km'; $('or-nv').textContent = OR.N;
  const pre = OR_PRE[OR.preset];
  const ms = m => orMilestones[m] === null ? 'running…' : 'day ' + orMilestones[m].toFixed(1);
  $('or-out').innerHTML = `<table>
   <tr><th>Orbit time <i>T</i></th><td class="n">${(P.T / 60).toFixed(1)} min</td></tr>
   <tr><th>Orbits per day <i>N</i></th><td class="n">${Nd.toFixed(2)}</td></tr>
   <tr><th>Tilt (inclination)</th><td class="n">${(P.inc * 180 / Math.PI).toFixed(1)}°</td></tr>
   <tr><th>Equator covered per day</th><td class="n">${fmtN(Nd * OR.W * OR.N, 0)} of 40,075 km</td></tr>
   <tr><th>Revisit, equator</th><td class="n"><b class="lx-big" style="font-size:24px">${rv < 1 ? sig(rv, 2) : rv.toFixed(1)} days</b></td></tr>
   <tr><th>Revisit, Delhi 28.6° N</th><td class="n">${(rv * Math.cos(28.6 * Math.PI / 180)).toFixed(rv < 1 ? 2 : 1)} days</td></tr>
   <tr><th>Simulated 90% / 99% seen</th><td class="n">${ms(90)} / ${ms(99)}</td></tr>
   ${pre ? `<tr><th>Published</th><td class="n">${pre.pub}</td></tr>` : ''}</table>
   <div class="lx-note">${OR.radar ? 'Radar: both the day (descending) and night (ascending) passes image, so places are seen about twice as often as the formula says, from two sides.' : 'Optical: only the daylit (descending) half of each orbit images.'} Simplified model: all satellites share one orbital plane, evenly spaced; Earth is a sphere.${OR.preset === 2 ? ' PlanetScope altitude (475–525 km), swath and count are approximate.' : ''}</div>`;
}
function initOR() {
  orDrawBase();
  const sync = () => { $('or-h').value = OR.H; $('or-w').value = OR.W; $('or-n').value = OR.N; };
  const box = $('or-pre');
  chips(box, OR_PRE, (it, i) => { Object.assign(OR, { H: it.H, W: it.W, N: it.N, radar: it.radar, preset: i }); sync(); setMode(); orReset(); }, 0);
  const mode = document.createElement('div'); mode.className = 'lx-chips'; mode.id = 'or-mode'; box.after(mode);
  const modeBtns = chips(mode, [{ label: 'Optical (daylight passes)', r: false }, { label: 'Radar (day and night)', r: true }], it => { OR.radar = it.r; orReset(); }, 0);
  function setMode() { modeBtns[0].classList.toggle('on', !OR.radar); modeBtns[1].classList.toggle('on', OR.radar); }
  for (const [id, key] of [['or-h', 'H'], ['or-w', 'W'], ['or-n', 'N']]) $(id).addEventListener('input', e => { OR[key] = +e.target.value; OR.preset = -1; box.querySelectorAll('button').forEach(b => b.classList.remove('on')); orReset(); });
  $('or-play').addEventListener('click', () => { OR.play = !OR.play; $('or-play').textContent = OR.play ? '❚❚ Pause' : '▶ Play'; });
  $('or-reset').addEventListener('click', orReset);
  const spLab = () => { const v = SPEEDS[+$('or-sp').value]; $('or-spv').textContent = v + (v === 1 ? ' day' : ' days') + ' per second'; };
  $('or-sp').addEventListener('input', spLab); spLab();
  $('or-key').innerHTML = '<span><i style="background:#e2e2e2"></i>Land</span><span><i style="background:rgba(70,125,205,0.45)"></i>Imaged at least once so far</span><span><i style="background:#c00000;height:4px;border:0"></i>Ground track, last orbit</span><span><i style="background:#c00000;border-radius:50%;width:14px"></i>Satellite (grey = night pass, not imaging)</span><span><i style="background:#1e3063;height:5px;border:0"></i>Swath being imaged now</span>';
  sync(); orReset();
  let lastOut = 0;
  function frame(ts) {
    const dtw = orLast ? Math.min(0.1, (ts - orLast) / 1000) : 0; orLast = ts;
    if (OR.play && dtw > 0) { const t1 = OR.t + SPEEDS[+$('or-sp').value] * 86400 * dtw; orStep(OR.t, t1); OR.t = t1; }
    orDraw();
    if (ts - lastOut > 500) { updOrOut(); lastOut = ts; }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__orbit = { OR, orReset, orStep: (days) => { const t1 = OR.t + days * 86400; orStep(OR.t, t1); OR.t = t1; orDraw(); updOrOut(); } };
}

/* ════════════════ 6. Resolution and mixed pixels ════════════════ */
const RSN = 1000, RSM = 0.3; // 1000 px × 0.3 m = 300 m
const RCL = [['Wheat field', [96, 138, 66]], ['Bare soil', [184, 160, 124]], ['Asphalt', [78, 78, 82]], ['Car', [200, 60, 60]], ['Roof', [208, 210, 212]], ['Tree', [52, 98, 50]], ['Water', [64, 98, 122]]];
let rsCls, rsRGB, rsBase, rsG = 30, rsSel = [148, 100], rsBtns;
function h2(a, b) { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function buildScene() {
  rsCls = new Uint8Array(RSN * RSN); rsRGB = new Uint8ClampedArray(RSN * RSN * 4);
  const rng = mulberry32(7);
  const carCols = [[236, 236, 232], [192, 194, 198], [120, 122, 126], [36, 36, 40], [176, 44, 44], [44, 74, 150], [236, 236, 232], [192, 194, 198]];
  const trees = []; for (let k = 0; k < 40; k++) trees.push([149 + (h2(k, 1) - 0.5) * 1.5, 3 + 7.6 * k + (h2(k, 2) - 0.5) * 2, 3 + h2(k, 3) * 0.9]);
  for (let j = 0; j < RSN; j++) for (let i = 0; i < RSN; i++) {
    const x = (i + 0.5) * RSM, y = (j + 0.5) * RSM;
    let c = 1, col = null;
    const edge = 126 + 1.5 * Math.sin(y / 13);
    if (x < edge) {
      const e = ((x - 62) / 34) ** 2 + ((y - 232) / 22) ** 2;
      if (e < 1) c = 6; else if (e < 1.12) c = 1; else { c = 0; if ((x % 0.9) < 0.3) col = [80, 118, 56]; }
    } else if (x < 131) c = 1;
    else if (x < 144) { c = 2; if (x > 137.3 && x < 137.7 && (y % 9) < 4.5) col = [235, 235, 225]; }
    else if (x < 154) { c = 1; for (const t of trees) if ((x - t[0]) ** 2 + (y - t[1]) ** 2 < t[2] * t[2]) { c = 5; break; } }
    else if (y >= 6 && y < 176 && x < 296) {
      c = 2;
      const oy = (y - 6) % 16.6, row = Math.floor((y - 6) / 16.6) * 2 + (oy >= 4.9 ? 1 : 0);
      const ox = (x - 156) % 2.6, slot = Math.floor((x - 156) / 2.6);
      const inRow = (oy >= 0.2 && oy < 4.7) || (oy >= 5.0 && oy < 9.5);
      if (inRow && x >= 156 && x < 294) {
        if (ox < 0.12) col = [225, 225, 215];
        else if (ox >= 0.4 && ox < 2.2 && h2(slot, row) < 0.86) {
          c = 3; const cc = carCols[Math.floor(h2(row, slot + 99) * carCols.length)];
          const along = oy < 4.9 ? oy - 0.2 : 9.5 - oy; // distance from aisle side
          col = (along > 1.1 && along < 1.7) || (along > 3.6 && along < 3.9) ? [40, 48, 58] : cc;
        }
      }
    }
    else if (x >= 154 && y >= 180 && y < 189) c = 2;
    else if (x >= 168 && x < 284 && y >= 194 && y < 266) { c = 4; col = ((x - 168) % 6) < 3 ? [214, 216, 218] : [190, 193, 196]; }
    else if (x >= 200 && x < 250 && y >= 276 && y < 296) { c = 4; col = [168, 152, 140]; }
    const k = j * RSN + i; rsCls[k] = c;
    const base = col || RCL[c][1], nz = (rng() - 0.5) * 16;
    rsRGB[k * 4] = base[0] + nz; rsRGB[k * 4 + 1] = base[1] + nz; rsRGB[k * 4 + 2] = base[2] + nz; rsRGB[k * 4 + 3] = 255;
  }
  rsBase = document.createElement('canvas'); rsBase.width = RSN; rsBase.height = RSN;
  rsBase.getContext('2d').putImageData(new ImageData(rsRGB, RSN, RSN), 0, 0);
}
function cellRange(ci, g) { const f = g / RSM; return [Math.floor(ci * f + 1e-9), Math.min(RSN, Math.floor((ci + 1) * f + 1e-9))]; }
function drawRS() {
  const cv = $('rs-cv'), g = cv.getContext('2d'), W = cv.width;
  g.clearRect(0, 0, W, W);
  if (rsG === 0.3) { g.imageSmoothingEnabled = true; g.drawImage(rsBase, 0, 0, W, W); }
  else {
    const n = Math.round(300 / rsG), sm = document.createElement('canvas'); sm.width = n; sm.height = n;
    const im = sm.getContext('2d').createImageData(n, n);
    for (let cj = 0; cj < n; cj++) { const [j0, j1] = cellRange(cj, rsG); for (let ci = 0; ci < n; ci++) {
      const [i0, i1] = cellRange(ci, rsG); let r = 0, gg = 0, b = 0, m = 0;
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const k = (j * RSN + i) * 4; r += rsRGB[k]; gg += rsRGB[k + 1]; b += rsRGB[k + 2]; m++; }
      const o = (cj * n + ci) * 4; im.data[o] = r / m; im.data[o + 1] = gg / m; im.data[o + 2] = b / m; im.data[o + 3] = 255;
    } }
    sm.getContext('2d').putImageData(im, 0, 0);
    g.imageSmoothingEnabled = false; g.drawImage(sm, 0, 0, W, W);
    if (rsG >= 10) { g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1; for (let k = 1; k < n; k++) { const p = k * W / n; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, W); g.moveTo(0, p); g.lineTo(W, p); g.stroke(); } }
  }
  // selection
  const px = W / 300;
  if (rsG === 0.3) { g.strokeStyle = '#ff2020'; g.lineWidth = 3; g.beginPath(); g.arc(rsSel[0] * px, rsSel[1] * px, 14, 0, 2 * Math.PI); g.stroke(); }
  else { const ci = Math.floor(rsSel[0] / rsG), cj = Math.floor(rsSel[1] / rsG); g.strokeStyle = '#ff2020'; g.lineWidth = 4; g.strokeRect(ci * rsG * px, cj * rsG * px, rsG * px, rsG * px); }
  // scale bar
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(W - 230, W - 54, 214, 42);
  g.fillStyle = '#000'; g.fillRect(W - 216, W - 26, 50 * px, 8);
  g.font = '700 20px Segoe UI, Arial'; g.fillText('50 m', W - 216 + 50 * px + 10, W - 18);
  g.fillText('Pixel ' + (rsG === 0.3 ? '0.3' : rsG) + ' m', W - 216, W - 34);
  updMix();
}
function updMix() {
  const g = rsG, fr = new Array(RCL.length).fill(0); let r = 0, gg = 0, b = 0, m = 0;
  let i0, i1, j0, j1;
  if (g === 0.3) { i0 = Math.floor(rsSel[0] / RSM); i1 = i0 + 1; j0 = Math.floor(rsSel[1] / RSM); j1 = j0 + 1; }
  else { [i0, i1] = cellRange(Math.floor(rsSel[0] / g), g); [j0, j1] = cellRange(Math.floor(rsSel[1] / g), g); }
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const k = j * RSN + i; fr[rsCls[k]]++; r += rsRGB[k * 4]; gg += rsRGB[k * 4 + 1]; b += rsRGB[k * 4 + 2]; m++; }
  const carPx = 8.1 / (g * g);
  const verdict = g <= 0.5 ? 'Cars are countable: each covers about ' + Math.round(carPx) + ' pixels.' : g <= 3 ? 'A car is about ' + sig(carPx, 2) + ' pixel: you see blobs, not cars.' : 'A car is ' + sig(carPx, 2) + ' of a pixel: invisible. Only the average colour of the yard remains.';
  const rows = fr.map((n, c) => [c, n / m]).filter(x => x[1] > 0).sort((a, b2) => b2[1] - a[1]).map(([c, f]) =>
    `<tr><td><i style="display:inline-block;width:18px;height:14px;background:rgb(${RCL[c][1]});border:1px solid #777;margin-right:6px"></i>${RCL[c][0]}</td><td style="width:45%"><div style="height:14px;background:#9aa7c2;width:${(f * 100).toFixed(1)}%"></div></td><td class="n">${(f * 100).toFixed(1)}%</td></tr>`).join('');
  $('rs-mix').innerHTML = `<div class="lx-row"><div style="width:58px;height:58px;border:1px solid #555;border-radius:6px;background:rgb(${Math.round(r / m)},${Math.round(gg / m)},${Math.round(b / m)})"></div>
    <div><b>Selected ${g === 0.3 ? '0.3' : g} m pixel</b> covers ${sig(g * g, 3)} m² of ground and records this single colour.<br>${verdict}</div></div>
    <table style="margin-top:6px"><tr><th>What is inside the pixel</th><th></th><th class="n">Share</th></tr>${rows}</table>`;
}
const GSD_PRE = [['WorldView-3 (617 km, 0.5 µrad)', 617, 0.5], ['PlanetScope SuperDove (500 km, 7.8 µrad)', 500, 7.8], ['Sentinel-2 (786 km, 12.7 µrad)', 786, 12.7], ['Landsat 8/9 (705 km, 42.6 µrad)', 705, 42.6]];
const ifovFromV = v => 0.3 * Math.pow(100 / 0.3, v / 1000), vFromIfov = f => Math.round(1000 * Math.log(f / 0.3) / Math.log(100 / 0.3));
function updGSD() {
  const H = +$('gsd-h').value, I = ifovFromV(+$('gsd-i').value), gsd = H * 1e3 * I * 1e-6;
  $('gsd-hv').textContent = H + ' km'; $('gsd-iv').textContent = sig(I, 2) + ' µrad';
  $('gsd-out').innerHTML = `<div><span class="lx-big">GSD = ${sig(gsd, 2)} m</span> &nbsp; = ${H} km × ${sig(I, 2)} µrad</div>
   <table><tr><th>Pixels per km²</th><td class="n">${sci(1e6 / (gsd * gsd), 3)}</td></tr>
   <tr><th>Pixels on one car (4.5 m × 1.8 m)</th><td class="n">${sig(8.1 / (gsd * gsd), 2)}</td></tr>
   <tr><th>Pixels on a 1-hectare field (100 m × 100 m)</th><td class="n">${fmtN(Math.round(1e4 / (gsd * gsd)), 0)}</td></tr></table>
   <div class="lx-note">IFOV values are back-calculated from published altitude and pixel size. Example: a 10 µm detector behind a 1 m focal-length telescope sees 10 µrad.</div>`;
  const svg = $('gsd-svg'); clear(svg);
  T(svg, 20, 28, 'One detector element sees a thin cone; where it meets the ground is one pixel (angle exaggerated)', { 'font-size': 17, 'font-weight': 700 });
  const cx = 250, top = 60, gy = 250, half = Math.min(120, 6 + 18 * Math.log10(1 + gsd * 10));
  S('rect', { x: cx - 26, y: top - 14, width: 52, height: 26, fill: '#1e3063' }, svg);
  S('path', { d: `M${cx} ${top + 12}L${cx - half} ${gy}L${cx + half} ${gy}Z`, fill: '#fff4c2', stroke: '#c9a800' }, svg);
  S('line', { x1: 40, x2: 470, y1: gy, y2: gy, stroke: '#000', 'stroke-width': 2 }, svg);
  S('rect', { x: cx - half, y: gy - 6, width: 2 * half, height: 12, fill: '#c00000' }, svg);
  T(svg, cx + 36, top + 6, 'Satellite at altitude H = ' + H + ' km', { 'font-size': 17 });
  T(svg, cx + 14, top + 70, 'IFOV = ' + sig(I, 2) + ' µrad', { 'font-size': 17, fill: '#8a6d00', 'font-weight': 700 });
  T(svg, cx, gy + 32, 'GSD = ' + sig(gsd, 2) + ' m (one pixel)', { 'font-size': 18, 'text-anchor': 'middle', 'font-weight': 700, fill: '#c00000' });
  // what fits in one pixel
  const things = [['Car, 4.5 m', 4.5], ['Tennis court, 24 m', 23.8], ['Cricket pitch, 20 m', 20.1], ['Football pitch, 105 m', 105]];
  T(svg, 560, 80, 'Objects measured in pixels at this GSD', { 'font-size': 17, 'font-weight': 700 });
  things.forEach(([n, m], i) => { const y = 112 + i * 40; T(svg, 560, y, n, { 'font-size': 17 }); T(svg, 960, y, sig(m / gsd, 2) + ' pixels long', { 'font-size': 17, 'text-anchor': 'end', 'font-weight': 600 }); S('line', { x1: 560, x2: 960, y1: y + 10, y2: y + 10, stroke: '#ddd' }, svg); });
}
function initRS() {
  buildScene();
  rsBtns = chips($('rs-res'), [0.3, 3, 10, 30].map(g => ({ label: g + ' m' + (g === 0.3 ? ' (very high resolution)' : g === 3 ? ' (PlanetScope)' : g === 10 ? ' (Sentinel-2)' : ' (Landsat)'), g })), it => { rsG = it.g; drawRS(); }, 3);
  $('rs-cv').addEventListener('click', e => { const r = e.target.getBoundingClientRect(); rsSel = [(e.clientX - r.left) / r.width * 300, (e.clientY - r.top) / r.height * 300]; drawRS(); });
  $('rs-key').innerHTML = RCL.map(c => `<span><i style="background:rgb(${c[1]})"></i>${c[0]}</span>`).join('') + '<span><i style="background:#fff;border:3px solid #ff2020"></i>Selected pixel</span>';
  drawRS();
  chips($('gsd-pre'), GSD_PRE.map(p => ({ label: p[0], H: p[1], I: p[2] })), it => { $('gsd-h').value = it.H; $('gsd-i').value = vFromIfov(it.I); updGSD(); }, 2);
  $('gsd-h').value = 786; $('gsd-i').value = vFromIfov(12.7);
  $('gsd-h').addEventListener('input', updGSD); $('gsd-i').addEventListener('input', updGSD);
  updGSD();
  window.__rs = { set: (g, x, y) => { rsG = g; if (x != null) rsSel = [x, y]; rsBtns.forEach((b, i) => b.classList.toggle('on', [0.3, 3, 10, 30][i] === g)); drawRS(); } };
}

/* ════════════════ 7. Radiometric resolution ════════════════ */
let seaBase;
function buildSea() {
  const W = 1000, H = 360, rng = mulberry32(11); seaBase = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0.03 + 0.012 * x / W + 0.003 * Math.sin(x / 37 + y / 23) + gauss(rng) * 0.0007;
    // oil film: irregular blob, 0.004 darker
    const dx = (x - 330) / 190, dy = (y - 190) / 80, rr = dx * dx + dy * dy + 0.25 * Math.sin(x / 31) * Math.cos(y / 17);
    if (rr < 1) v -= 0.004;
    // ship wake (V shape behind a ship at 760,150 heading right)
    const sx = 760 - x, sy = Math.abs(y - 150);
    if (sx > 0 && sx < 380 && Math.abs(sy - sx * 0.33) < 4 + sx * 0.02) v += 0.005;
    if (sx > 0 && sx < 300 && sy < 3) v += 0.004;
    if (x >= 760 && x < 800 && Math.abs(y - 150) < 7) v = 0.22;
    seaBase[y * W + x] = v;
  }
}
function updBD() {
  const n = +$('bd-s').value, L = Math.pow(2, n), step = 1 / (L - 1);
  $('bd-v').textContent = n + (n === 1 ? ' bit' : ' bits') + ' = ' + fmtN(L, 0) + ' levels';
  const q = v => Math.round(Math.max(0, Math.min(1, v)) * (L - 1)) / (L - 1);
  const rc = $('bd-ramp'), rg = rc.getContext('2d'), ri = rg.createImageData(1000, 110);
  for (let x = 0; x < 1000; x++) { const g = Math.round(q(x / 999) * 255); for (let y = 0; y < 110; y++) { const k = (y * 1000 + x) * 4; ri.data[k] = ri.data[k + 1] = ri.data[k + 2] = g; ri.data[k + 3] = 255; } }
  rg.putImageData(ri, 0, 0);
  const sc = $('bd-sea'), sg = sc.getContext('2d'), si = sg.createImageData(1000, 360);
  for (let i = 0; i < seaBase.length; i++) { const g = Math.max(0, Math.min(255, q(seaBase[i]) / 0.08 * 255)); si.data[i * 4] = si.data[i * 4 + 1] = si.data[i * 4 + 2] = g; si.data[i * 4 + 3] = 255; }
  sg.putImageData(si, 0, 0);
  sg.fillStyle = 'rgba(255,255,255,0.92)'; sg.fillRect(8, 8, 400, 34); sg.fillStyle = '#000'; sg.font = '700 20px Segoe UI, Arial';
  sg.fillText('Ship (right), its wake, oil film (left)', 16, 32);
  const vis = step > 0.008 ? '<span class="lx-warn">No: one step is far larger than the 0.004 difference, so the film vanishes.</span>' : step > 0.002 ? 'Partly: the film is about one step darker; its edges are blocky.' : '<span class="lx-ok">Yes: the film spans several steps.</span>';
  const MB = 10980 * 10980 * n / 8 / 1e6;
  $('bd-out').innerHTML = `<table>
   <tr><th>Grey levels, 2<sup>${n}</sup></th><td class="n"><b>${fmtN(L, 0)}</b></td></tr>
   <tr><th>Smallest step (reflectance)</th><td class="n">${sig(step, 2)}</td></tr>
   <tr><th>Oil film (0.004 darker) visible?</th><td>${vis}</td></tr>
   <tr><th>Raw size, one Sentinel-2 10 m band (10,980² pixels)</th><td class="n">${fmtN(MB, 0)} MB</td></tr></table>
   <div class="lx-note">Typical bit depths: phone JPEG 8 bits (256); WorldView-3 11 bits (2,048); Sentinel-2 and PlanetScope 12 bits (4,096); Landsat 9 14 bits (16,384). Screens show only 256 levels, so panel B is stretched to reveal the dark range, as an analyst would.</div>`;
}
function initBD() { buildSea(); $('bd-s').addEventListener('input', updBD); updBD(); }

/* ════════════════ 8. SAR basics ════════════════ */
function updSG() {
  const th = +$('sg-s').value, r = th * Math.PI / 180, svg = $('sg-svg'); clear(svg);
  $('sg-v').textContent = th + '°';
  const sx = 90, sy = 80, gy = 450, mh = 100, alpha = 35, beta = 50;
  const px = sx + (gy - mh - sy) * Math.tan(r), py = gy - mh;
  T(svg, 20, 30, 'Side-looking radar geometry (schematic, not to scale)', { 'font-size': 19, 'font-weight': 700 });
  const e1 = (th - 8) * Math.PI / 180, e2 = (th + 8) * Math.PI / 180;
  const g1 = sx + (gy - sy) * Math.tan(e1), g2 = Math.min(sx + (gy - sy) * Math.tan(e2), 985);
  S('path', { d: `M${sx} ${sy}L${g1} ${gy}L${g2} ${gy}Z`, fill: '#fff4c2', stroke: '#d8c25a' }, svg);
  S('rect', { x: 20, y: gy, width: 965, height: 30, fill: '#efe7d8' }, svg);
  S('line', { x1: 20, x2: 985, y1: gy, y2: gy, stroke: '#000', 'stroke-width': 2 }, svg);
  const fb = px - mh / Math.tan(alpha * Math.PI / 180), bb = px + mh / Math.tan(beta * Math.PI / 180);
  const lay = th < alpha, shadow = th > 90 - beta;
  S('path', { d: `M${fb} ${gy}L${px} ${py}L${px} ${gy}Z`, fill: lay ? '#f3b7b7' : '#c9dcb8', stroke: '#555' }, svg);
  S('path', { d: `M${px} ${py}L${bb} ${gy}L${px} ${gy}Z`, fill: shadow ? '#9a9a9a' : '#b6c9a6', stroke: '#555' }, svg);
  if (shadow) {
    const sh = Math.min(px + mh * Math.tan(r), 985);
    S('line', { x1: px, y1: py, x2: sh, y2: gy, stroke: '#555', 'stroke-dasharray': '6 4', 'stroke-width': 1.5 }, svg);
    S('line', { x1: bb, x2: sh, y1: gy, y2: gy, stroke: '#555', 'stroke-width': 9 }, svg);
  }
  S('line', { x1: sx, x2: sx, y1: sy + 14, y2: gy, stroke: '#333', 'stroke-dasharray': '6 5' }, svg);
  T(svg, sx - 8, (sy + gy) / 2, 'Nadir (straight down)', { 'font-size': 16, 'text-anchor': 'middle', transform: `rotate(-90 ${sx - 8} ${(sy + gy) / 2})` });
  S('line', { x1: sx, x2: px, y1: sy, y2: py, stroke: '#1e3063', 'stroke-width': 3 }, svg);
  const mx = sx + (px - sx) * 0.22, my = sy + (py - sy) * 0.22;
  T(svg, mx + 10, my - 8, 'Slant range R', { 'font-size': 18, 'font-weight': 700, fill: '#1e3063', transform: `rotate(${90 - th} ${mx + 10} ${my - 8})` });
  S('line', { x1: px, x2: px, y1: py, y2: py - 130, stroke: '#333', 'stroke-dasharray': '5 4' }, svg);
  const ar = 80, a0 = -Math.PI / 2, a1 = -Math.PI / 2 - r;
  S('path', { d: `M${px + ar * Math.cos(a0)} ${py + ar * Math.sin(a0)} A${ar} ${ar} 0 0 0 ${px + ar * Math.cos(a1)} ${py + ar * Math.sin(a1)}`, fill: 'none', stroke: '#c00000', 'stroke-width': 3 }, svg);
  T(svg, px + 10, py - 100, 'θ = ' + th + '°', { 'font-size': 20, 'font-weight': 800, fill: '#c00000' });
  T(svg, px + 10, py - 78, 'incidence angle', { 'font-size': 16, fill: '#c00000' });
  S('rect', { x: sx - 16, y: sy - 12, width: 32, height: 24, fill: '#1e3063' }, svg);
  S('rect', { x: sx - 62, y: sy - 6, width: 42, height: 12, fill: '#9fb3d9', stroke: '#1e3063' }, svg);
  S('rect', { x: sx + 20, y: sy - 6, width: 42, height: 12, fill: '#9fb3d9', stroke: '#1e3063' }, svg);
  T(svg, sx + 72, sy + 6, 'Radar satellite flying into the page (Sentinel-1 altitude H = 693 km)', { 'font-size': 17 });
  // ground range arrow
  S('line', { x1: sx, x2: px, y1: gy + 16, y2: gy + 16, stroke: '#000', 'stroke-width': 1.5 }, svg);
  T(svg, (sx + px) / 2, gy + 50, 'Ground range (distance from nadir)', { 'font-size': 16, 'text-anchor': 'middle' });
  // legend
  const lx = 660, ly = 300;
  S('rect', { x: lx - 10, y: ly - 26, width: 335, height: 150, fill: '#fff', stroke: '#bbb' }, svg);
  [['#fff4c2', 'Radar beam'], [lay ? '#f3b7b7' : '#c9dcb8', lay ? 'Slope facing radar, 35°: LAYOVER' : 'Slope facing radar, 35°'], [shadow ? '#9a9a9a' : '#b6c9a6', shadow ? 'Back slope, 50°: IN SHADOW' : 'Back slope, 50°: lit'], ['#555', 'Ground with no echo (shadow)']].forEach(([c, t], i) => {
    S('rect', { x: lx, y: ly - 14 + i * 32, width: 26, height: 18, fill: c, stroke: '#555' }, svg);
    T(svg, lx + 36, ly + i * 32, t, { 'font-size': 16, 'font-weight': (i === 1 && lay) || (i === 2 && shadow) ? 700 : 400 });
  });
  const H = 693, R = H / Math.cos(r), G = H * Math.tan(r), dg = 3 / Math.sin(r);
  const ratio = Math.sin(r - alpha * Math.PI / 180) / (Math.sin(r) * Math.cos(alpha * Math.PI / 180));
  const front = lay ? '<span class="lx-warn">Layover: θ is below the 35° slope, so the summit echoes before the base.</span>' : `Foreshortened: appears ${Math.round(ratio * 100)}% as long as flat ground of the same width.`;
  const back = shadow ? `<span class="lx-warn">Shadow: the 50° back slope is steeper than the grazing angle 90° − θ = ${90 - th}°.</span>` : `Lit: shadow needs θ above 40° for a 50° back slope.`;
  $('sg-out').innerHTML = `<table>
   <tr><th>Slant range <i>R</i></th><td class="n">693 / cos ${th}° = ${fmtN(R, 0)} km</td></tr>
   <tr><th>Distance from nadir</th><td class="n">693 × tan ${th}° = ${fmtN(G, 0)} km</td></tr>
   <tr><th>Ground resolution</th><td class="n">3 m / sin ${th}° = ${dg.toFixed(1)} m</td></tr>
   <tr><th>Front slope</th><td>${front}</td></tr><tr><th>Back slope</th><td>${back}</td></tr></table>
   <div class="lx-note">Ground resolution assumes 3 m resolution along the beam (slant range).</div>`;
}
const BS = [
  { k: 'water', label: 'Calm water (mirror)', db: -22, mech: 'Specular reflection: the pulse bounces away like light off a mirror, so almost nothing returns. Floods and calm seas look black.' },
  { k: 'soil', label: 'Rough soil (surface)', db: -12, mech: 'Surface scattering: roughness at the scale of the wavelength sends some energy back. Wetter soil returns more.' },
  { k: 'forest', label: 'Forest (volume)', db: -7, mech: 'Volume scattering: the pulse bounces among leaves and branches and part of it emerges back towards the radar.' },
  { k: 'city', label: 'Buildings or ship (double bounce)', db: 5, mech: 'Double bounce: ground and wall (or sea and hull) form a corner that returns the pulse straight back. Very bright.' }
];
let bsSel = 0;
function arrow(g, x1, y1, x2, y2, col, w) {
  S('line', { x1, y1, x2, y2, stroke: col, 'stroke-width': w || 3 }, g);
  const a = Math.atan2(y2 - y1, x2 - x1), L = 14;
  S('path', { d: `M${x2} ${y2}L${x2 - L * Math.cos(a - 0.4)} ${y2 - L * Math.sin(a - 0.4)}L${x2 - L * Math.cos(a + 0.4)} ${y2 - L * Math.sin(a + 0.4)}Z`, fill: col }, g);
}
function updBS() {
  const svg = $('bs-svg'); clear(svg);
  const b = BS[bsSel];
  T(svg, 20, 30, 'How four surfaces return a radar pulse (typical C-band, VV polarisation, approximate)', { 'font-size': 19, 'font-weight': 700 });
  // drawing panel
  const g = S('g', {}, svg), gy = 360;
  S('rect', { x: 20, y: 50, width: 440, height: 400, fill: '#fbfbfb', stroke: '#ccc' }, g);
  const inc = '#1e3063', ret = '#c00000';
  arrow(g, b.k === 'city' ? 130 : 60, b.k === 'city' ? 100 : 90, b.k === 'city' ? 268 : 200, b.k === 'city' ? gy - 2 : gy - 10, inc, 4);
  T(g, 50, 80, 'Pulse from radar', { 'font-size': 16, fill: inc, 'font-weight': 700 });
  if (b.k === 'water') {
    S('rect', { x: 30, y: gy, width: 420, height: 80, fill: '#cfe0f0' }, g);
    arrow(g, 200, gy - 10, 340, 90, '#888', 3); T(g, 330, 80, 'Echo goes away', { 'font-size': 16 });
  } else if (b.k === 'soil') {
    let d = `M30 ${gy}`; for (let x = 30; x <= 450; x += 15) d += `L${x} ${gy + (x / 15 % 2 ? -8 : 6)}`;
    S('path', { d: d + `L450 440L30 440Z`, fill: '#e2d2b5', stroke: '#8a7350' }, g);
    arrow(g, 200, gy - 10, 330, 120, '#888', 2.5); arrow(g, 200, gy - 10, 260, 150, '#888', 2.5); arrow(g, 200, gy - 10, 120, 190, '#888', 2.5);
    arrow(g, 200, gy - 10, 110, 150, ret, 3.5); T(g, 60, 220, 'Some returns', { 'font-size': 16, fill: ret, 'font-weight': 700 });
  } else if (b.k === 'forest') {
    S('rect', { x: 30, y: gy + 40, width: 420, height: 40, fill: '#e2d2b5' }, g);
    for (const cx of [120, 220, 320, 410]) { S('rect', { x: cx - 5, y: gy - 20, width: 10, height: 60, fill: '#8a6a4a' }, g); S('ellipse', { cx, cy: gy - 70, rx: 55, ry: 65, fill: '#bcd9a8', stroke: '#6e9a58' }, g); }
    S('path', { d: `M200 ${gy - 10}L235 ${gy - 60}L190 ${gy - 95}L230 ${gy - 120}`, fill: 'none', stroke: inc, 'stroke-width': 3, 'stroke-dasharray': '5 4' }, g);
    arrow(g, 230, gy - 120, 110, 140, ret, 3.5); arrow(g, 235, gy - 60, 360, 130, '#888', 2.5); arrow(g, 190, gy - 95, 330, 100, '#888', 2.5);
    T(g, 60, 220, 'Part returns', { 'font-size': 16, fill: ret, 'font-weight': 700 });
  } else {
    S('rect', { x: 30, y: gy, width: 420, height: 80, fill: '#d6d6d6' }, g);
    S('rect', { x: 330, y: 120, width: 60, height: gy - 120, fill: '#b8b8c8', stroke: '#555' }, g);
    // incoming hits ground at (270, gy), mirrors up to the wall, then returns antiparallel
    const dx = 140, dy = 260, hx = 270, wy = gy - dy * (330 - hx) / dx;
    S('line', { x1: hx, y1: gy, x2: 330, y2: wy, stroke: inc, 'stroke-width': 3 }, g);
    arrow(g, 330, wy, 330 - dx * 0.7, wy - dy * 0.7, ret, 5);
    T(g, 250, 72, 'Strong echo straight back', { 'font-size': 16, fill: ret, 'font-weight': 700 });
  }
  T(g, 240, 440, b.label, { 'font-size': 18, 'font-weight': 700, 'text-anchor': 'middle' });
  // dB bar chart
  const x0 = 500, x1 = 900, xs = d => x0 + (d + 30) / 40 * (x1 - x0);
  T(svg, x0, 80, 'Backscatter σ⁰ (decibels, dB)', { 'font-size': 17, 'font-weight': 700 });
  BS.forEach((it, i) => {
    const y = 118 + i * 72;
    T(svg, x0, y + 2, it.label, { 'font-size': 16, 'font-weight': i === bsSel ? 700 : 400 });
    S('rect', { x: x0, y: y + 10, width: xs(it.db) - x0, height: 30, fill: i === bsSel ? '#7f9cc0' : '#d5deea', stroke: '#555' }, svg);
    T(svg, xs(it.db) + 8, y + 31, (it.db > 0 ? '+' : '') + it.db + ' dB', { 'font-size': 17, 'font-weight': 700 });
  });
  for (const d of [-30, -20, -10, 0, 10]) { S('line', { x1: xs(d), x2: xs(d), y1: 100, y2: 400, stroke: '#ccc' }, svg); T(svg, xs(d), 425, (d > 0 ? '+' : '') + d, { 'font-size': 16, 'text-anchor': 'middle' }); }
  T(svg, (x0 + x1) / 2, 452, 'darker in the image  ←   → brighter', { 'font-size': 16, 'text-anchor': 'middle', 'font-style': 'italic' });
  $('bs-out').innerHTML = `<b>${b.label}: ${b.db > 0 ? '+' : ''}${b.db} dB</b>, a linear echo of ${sig(Math.pow(10, b.db / 10), 2)}. ${b.mech}<div class="lx-note">From calm water (−22 dB) to a ship (+5 dB) is 27 dB: the ship returns about ${fmtN(Math.round(Math.pow(10, 2.7)), 0)} times more energy per square metre.</div>`;
}
let skTrue;
function buildSK() {
  const N = 300; skTrue = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let d = -12;
    if (x >= 165 && y < 150) d = -7;
    if (x >= 165 && y >= 175) d = -9;
    if (x < 135 && y >= 175) { d = -3; if ((x % 22) < 3 && (y % 22) < 3) d = 8; }
    if (Math.abs(y - (0.35 * x + 120)) < 16 && !(x < 135 && y >= 175)) d = -22;
    skTrue[y * N + x] = d;
  }
  const g = $('sk-tr').getContext('2d'), im = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) { const v = Math.max(0, Math.min(255, (skTrue[i] + 30) / 40 * 255)); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0);
}
function updSK() {
  const L = +$('sk-s').value, N = 300, rng = mulberry32(5);
  $('sk-v').textContent = L;
  const g = $('sk-cv').getContext('2d'), im = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    let s = 0; for (let k = 0; k < L; k++) s -= Math.log(1 - rng());
    const I = Math.pow(10, skTrue[i] / 10) * s / L, d = 10 * Math.log10(I);
    const v = Math.max(0, Math.min(255, (d + 30) / 40 * 255)); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  $('sk-out').innerHTML = `<table><tr><th>Speckle spread, 1/√${L}</th><td class="n"><b>${(1 / Math.sqrt(L)).toFixed(2)}</b> (${Math.round(100 / Math.sqrt(L))}% of the brightness)</td></tr>
   <tr><th>Equivalent pixel widening if looks come from neighbours</th><td class="n">about ${Math.sqrt(L).toFixed(1)} ×</td></tr></table>
   <div class="lx-note">Here the looks come from independent images (for example several dates), so edges stay sharp. Sentinel-1 ground-range products average about 5 looks.</div>`;
}
const PN = [
  { b: 'X-band', lam: '3.1 cm', f: '9.6 GHz', depth: 95, who: 'TerraSAR-X, ICEYE, Capella', what: 'leaves and needles at the top of the canopy', use: 'sharp images of ships, buildings and infrastructure' },
  { b: 'C-band', lam: '5.6 cm', f: '5.4 GHz', depth: 135, who: 'Sentinel-1, RISAT-1A, RADARSAT Constellation', what: 'leaves and small twigs in the upper canopy', use: 'floods, crops, sea ice, city-scale InSAR' },
  { b: 'S-band', lam: '9.4 cm', f: '3.2 GHz', depth: 185, who: 'NISAR S-band (ISRO)', what: 'twigs and small branches, mid-canopy', use: 'crops, light vegetation, soil moisture' },
  { b: 'L-band', lam: '24 cm', f: '1.26 GHz', depth: 280, who: 'NISAR L-band, ALOS-2', what: 'large branches, trunks, and often the ground', use: 'ground motion under vegetation, forest structure, biomass of young forests' },
  { b: 'P-band', lam: '69 cm', f: '435 MHz', depth: 330, who: 'ESA BIOMASS (launched April 2025)', what: 'trunks and the ground beneath', use: 'above-ground forest biomass, the carbon stock' }
];
let pnSel = 1;
function updPN() {
  const svg = $('pn-svg'); clear(svg); const p = PN[pnSel], gy = 400;
  T(svg, 20, 30, 'Where in a forest each radar wavelength mostly scatters (schematic)', { 'font-size': 19, 'font-weight': 700 });
  S('rect', { x: 20, y: gy, width: 960, height: 50, fill: '#e2d2b5' }, svg);
  T(svg, 960, gy + 32, 'Ground', { 'font-size': 17, 'text-anchor': 'end' });
  for (const cx of [130, 300, 470, 640]) {
    S('rect', { x: cx - 9, y: 200, width: 18, height: gy - 200, fill: '#a88563' }, svg);
    for (const [dx, dy, l] of [[-1, 230, 60], [1, 250, 55], [-1, 290, 45], [1, 310, 40]]) S('line', { x1: cx, y1: dy, x2: cx + dx * l, y2: dy - 40, stroke: '#a88563', 'stroke-width': 6 }, svg);
    S('ellipse', { cx, cy: 160, rx: 85, ry: 95, fill: '#cfe6bf', stroke: '#86b06c', opacity: 0.85 }, svg);
  }
  const top = p.depth < 200 ? 70 : p.depth - 60;
  S('rect', { x: 30, y: Math.max(65, p.depth - 30), width: 700, height: 60, fill: '#fff1a8', opacity: 0.75, stroke: '#c9a800' }, svg);
  T(svg, 40, Math.max(65, p.depth - 30) + 38, 'Main scattering layer', { 'font-size': 18, 'font-weight': 700 });
  // wave arrow
  const x = 820;
  let d = `M${x} 60`; for (let y = 60; y <= p.depth; y += 4) d += `L${x + 14 * Math.sin((y - 60) / (6 + pnSel * 5))} ${y}`;
  S('path', { d, fill: 'none', stroke: '#1e3063', 'stroke-width': 3 }, svg);
  S('path', { d: `M${x - 12} ${p.depth}L${x + 12} ${p.depth}L${x} ${p.depth + 18}Z`, fill: '#1e3063' }, svg);
  T(svg, x + 30, 80, p.b, { 'font-size': 24, 'font-weight': 800 });
  T(svg, x + 30, 108, 'λ = ' + p.lam, { 'font-size': 19 });
  T(svg, x + 30, 134, p.f, { 'font-size': 19 });
  $('pn-out').innerHTML = `<table><tr><th>Band</th><td><b>${p.b}</b>, wavelength ${p.lam}, frequency ${p.f}</td></tr><tr><th>Interacts with</th><td>${p.what}</td></tr><tr><th>Missions</th><td>${p.who}</td></tr><tr><th>Best for</th><td>${p.use}</td></tr></table>`;
}
function initSAR() {
  $('sg-s').addEventListener('input', updSG); updSG();
  chips($('bs-pre'), BS.map(b => ({ label: b.label })), (it, i) => { bsSel = i; updBS(); }, 0); updBS();
  buildSK(); $('sk-s').addEventListener('input', updSK); updSK();
  $('sk-key').innerHTML = '<span style="display:flex;align-items:center;gap:8px">−30 dB (dark)<i style="width:220px;height:16px;background:linear-gradient(90deg,#000,#fff)"></i>+10 dB (bright)</span><span>Scene: river (−22 dB), field (−12 dB), forest (−7 dB), wet field (−9 dB), town (−3 dB, bright corners +8 dB)</span>';
  chips($('pn-pre'), PN.map(p => ({ label: p.b + ' (' + p.lam + ')' })), (it, i) => { pnSel = i; updPN(); }, 1); updPN();
  window.__sar = { bs: i => { bsSel = i; updBS(); }, pn: i => { pnSel = i; updPN(); } };
}

/* ════════════════ 9. InSAR fringes ════════════════ */
const IN = { N: 400, px: 0.025, inc: 37 * Math.PI / 180 };
let inNoise;
const CYC = [[0, [238, 232, 213]], [0.25, [150, 178, 220]], [0.5, [78, 70, 128]], [0.75, [212, 132, 118]], [1, [238, 232, 213]]];
function cyc(f) { for (let i = 1; i < CYC.length; i++) if (f <= CYC[i][0]) { const a = CYC[i - 1], b = CYC[i], t = (f - a[0]) / (b[0] - a[0]); return [0, 1, 2].map(k => a[1][k] + (b[1][k] - a[1][k]) * t); } return CYC[0][1]; }
function inParams() {
  const D = +$('in-d').value, R = +$('in-r').value, g = +$('in-c').value, veg = $('in-veg').checked;
  return { D, R, gC: veg ? g * 0.45 : g, gL: veg ? Math.min(1, g * 0.95) : g };
}
const losAt = (D, R, xk, yk) => D * Math.pow(2, -((xk * xk + yk * yk) / (R * R))) * Math.cos(IN.inc);
const sigPhi = g => g >= 0.999 ? 0 : Math.sqrt(1 - g * g) / (Math.max(g, 0.02) * Math.sqrt(8)); // 4 looks
function drawIfg(cid, lam, gam, noise) {
  const N = IN.N, P = inParams(), cv = $(cid), g = cv.getContext('2d'), im = g.createImageData(N, N), s = sigPhi(gam);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const xk = (i - N / 2 + 0.5) * IN.px, yk = (j - N / 2 + 0.5) * IN.px;
    let ph = 4 * Math.PI / lam * losAt(P.D, P.R, xk, yk) + s * noise[j * N + i];
    ph = ((ph % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const c = cyc(ph / (2 * Math.PI)), k = (j * N + i) * 4;
    im.data[k] = c[0]; im.data[k + 1] = c[1]; im.data[k + 2] = c[2]; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  g.setLineDash([8, 6]); g.strokeStyle = '#000'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, N / 2); g.lineTo(N, N / 2); g.stroke(); g.setLineDash([]);
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(N - 118, N - 34, 110, 26); g.fillStyle = '#000'; g.fillRect(N - 110, N - 16, 1 / IN.px, 5);
  g.font = '700 15px Segoe UI, Arial'; g.fillText('1 km', N - 64, N - 12);
}
function updIN() {
  const P = inParams();
  $('in-dv').textContent = P.D.toFixed(1) + ' cm'; $('in-rv').textContent = P.R.toFixed(1) + ' km'; $('in-cv').textContent = (+$('in-c').value).toFixed(2);
  drawIfg('in-c1', 5.6, P.gC, inNoise[0]); drawIfg('in-c2', 24, P.gL, inNoise[1]);
  // profile
  const svg = $('in-svg'); clear(svg);
  const x0 = 90, x1 = 980, y0 = 60, y1 = 320, maxL = Math.max(3, P.D * Math.cos(IN.inc)), minL = -6.5;
  const xs = k => x0 + (k + 5) / 10 * (x1 - x0), ys = d => y0 + (d - minL) / (maxL - minL) * (y1 - y0);
  T(svg, 20, 28, 'Profile along the dashed line: true motion versus what each band records before unwrapping', { 'font-size': 18, 'font-weight': 700 });
  const stp = maxL > 15 ? 5 : maxL > 6 ? 2 : 1;
  for (let d = Math.ceil(minL / stp) * stp; d <= maxL; d += stp) { S('line', { x1: x0, x2: x1, y1: ys(d), y2: ys(d), stroke: d === 0 ? '#999' : '#e2e2e2' }, svg); T(svg, x0 - 8, ys(d) + 6, d === 0 ? '0' : (d > 0 ? '−' + d : '+' + (-d)), { 'font-size': 16, 'text-anchor': 'end' }); }
  for (let k = -5; k <= 5; k++) T(svg, xs(k), y1 + 24, k, { 'font-size': 16, 'text-anchor': 'middle' });
  S('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, fill: 'none', stroke: '#000' }, svg);
  T(svg, (x0 + x1) / 2, y1 + 50, 'Distance from the centre of the bowl (km)', { 'font-size': 16, 'text-anchor': 'middle', 'font-weight': 600 });
  T(svg, 20, (y0 + y1) / 2, 'Line-of-sight motion (cm; down = away)', { 'font-size': 15, 'font-weight': 600, 'text-anchor': 'middle', transform: `rotate(-90 20 ${(y0 + y1) / 2})` });
  const row = IN.N / 2;
  const series = [[5.6, P.gC, inNoise[0], '#6f9fd8', '4 3'], [24, P.gL, inNoise[1], '#d08a50', '10 4']];
  for (const [lam, gam, nz, col, dash] of series) {
    const s = sigPhi(gam); let d = '', prev = null;
    for (let i = 0; i < IN.N; i++) {
      const xk = (i - IN.N / 2 + 0.5) * IN.px; let ph = 4 * Math.PI / lam * losAt(P.D, P.R, xk, 0) + s * nz[row * IN.N + i];
      ph = ((ph % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI; const w = ph / (4 * Math.PI) * lam;
      const X = xs(xk), Y = ys(w);
      d += (prev === null || Math.abs(w - prev) > lam / 4 ? 'M' : 'L') + X.toFixed(1) + ' ' + Y.toFixed(1); prev = w;
    }
    S('path', { d, fill: 'none', stroke: col, 'stroke-width': 2.2, 'stroke-dasharray': dash }, svg);
  }
  let d = ''; for (let i = 0; i <= 400; i++) { const xk = -5 + i / 40; d += (i ? 'L' : 'M') + xs(xk).toFixed(1) + ' ' + ys(losAt(P.D, P.R, xk, 0)).toFixed(1); }
  S('path', { d, fill: 'none', stroke: '#000', 'stroke-width': 3.5 }, svg);
  const kx = 640, ky = y1 - 92; S('rect', { x: kx - 10, y: ky - 22, width: 345, height: 92, fill: '#fff', stroke: '#bbb' }, svg);
  [['True motion (unwrapped)', '#000', '', 3.5], ['C-band wrapped (±1.4 cm)', '#6f9fd8', '4 3', 2.2], ['L-band wrapped (±6 cm)', '#d08a50', '10 4', 2.2]].forEach(([t, c, da, w], i) => { S('line', { x1: kx, x2: kx + 44, y1: ky + i * 28 - 6, y2: ky + i * 28 - 6, stroke: c, 'stroke-width': w, 'stroke-dasharray': da }, svg); T(svg, kx + 54, ky + i * 28, t, { 'font-size': 16 }); });
  // outputs
  const maxLOS = P.D * Math.cos(IN.inc);
  const grad = 0.714 * P.D * Math.cos(IN.inc) / P.R * IN.px; // cm per pixel at steepest point
  const verdict = (lam, gam) => { const gp = 4 * Math.PI / lam * grad + 2 * Math.SQRT2 * sigPhi(gam); return gp > Math.PI ? '<span class="lx-warn">Cannot unwrap</span>' : '<span class="lx-ok">Unwrappable</span>'; };
  $('in-out').innerHTML = `<div>Line-of-sight motion at the centre: <b>${maxLOS.toFixed(1)} cm</b> (= ${P.D.toFixed(1)} × cos 37°)</div>
   <table><tr><th></th><th class="n">C-band 5.6 cm</th><th class="n">L-band 24 cm</th></tr>
   <tr><th>Fringes</th><td class="n"><b>${(maxLOS / 2.8).toFixed(1)}</b></td><td class="n"><b>${(maxLOS / 12).toFixed(1)}</b></td></tr>
   <tr><th>Coherence</th><td class="n">${P.gC.toFixed(2)}</td><td class="n">${P.gL.toFixed(2)}</td></tr>
   <tr><th>Phase noise (rad)</th><td class="n">${sigPhi(P.gC).toFixed(2)}</td><td class="n">${sigPhi(P.gL).toFixed(2)}</td></tr>
   <tr><th>Verdict</th><td class="n">${verdict(5.6, P.gC)}</td><td class="n">${verdict(24, P.gL)}</td></tr></table>
   <div class="lx-note">Phase noise = √(1 − γ²) / (γ √(2L)), with γ = coherence and L = 4 looks. Unwrapping fails when neighbouring pixels differ by more than half a cycle, because fringes are too dense or too noisy.</div>`;
}
function initIN() {
  const N = IN.N;
  // spatially correlated noise (box-filtered white noise, rescaled to unit spread), like a multi-looked, filtered interferogram
  inNoise = [0, 1].map(sd => {
    const r = mulberry32(21 + sd), a = new Float32Array(N * N), b2 = new Float32Array(N * N), k = 3;
    for (let i = 0; i < N * N; i++) a[i] = gauss(r);
    for (let pass = 0; pass < 2; pass++) {
      const src = pass ? b2 : a, dst = pass ? a : b2;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        let sum = 0, n = 0;
        for (let d = -k; d <= k; d++) { const ii = pass ? i : i + d, jj = pass ? j + d : j; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue; sum += src[jj * N + ii]; n++; }
        dst[j * N + i] = sum / n;
      }
    }
    let v = 0; for (let i = 0; i < N * N; i++) v += a[i] * a[i]; const sdv = Math.sqrt(v / (N * N));
    for (let i = 0; i < N * N; i++) a[i] /= sdv;
    return a;
  });
  for (const id of ['in-d', 'in-r', 'in-c']) $(id).addEventListener('input', updIN);
  $('in-veg').addEventListener('change', updIN);
  chips($('in-pre'), [{ label: 'Joshimath-like: 5.4 cm, 0.8 km', D: 5.4, R: 0.8 }, { label: 'Mexico City-like: 1 cm, wide bowl', D: 1, R: 4 }, { label: 'Mine collapse: 25 cm, 0.6 km', D: 25, R: 0.6 }], it => { $('in-d').value = it.D; $('in-r').value = it.R; updIN(); });
  // colour key
  const wc = $('in-wheel'), wg = wc.getContext('2d');
  for (let x = 0; x < 380; x++) { const c = cyc(x / 379); wg.fillStyle = `rgb(${c.map(Math.round).join(',')})`; wg.fillRect(x + 10, 6, 1, 22); }
  wg.strokeStyle = '#555'; wg.strokeRect(10, 6, 380, 22);
  wg.fillStyle = '#000'; wg.font = '600 15px Segoe UI, Arial';
  wg.fillText('0', 6, 48); wg.fillText('π', 196, 48); wg.fillText('2π', 380, 48); wg.fillText('phase: one cycle = λ/2 of motion', 396, 22);
  updIN();
}

/* ════════════════ 10. Pixel to price ════════════════ */
const PROD = [
  { n: 'Sentinel-2, 10 m optical (open)', a: 0, t: 0, ma: 0, mt: 0, free: true },
  { n: 'Landsat 8/9, 30 m optical + thermal (open)', a: 0, t: 0, ma: 0, mt: 0, free: true },
  { n: 'Sentinel-1 / NISAR radar (open)', a: 0, t: 0, ma: 0, mt: 0, free: true },
  { n: 'KOMPSAT-3A, 40 cm', a: 8, t: 18, ma: 25, mt: 100 },
  { n: 'Pléiades 1A/1B, 50 cm', a: 12.5, t: 21.25, ma: 25, mt: 100 },
  { n: 'Pléiades Neo, 30 cm', a: 22.5, t: 32.5, ma: 25, mt: 100 },
  { n: 'WorldView-3, 30 cm (pan-sharpened)', a: 25.5, t: 32.5, ma: 25, mt: 25 }
];
let prMode = 'archive';
const areaFromV = v => Math.pow(10, 4 * v / 1000);
function prCost(p, A, n) { if (p.free) return { bill: A, per: 0, yr: 0 }; const price = prMode === 'archive' ? p.a : p.t, mn = prMode === 'archive' ? p.ma : p.mt, bill = Math.max(A, mn); return { bill, per: bill * price, yr: bill * price * n, price, mn }; }
function updPR() {
  const A = areaFromV(+$('pr-a').value), n = +$('pr-n').value, p = PROD[+$('pr-p').value];
  $('pr-av').textContent = sig(A, 3) + ' km²'; $('pr-nv').textContent = n;
  const c = prCost(p, A, n);
  const usd = x => '$' + fmtN(Math.round(x), 0);
  $('pr-out').innerHTML = p.free ? `<div class="lx-big">$0 per year</div><div>${p.n}: free and open. You still pay for storage, compute and analysts.</div>` :
    `<div class="lx-big">${usd(c.yr)} per year</div><table>
     <tr><th>List price (${prMode === 'archive' ? 'archive' : 'tasking'})</th><td class="n">$${c.price.toFixed(2)} per km²<sup class="fn"><a href="#fn-price">1</a></sup></td></tr>
     <tr><th>Billable area</th><td class="n">${sig(c.bill, 3)} km²${c.bill > A ? ' (minimum order ' + c.mn + ' km²)' : ''}</td></tr>
     <tr><th>Cost per image</th><td class="n">${usd(c.per)}</td></tr>
     <tr><th>Cost per hectare per year</th><td class="n">$${(c.yr / (A * 100)).toFixed(2)}</td></tr></table>
     ${prMode === 'archive' && n > 4 ? '<div class="lx-note">Archive buying assumes past images exist on the dates you need; frequent, dated coverage usually requires tasking.</div>' : ''}`;
  // chart
  const svg = $('pr-svg'); clear(svg);
  T(svg, 20, 30, `Annual cost for ${sig(A, 3)} km², ${n} images per year, ${prMode === 'archive' ? 'archive' : 'tasking'} prices (US$)`, { 'font-size': 18, 'font-weight': 700 });
  const costs = PROD.map(q => prCost(q, A, n).yr), mx = Math.max(1, ...costs), x0 = 400, x1 = 900;
  PROD.forEach((q, i) => {
    const y = 52 + i * 46, w = costs[i] / mx * (x1 - x0);
    T(svg, x0 - 10, y + 24, q.n, { 'font-size': 16, 'text-anchor': 'end', 'font-weight': i === +$('pr-p').value ? 700 : 400 });
    S('rect', { x: x0, y: y + 6, width: Math.max(w, 1), height: 26, fill: i === +$('pr-p').value ? '#7f9cc0' : '#d5deea', stroke: '#555' }, svg);
    T(svg, x0 + Math.max(w, 1) + 8, y + 25, q.free ? '$0 (free)' : usd(costs[i]), { 'font-size': 16, 'font-weight': 600, 'text-anchor': w > 400 ? 'end' : 'start', dx: w > 400 ? -16 : 0 });
  });
}
function initPR() {
  const sel = $('pr-p'); PROD.forEach((p, i) => { const o = document.createElement('option'); o.value = i; o.textContent = p.n; sel.appendChild(o); }); sel.value = 5;
  $('pr-a').value = 500;
  for (const id of ['pr-a', 'pr-n']) $(id).addEventListener('input', updPR);
  sel.addEventListener('change', updPR);
  $('pr-m').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { prMode = b.dataset.m; $('pr-m').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); updPR(); }));
  updPR();
}

/* ════════════════ 11. Do it in the lab ════════════════ */
const NBS = [
  ['area', '0', 'Pick a place and dates', 'Draw your area of interest, choose the season, see which satellites pass.'],
  ['scenes', '1–2', 'Scenes, clouds, composites', 'Find every Sentinel-2 scene, see the monsoon cloud gap, build a cloud-free median.'],
  ['bands', '3', 'Bands and spectral signatures', 'Click any pixel to plot its spectrum across 12 bands: crops, water, soil, roofs.'],
  ['comp', '4', 'Colour composites', 'True colour, false colour (near-infrared), short-wave infrared.'],
  ['idx', '5', 'Spectral indices', 'NDVI, NDWI, NDBI, NDMI maps and histograms, with area above a threshold.'],
  ['ts', '7', 'Time series and phenology', 'Click a field to see its crop calendar over years.'],
  ['chg', '8', 'Change detection', 'Compare two periods; map where vegetation or buildings appeared.'],
  ['cls', '12', 'Classification and accuracy', 'Label examples, train a random forest, read accuracy on new ground and area with a 95% range.'],
  ['res', '13', 'Resolution', 'The same place at 30 m, 10 m and sub-metre.'],
  ['vhr', '20', 'Very high resolution: oil tanks', 'Floating-roof tanks at Cushing, Oklahoma, detected and their fill read from shadows.'],
  ['sens', '14', 'Thermal, night lights, NO₂', 'Seven sensors on one place and what each is worth.'],
  ['sar', '9', 'Radar basics and floods', 'Sentinel-1 backscatter in decibels; map water under monsoon cloud.'],
  ['insar', '19', 'InSAR and NISAR', 'Real interferograms: fringes, coherence and ground motion in centimetres.'],
  ['speed', '15', 'Cloud-native data', 'Measure a whole-file download against reading only your box.'],
  ['emb', '18', 'Foundation-model embeddings', 'AlphaEarth: what is where, what changed, look-alikes.'],
  ['data', '16', 'Open data sources', 'Where the free data lives and how to reach it.']
];
function initNB() {
  $('nb-list').innerHTML = NBS.map(([t, n, h, d]) => `<div class="lx-nbc"><h4>${h}</h4><div class="tag">Remote sensing lab · tab ${n}</div><p>${d}</p><a class="lx-colab" href="../#${t}">Open tab ${n}</a></div>`).join('');
}

/* ════════════════ init ════════════════ */
function boot() {
  const L1 = window.__learn1;
  const all = [['spectrum', L1.initEM], ['planck', L1.initPL], ['signatures', L1.initSP], ['indices', L1.initIX], ['orbits', initOR], ['resolution', initRS], ['bitdepth', initBD], ['sar', initSAR], ['insar', initIN], ['price', initPR], ['notebooks', initNB]];
  for (const [n, f] of all) { try { f(); } catch (e) { console.error('Section ' + n + ' failed:', e); } }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
