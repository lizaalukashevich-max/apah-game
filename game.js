// game.js controls what the page DOES.
// Lines starting with // are comments; the browser ignores them.
//
// How the game works:
//   DAILY:    everyone gets the same 5 works each day. After the 5th, the day is
//             locked on this device and you can share your result.
//   PRACTICE: an endless shuffled deck, with a unit filter. Nothing is saved.
//   Each work: click the timeline (WHEN) and the map (WHERE), then Submit.
//   Each guess is worth up to 5,000 points: 10,000 per work.

// ---------- 1. Find the HTML elements we need ----------
// document.getElementById("x") finds the element with id="x" in map.html.
const $ = id => document.getElementById(id);   // a shortcut so we can write $("score")
const image = $("art-image");
const noImage = $("no-image");
const viewer = $("viewer");                 // the full-screen picture viewer
const viewerImage = $("viewer-image");
const timeline = $("timeline");
const submitButton = $("submit-btn");
const nextButton = $("next-btn");
const unitSelect = $("unit-select");

// ---------- 2. Settings you can change ----------
const MAX_POINTS = 5000;   // points for a perfect date guess, and again for a perfect place guess
const DATE_FADE = 2;       // bigger = points drop more slowly outside the date range
const MAP_FADE = 2;        // bigger = points drop more slowly outside the map radius
const DAILY_COUNT = 5;     // works in each daily set
const DAILY_SEED = 2026;   // changing this changes everyone's daily order
const FIRST_DAY = Date.UTC(2026, 11, 18);  // day 1 of the daily sets (months count from 0, so 11 = December)

// The smallest full-points date range for each era (as ± years).
// A work dated "1907" would otherwise need an exact-year guess.
function eraMinimum(year) {
  if (year < -3000) return 1000;   // prehistory
  if (year < 500)   return 100;    // ancient
  if (year < 1400)  return 50;     // medieval
  if (year < 1900)  return 25;     // 1400s–1800s
  return 10;                       // 1900s and later
}

// ---------- 3. Keep track of the game ----------
// "let" (instead of const) means this value can change later.
let mode = "daily";       // "daily" or "practice"
let currentWork = null;   // the work on screen
let guessBlock = null;    // the time block clicked on the timeline
let guessPlace = null;    // the {lat, lng} clicked on the map
let submitted = false;    // true once Submit was pressed for this work

let dailyWorks = [];      // today's 5 works
let dailyResults = [];    // a {num, datePoints, mapPoints} for each finished daily work

let deck = [];            // practice: shuffled works still to show
let deckSize = 0;
let views = [];           // every picture of the current work
let viewIndex = 0;        // which of them is showing
let hintUsed = false;     // did the player use the hint on this work?
let practiceTotal = 0;    // practice points so far
let practiceCount = 0;    // practice works finished so far

// ---------- 4. The timeline: a row of time blocks ----------
// Like Anthropeum, you don't pick an exact year: you pick a block of time.
// Blocks are big for prehistory and get smaller closer to today, because
// later works are dated more precisely. Every block gets the same width on screen.
// Each era below says: [first year, last year, block size in years].
const lastYear = Math.max(...works.map(w => w.end));   // the newest work (2011)
const eras = [
  [-30000, -10000, 20000],   // 1 block: 30,000–10,000 BCE
  [-10000, -3000, 3500],     // 2 blocks
  [-3000, 1000, 500],        // 500-year blocks
  [1000, 1500, 100],         // centuries
  [1500, 1800, 50],          // half-centuries
  [1800, 1900, 25],
  [1900, 2020, 10]           // decades
];

// Build the full list of blocks: each one is {start, end}.
const blocks = [];
for (const [first, last, size] of eras) {
  for (let y = first; y < last; y += size) {
    blocks.push({ start: y, end: y + size });
  }
}

// Turn a year into a spot on the bar (0 = left end, 1 = right end).
// Find its block, then how far through that block it is.
function yearToSpot(year) {
  if (year <= blocks[0].start) return 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (year <= b.end) return (i + (year - b.start) / (b.end - b.start)) / blocks.length;
  }
  return 1;
}

// Which block is at a spot on the bar? Math.floor rounds down to a whole number.
function spotToBlock(spot) {
  const i = Math.min(blocks.length - 1, Math.max(0, Math.floor(spot * blocks.length)));
  return blocks[i];
}

// -2500 becomes "2500 BCE"; 1700 becomes "1700 CE".
function formatYear(year) {
  return year < 0 ? `${big(-year)} BCE` : `${year} CE`;
}

// Commas only for 5-digit years: "25,400" but "3000".
function big(n) {
  return n >= 10000 ? n.toLocaleString() : String(n);
}

// A block as text, like "500–1 BCE" or "1950–1960 CE".
// There's no year 0, so a block ending at 0 ends at 1 BCE.
function formatBlock(b) {
  const end = b.end === 0 ? -1 : b.end;
  if (b.start < 0 && end < 0) return `${big(-b.start)}–${big(-end)} BCE`;
  if (b.start < 0) return `${big(-b.start)} BCE–${end} CE`;
  return `${b.start}–${end} CE`;
}

