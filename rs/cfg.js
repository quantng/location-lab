// Location Lab · Remote sensing — data settings (tested endpoints; see the deck for sources).
const enc = o => encodeURIComponent(JSON.stringify(o));
const JK = { lat: 21.1667, lon: 73.5667, name: 'JK Paper CPM, Fort Songadh', note: 'Pulp mill of JK Paper Ltd (Central Pulp Mills unit) in Tapi district, Gujarat. Its wood comes largely from eucalyptus and other farm-forestry trees grown by farmers around it.' };
const dx = 25 / (111.32 * Math.cos(JK.lat * Math.PI / 180)), dy = 25 / 110.57;
export const CFG = {
  firstYear: 2017,
  rescale: { B01: '0,3000', B02: '0,2500', B03: '0,2500', B04: '0,3000', B05: '0,3500', B06: '0,4500', B07: '0,5000', B08: '0,5000', B8A: '0,5000', B09: '0,3000', B11: '0,4500', B12: '0,3500' },
  jk: JK,
  jkBox: [JK.lon - dx, JK.lat - dy, JK.lon + dx, JK.lat + dy],
  s1: {
    vv: { expression: '10*log10(vv)', asset_as_band: true, rescale: '-25,0', colormap_name: 'gray' },
    vh: { expression: '10*log10(vh)', asset_as_band: true, rescale: '-30,-5', colormap_name: 'gray' },
    rgb: { expression: '10*log10(vv);10*log10(vh);10*log10(vv)-10*log10(vh)', asset_as_band: true, rescale: ['-25,0', '-30,-5', '0,15'] },
    water: { expression: 'where(10*log10(vh)<-20,1,0)', asset_as_band: true, colormap: JSON.stringify({ 0: [0, 0, 0, 0], 1: [0, 90, 255, 255] }) },
    vvItem: { expression: '10*log10(vv)', asset_as_band: true, rescale: '-25,0', colormap_name: 'gray' },
    vvDbRaw: { expression: '10*log10(vv)', asset_as_band: true, rescale: '-35,5' },
    vhDbRaw: { expression: '10*log10(vh)', asset_as_band: true, rescale: '-35,5' } },
  landsat: { tc: { assets: ['red', 'green', 'blue'], rescale: '7273,16364', nodata: 0 } },
  gibsMax: { bm2012: 8, bm2016: 8, dnb: 8 },
  gibs: (v, d) => { const L = { bm2012: ['VIIRS_Black_Marble', '2012-01-01'], bm2016: ['VIIRS_Black_Marble', '2016-01-01'], dnb: ['VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance', d] }[v]; return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${L[0]}/default/${L[1]}/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`; },
  lc: {
    wc: { col: 'esa-worldcover', name: 'ESA WorldCover 2021 (10 m)', dates: ['2021-01-01', '2021-12-31'], render: { assets: 'map', colormap_name: 'esa-worldcover', pixel_selection: 'first' }, raw: { assets: 'map', pixel_selection: 'first' }, attr: 'ESA WorldCover 2021 (CC-BY 4.0) · Microsoft Planetary Computer',
      classes: [[10, 'Tree cover', '#006400'], [20, 'Shrubland', '#ffbb22'], [30, 'Grassland', '#ffff4c'], [40, 'Cropland', '#f096ff'], [50, 'Built-up', '#fa0000'], [60, 'Bare / sparse vegetation', '#b4b4b4'], [70, 'Snow and ice', '#f0f0f0'], [80, 'Permanent water', '#0064c8'], [90, 'Herbaceous wetland', '#0096a0'], [95, 'Mangroves', '#00cf75'], [100, 'Moss and lichen', '#fae6a0']],
      note: 'ESA WorldCover puts plantations, orchards and natural forest together as "Tree cover": it cannot tell eucalyptus from teak. That is why we classify ourselves.' },
    io: { col: 'io-lulc-annual-v02', name: 'Land use (Impact Observatory, 10 m)', years: [2017, 2018, 2019, 2020, 2021, 2022, 2023], render: { assets: 'data', colormap_name: 'io-lulc-9-class', pixel_selection: 'first', skipcovered: 'false', exitwhenfull: 'false' }, raw: { assets: 'data', pixel_selection: 'first', skipcovered: 'false', exitwhenfull: 'false' }, attr: 'Impact Observatory / Esri / Microsoft annual LULC (CC-BY 4.0)',
      classes: [[1, 'Water', '#419bdf'], [2, 'Trees', '#397d49'], [4, 'Flooded vegetation', '#7a87c6'], [5, 'Crops', '#e49635'], [7, 'Built area', '#c4281b'], [8, 'Bare ground', '#a59b8f'], [9, 'Snow and ice', '#a8ebff'], [10, 'Clouds', '#616161'], [11, 'Rangeland', '#e3e2c3']],
      note: 'One map per year (2017–2023): compare years to see trees and built area grow or shrink.' },
    dem: { col: 'cop-dem-glo-30', name: 'Elevation (Copernicus DEM, 30 m)', dates: ['2021-01-01', '2021-12-31'], render: { assets: 'data', rescale: '0,400', colormap_name: 'terrain', pixel_selection: 'first' }, attr: 'Copernicus DEM GLO-30 · Microsoft Planetary Computer', ramp: 'linear-gradient(90deg,#333399,#00b2b2,#00cc66,#ffff99,#996633,#ffffff)', rl: ['0 m', '400 m'], maxzoom: 14,
      note: 'Height above sea level. Plantations sit on farmland in the plains; natural forest stays on the hills.' },
    water: { col: 'jrc-gsw', name: 'Surface water occurrence 1984–2021 (JRC)', dates: ['2020-01-01', '2021-12-31'], render: { assets: 'occurrence', colormap_name: 'jrc-occurrence', nodata: 0, pixel_selection: 'first' }, attr: 'EC JRC / Google Global Surface Water', ramp: 'linear-gradient(90deg,#ffcccc,#ff99cc,#9999ff,#0000ff)', rl: ['rarely water', 'always water'], maxzoom: 13,
      note: 'How often each 30 m pixel was water in 37 years of Landsat: reservoirs, rivers and seasonal ponds.' } }
};
