import { clamp, smooth } from './run.js';
import { loadAssistant } from './ask.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const root = document.documentElement, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, motion = $('#motion'), h1 = $('h1');
let scene, paused = reduced;

// Each gap between pages plays one step of the ride: 0-1, 1-2, 2-3, 3-4 (see stage() in scene.js).
const gaps = $$('.ride'), pages = $$('.page'); let map = [];
const measure = () => { const at = (e) => e.getBoundingClientRect().top + scrollY; map = gaps.map((g, i) => ({ from: i ? at(g) - innerHeight * 0.5 : 0, to: at(g) + g.offsetHeight - innerHeight * (i === gaps.length - 1 ? 0.15 : 1) })); };
const place = () => {
  const y = scrollY, h = innerHeight; let j = 0; map.forEach(({ from, to }, i) => { if (y > from) j = i + clamp((y - from) / (to - from)) * 0.9999; }); // just short of a whole step: the scene changes under the next page, never in view
  // As a page arrives the scene behind it blurs into its colour, and clears again as the page leaves.
  let haze = 0, page = pages[0]; for (const p of pages) { const { top, bottom } = p.getBoundingClientRect(), k = smooth(Math.min((h - top) / (h * 0.45), (bottom - h * 0.08) / (h * 0.4))); if (k > haze) { haze = k; page = p; } }
  root.classList.toggle('past', y > h * 0.7); root.style.setProperty('--haze', haze); root.style.setProperty('--tint', page.dataset.tint);
  scene?.veil(haze, page.dataset.tint.match(/\w\w/g).map((x) => parseInt(x, 16) / 255));
  // Reduced motion: hold a few still moments instead of flying.
  if (reduced) scene?.jump(Math.floor(j) + [0, 0.62][j % 1 > 0.4 ? 1 : 0], y); else scene?.go(j, y);
};
addEventListener('resize', () => { measure(); place(); }); new ResizeObserver(() => { measure(); place(); }).observe(document.body);
addEventListener('scroll', place, { passive: true });

// The h1, painted at the same spot for the sky to show behind the peaks.
function drawName(canvas, w, h, dpr) {
  canvas.width = w * dpr; canvas.height = h * dpr;
  const x = canvas.getContext('2d'), css = getComputedStyle(h1), size = parseFloat(css.fontSize);
  x.scale(dpr, dpr); x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
  x.font = `850 ${size}px Archivo, sans-serif`; x.fontStretch = 'ultra-expanded'; x.letterSpacing = css.letterSpacing;
  canvas.style.fontStretch = '125%';
  for (const s of h1.children) { const r = s.getBoundingClientRect(); x.save(); x.translate(r.left, r.top + scrollY + r.height / 2 + size * 0.345); const t = s.textContent.toUpperCase(), m = x.measureText(t).width; x.scale(r.width / m, 1); x.fillText(t, 0, 0); x.restore(); }
}

function setPaused(v) {
  paused = v; motion.setAttribute('aria-pressed', v);
  scene?.pause(v); $$('video').forEach((el) => (v ? el.pause() : el.dataset.seen && el.play().catch(() => {})));
}
motion.addEventListener('click', () => setPaused(!paused));

// Clips load and play only while they are on screen.
const watch = new IntersectionObserver((list) => list.forEach(({ target: v, isIntersecting }) => {
  if (isIntersecting) { v.dataset.seen = 1; if (!paused) v.play().catch((e) => { if (e.name === 'NotAllowedError') v.controls = true; }); } else { delete v.dataset.seen; v.pause(); }
}), { threshold: 0.25 });
// Posters wait until their clip is near.
const posters = new IntersectionObserver((list) => list.forEach(({ target: v, isIntersecting }) => { if (isIntersecting) { v.poster = v.dataset.poster; posters.unobserve(v); } }), { rootMargin: '120% 0px' });
$$('video').forEach((v) => { posters.observe(v); watch.observe(v); if (reduced) v.controls = true; });

$$('.shots').forEach((r) => r.addEventListener('scroll', () => { r.classList.toggle('moved', r.scrollLeft > 8); r.classList.toggle('done', r.scrollLeft > r.scrollWidth - r.clientWidth - 8); }, { passive: true }));
$$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
  const s = b.querySelector('span');
  try { await navigator.clipboard.writeText(b.dataset.copy); s.textContent = 'Copied'; } catch { s.textContent = 'Select and copy'; }
  setTimeout(() => { s.textContent = 'Copy'; }, 1800);
}));

// Screenshots open full size.
const big = $('#big'), shot = new Image(); big.querySelector('div').append(shot);
$$('.shots img, .still img').forEach((i) => {
  i.tabIndex = 0; i.setAttribute('role', 'button'); i.setAttribute('aria-label', `${i.alt}. Open full size`);
  const open = () => { shot.src = i.src; shot.alt = $('#big-says').textContent = i.alt; big.showModal(); };
  i.addEventListener('click', open); i.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
});
big.addEventListener('click', (e) => { if (e.target.tagName !== 'IMG' && !e.target.closest('form')) big.close(); });

