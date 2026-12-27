// How far someone has read into a line, from what live transcription has heard so far.

// Letters, vowel signs and digits only, so punctuation and hidden joiners don't count.
const bare = word => word.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

// 1 for the same word, 0 for nothing in common.
function alike(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length, 1);
}

// How many of the line's words have been read. A word misheard or skipped is
// passed as soon as one of the next few is recognised.
export function wordsRead(line, heard) {
  const wanted = line.split(/\s+/).map(bare);
  let at = 0, missed = 0;
  for (const word of heard.split(/\s+/).map(bare).filter(Boolean)) {
    const ahead = wanted.slice(at, at + 3 + missed).findIndex(next => alike(word, next) > 0.55);
    if (ahead < 0) { missed += 1; continue; }
    at += ahead + 1;
    missed = 0;
  }
  return at;
}