// Draw a thin line between blocks, and a label at the start of each era.
blocks.forEach((b, i) => {
  const tick = document.createElement("div");   // make a new <div> in code
  tick.className = "tick";
  tick.style.left = `${i / blocks.length * 100}%`;
  timeline.appendChild(tick);
});
// Labels at a few key years (too many would overlap at the crowded left end).
for (const first of [-3000, 0, 1000, 1500, 1800, 1900, 2020]) {
  const label = document.createElement("span");
  label.textContent = first === 0 ? "1 CE" : formatYear(first);
  label.style.left = `${yearToSpot(first) * 100}%`;
  $("timeline-labels").appendChild(label);
}

// Show which block the mouse is over, before clicking, with its dates in a tag above.
timeline.addEventListener("mousemove", function (event) {
  if (submitted) return;
  const box = timeline.getBoundingClientRect();
  const b = spotToBlock((event.clientX - box.left) / box.width);
  placeBlock($("hover-block"), b);
  $("hover-block").hidden = false;
  placeTag($("hover-tag"), formatBlock(b), blockCenter(b));
  $("guess-tag").hidden = true;   // only one tag at a time while hovering
});
timeline.addEventListener("mouseleave", function () {
  $("hover-block").hidden = true;
  $("hover-tag").hidden = true;
  if (guessBlock !== null) $("guess-tag").hidden = false;   // bring back your pick
});

// The middle of a block, from 0 (left end) to 1 (right end).
function blockCenter(b) {
  return (blocks.indexOf(b) + 0.5) / blocks.length;
}

// Put a tag above the timeline at a spot (0 to 1) with some text.
// Near the ends the tag lines up with the edge so it doesn't get cut off.
function placeTag(tag, text, spot) {
  tag.textContent = text;
  tag.style.left = `${spot * 100}%`;
  tag.classList.toggle("at-start", spot < 0.05);
  tag.classList.toggle("at-end", spot > 0.95);
  tag.hidden = false;
}

// Do two tags on screen overlap? (Compare their left and right edges.)
function tagsOverlap(a, b) {
  const ra = a.getBoundingClientRect();
  const rb = b.getBoundingClientRect();
  return ra.left < rb.right + 6 && rb.left < ra.right + 6;
}

// Size and place a box over one block.
function placeBlock(el, b) {
  const i = blocks.indexOf(b);
  el.style.left = `${i / blocks.length * 100}%`;
  el.style.width = `${100 / blocks.length}%`;
}

// ---------- 5. Scoring ----------
// The full-points date window: the work's listed range, widened to the era minimum.
function dateWindow(work) {
  const middle = (work.start + work.end) / 2;
  const min = eraMinimum(middle);
  return [Math.min(work.start, middle - min), Math.max(work.end, middle + min)];
}

// Full points inside the window, then points fade the farther outside you are.
// Math.exp(-x) is 1 when x is 0 and shrinks toward 0 as x grows.
// A block that overlaps the window at all gets full points.
function scoreDate(work, block) {
  const [low, high] = dateWindow(work);
  if (block.end >= low && block.start <= high) return MAX_POINTS;
  const yearsOutside = block.end < low ? low - block.end : block.start - high;
  const halfWidth = (high - low) / 2;
  return Math.round(MAX_POINTS * Math.exp(-yearsOutside / (DATE_FADE * halfWidth)));
}

// Distance in km between two {lat, lng} points on Earth (the "haversine formula").
function distanceKm(a, b) {
  const toRad = deg => deg * Math.PI / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));   // 6371 km = Earth's radius
}

// ---- Place scoring with historical regions ----
// regions.js gives most works a historical region (like "Florence in 1530").
// A guess inside the region gets full points. Outside it, points fade with the
// distance to the region's nearest edge. Works with no region use the old circle.
const REGION_FADE_KM = 1000;   // bigger = points drop more slowly outside a region

// Is the point inside a ring of [lng, lat] corners? ("ray casting": draw a line
// to the right of the point and count how many edges it crosses. Odd = inside.)
function inRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Each polygon is [outer ring, hole, hole...]. Inside = in the outer ring and in no hole.
function inRegion(place, region) {
  return region.shape.some(poly =>
    inRing(place.lng, place.lat, poly[0]) && !poly.slice(1).some(hole => inRing(place.lng, place.lat, hole)));
}