// Menu on small screens.
const menu = $('#menu'), opener = $('#menu-open'), setMenu = (v) => { menu.classList.toggle('open', v); opener.setAttribute('aria-expanded', v); };
opener.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
menu.addEventListener('click', () => setMenu(false));
addEventListener('click', (e) => { if (!e.target.closest('.tools-bar')) setMenu(false); });

// Mark where you are in the main menu and the project types.
for (const links of [$$('#menu a'), $$('.jump a')]) {
  const marks = links.map((a) => $(a.hash)), here = () => { const y = innerHeight * 0.45, at = marks.findLastIndex((m) => m.getBoundingClientRect().top < y); links.forEach((a, i) => (i === at ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); };
  addEventListener('scroll', here, { passive: true }); here();
}

// The assistant. It downloads on first use, and everything typed stays in the browser.
const ask = $('#ask'), log = $('#log'), next = $('#next'); let brain, from;
const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
const chips = (list) => next.replaceChildren(...list.map((q) => { const b = el('button', '', q); b.type = 'button'; b.dataset.q = q; return b; }));
const ASKS = { best: 'Best project?', projects: 'All your projects?', signapay: 'What’s SNAP?', who: 'Who are you?', robocrash: 'The robot game?', closeline: 'What’s Closeline?', aiwork: 'How do you keep AI honest?', search: 'Built search?', security: 'Handled payments data?', education: 'Where’d you study?', backend: 'Backend?', tulaauth: 'What’s Tula Auth?', guildhall: 'What’s Guildhall?', devops: 'Cloud and deploys?', kklogics: 'The internship?', thisai: 'How do you work?', thissite: 'How’d you make this page?', threed: 'Do you do 3D?', vr: 'The VR study?', cider: 'The Quest 3 research?', healthml: 'Health data?', sentiment: 'Live chat project?', mushrooms: 'Mushrooms?', mirrormorph: 'MirrorMorph?', club: 'The AI club?', frontend: 'Frontend?', blackout: 'The card game?', contact: 'How do I reach you?', resume: 'Résumé?', available: 'Open to a chat?', experience: 'Work history?', location: 'Where are you?', hobbies: 'Outside work?' };
function openAsk(focus) { if (ask.hidden) { from = document.activeElement; ask.hidden = false; if (!log.children.length) { log.append(el('div', 'a', 'Ask about my work, projects, research or background. I’ll show where each answer comes from and how sure I am.')); chips(['Best project?', 'How do you keep AI honest?', 'Where’d you study?']); } } if (focus) ask.querySelector('input').focus({ preventScroll: true }); }
function closeAsk() { ask.hidden = true; from?.focus?.({ preventScroll: true }); }
async function answer(q) {
  q = q.trim(); if (!q) return;
  openAsk(false); log.append(el('div', 'q', q)); const box = el('div', 'a', '…'); log.append(box); log.scrollTop = log.scrollHeight; scene?.scan();
  try { brain ??= await loadAssistant(); } catch { box.textContent = 'I can’t load right now. Check your connection and ask again, or email me: tejas.pinjala@gmail.com'; return; }
  const [a, b, c] = brain.rank(q), unsure = a.sure < 0.4, { say, from: source, to, next: more } = brain.says[a.topic];
  const text = unsure ? 'I’m not sure what you mean. Did you want one of these?' : say, words = text.split(' ');
  if (reduced) box.textContent = text; else { box.textContent = ''; box.ariaBusy = 'true'; for (let i = 0; i < words.length; i++) { box.append((i ? ' ' : '') + words[i]); log.scrollTop = log.scrollHeight; await new Promise((r) => setTimeout(r, 22)); } box.ariaBusy = 'false'; }
  if (!unsure && to) {
    const why = el('div', 'why'), sure = el('span', ''), m = el('i', 'meter'), go = el('a', '', `Take me to ${source}`); m.style.setProperty('--sure', `${a.sure * 100}%`); sure.append(m, `${Math.min(99, Math.round(a.sure * 100))}% sure`); go.href = to;
    go.addEventListener('click', () => { if (innerWidth <= 860) ask.hidden = true; }); why.append(sure, go); box.append(why);
  }
  chips((unsure ? [a, b, c].map((t) => t.topic) : more).map((t) => ASKS[t]).filter(Boolean)); log.scrollTop = log.scrollHeight;
}
$$('[data-ask-form]').forEach((f) => f.addEventListener('submit', (e) => { e.preventDefault(); const i = f.elements.q; answer(i.value); i.value = ''; if (!f.closest('.ask')) i.blur(); }));
addEventListener('click', (e) => { const q = e.target.closest('[data-q]'); if (q) answer(q.dataset.q); });
$('[data-ask]').addEventListener('click', () => (ask.hidden ? openAsk(true) : closeAsk())); $('#ask-close').addEventListener('click', closeAsk);
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (menu.classList.contains('open')) { setMenu(false); opener.focus(); } else if (!ask.hidden) closeAsk(); } });

