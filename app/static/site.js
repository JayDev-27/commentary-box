// The nav and footer that every page shares.
import { glass } from './glass.js';

const PAGES = [['/', 'Home'], ['/#stack', 'How it works'], ['/movements', 'Movements']];
const REPO = 'https://github.com/JayDev-27/commentary-box';
export const MARK = `<svg viewBox="0 0 27 33" aria-hidden="true"><path fill="currentColor" d="M0 33V14.6C0 12.7.9 11.9 2 11.2 1.6 8.7 3 6.6 5.3 6 5.700 3.900 7.700 2.700 9.800 3.100 11 2.200 12.500 1.700 13.500 0c1 1.700 2.500 2.200 3.700 3.100 2.100-.4 4.100.8 4.500 2.900 2.300.6 3.700 2.700 3.300 5.200 1.100.7 2 1.500 2 3.400V33Z"/><circle cx="13.500" cy="17.500" r="6" fill="#e2712a"/><path d="M0 25h27" stroke="#fbfbfe" stroke-width="2.200"/></svg>`;

const here = location.pathname.replace(/\/$/, '') || '/';
const nav = document.querySelector('.nav');
const current = path => (path === here ? ' aria-current="page"' : '');
nav.innerHTML = `
  <i class="sheet"></i>
  <a class="brand" href="/" aria-label="Commentary Box, home">${MARK}<span>Commentary Box</span></a>
  <ul id="links">${PAGES.map(([path, name]) => `<li><a href="${path}"${current(path)}>${name}</a></li>`).join('')}<li class="lens" aria-hidden="true"></li></ul>
  <a class="go" href="/arena"${current('/arena')}>${here === '/arena' ? 'Arena' : '<span>Enter the&nbsp;</span><b>arena</b>'}</a>
  <button class="menu" type="button" aria-expanded="false" aria-controls="links" aria-label="Menu"><i></i><i></i></button>`;

// On a phone the links fold away behind a button.
const settle = glass(nav);
const menu = nav.querySelector('.menu');
const unfold = open => {
  if (open === nav.classList.contains('open')) return;
  nav.classList.toggle('open', open); menu.setAttribute('aria-expanded', open); settle(true);
};
menu.addEventListener('click', () => unfold(!nav.classList.contains('open')));
nav.querySelector('ul').addEventListener('click', () => unfold(false));
document.addEventListener('pointerdown', event => { if (!nav.contains(event.target)) unfold(false); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && nav.classList.contains('open')) { unfold(false); menu.focus(); }
});

// On the home page, "How it works" lights up while you are reading it.
const stack = here === '/' && document.querySelector('#stack');
if (stack) {
  const [home, how] = nav.querySelectorAll('li a');
  new IntersectionObserver(([entry]) => {
    const [on, off] = entry.isIntersecting ? [how, home] : [home, how];
    on.setAttribute('aria-current', 'true');
    off.removeAttribute('aria-current');
    settle();
  }, { rootMargin: '-50% 0px' }).observe(stack);
}

const foot = document.querySelector('.foot');
if (foot) {
  foot.innerHTML = `
    <h2>Commentary Box</h2>
    <canvas aria-hidden="true"></canvas>
    <div class="bar">
      <p>Powered by <a class="sarvam" href="https://www.sarvam.ai"><img src="/static/sarvam/wordmark-light.svg" width="632" height="100" alt="Sarvam AI"></a> Made by team Timedivers</p>
      <button class="time" type="button" aria-pressed="false" hidden>Night match</button>
      <a href="/">Home</a><a href="/movements">Movements</a><a href="/arena">Arena</a>
      <a href="${REPO}">Code</a><a href="https://www.sarvam.ai/year-end-hackathon">Sarvam Year-End Hackathon</a>
    </div>`;
  // At the very end the footer's own links take over from the nav.
  new IntersectionObserver(([entry]) => nav.classList.toggle('away', entry.isIntersecting && scrollY > 0)).observe(foot.querySelector('.bar'));
  // Only paint it once somebody is close to it.
  new IntersectionObserver(async ([entry], watcher) => {
    if (!entry.isIntersecting) return;
    watcher.disconnect();
    (await import('./footer.js')).paint(foot);
  }, { rootMargin: '800px' }).observe(foot);
}