// Distance in km from a point to the nearest edge of a region.
// Close enough on a small scale: treat each little edge as a straight line.
function kmToRegion(place, region) {
  let best = Infinity;
  const kmX = 111 * Math.cos(place.lat * Math.PI / 180);   // km per degree of longitude here
  for (const poly of region.shape) {
    const ring = poly[0];
    for (let i = 0; i < ring.length - 1; i++) {
      // Turn both corners into km relative to the guess, then find the closest point on the edge.
      const ax = (ring[i][0] - place.lng) * kmX, ay = (ring[i][1] - place.lat) * 111;
      const bx = (ring[i + 1][0] - place.lng) * kmX, by = (ring[i + 1][1] - place.lat) * 111;
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best;
}

// Returns {points, kmOutside}.
function scoreMap(work, place) {
  const region = regions[work.num];
  let kmOutside;
  if (region) {
    kmOutside = inRegion(place, region) ? 0 : kmToRegion(place, region);
    return { points: Math.round(MAX_POINTS * Math.exp(-kmOutside / REGION_FADE_KM)), kmOutside };
  }
  kmOutside = Math.max(0, distanceKm(place, work) - work.radius_km);
  return { points: Math.round(MAX_POINTS * Math.exp(-kmOutside / (MAP_FADE * work.radius_km))), kmOutside };
}

// One colored square per work for sharing: green great, yellow okay, red far off.
function square(points) {
  if (points >= 8000) return "🟩";
  if (points >= 4000) return "🟨";
  return "🟥";
}

// ---------- 6. Shuffling ----------
// A "seeded" random number generator: given the same seed, it gives the same
// "random" numbers every time, on every device. That's how everyone gets the
// same daily works without a server. (This one is called mulberry32.)
function seededRandom(seed) {
  return function () {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher–Yates shuffle: walk backwards, swapping each item with a random earlier one.
function shuffle(list, random = Math.random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// ---------- 7. Picking today's 5 ----------
// Today's date as text like "2026-12-18", using this device's own clock.
function todayKey() {
  const d = new Date();
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function pickDailyWorks() {
  // Shuffle all 250 into one fixed order (same seed = same order everywhere).
  const sorted = [...works].sort((a, b) => a.num - b.num);
  const order = shuffle(sorted, seededRandom(DAILY_SEED));

  // Count days since FIRST_DAY. Day 0 takes works 0–4, day 1 takes 5–9, and so on.
  // After 50 days it wraps around, so nothing repeats for 50 days.
  const [y, m, d] = todayKey().split("-").map(Number);
  const day = Math.round((Date.UTC(y, m - 1, d) - FIRST_DAY) / 86400000);
  const picks = [];
  for (let i = 0; i < DAILY_COUNT; i++) {
    // % is "remainder", so the position wraps back to the start of the list.
    // Adding order.length before % keeps it positive for days before FIRST_DAY.
    const position = ((day * DAILY_COUNT + i) % order.length + order.length) % order.length;
    picks.push(order[position]);
  }
  return picks;
}

// localStorage saves small bits of text in this browser, even after closing it.
// We save today's results under a key like "apah-daily-2026-12-18".
function saveDaily() {
  localStorage.setItem(`apah-daily-${todayKey()}`, JSON.stringify(dailyResults));
  updateStreakBadge();
}

function loadDaily() {
  const saved = localStorage.getItem(`apah-daily-${todayKey()}`);
  return saved ? JSON.parse(saved) : [];
}

// ---------- 8. Practice deck ----------
function newDeck() {
  let choice = unitSelect.value;
  // Review with nothing on the list: go back to all units and say why.
  if (choice === "review" && missedWorks().length === 0) {
    unitSelect.value = choice = "all";
    alert("No missed works yet. Works you score under 5,000 on will show up here.");
  }
  const missed = missedWorks();
  const chosen = choice === "all" ? [...works]
    : choice === "review" ? works.filter(w => missed.includes(w.num))
    : works.filter(w => w.unit === Number(choice));
  deck = shuffle(chosen);
  deckSize = deck.length;
}

function pickPracticeWork() {
  if (deck.length === 0) newDeck();
  return deck.pop();
}

// ---------- 9. Switching modes ----------
function startDaily() {
  mode = "daily";
  dailyWorks = pickDailyWorks();
  dailyResults = loadDaily();
  updateModeUI();
  if (dailyResults.length >= DAILY_COUNT) {
    showDayResults();                             // today is already done
  } else {
    showWork(dailyWorks[dailyResults.length]);    // pick up where you left off
  }
}

function startPractice() {
  mode = "practice";
  $("summary").hidden = true;
  updateModeUI();
  newDeck();
  showWork(pickPracticeWork());
}

function updateModeUI() {
  // classList.toggle("active", true/false) adds or removes the class.
  $("daily-btn").classList.toggle("active", mode === "daily");
  $("practice-btn").classList.toggle("active", mode === "practice");
  $("filter").hidden = mode !== "practice";
  updateScore();
}

function updateScore() {
  if (mode === "daily") {
    const total = dailyResults.reduce((sum, r) => sum + r.datePoints + r.mapPoints, 0);
    $("score").textContent = `${total.toLocaleString()} points today`;
  } else {
    $("score").textContent = `${practiceTotal.toLocaleString()} points over ${practiceCount} ${practiceCount === 1 ? "work" : "works"}`;
  }
}

// ---------- 10. Show a work and reset the round ----------
function showWork(work) {
  currentWork = work;
  guessBlock = null;
  guessPlace = null;
  submitted = false;
  $("day-results").hidden = true;   // show the artwork, not today's results
  $("wall").hidden = false;
  hintUsed = false;
  $("hint-text").hidden = true;
  $("hint-btn").hidden = false;
  $("hint-btn").disabled = false;

  // Some works have several pictures (outside, inside, plan...). Start on the first.
  views = work.views || [{ image: work.image, label: "" }];
  viewIndex = 0;
  showView();
  image.hidden = false;
  noImage.hidden = true;
  $("art-medium").textContent = work.medium;

  // Hide everything from the last round.
  for (const id of ["hover-tag", "guess-tag", "answer-tag", "answer", "result", "guess-marker", "answer-marker", "range-band",
                    "next-btn"]) {
    $(id).hidden = true;
  }
  $("nudge").hidden = true;
  submitButton.hidden = false;
  resetMap();
  updateGuessState();

  $("counter").textContent = mode === "daily"
    ? `Work ${dailyResults.length + 1} of ${DAILY_COUNT} today`
    : `Work ${deckSize - deck.length} of ${deckSize} in this round (Unit ${work.unit})`;
}

// Submit works only once both a date and a place have been picked.
function updateGuessState() {
  submitButton.disabled = guessBlock === null || guessPlace === null;
  // Tell the player what's still missing, in plain words.
  if (guessBlock === null && guessPlace === null) {
    $("guess-text").textContent = "Pick a block on the timeline and drop a pin on the map.";
  } else if (guessBlock === null) {
    $("guess-text").textContent = "Pin dropped. Now pick a block on the timeline.";
  } else if (guessPlace === null) {
    $("guess-text").textContent = `${formatBlock(guessBlock)} picked. Now drop a pin on the map.`;
  } else {
    $("guess-text").textContent = `${formatBlock(guessBlock)}, pin dropped. Ready to lock in.`;
  }
}

image.onerror = function () {
  image.hidden = true;
  noImage.hidden = false;
};

// ---------- 11. Clicking the timeline and the map ----------
// getBoundingClientRect() tells where an element is on screen;
// event.clientX / clientY is where the mouse was clicked.
timeline.addEventListener("click", function (event) {
  if (submitted) return;
  const box = timeline.getBoundingClientRect();
  const spot = (event.clientX - box.left) / box.width;   // 0 to 1
  // With a mouse, the hover tag already shows these dates. With a finger
  // there's no hovering, so show the picked tag straight away.
  pickBlock(spotToBlock(spot), event.pointerType === "mouse");
});

// Make block b your date guess. keepHoverTag is true while the mouse is over the timeline.
function pickBlock(b, keepHoverTag) {
  guessBlock = b;
  placeBlock($("guess-marker"), b);
  $("guess-marker").hidden = false;
  placeTag($("guess-tag"), formatBlock(b), blockCenter(b));
  $("guess-tag").hidden = keepHoverTag;
  if (!keepHoverTag) {
    $("hover-tag").hidden = true;
    $("hover-block").hidden = true;
  }
  $("nudge-text").textContent = formatBlock(b);
  $("nudge").hidden = false;
  updateGuessState();
}

// The Earlier and Later buttons move your pick one block left or right.
function nudge(step) {
  if (submitted || guessBlock === null) return;
  const i = blocks.indexOf(guessBlock) + step;
  if (i >= 0 && i < blocks.length) pickBlock(blocks[i], false);
}
$("nudge-earlier").addEventListener("click", () => nudge(-1));
$("nudge-later").addEventListener("click", () => nudge(1));

// ---------- The map (Leaflet) ----------
// Leaflet is a free map library (loaded in map.html). It handles zooming,
// dragging and the map pictures ("tiles"), which come from Esri's free
// National Geographic-style world map.
const map = L.map("map", { worldCopyJump: true, minZoom: 2 }).setView([25, 10], 2);
// Two map styles: EASY has country and city names, HARD has only the land.
const BORDERS_CREDIT = 'borders: <a href="https://github.com/aourednik/historical-basemaps">historical-basemaps</a> (GPL-3.0)';
const easyTiles = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/NatGeo_World_Map/MapServer/tile/{z}/{y}/{x}", {
  attribution: 'Tiles &copy; Esri &mdash; National Geographic, Esri, DeLorme, NAVTEQ, UNEP-WCMC, USGS, NASA, ESA, METI, NRCAN, GEBCO, NOAA, iPC; ' + BORDERS_CREDIT,
  maxZoom: 12
});
const hardTiles = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}", {
  attribution: 'Tiles &copy; Esri &mdash; US National Park Service; ' + BORDERS_CREDIT,
  maxZoom: 8     // this style has no closer zoom levels
});

// The choice is remembered on this device (localStorage), so it stays after reloading.
let showNames = localStorage.getItem("apah-map-names") !== "off";
function applyMapStyle() {
  const [on, off] = showNames ? [easyTiles, hardTiles] : [hardTiles, easyTiles];
  map.removeLayer(off);
  on.addTo(map);
  on.bringToBack();          // keep pins and regions on top
  map.setMaxZoom(showNames ? 12 : 8);
  $("labels-btn").textContent = showNames ? "Names on" : "Names off";
  $("labels-btn").setAttribute("aria-pressed", showNames);
  $("labels-btn").title = showNames ? "Hide place names (harder)" : "Show place names (easier)";
}
$("labels-btn").addEventListener("click", function (event) {
  event.stopPropagation();   // don't let the click drop a pin on the map
  showNames = !showNames;
  localStorage.setItem("apah-map-names", showNames ? "on" : "off");
  applyMapStyle();
});
applyMapStyle();

// The map's box changes height with the page, so tell Leaflet to redraw when it does.
new ResizeObserver(() => map.invalidateSize()).observe($("map"));

// A "layer group" holds everything we draw for one work, so it's easy to clear.
const marks = L.layerGroup().addTo(map);
let guessMark = null;

map.on("click", function (event) {
  if (submitted) return;
  // wrap() keeps longitude between -180 and 180 even if the map was dragged around the globe.
  const spot = event.latlng.wrap();
  guessPlace = { lat: spot.lat, lng: spot.lng };
  if (guessMark) marks.removeLayer(guessMark);
  guessMark = L.circleMarker(spot, { radius: 8, color: "white", weight: 2, fillColor: "#b8975a", fillOpacity: 1 }).addTo(marks);
  updateGuessState();
});

// Clear the map and zoom back out for a new work.
function resetMap() {
  marks.clearLayers();
  guessMark = null;
  map.setView([25, 10], 2);
}

// ---------- 12. Submit: score the guess and show the answer ----------
submitButton.addEventListener("click", function () {
  if (submitButton.disabled) return;
  submitted = true;
  $("nudge").hidden = true;
  const work = currentWork;

  let datePoints = scoreDate(work, guessBlock);
  $("hover-block").hidden = true;
  const place = scoreMap(work, guessPlace);
  let mapPoints = place.points;
  // A hint costs 1,000 points: 500 off the date and 500 off the place (never below 0).
  if (hintUsed) {
    datePoints = Math.max(0, datePoints - HINT_COST / 2);
    mapPoints = Math.max(0, mapPoints - HINT_COST / 2);
  }
  $("hint-btn").hidden = true;
  // Years between your block and the real date (0 if the date is inside your block).
  const yearsOff = Math.max(0, guessBlock.start - work.year, work.year - guessBlock.end);

  // Add the work to the review list if it went badly, or take it off if it went well.
  recordResult(work.num, datePoints + mapPoints >= 8000, datePoints + mapPoints < 5000);
  updateReviewOption(unitSelect);

  if (mode === "daily") {
    dailyResults.push({ num: work.num, datePoints, mapPoints,
                       guessLat: guessPlace.lat, guessLng: guessPlace.lng });
    saveDaily();   // saved right away, so reloading can't give a second try
  } else {
    practiceTotal += datePoints + mapPoints;
    practiceCount++;
  }
  updateScore();

  // Timeline: the full-points window and the real date.
  const [low, high] = dateWindow(work);
  const start = yearToSpot(low);
  const end = yearToSpot(high);
  $("range-band").style.left = `${start * 100}%`;
  $("range-band").style.width = `${Math.max(end - start, 0.003) * 100}%`;   // at least a sliver
  $("answer-marker").style.left = `${yearToSpot(work.year) * 100}%`;
  $("range-band").hidden = false;
  $("answer-marker").hidden = false;
  // Tags above the timeline: your pick in gold, the real date in green.
  $("hover-tag").hidden = true;
  placeTag($("guess-tag"), formatBlock(guessBlock), blockCenter(guessBlock));
  placeTag($("answer-tag"), work.date, yearToSpot(work.year));
  // If they would sit on top of each other, keep just the real date
  // (your pick is still shown in gold on the timeline itself).
  if (tagsOverlap($("guess-tag"), $("answer-tag"))) $("guess-tag").hidden = true;

  // Map: the full-points region (or circle), the real spot, and a line from your guess.
  const region = regions[work.num];
  let area, focus;
  if (region) {
    // GeoJSON stores [lng, lat] but Leaflet wants [lat, lng], so swap each pair.
    const shape = region.shape.map(poly => poly.map(ring => ring.map(([lng, lat]) => [lat, lng])));
    area = L.polygon(shape, { color: "#2f6e57", weight: 2, fillColor: "#5fa389", fillOpacity: 0.35 });
    // Some regions have far-away pieces (like an empire's colonies). Zoom and label
    // the piece the work is in, so the map doesn't zoom out to show the whole empire.
    const home = region.shape.findIndex(poly => inRing(work.lng, work.lat, poly[0]));
    const focusShape = home >= 0 ? shape[home] : shape[0];
    focus = L.polygon(focusShape).getBounds();
    L.tooltip({ permanent: true, direction: "top", className: "region-label" })
      .setLatLng([focus.getNorth(), focus.getCenter().lng])
      .setContent(`${region.name}<br><em>in ${formatYear(region.year)}</em>`)
      .addTo(marks);
  } else {
    area = L.circle([work.lat, work.lng], { radius: work.radius_km * 1000, color: "#2f6e57", weight: 2, fillColor: "#5fa389", fillOpacity: 0.35 });
    // A circle can't measure itself until it's on the map, so work out its box
    // from the center point instead (toBounds takes the width in meters).
    focus = L.latLng(work.lat, work.lng).toBounds(work.radius_km * 2000);
  }
  area.addTo(marks);
  L.circleMarker([work.lat, work.lng], { radius: 8, color: "white", weight: 2, fillColor: "#2f6e57", fillOpacity: 1 }).addTo(marks);
  L.polyline([[guessPlace.lat, guessPlace.lng], [work.lat, work.lng]], { color: "#1f332c", weight: 2, dashArray: "6 6" }).addTo(marks);
  if (guessMark) guessMark.bringToFront();
  // Zoom to fit the region and the guess. Huge regions (like the Roman Empire) still fit.
  map.fitBounds(focus.extend([guessPlace.lat, guessPlace.lng]), { padding: [40, 40], maxZoom: 6 });

  // The answer and points, filled into the wall label.
  const total = datePoints + mapPoints;
  // Color each score: green for full points, red for very few.
  const tone = points => points === MAX_POINTS ? "full" : points < 1500 ? "low" : "";
  $("result-date").textContent = datePoints.toLocaleString();
  $("result-date").className = tone(datePoints);
  $("result-date-note").textContent = yearsOff === 0
    ? `you picked ${formatBlock(guessBlock)}`
    : `you picked ${formatBlock(guessBlock)}, ${yearsOff.toLocaleString()} years off`;
  $("result-place").textContent = mapPoints.toLocaleString();
  $("result-place").className = tone(mapPoints);
  const areaName = region ? region.name : "the full-points circle";
  $("result-place-note").textContent = place.kmOutside === 0
    ? `inside ${areaName}`
    : `${Math.round(place.kmOutside).toLocaleString()} km outside ${areaName}`;
  if (hintUsed) {
    $("result-date-note").textContent += " (−500 for hint)";
    $("result-place-note").textContent += " (−500 for hint)";
  }
  $("result").hidden = false;
  $("art-title").textContent = work.title;
  $("art-artist").textContent = work.artist;
  $("art-date").textContent = work.date;
  $("art-place").textContent = work.place;
  $("answer").hidden = false;
  $("guess-text").textContent = `${total.toLocaleString()} of 10,000 points for work #${work.num}`;

  // Swap Submit for Next. The last daily piece leads to the summary instead.
  submitButton.hidden = true;
  nextButton.textContent = mode === "daily" && dailyResults.length >= DAILY_COUNT
    ? "See today's results" : "Next work";
  nextButton.hidden = false;
  // On short screens the Next button can end up below the bottom edge, so scroll to it.
  nextButton.scrollIntoView({ block: "nearest", behavior: "smooth" });
});

nextButton.addEventListener("click", function () {
  if (mode === "practice") {
    showWork(pickPracticeWork());
  } else if (dailyResults.length >= DAILY_COUNT) {
    showDayResults();
  } else {
    showWork(dailyWorks[dailyResults.length]);
  }
});

// ---------- Streak and stats ----------
// Every finished day is saved as "apah-daily-YYYY-MM-DD" in localStorage,
// so we can look through all of them to work out the stats.
const UNIT_NAMES = ["Global Prehistory", "Ancient Mediterranean", "Early Europe and Colonial Americas",
  "Later Europe and Americas", "Indigenous Americas", "Africa", "West and Central Asia",
  "South, East, and Southeast Asia", "The Pacific", "Global Contemporary"];

// Turns a Date into "YYYY-MM-DD", the same way todayKey() does.
function dayKey(d) {
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Returns a list of finished days: [{ day: "2026-12-17", results: [...] }, ...]
function finishedDays() {
  const days = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key.startsWith("apah-daily-")) continue;
    const results = JSON.parse(localStorage.getItem(key));
    if (results.length >= DAILY_COUNT) days.push({ day: key.slice("apah-daily-".length), results });
  }
  return days;
}