// Inside the network: loads when its section comes near.
const net = $('#net'), probe = $('#probe'), cut = $('#cut');
async function lab() {
  try { brain ??= await loadAssistant(); } catch { $('#ai-up-close .lab').hidden = true; return; }
  const c = net.getContext('2d'), label = (t) => ({ thisai: 'This assistant', aiwork: 'Reliable AI', offtopic: 'Not about me', robocrash: 'RoboCrash', kklogics: 'KK Logics', tulaauth: 'Tula Auth', vr: 'VR study', mirrormorph: 'MirrorMorph', workorders: 'Work Orders', healthml: 'Health research', thissite: 'This website', threed: '3D', signapay: 'SignaPay', cider: 'CIDER', devops: 'Cloud', best: 'Best project', hello: 'Hello', who: 'Who I am' })[t] ?? t[0].toUpperCase() + t.slice(1);
  let view, w, h, seen = false, t0 = 0;
  const draw = (now) => {
    const small = w < 620, L = small ? 84 : 150, R = small ? w - 112 : w - 230, mid = (L + R) / 2, N = view.hidden.length, cols = small ? 2 : 4, peak = Math.max(...view.hidden, 1e-6), grown = reduced ? 1 : clamp((now - t0) / 700);
    const unit = (j) => [mid + ((j % cols) - (cols - 1) / 2) * (small ? 17 : 26), 16 + Math.floor(j / cols) * (h - 32) / (Math.ceil(N / cols) - 1)], word = (i) => 24 + (i + 0.5) * (h - 48) / Math.max(1, view.words.length), answer_ = (i) => 34 + i * (h - 68) / 4;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const wire = (x1, y1, x2, y2, v, max, grow) => { const s = Math.abs(v) / max; if (s < 0.22 || grow <= 0) return; const mx = (x1 + x2) / 2; c.strokeStyle = v > 0 ? `rgb(255 122 100 / ${s * 0.6})` : `rgb(160 178 214 / ${s * 0.32})`; c.lineWidth = 0.6 + s * 1.5; c.setLineDash([900 * grow, 2000]); c.beginPath(); c.moveTo(x1, y1); c.bezierCurveTo(mx, y1, mx, y2, x2, y2); c.stroke(); c.setLineDash([]);
      if (v > 0 && s > 0.6 && !reduced && !paused && grow >= 1) { const k = (now / 1400 + s * 7 + y2 * 0.01) % 1, a = 1 - k, q = [a ** 3, 3 * a * a * k, 3 * a * k * k, k ** 3]; c.fillStyle = 'rgb(255 122 100)'; c.beginPath(); c.arc(q[0] * x1 + (q[1] + q[2]) * mx + q[3] * x2, (q[0] + q[1]) * y1 + (q[2] + q[3]) * y2, 1.7, 0, 7); c.fill(); } };
    const pushMax = Math.max(1e-6, ...view.words.flatMap((v) => v.push.map(Math.abs))), pullMax = Math.max(1e-6, ...view.out.flatMap((o) => o.pull.map(Math.abs)));
    view.words.forEach((v, i) => v.push.forEach((s, j) => { const [x, y] = unit(j); wire(L, word(i), x, y, s, pushMax, grown * 2); }));
    view.out.forEach((o, i) => o.pull.forEach((s, j) => { const [x, y] = unit(j); wire(x, y, R, answer_(i), s * (i ? 0.7 : 1), pullMax, grown * 2 - 1); }));
    view.hidden.forEach((v, j) => { const [x, y] = unit(j), s = v / peak; c.fillStyle = `oklch(${0.42 + s * 0.34} ${s * 0.15} 28)`; c.beginPath(); c.arc(x, y, 3.2 + s * 3.4, 0, 7); c.fill(); });
    const most = Math.max(0.02, ...view.words.map((v) => v.matters)); c.textBaseline = 'middle'; c.textAlign = 'right';
    view.words.forEach((v, i) => { c.font = `${v.matters / most > 0.4 ? 700 : 500} ${small ? 14 : 17}px Archivo, sans-serif`; c.fillStyle = `oklch(${0.72 + 0.26 * v.matters / most} 0.015 262)`; c.fillText(v.word.length > 13 ? `${v.word.slice(0, 12)}…` : v.word, L - 8, word(i), L - 10); });
    c.textAlign = 'left'; view.out.forEach((o, i) => { const y = answer_(i), bw = small ? 92 : 190; c.font = `${i ? 500 : 700} ${small ? 13.5 : 17}px Archivo, sans-serif`; c.fillStyle = i ? '#c3cbdb' : '#fff'; c.fillText(label(o.topic), R + 10, y - 8, bw); c.fillStyle = 'rgb(255 255 255 / .16)'; c.fillRect(R + 10, y + 6, bw - 34, 5); c.fillStyle = i ? '#8a91a3' : 'rgb(255 122 100)'; c.fillRect(R + 10, y + 6, (bw - 34) * o.sure, 5); c.font = '600 12px Archivo, sans-serif'; c.fillStyle = '#c3cbdb'; c.fillText(`${Math.round(o.sure * 100)}%`, R + bw - 18, y + 9); });
  };
  const loop = (now) => { if (!seen) return; draw(now); if (!reduced && (!paused || now - t0 < 800)) requestAnimationFrame(loop); };
  const dpr = Math.min(devicePixelRatio, 2), size = () => { w = net.clientWidth; h = net.clientHeight; net.width = w * dpr; net.height = h * dpr; if (view) draw(performance.now()); };
  const think = () => { view = brain.look(probe.value); t0 = performance.now(); const key = view.words.toSorted((a, b) => b.matters - a.matters)[0], top = view.out[0]; net.setAttribute('aria-label', key ? `Best guess: ${label(top.topic)}, ${Math.round(top.sure * 100)}% sure. The word that mattered most was “${key.word}”.` : 'Waiting for a question'); if (seen && (reduced || paused)) requestAnimationFrame(loop); };
  size(); think(); addEventListener('resize', size); let wait; probe.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(think, 180); });
  new IntersectionObserver(([e]) => { const was = seen; seen = e.isIntersecting; if (seen && !was) { t0 = performance.now(); requestAnimationFrame(loop); } }).observe(net);
  motion.addEventListener('click', () => { if (seen) requestAnimationFrame(loop); });

  // the exam: one mark per unseen question, placed by how sure it was
  const { exam } = brain.meta, stack = {}, line = el('u', ''), dots = exam.toSorted((a, b) => a[0] - b[0]).map(([sure, ok]) => { const slot = Math.round(sure * 24), up = stack[slot] = (stack[slot] ?? -1) + 1, d = el('i', ok ? '' : 'no'); d.style.left = `${slot / 24 * 100}%`; d.style.bottom = `${5 + (up % 7) * 13}px`; if (up > 6) d.style.marginLeft = `${-5 - Math.floor(up / 7) * 13}px`; return { d, sure, ok }; });
  $('#exam').append(line, ...dots.map((x) => x.d));
  const judge = () => { const at = cut.value / 100, self = dots.filter((x) => x.sure >= at), wrong = self.filter((x) => !x.ok).length; line.style.left = `${at * 100}%`; dots.forEach((x) => x.d.classList.toggle('held', x.sure < at)); $('#cut-says').textContent = `Answers ${self.length} alone and gets ${wrong || 'none'} wrong. ${dots.length - self.length} go to a person.`; };
  cut.addEventListener('input', judge); judge();
}
new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); lab(); } }, { rootMargin: '100% 0px' }).observe(net);

