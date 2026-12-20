// ===================================================================
// Guess the piece
//
// How it works:
//   - You get hints about one work, one at a time, from niche to obvious.
//   - Hints 1–4 are written facts (in hints.js).
//   - Hint 5 is the date and place, and hint 6 is the picture itself.
//   - Guess right on hint 1 for 6 points, on hint 2 for 5 points, and so on.
//   - A wrong guess shows the next hint. After the last hint, the answer is shown.
// ===================================================================

const $ = id => document.getElementById(id);   // shortcut, same as in game.js

const HINT_COUNT = 6;
// Only works that have written hints can be played.
const playable = works.filter(w => hints[w.num]);

let current = null;     // the work being guessed
let shown = 0;          // how many hints are showing
let done = false;       // true once the answer is shown
let score = 0;          // points so far
let played = 0;         // works finished so far
let deck = [];          // works left to play, in random order

// ---------- The deck: no repeats until every work in the unit was played ----------
function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function newDeck() {
  let unit = $("unit-select").value;
  // Review with nothing on the list: go back to all units and say why.
  if (unit === "review" && missedWorks().length === 0) {
    $("unit-select").value = unit = "all";
    alert("No missed works yet. Works you don't get by hint 4 will show up here.");
  }
  const missed = missedWorks();
  deck = shuffle(playable.filter(w =>
    unit === "all" || (unit === "review" ? missed.includes(w.num) : String(w.unit) === unit)));
}

// ---------- Hints ----------
// Returns the text of hint number n (1 to 6) for a work.
function hintText(work, n) {
  if (n <= 4) return hints[work.num][n - 1];
  if (n === 5) return `Made ${work.date}, in ${work.place}.`;
  return "Here is the picture.";
}

function showHint() {
  shown++;
  const item = document.createElement("li");
  item.textContent = hintText(current, shown);
  $("hint-list").appendChild(item);
  if (shown === HINT_COUNT) {
    $("art-image").hidden = false;
    $("no-image").hidden = true;
    $("more-btn").disabled = true;
  }
  updateWorth();
}

function updateWorth() {
  const points = HINT_COUNT + 1 - shown;
  $("worth").textContent = `Hint ${shown} of ${HINT_COUNT}. A right guess now is worth ${points} ${points === 1 ? "point" : "points"}.`;
}

// ---------- One round ----------
function startRound() {
  if (deck.length === 0) newDeck();
  current = deck.pop();
  shown = 0;
  done = false;
  $("hint-list").innerHTML = "";
  $("wrong-list").innerHTML = "";
  $("feedback").textContent = "";
  $("feedback").className = "feedback";
  $("answer").hidden = true;
  $("next-btn").hidden = true;
  $("guess-form").hidden = false;
  $("more-btn").disabled = false;
  $("guess-input").value = "";
  // Load the picture now (so it's ready), but keep it hidden until the last hint.
  $("art-image").src = current.image;
  $("art-image").hidden = true;
  $("no-image").hidden = false;
  showHint();
  updateScore();
}

// ---------- Checking a guess ----------
// Ignore capitals, accents and punctuation when comparing titles,
// so "Rottgen pieta" matches "Röttgen Pietà".
function simplify(text) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}

// Words too common to count when comparing ("the", "of"...).
const SMALL_WORDS = new Set(["the", "a", "an", "of", "and", "from", "in", "at", "on", "with", "to", "no", "de", "la", "el", "en", "del", "les"]);
function keyWords(text) {
  return simplify(text).split(" ").filter(w => w && !SMALL_WORDS.has(w));
}