// Days in a row, counting back from today. If today isn't finished yet,
// the streak still counts from yesterday, so it doesn't drop to 0 in the morning.
function currentStreak(done) {
  const d = new Date();
  if (!done.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let streak = 0;
  while (done.has(dayKey(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

// The longest run of days in a row ever.
function bestStreak(dayList) {
  const sorted = [...dayList].sort();
  let best = 0, run = 0, prev = null;
  for (const day of sorted) {
    const d = new Date(day + "T12:00:00");
    if (prev) {
      const next = new Date(prev);
      next.setDate(next.getDate() + 1);
      run = dayKey(next) === day ? run + 1 : 1;
    } else {
      run = 1;
    }
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

function updateStreakBadge() {
  const streak = currentStreak(new Set(finishedDays().map(d => d.day)));
  $("streak-badge").textContent = `${streak} day streak`;
  $("streak-badge").hidden = streak === 0;
}

function showStats() {
  const days = finishedDays();
  const dayTotals = days.map(d => d.results.reduce((sum, r) => sum + r.datePoints + r.mapPoints, 0));
  const dayNames = days.map(d => d.day);
  $("stat-streak").textContent = currentStreak(new Set(dayNames));
  $("stat-best-streak").textContent = bestStreak(dayNames);
  $("stat-played").textContent = days.length;
  $("stat-average").textContent = days.length
    ? Math.round(dayTotals.reduce((a, b) => a + b, 0) / days.length).toLocaleString() : "–";
  $("stat-best").textContent = days.length ? Math.max(...dayTotals).toLocaleString() : "–";

  // Average score per unit, as a percent of the 10,000 points each work is worth.
  const sums = {}, counts = {};
  for (const d of days) {
    for (const r of d.results) {
      const unit = works.find(w => w.num === r.num).unit;
      sums[unit] = (sums[unit] || 0) + r.datePoints + r.mapPoints;
      counts[unit] = (counts[unit] || 0) + 1;
    }
  }
  const list = $("unit-stats");
  list.innerHTML = "";
  UNIT_NAMES.forEach((name, i) => {
    const unit = i + 1;
    const item = document.createElement("li");
    if (counts[unit]) {
      const pct = Math.round(sums[unit] / counts[unit] / 100);   // out of 10,000 → percent
      item.innerHTML = `<span></span>
        <span class="unit-bar"><span style="width:${pct}%;background:${roundColor(pct * 100)}"></span></span>
        <span class="unit-pct">${pct}%</span>`;
      item.title = `${counts[unit]} ${counts[unit] === 1 ? "work" : "works"} played`;
    } else {
      item.innerHTML = `<span></span><span class="unit-none">not played yet</span><span></span>`;
    }
    item.firstElementChild.textContent = `${unit}. ${name}`;
    list.appendChild(item);
  });
  updateStreakBadge();
}

// ---------- 13. Today's results, the score card, and sharing ----------

// Pin colors by score: green for a great round, gold for OK, red for far off.
function roundColor(points) {
  return points >= 8000 ? "#2f6e57" : points >= 4000 ? "#b8975a" : "#b8583f";
}

// Once all five are done, the right side shows the results and the map
// shows a numbered pin for each work (and a dashed line from your guess).
function showDayResults() {
  submitted = true;                      // the map and timeline stop taking guesses
  $("nudge").hidden = true;
  $("wall").hidden = true;
  $("day-results").hidden = false;
  for (const id of ["hover-tag", "guess-tag", "answer-tag", "guess-marker", "answer-marker", "range-band", "hover-block"]) {
    $(id).hidden = true;
  }

  const total = dailyResults.reduce((sum, r) => sum + r.datePoints + r.mapPoints, 0);
  $("day-total").textContent = total.toLocaleString();

  marks.clearLayers();
  const list = $("day-rounds");
  list.innerHTML = "";
  const spots = [];
  dailyResults.forEach((r, i) => {
    const work = works.find(w => w.num === r.num);
    const points = r.datePoints + r.mapPoints;
    const color = roundColor(points);
    const spot = [work.lat, work.lng];
    spots.push(spot);

    // Older saved results don't have the guess spot, so check first.
    if (r.guessLat !== undefined) {
      L.polyline([[r.guessLat, r.guessLng], spot], { color: "#1f332c", weight: 2, dashArray: "6 6" }).addTo(marks);
      L.circleMarker([r.guessLat, r.guessLng], { radius: 6, color: "white", weight: 2, fillColor: "#b8975a", fillOpacity: 1 })
        .bindTooltip(`Your guess for ${i + 1}`).addTo(marks);
    }
    // A numbered pin: divIcon lets us draw the pin with HTML and CSS.
    const icon = L.divIcon({ className: "", html: `<span class="round-pin" style="background:${color}">${i + 1}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] });
    L.marker(spot, { icon }).bindTooltip(`${i + 1}. ${work.title}`).addTo(marks);

    // The row in the list on the right.
    const item = document.createElement("li");
    item.innerHTML = `<button type="button">
        <span class="round-num" style="background:${color}">${i + 1}</span>
        <img class="round-thumb" src="${work.image}" alt="">
        <span class="round-title"></span>
        <span class="round-points">${points.toLocaleString()}</span>
      </button>`;
    item.querySelector(".round-title").textContent = work.title;   // textContent is safe for any title
    item.querySelector("button").addEventListener("click", () => map.flyTo(spot, 5));
    list.appendChild(item);
  });
  if (spots.length) map.fitBounds(spots, { padding: [50, 50], maxZoom: 4 });

  $("counter").textContent = "";
  updateScore();
  showStats();
}
function showSummary() {
  const total = dailyResults.reduce((sum, r) => sum + r.datePoints + r.mapPoints, 0);
  const squares = dailyResults.map(r => square(r.datePoints + r.mapPoints)).join("");
  $("summary-total").textContent = `${total.toLocaleString()} / ${(DAILY_COUNT * 10000).toLocaleString()}`;
  $("summary-squares").textContent = squares;

  const list = $("summary-list");
  list.innerHTML = "";   // empty the list before filling it
  for (const r of dailyResults) {
    const work = works.find(w => w.num === r.num);
    const item = document.createElement("li");
    item.textContent = `${work.title}: ${(r.datePoints + r.mapPoints).toLocaleString()} pts`;
    list.appendChild(item);
  }
  $("share-note").textContent = "";
  $("summary").hidden = false;
  $("summary-close").focus();
}
function hideSummary() {
  $("summary").hidden = true;
}
$("summary-btn").addEventListener("click", showSummary);
$("summary-close").addEventListener("click", hideSummary);
// Clicking the dark area around the card closes it too.
$("summary").addEventListener("click", event => {
  if (event.target === $("summary")) hideSummary();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !$("summary").hidden) hideSummary();
});

$("share-btn").addEventListener("click", async function () {
  const total = dailyResults.reduce((sum, r) => sum + r.datePoints + r.mapPoints, 0);
  const squares = dailyResults.map(r => square(r.datePoints + r.mapPoints)).join("");
  const streak = currentStreak(new Set(finishedDays().map(d => d.day)));
  const text = `APAH Daily ${todayKey()}: ${total.toLocaleString()} pts ${squares}` +
    (streak > 1 ? ` (${streak} day streak)` : "");
  // navigator.clipboard copies text so it can be pasted into a message.
  // "await" waits for the copy to finish; "try/catch" handles it if copying isn't allowed.
  try {
    await navigator.clipboard.writeText(text);
    $("share-note").textContent = "Copied! Paste it to your classmates.";
  } catch {
    $("share-note").textContent = text;   // show the text so it can be copied by hand
  }
});

// ---------- 14. Buttons that switch modes ----------
$("daily-btn").addEventListener("click", startDaily);
$("practice-btn").addEventListener("click", startPractice);
$("results-practice-btn").addEventListener("click", startPractice);
unitSelect.addEventListener("change", function () {
  newDeck();
  showWork(pickPracticeWork());
});

// ---------- 15. Start ----------
// ---------- Hint ----------
// Shows who made the work (or the culture it comes from). Costs HINT_COST points.
const HINT_COST = 1000;
$("hint-btn").addEventListener("click", function () {
  if (submitted || hintUsed) return;
  hintUsed = true;
  $("hint-text").textContent = `Hint: ${currentWork.artist}`;
  $("hint-text").hidden = false;
  $("hint-btn").disabled = true;
});

// ---------- Several pictures of one work ----------
// Puts picture number viewIndex in the frame (and in the viewer, if it's open),
// and shows the arrows only when there is more than one picture.
function showView() {
  const view = views[viewIndex];
  const label = `${view.label} (${viewIndex + 1} of ${views.length})`;
  const several = views.length > 1;
  image.src = view.image;
  viewerImage.src = view.image;
  $("view-label").textContent = label;
  $("viewer-label").textContent = label;
  $("view-nav").hidden = !several;
  $("viewer-nav").hidden = !several;
}
// step is +1 for the next picture or -1 for the previous one. It wraps around.
function changeView(step) {
  viewIndex = (viewIndex + step + views.length) % views.length;
  showView();
}
for (const [id, step] of [["view-prev", -1], ["view-next", 1], ["viewer-prev", -1], ["viewer-next", 1]]) {
  $(id).addEventListener("click", function (event) {
    event.stopPropagation();   // don't also open or close the viewer
    changeView(step);
  });
}
// Clicking the bar around the arrows shouldn't close the viewer.
$("viewer-nav").addEventListener("click", event => event.stopPropagation());
// The arrow keys flip pictures while the viewer is open.
document.addEventListener("keydown", e => {
  if (viewer.hidden || views.length < 2) return;
  if (e.key === "ArrowLeft") changeView(-1);
  if (e.key === "ArrowRight") changeView(1);
});

// ---------- The full-screen picture viewer ----------

function openViewer() {
  if (image.hidden || !image.src) return;   // nothing to show
  viewerImage.src = image.src;
  viewer.hidden = false;
  $("viewer-close").focus();
}
function closeViewer() {
  viewer.hidden = true;
  $("expand-btn").focus();
}

$("expand-btn").addEventListener("click", openViewer);
image.addEventListener("click", openViewer);       // clicking the picture works too
image.style.cursor = "zoom-in";
viewer.addEventListener("click", closeViewer);     // click anywhere to close
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !viewer.hidden) closeViewer();
});

updateStreakBadge();
updateReviewOption(unitSelect);
startDaily();

// ---------- Ideas for your next steps ----------
// - Easy mode: a second map with country names, and a toggle.
// - Show a second picture (like a floorplan) after Submit.
