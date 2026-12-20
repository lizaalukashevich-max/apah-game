// ===================================================================
// Review: the list of works you missed, shared by both games.
//
// A work goes on the list when you do badly on it in either game:
//   - Map game: under 5,000 of the 10,000 points.
//   - Guess the piece: not guessed, or only guessed on hint 5 or 6.
// It comes off the list when you do well on it later in either game:
//   - Map game: 8,000 points or more.
//   - Guess the piece: guessed on hint 1 to 4.
//
// The list is saved in localStorage, so it stays on this device.
// ===================================================================

const MISSED_KEY = "apah-missed";

// Returns the numbers of the missed works, like [12, 51, 170].
function missedWorks() {
  return JSON.parse(localStorage.getItem(MISSED_KEY) || "[]");
}

function saveMissed(list) {
  localStorage.setItem(MISSED_KEY, JSON.stringify(list));
}

// Call this after every work: good = true if it went well, false if badly.
// Results in between (not good, not bad) leave the list as it is.
function recordResult(num, good, bad) {
  const list = missedWorks().filter(n => n !== num);
  if (bad) list.push(num);
  if (bad || good) saveMissed(list);
}

// Fill in the "Review" choice in a unit menu with how many works are on the list.
function updateReviewOption(select) {
  const option = select.querySelector('option[value="review"]');
  const count = missedWorks().length;
  option.textContent = `Review: works I missed (${count})`;
}
