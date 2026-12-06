# LMGB Remote Sensing Walkthrough: Follow-on Tutorial in Location Lab

6 December 2026 · Nakul Gupta, MDI Gurgaon

This tutorial repeats the workshop's 42 concepts with your own hands, entirely in a web browser. It takes about three hours, in seven parts that follow the deck: A Physics, B Sensors and data, C Optical analytics, D Beyond optical, E Radar and InSAR, F AI frontier and G Space economy. Nothing needs installing, and no programming is required.

## How to use this tutorial

You will use two pages of Location Lab. **Learn** ([quantng.github.io/location-lab/rs/learn](https://quantng.github.io/location-lab/rs/learn/)) has eleven small interactive explainers, each built on one equation; it teaches the idea. The **Remote sensing lab** ([quantng.github.io/location-lab/rs](https://quantng.github.io/location-lab/rs/)) has tabs 0 to 20 plus cases C1 and C2, all reading live open satellite archives; it is where you apply the idea to a real place. Every exercise below names the page, the section or tab, what to press, what you should see, and a question to answer in your own words.

Start every session in **tab 0 · Area and time**. Press a place chip (Gurugram, Delhi Airport, Kaziranga, Mumbai, Ludhiana farms, Navi Mumbai airport, Bhadla solar park, Palisades fire and others) or draw a box on the map, set the dates and the maximum cloud cover, and press Show true colour. Every other tab uses that box and those dates, so a small box (a few kilometres across) keeps the tabs fast. When a tab is reading data, a grey busy bar shows at the top; wait for it to clear before clicking again.

Three helpers sit on every map. Most tabs have an **Example** row under the title: one click sets the place and dates where that concept shows best and runs it. The **Context** panel (top left of the map) draws roads, rail, rivers and named areas from OpenStreetMap and, once you add your Google key, a few named places from Google Maps; untick either to see the bare image. When you zoom in past what a layer can show, a note at the bottom of the map offers to **redo the analysis for this view** at full 10 m detail, or to compare with a sharp aerial photo.

One tab needs a key. **Tab 17 · Places + imagery** uses Google Maps Platform; the page asks for your own API key in a password box, keeps it only in the tab's memory and forgets it when you close the tab or press Forget key. Google imagery is for viewing only: do not trace it, save it or feed it to a model. Every other tab uses open data from Copernicus (ESA), USGS, NASA, ISRO-NASA NISAR, COMET LiCSAR, USDA NAIP and Google DeepMind's open AlphaEarth embeddings.

Keep a short notebook as you go. For each exercise write two lines: the number you read and what decision it would change for a business. The capstone at the end asks you to turn those notes into a one-page monitoring brief.

## Part A · Physics (concepts 1–6, about 25 minutes)

A satellite measures energy at a few wavelengths, never objects. Part A shows where that energy comes from, what the air does to it, and why each surface leaves its own fingerprint.

### A1 · The spectrum (Learn §1)

Open Learn, section 1, and click each band from blue to thermal infrared and radar. Each click names what that band reveals: water depth in blue, plant health in near-infrared, moisture in short-wave infrared, heat in thermal, structure and motion in radar. Write down which band you would buy for crop health, for a burnt forest and for a flooded field under cloud.

### A2 · Hot things glow at shorter wavelengths (Learn §2)

In section 2, click Earth 300 K, Forest fire 800 K and Sun 5778 K, and read the peak each time. Wien's law gives the peak in micrometres:

$$\lambda_{\max} = \frac{2898}{T}$$

You should see about 9.7 µm for the Earth, 3.6 µm for a fire and 0.50 µm (green light) for the Sun. Now double the temperature and watch the curve: total emitted power grows with the fourth power of temperature (σT⁴), so doubling it multiplies the energy sixteen times. Question: why do fire-detection satellites carry a channel near 3.7 µm and heat-mapping satellites one near 11 µm?

### A3 · Spectral fingerprints (Learn §3, then tab 3)

In Learn section 3, switch on healthy wheat, bare soil, water, roofs and snow; these curves are real Sentinel-2 pixels. Find the red edge: healthy wheat reflects about 0.02 of red light and about 0.37 of near-infrared. Then open the Remote sensing lab, tab 3 · Bands and spectra, press the Ludhiana farms (Punjab) chip in tab 0 (February works well) and click a field, a village roof and a canal. Each click draws that pixel's signature. Change the dates to May (after harvest) and click the same field again: the red edge collapses.

Question: which two bands separate a green field from a bare one most clearly, and why is that the basis of most crop insurance and agri-lending models?

### A4 · Passive and active sensors (deck slide, then tab 14)

Open tab 14 · Sensors and value and step through true colour, near-infrared, short-wave infrared, thermal, night lights, radar and NO₂ over the same box. Mark which views are passive (sunlight reflected, or energy given off by the ground) and which are active (the satellite sends its own pulse). Question: which of the seven would still work during a week of monsoon cloud at night?

## Part B · Sensors and data (concepts 7–12, about 25 minutes)

Every pixel is a trade between how small, how many colours, how often and how finely graded. Part B makes each of the four resolutions visible and shows how the data reaches your browser.

### B1 · Orbits and revisit (Learn §5, then tab 1)

In Learn section 5, press Sentinel-2 (two satellites, 290 km swath) and let the days run; coverage builds in strips and the whole band between 60° N and 60° S is seen about every five days. Switch to PlanetScope (about 200 small satellites) and to NISAR (12-day repeat), then tick radar day and night and watch revisit halve. Now open tab 1 · Scenes and coverage, choose Sentinel-2, search a wide 500 km area for one month and slide the days: the same strips appear on the real map. Question: a lender wants weekly evidence of construction; which constellation size does that require, and what does it cost in detail?

### B2 · Pixel size and mixed pixels (Learn §6, then tab 13)

In Learn section 6, step through the same car yard at 0.3 m, 3 m, 10 m and 30 m, and click pixels at 30 m to see the mix of road, soil and trees inside each. Then open tab 13 · Resolution and clarity at a place you know and switch Landsat 30 m, Sentinel-2 10 m and Esri aerial about 0.5 m; tick draw this sensor's pixel grid. Write one question each resolution can answer and one it cannot (for example: count cars, see a new warehouse roof, tell a field's crop).

### B3 · Bits and brightness (Learn §7)

In section 7, move from 4 to 8 to 12 bits over a dark water scene. You should see 16, 256 and 4,096 grey levels: at 8 bits the water becomes flat bands, at 12 bits faint differences in sediment return. Question: why does a methane or water-quality product need more bits than a pretty map?

### B4 · From digital number to reflectance

Sentinel-2 stores each pixel as a whole number. Since 2022 the conversion to surface reflectance is:

$$\rho = \frac{DN - 1000}{10000}$$

Worked example: a near-infrared pixel stored as 4,700 gives (4,700 − 1,000) ÷ 10,000 = 0.37, the healthy-wheat value from A3. In tab 3, click a field: the readout has already applied this conversion and shows red, near-infrared and NDVI as reflectance. Question: what goes wrong if one archive has already removed the 1,000 offset and another has not?

### B5 · Cloud-native data (tabs 15 and 16)

Open tab 15 · Cloud-native speed and press Run the speed test. The page finds a scene through a STAC catalogue, measures the size of the whole band files (hundreds of megabytes) and then reads only your box from the Cloud-Optimized GeoTIFFs. In the workshop run that was about 73 times fewer bytes and about 9 times faster. Then skim tab 16 · Open data sources and note which archives a browser can read directly. Question: why did cloud-native formats, rather than better satellites, make browser and AI analytics at scale possible?

## Part C · Optical analytics (concepts 13–18, about 45 minutes)

Pixels become business answers through four moves: show the right bands, compress them into an index, follow it through time, and teach a model what each pattern means. Part C does all four, then counts oil tanks at 0.6 m.

### C1 · Clouds and composites (tab 2)

In tab 0, press the Ludhiana farms (Punjab) chip and set the dates to July–September, and open tab 2 · Clouds and composites. Compare Cloudy scene, Clearest scene and Composite. The composite takes the median of every pixel across all scenes, so a cloud that sits on a pixel in one or two dates is outvoted. Question: in a four-month monsoon, how many clear looks did the clearest month give you, and what would a crop insurer do about the gap?

### C2 · Colour composites (tab 4)

At any farm or forest, switch True colour, False colour (near-infrared), SWIR and Agriculture. In false colour, healthy plants glow red because they reflect near-infrared strongly. Then press the Palisades fire (Los Angeles) chip in tab 0, which sets January 2025: the SWIR view separates fresh burn scar from shadow. Question: which composite would you hand an analyst checking whether a site has been cleared?

### C3 · Indices (Learn §4, then tab 5)

In Learn section 4, load Punjab wheat, burnt forest, water and roofs, and watch four indices change together. The best-known one is:

$$\mathrm{NDVI} = \frac{\rho_{NIR} - \rho_{Red}}{\rho_{NIR} + \rho_{Red}}$$

Worked example with the wheat pixel from A3: (0.37 − 0.02) ÷ (0.37 + 0.02) = 0.90, dense green crop. In tab 5 · NDVI and indices, map NDVI, NDWI (water), NDBI (built-up) and NBR (burns) over your box, press Measure my area and read the share of pixels above your chosen threshold. Question: why is one transparent number per pixel easier to write into a contract than a model's output?

### C4 · Time series and phenology (tabs 6 and 7)

In tab 7 · Time series, keep Ludhiana and click four places: a wheat–paddy field, a sugarcane field, a forest patch and a built-up block. Each clear Sentinel-2 date adds one NDVI point. You should see two crop peaks a year for wheat and paddy, one long season for sugarcane, a flat high line for forest and a flat low line for roofs. Click anywhere on the chart to see that date's image on the map, and use ◀ ▶ to step through the scenes. Then open tab 6 and press the example Navi Mumbai airport being built (2017–now): every frame is fetched in full before it plays, so no year shows a blank map. Export the GIF. Question: how would a lender use the field's calendar to check that a crop loan was actually sown?

### C5 · Change detection (tab 8)

Press the Navi Mumbai airport chip in tab 0, then in tab 8 set period A to January–April 2017 and period B to January–April 2025 and press Compute change with NDVI, then NDBI. Red marks lost green cover, green marks gain; raise and lower the threshold from 0.25 and watch false alarms appear and vanish. Question: which threshold would you defend in front of a client, and how would you check it?

### C6 · Classification and honest accuracy (tabs 11 and 12)

In tab 12 · Classify, pick classes (water, built-up, crops, trees, bare ground), switch the background to Sharp aerial and click at least five examples of each. Press Train and classify: a random forest learns from two seasons of colours and labels every pixel. Then open tab 11 · Land cover and terrain, show ESA WorldCover for the same year, press Area by class and compare it with yours. Two rules from the deck apply here. First, test on places the model has never seen: random splits of neighbouring pixels flatter accuracy (in the Chandigarh example, 95.0% fell to 87.6% under spatial blocks). Second, never report area by counting pixels; correct it for the map's known errors and give a range. Question: which of your classes would you trust for a bank's land-use covenant, and why?

### C7 · Very-high-resolution objects: oil in tanks (tab 20)

Open tab 20 · Very high-res objects and press Show Cushing tank farms. The page loads 0.6 m NAIP aerial images of Cushing, Oklahoma, the delivery point for US crude futures, with 166 detected tanks coloured by fill. A floating roof sits on the oil, so the shadow the wall casts on the roof grows as the tank empties:

$$\text{fill} = 1 - \frac{s_{inner}}{s_{outer}}$$

The sun angle cancels in the ratio, so no wall height is needed. Switch to Sentinel-2 10 m and the shadows vanish. Question: who pays for this number every week, and what is the risk if a competitor buys it daily?

## Part D · Beyond optical (concepts 19–24, about 20 minutes)

Heat, night light, gases, laser height and gravity answer questions a colour picture cannot. All of Part D runs in tab 14 · Sensors and value, whose lower row, Beyond optical: ready-made layers, holds nine prepared layers from open archives, and in tab 10 · Night lights.

### D1 · Heat (tab 14, Thermal IR and Delhi heat)

Press Delhi heat, 27 May 2024. Landsat 8's thermal band, converted to land surface temperature, shows bare land, airports and factory roofs at 50–56 °C while the Yamuna and tree-lined Lutyens' Delhi stay 4–15 °C cooler. The conversion has two steps: scale the stored number to kelvin (DN × 0.00341802 + 149.0), then correct for each surface's emissivity, which USGS has already done in this product. Then go to any site in the Go to list and press Thermal IR (heat) for live Landsat data in April–May of your year. Question: which business would pay for a city heat map every summer, and what would it decide with it?

### D2 · Night lights (tab 14, then tab 10)

Press Night lights 2014, then Night lights 2024, and compare eastern Uttar Pradesh, Bihar and the highway corridors. In tab 10, switch between Black Marble 2012, 2016 and a recent night over your own box. Question: why do economists use night light as a proxy for growth, and where does it mislead (gas flares, moonlight, very bright cities that saturate)?

### D3 · Air quality (tab 14, NO₂)

Press NO₂ over India, Jan 2024. Sentinel-5P measures nitrogen dioxide from how the gas absorbs blue light; hot spots mark coal power at Singrauli, Korba and Talcher and traffic in Delhi. Then press the live NO₂ (air) button and pick a day. Methane needs finer instruments (EMIT, Tanager-1, GHGSat); the deck's Turkmenistan slide shows what they catch. Question: how would an ESG analyst use NO₂ to check that a power plant reporting low output is really idle?

### D4 · Soil moisture and gravity (tab 14)

Press Soil moisture, 31 May 2024 and then 31 Aug 2024: SMAP's microwave radiometer shows the monsoon soaking the same ground in three months. Then press Groundwater loss (GRACE). Two satellites measure tiny changes in gravity as they fly over heavy or light water; Punjab, Haryana and Delhi lose several centimetres of water a year. Question: which Indian industries carry this water risk on their balance sheets without measuring it?

### D5 · Laser height (tab 14)

Press Tree height by laser (GEDI), then Tree height at 1 m (Tabin). GEDI times laser echoes from the canopy top and the ground; in Sabah, rainforest stands two to three times taller than the oil palm beside it. Question: why does a deforestation-free claim under the EU rules (EUDR, from 30 Dec 2026) need height, not just greenness?

### D6 · Hyperspectral (deck only)

Hyperspectral sensors record hundreds of narrow bands instead of Sentinel-2's twelve, so they separate minerals and plant stress that multispectral averages away. There is no open browser archive of it yet; use the deck's kaolinite and grass slide. Question: for which client would 285 bands be worth paying for?

## Part E · Radar and InSAR (concepts 25–30, about 35 minutes)

Radar brings its own light, so it sees through cloud and at night, and its phase measures ground motion to millimetres. Part E goes from the echo of one pulse to a city sinking 28 cm a year.

### E1 · How radar sees (Learn §8)

In Learn section 8, work through the four panels. Geometry: tilt a mountain towards the radar until its top is imaged before its foot (layover), then away until its back falls silent (shadow). Backscatter: compare smooth water (mirror, dark), rough soil, forest (volume, medium) and a building corner (double bounce, very bright). Speckle: go from 1 look to 16 looks and watch the grain smooth out at the cost of detail. Penetration: switch C-band (5.6 cm), L-band (24 cm) and P-band (70 cm) and see the wave reach leaves, trunks, then soil. Radar brightness is read in decibels:

$$\sigma^0_{dB} = 10 \log_{10} \sigma^0$$

So every 10 dB is a factor of ten in returned energy. Question: why does a 12 m antenna flying 7 km a second act like a 3.9 km one?

### E2 · Floods and crops (tab 9)

Press the Kaziranga chip in tab 0 and set July 2024, open tab 9 · Radar and switch VV, VH and the VV · VH · ratio colour view. Tick Water (VH below −20 dB) and press Measure water area; repeat for March of the same year and subtract. The deck's answer was about 330 km² of new water. Then try Ludhiana from June to October and watch paddy fields brighten in VH as the crop grows. Question: what would an insurer pay to know flooded area within a day of a storm, through cloud?

### E3 · Ships in one pass (tab 9)

In tab 9, choose a port chip (Singapore Strait, Mumbai/JNPT, Mundra or Suez) and press Find ships (one radar pass). The page reads the latest Sentinel-1 pass, keeps only open sea, and flags pixels much brighter than their surroundings (a constant-false-alarm-rate test: brighter than the local mean plus five standard deviations). In the workshop run it found 436 targets off Singapore on 15 Nov 2026. A median of many dates would erase moving ships, so one pass is the right input. Question: how would you find dark vessels, those with their transponders (AIS) switched off?

### E4 · Phase is a ruler (Learn §9)

In Learn section 9, set 8 cm of sinking in 12 days. One full colour cycle (a fringe) equals half a wavelength of motion along the radar's line of sight:

$$\Delta d = \frac{\lambda}{4\pi}\,\Delta\varphi \qquad \text{one fringe} = \frac{\lambda}{2}$$

The simulator's radar looks sideways at 37°, so 8 cm of sinking is 8 × cos 37° = 6.4 cm along its line of sight. C-band therefore shows 6.4 ÷ 2.8 = 2.3 fringes and L-band (NISAR) 6.4 ÷ 12 = 0.5 of one. Lower the coherence (vegetation, longer gap): C-band breaks up first and L-band survives. Load the Joshimath, Mexico City and mine-collapse presets. Question: why does NISAR's longer wave suit farmland and forest better, while Sentinel-1 suits cities?

### E5 · Real interferograms (tab 19)

Open tab 19 · InSAR and NISAR. Start with Türkiye 2023: switch Fringes, Ground motion, Coherence and Range offsets, and note where fringes break up near the faults and offsets take over. Then Joshimath 2023: a sinking lobe on the town; our open 12-day pair shows a smaller averaged value than the 5.4 cm in 12 days ISRO reported, because resolution, dates and averaging differ. Finally Mexico City: click anywhere for that spot's 12-day history since December 2022, and press the profile button and click twice across the bowl. At Nezahualcóyotl you should read about −28 cm a year and about −46 cm in two years. The NISAR card in the same tab gives the mission's facts: launched 30 Jul 2025, L- and S-band, data free with an Earthdata login (L-band validated since 6 Nov 2026; S-band through ISRO's Bhoonidhi). Question: which Indian assets (metro lines, pipelines, dams, hill towns) would you monitor first, and who would pay?

## Part F · AI frontier (concepts 31–36, about 25 minutes)

Foundation models compress a year of optical, radar and terrain data into a short list of numbers per pixel, an embedding. Similar places get similar numbers, so one example can find thousands of look-alikes and a handful of labels can train a good map.

### F1 · Read embeddings (tab 18)

Press the Bhadla solar park chip in tab 0, open tab 18 · Embeddings, choose two years (2018 and 2024 for Bhadla) and press Read embeddings for my box. Each 10 m pixel carries 64 numbers from Google DeepMind's AlphaEarth Foundations. What is where turns three summaries of those numbers into colour: new land uses appear as new colours.

### F2 · What changed, and look-alikes (tab 18)

Switch to What changed. Change is the distance between a pixel's two years:

$$\text{change} = 1 - \cos\theta = 1 - \frac{\mathbf{a}\cdot\mathbf{b}}{\lVert\mathbf{a}\rVert\,\lVert\mathbf{b}\rVert}$$

New solar blocks stand out without a single label. Now click one solar panel block: every pixel whose embedding points the same way lights up. In the deck's example, one click found about 96 km² of look-alikes across 7,800 km² of desert. Question: what would you search for with one click in your own industry (warehouses, brick kilns, greenhouses, mines)?

### F3 · Few labels, better maps (tab 12 with embeddings)

Return to tab 12 · Classify, keep the same five labels per class you used in C6, tick add embeddings (AlphaEarth, 8 summaries) and train again. Compare the two maps against WorldCover in tab 11. In the deck's Bhadla test, five examples per class gave 62% accuracy with embeddings against 25% with NDVI alone. Question: why do embeddings close part of the gap between an index and a business KPI, and what can they not tell you?

### F4 · Satellites plus what a place is (tab 17)

Open tab 17 · Places + imagery, paste your own Google Maps Platform key into the pop-up (it stays in the tab's memory only), and search for car dealers or warehouses in your box. Pins show what each site is and how people rate it; the satellite view shows what is physically there. Remember the rule: Google imagery is view-only, never traced, saved or used to train a model. Question: which question needs both the pin and the pixel, for example whether a dealer's yard is full or empty?

### F5 · Deep learning, agents and on-board AI (deck)

Three developments in the deck have no browser exercise: segmentation networks that drew 1.4 billion building outlines, vision-language models you can question in plain words, and AI on board satellites that decides which images are worth sending down. Question: if analysis moves into orbit, who in the value chain loses margin?

## Part G · Space economy (concepts 37–42, about 25 minutes)

Most of the money in Earth observation is made downstream, in answers rather than pixels, and licences decide what you may do with each pixel. Part G prices a real programme and tests it against the rules.

### G1 · Price a monitoring programme (Learn §10)

In Learn section 10, set 100 km², twelve images a year and Pléiades Neo 30 cm new tasking. You should read about $39,000 a year (100 km² × $32.50 × 12). Switch to archive, to KOMPSAT-3A and to WorldView-3, then to Sentinel-1, Sentinel-2 and NISAR at $0. Now price a small site: 11.6 km² (the size of an airport-city project) needs one new 30 cm image, but tasking has a 100 km² minimum order, so the bill is 100 × $32.50 = $3,250, not $377. Question: what monitoring plan gives you 80% of the answer for 10% of the cost?

### G2 · Licences (tab 16, tab 17 and the deck's licence ladder)

In tab 16 · Open data sources, note each archive's licence. Copernicus and Landsat data may be used, resold and used to train models with credit; commercial imagery under an end-user licence usually may not be passed on; Google imagery may only be viewed. Free data is a strategy: when Landsat went free in 2008, use rose from 25,000 scenes in its best paid year (FY2001) to more than 100 million downloads by March 2020, and USGS valued the benefit at $3.45 bn a year (2017). Question: your analytics start-up wants to sell a model trained on satellite images. Which sources can you build it on?

### G3 · India's policy and players (deck)

India's space economy was about $8.4 bn in 2022 and targets $44 bn by 2033, roughly 16% growth a year; an industry estimate (FICCI-EY) puts Earth observation at about $8 bn of that. The Indian Space Policy 2023 opened Earth observation to private firms with IN-SPACe authorisation for data at 30 cm or finer, and the EO public-private partnership went to the Pixxel-led Allied Orbits. Question: which two policy changes would matter most for an Indian EO firm's customers?

### G4 · Use cases and limits (tabs C1 and C2, deck)

Open case tabs C1 · Competitor yards and C2 · Project monitoring and identify, for each, the decision, the sensor, the revisit and the cost. Then test each against the deck's limits: cloud and revisit, ground truth and bias, access that a government can cut, licences, privacy under India's DPDP Act 2023 once a picture is linked to a named owner, and dual use. Question: which limit would stop your favourite use case first?

## Capstone · A one-page monitoring brief (about 20 minutes)

Pick one real business decision and write a one-page brief that a manager could approve. Good choices: a bank checking monthly progress on a funded warehouse park near Bhiwandi through the monsoon; a commodity desk tracking oil in storage at Cushing every week; an insurer setting a flood trigger for Assam; an exporter proving deforestation-free sourcing for EUDR.

The brief has five short paragraphs. First, the decision and what a wrong answer costs. Second, the measurement: which energy, which sensor, which index or model, with one number you read in the lab and the tab it came from. Third, the trade: spatial, spectral, temporal and radiometric resolution chosen, and why cheaper would fail and dearer would not pay. Fourth, the cost for a year, priced in Learn §10, and the licence that applies. Fifth, how you will check it on the ground and what would make you stop.

A strong brief answers the deck's four manager questions (what was measured, how sharp and how often, how sure, who owns it), starts from the decision, uses free 10 m data to find where to look, buys detail only where it changes the answer, and says how far the number can be trusted.

## Concept-to-lab map

Every one of the 42 concepts, where to try it, and the exercise above that uses it. "Learn" is quantng.github.io/location-lab/rs/learn; "Tab" is the Remote sensing lab.

| No. | Concept | Learn section | Lab tab | Exercise |
| --- | --- | --- | --- | --- |
| 1 | Electromagnetic spectrum | §1 | 14 | A1 |
| 2 | Blackbody radiation (Planck, Wien) | §2 | 14 Thermal | A2 |
| 3 | Atmospheric windows | §1 | 14 | A1 |
| 4 | Scattering and haze | §1 | 2, 4 | A1, C1 |
| 5 | Spectral signatures | §3 | 3 | A3 |
| 6 | Passive and active sensors | §1, §8 | 14 | A4 |
| 7 | Orbits and revisit | §5 | 1 | B1 |
| 8 | Imaging geometry and pixel size | §6 | 13 | B2 |
| 9 | The four resolutions | §5–§7 | 13, 1 | B1–B3 |
| 10 | Digital number to reflectance | §3 | 3 | B4 |
| 11 | Corrections and cloud masks | — | 2 | C1 |
| 12 | Rasters, COG, STAC, cloud-native | — | 15, 16 | B5 |
| 13 | Colour composites | — | 4 | C2 |
| 14 | Spectral indices | §4 | 5 | C3 |
| 15 | Time series and phenology | — | 6, 7 | C4 |
| 16 | Change detection | — | 8 | C5 |
| 17 | Classification and accuracy | — | 11, 12 | C6 |
| 18 | Very-high-resolution computer vision | §6 | 20, 13 | C7 |
| 19 | Thermal infrared | §2 | 14 | D1 |
| 20 | Night lights | — | 10, 14 | D2 |
| 21 | NO₂ and methane | — | 14 | D3 |
| 22 | Hyperspectral | §3 | — | D6 |
| 23 | LiDAR | — | 14 | D5 |
| 24 | Gravity, altimetry and microwave | — | 14 | D4 |
| 25 | SAR geometry and bands | §8 | 9 | E1 |
| 26 | Backscatter and polarisation | §8 | 9 | E1, E2 |
| 27 | Speckle and distortions | §8 | 9 | E1 |
| 28 | Floods, ships, crops | — | 9 | E2, E3 |
| 29 | InSAR | §9 | 19 | E4, E5 |
| 30 | NISAR and commercial SAR | §9, §10 | 19 | E5 |
| 31 | Deep learning in Earth observation | — | 12 | F5 |
| 32 | Foundation models | — | 18 | F1 |
| 33 | Embeddings | — | 18, 12 | F2, F3 |
| 34 | Vision-language models and agents | — | 17 | F4, F5 |
| 35 | On-board AI | — | — | F5 |
| 36 | Data cubes and analysis-ready data | — | 15, 16 | B5 |
| 37 | Value chain | — | — | G3 |
| 38 | Business models and pricing | §10 | — | G1 |
| 39 | Licences | — | 16, 17 | G2 |
| 40 | India: policy and players | — | — | G3 |
| 41 | Use cases by sector | — | C1, C2 | G4, Capstone |
| 42 | Limits and governance | — | C1, C2 | G4 |