// Every name a work goes by: the full title, the part before a comma or
// bracket, and anything inside brackets. "Sika dwa kofi (Golden Stool)"
// gives "Sika dwa kofi" and "Golden Stool" too.
function namesOf(work) {
  const t = work.title;
  const names = [t, t.split(/[,(:;]/)[0]];
  for (const m of t.matchAll(/\(([^)]+)\)/g)) names.push(m[1]);
  // "..., also known as the Great Wave, ..." gives "the Great Wave".
  const aka = t.match(/also known as ([^,(]+)/);
  if (aka) names.push(aka[1]);
  return names.map(simplify).filter(n => n.length >= 3);
}

// How many single-letter changes turn a into b (the "edit distance").
// Used to forgive small typos like "Hammurabbi".
function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

// Is a guess close enough to one of a work's names?
function matchesWork(guess, work) {
  const g = simplify(guess);
  if (g.length < 3) return false;
  const gWords = keyWords(guess);
  return namesOf(work).some(name => {
    if (g === name) return true;
    // A few typos are fine: about one for every six letters.
    if (editDistance(g, name) <= Math.floor(name.length / 6)) return true;
    // Same important words, in any order ("Bulls Great Hall" or "hall of bulls").
    const nWords = keyWords(name);
    // (No extra words, so "The David Vases" doesn't count as "David".)
    return nWords.length > 0 && gWords.length <= nWords.length && nWords.every(w => gWords.some(x => x === w || editDistance(x, w) <= Math.floor(w.length / 5)));
  });
}

function isRight(guess) {
  return matchesWork(guess, current);
}

// ---------- Suggestions while typing ----------
const input = $("guess-input");
const box = $("suggestions");
let options = [];     // the titles showing in the list
let active = -1;      // which one is highlighted with the arrow keys

// Every typed word must be the start of a word in the title.
// "pie rot" finds "Röttgen Pietà"; "golden" finds three works.
function suggest(text) {
  const typed = simplify(text).split(" ").filter(Boolean);
  if (typed.length === 0) return [];
  const scored = [];
  for (const work of works) {
    const words = simplify(work.title).split(" ");
    if (!typed.every(t => words.some(w => w.startsWith(t)))) continue;
    // Titles that start with what you typed go first.
    const score = simplify(work.title).startsWith(typed.join(" ")) ? 0 : 1;
    scored.push({ title: work.title, score });
  }
  scored.sort((a, b) => a.score - b.score || a.title.localeCompare(b.title));
  return scored.slice(0, 8).map(s => s.title);
}

function showSuggestions() {
  options = suggest(input.value);
  active = -1;
  box.innerHTML = "";
  options.forEach((title, i) => {
    const item = document.createElement("li");
    item.id = `suggestion-${i}`;
    item.setAttribute("role", "option");
    item.textContent = title;
    // mousedown (not click) so it fires before the box loses focus.
    item.addEventListener("mousedown", event => {
      event.preventDefault();
      choose(i);
    });
    box.appendChild(item);
  });
  box.hidden = options.length === 0;
  input.setAttribute("aria-expanded", options.length > 0);
}

function hideSuggestions() {
  box.hidden = true;
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
}

function highlight(i) {
  active = i;
  [...box.children].forEach((item, j) => item.classList.toggle("active", j === i));
  if (i >= 0) input.setAttribute("aria-activedescendant", `suggestion-${i}`);
}

// Put the chosen title in the box.
function choose(i) {
  input.value = options[i];
  hideSuggestions();
  input.focus();
}

input.addEventListener("input", showSuggestions);
input.addEventListener("blur", hideSuggestions);
input.addEventListener("keydown", event => {
  if (box.hidden) return;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    highlight(Math.min(active + 1, options.length - 1));
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    highlight(Math.max(active - 1, 0));
  } else if (event.key === "Enter" && active >= 0) {
    event.preventDefault();   // pick the title instead of guessing straight away
    choose(active);
  } else if (event.key === "Escape") {
    hideSuggestions();
  }
});

function finish(won) {
  done = true;
  played++;
  const points = won ? HINT_COUNT + 1 - shown : 0;
  score += points;
  // Guessed by hint 4 = good (off the review list). Hint 5, 6 or not at all = add it.
  recordResult(current.num, won && shown <= 4, !won || shown >= 5);
  updateReviewOption($("unit-select"));
  // Show everything: all hints, the picture, and the label.
  while (shown < HINT_COUNT) showHint();
  $("worth").textContent = won ? `You got it on hint ${HINT_COUNT + 1 - points}!` : "Out of hints.";
  $("feedback").textContent = won ? `Right! +${points} ${points === 1 ? "point" : "points"}` : "The answer is on the right.";
  $("feedback").className = won ? "feedback right" : "feedback";
  $("art-title").textContent = current.title;
  $("art-artist").textContent = current.artist;
  $("art-date").textContent = current.date;
  $("art-place").textContent = current.place;
  $("answer").hidden = false;
  $("guess-form").hidden = true;
  $("next-btn").hidden = false;
  $("next-btn").focus();
  updateScore();
}

function updateScore() {
  $("score").textContent = `${score} ${score === 1 ? "point" : "points"} from ${played} ${played === 1 ? "work" : "works"}`;
  $("counter").textContent = `${deck.length} left in this set`;
}

// ---------- Buttons ----------
$("guess-form").addEventListener("submit", function (event) {
  event.preventDefault();   // stop the page from reloading (what forms do by default)
  if (done) return;
  const guess = $("guess-input").value;
  if (isRight(guess)) {
    finish(true);
    return;
  }
  // Wrong: list the guess, clear the box, and show the next hint.
  const item = document.createElement("li");
  item.textContent = guess;
  $("wrong-list").appendChild(item);
  $("guess-input").value = "";
  hideSuggestions();
  if (shown >= HINT_COUNT) {
    finish(false);
  } else {
    $("feedback").textContent = "Not that one. Here's another hint.";
    showHint();
  }
});

$("more-btn").addEventListener("click", function () {
  if (!done && shown < HINT_COUNT) showHint();
  $("feedback").textContent = "";
});

$("next-btn").addEventListener("click", startRound);

$("unit-select").addEventListener("change", function () {
  newDeck();
  startRound();
});

// ---------- Start ----------
updateReviewOption($("unit-select"));
newDeck();
startRound();