// The robot: loads when it is close, draws only while on screen.
const mech = $('#mech'), shift = $('#shift'); let robot;
const near = new IntersectionObserver(async ([e]) => {
  if (!e.isIntersecting) return; near.disconnect();
  try {
    const { createRobot } = await import('./robot.js');
    robot = await createRobot(mech, { still: () => paused, onmode: (tank) => { shift.textContent = tank ? 'Back to robot' : 'Transform'; } });
    mech.parentElement.classList.add('on'); new IntersectionObserver(([v]) => robot.seen(v.isIntersecting)).observe(mech); shift.addEventListener('click', robot.shift); motion.addEventListener('click', robot.wake);
  } catch (err) { shift.hidden = true; console.warn('Robot unavailable, showing its picture', err); }
}, { rootMargin: '80% 0px' });
near.observe(mech);

setPaused(paused); measure(); place();
addEventListener('load', () => setTimeout(() => { loadAssistant().then((b) => { brain ??= b; }).catch(() => {}); }, 1500)); // ready before anyone asks
try {
  await document.fonts.load('850 100px Archivo').catch(() => {});
  const { createScene } = await import('./scene.js');
  scene = await createScene($('#mountain'), { reduced, drawName });
  scene.pause(paused); measure(); place(); scene.settle();
  root.classList.add('live'); if (scrollY < innerHeight) scene.scan(true);
} catch (e) { root.classList.add('flat'); console.warn('3D unavailable, showing the plain page', e); }
