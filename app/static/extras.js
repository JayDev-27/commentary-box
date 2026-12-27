// Shortcuts to everything else in the arena, so none of it is hidden below the match.
const EXTRAS = [
  ['coach', 'Team coach'],
  ['my-voice-box', 'Your own voice'],
  ['call-box', 'Live call'],
  ['diary', 'Training diary'],
  ['plan', 'Read a workout plan'],
];

// href(id) gives each link its address, or nothing to leave it out.
export function extras(href) {
  const nav = document.createElement('nav');
  nav.className = 'extras';
  nav.setAttribute('aria-label', 'More in the commentary box');
  for (const [id, name] of EXTRAS) {
    const address = href(id);
    if (address) nav.append(Object.assign(document.createElement('a'), { href: address, textContent: name }));
  }
  return nav;
}
