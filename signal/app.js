'use strict';

const select = (selector) => document.querySelector(selector);
const cards = [...document.querySelectorAll('.service-card')];
const filters = [...document.querySelectorAll('.filter-button')];

function filterBy(button) {
  const group = button.dataset.filter;
  for (const item of filters) item.setAttribute('aria-pressed', String(button === item));
  for (const card of cards) card.hidden = group !== 'all' && card.dataset.group !== group;
  select('#count').textContent = button.textContent + '，共 ' + cards.filter(card => !card.hidden).length + ' 个入口';
}
for (const button of filters) button.addEventListener('click', () => filterBy(button));
select('.filters').hidden = false;

const motion = select('.motion');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let paused = false;

function setMotion() {
  motion.hidden = reduced.matches || select('.hero').classList.contains('no-scenery');
  const play = !paused && !motion.hidden;
  select('.beacon').classList.toggle('running', play && !document.hidden);
  motion.title = play ? '暂停背景动效' : '播放背景动效';
  motion.setAttribute('aria-label', motion.title);
  motion.querySelector('use').setAttribute('href', play ? '#pause' : '#play');
}
motion.addEventListener('click', () => {
  paused = !paused;
  setMotion();
});
reduced.addEventListener('change', setMotion);
document.addEventListener('visibilitychange', setMotion);
setMotion();

// The switch button is handled by /home-switch.js (transition, swapping the page, remembering the choice).
// This is only the fallback for when that script could not load: at least remember the choice.
// With the script present it knows which homepage is on screen, so it does the remembering.
select('.float-switch').addEventListener('click', () => {
  if (window.HomeSwitch) return;
  try { localStorage.setItem('anhappy-home','amber'); } catch {}
});
// Keep navigation usable if an illustration fails to load, including cached failures.
for (const img of [...document.images]) {
  const fallback = () => {
    if (img.closest('.panorama')) {
      select('.hero').classList.add('no-scenery');
      setMotion();
      return;
    }
    img.closest('.service-card')?.classList.add('no-icon');
    img.replaceWith(img.alt);
  };
  if (img.complete && !img.naturalWidth) fallback();
  else img.addEventListener('error', fallback, { once:true });
}
