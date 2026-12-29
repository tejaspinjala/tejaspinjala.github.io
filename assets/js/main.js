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
const net = $('#net'), probe = $('#probe');
async function lab() {
  try { brain ??= await loadAssistant(); } catch { $('#look-inside').hidden = true; return; }
  const c = net.getContext('2d'), label = (t) => ({ thisai: 'This assistant', aiwork: 'Reliable AI', offtopic: 'Not about me', robocrash: 'RoboCrash', kklogics: 'KK Logics', tulaauth: 'Tula Auth', vr: 'VR study', mirrormorph: 'MirrorMorph', workorders: 'Work Orders', healthml: 'Health research', thissite: 'This website', threed: '3D', signapay: 'SignaPay', cider: 'CIDER', devops: 'Cloud', best: 'Best project', hello: 'Hello', who: 'Who I am' })[t] ?? t[0].toUpperCase() + t.slice(1);
  // Only what decided the answer is drawn: the neurons that pushed hardest for it, and the words that lit them.
  let view, w, h, seen = false, t0 = 0, spots = [], picked = null, paths = [];
  const HOT = '255 122 100', ease = (x) => 1 - (1 - clamp(x)) ** 3;
  const place_ = () => {
    const small = w < 620, L = small ? 78 : 170, R = small ? w - 108 : w - 270, cx = (L + R) / 2, cy = h / 2 + 8, rad = Math.min((R - L) * (small ? 0.36 : 0.3), h * 0.42), n = view.words.length;
    const neuron = view.hidden.map((_, j) => { const a = j * 2.39996, r = Math.sqrt((j + 0.6) / view.hidden.length) * rad; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 1.12]; }), column = (i, of) => cy + (i - (of - 1) / 2) * Math.min(58, (h - 90) / Math.max(1, of));
    return { small, L, R, neuron, words: view.words.map((_, i) => [L, column(i, n)]), out: view.out.map((_, i) => [R, column(i, view.out.length)]) };
  };
  const trace = () => {
    const o = picked?.kind === 'out' ? picked.i : 0, only = picked?.kind === 'word' ? picked.i : -1, pull = view.out[o].pull, best = [...pull.keys()].filter((j) => pull[j] > 0 && (only < 0 || view.words[only].push[j] > 0)).sort((a, b) => (only < 0 ? pull[b] - pull[a] : pull[b] * view.words[only].push[b] - pull[a] * view.words[only].push[a])).slice(0, 9), top = Math.max(...best.map((j) => pull[j]), 1e-6);
    paths = best.map((j) => { const by = view.words.map((v, i) => [i, v.push[j]]).filter(([i, v]) => v > 0 && (only < 0 || i === only)).sort((a, b) => b[1] - a[1]).slice(0, 2), most = by[0]?.[1] || 1; return { j, o, s: pull[j] / top, by: by.map(([i, v]) => [i, v / most]) }; });
  };
  const draw = (now) => {
    const P = spots = place_(), { small, L, R } = P, since = reduced ? 9 : (now - t0) / 1000, live = !reduced && !paused, size_ = small ? 14 : 18;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); c.lineCap = 'round'; c.textBaseline = 'middle';
    const curve = ([x1, y1], [x2, y2]) => { const m = (x1 + x2) / 2; return [x1, y1, m, y1, m, y2, x2, y2]; }, at = (q, k) => { const a = 1 - k, f = [a ** 3, 3 * a * a * k, 3 * a * k * k, k ** 3]; return [q[0] * f[0] + q[2] * f[1] + q[4] * f[2] + q[6] * f[3], q[1] * f[0] + q[3] * f[1] + q[5] * f[2] + q[7] * f[3]]; };
    const wire = (from, to, s, grown, phase) => {
      if (grown <= 0) return; const q = curve(from, to); c.strokeStyle = `rgb(${HOT} / ${0.18 + s * 0.6})`; c.lineWidth = 1 + s * 2.6; c.beginPath(); c.moveTo(q[0], q[1]);
      if (grown >= 1) c.bezierCurveTo(...q.slice(2)); else for (let k = 1; k <= 16; k++) c.lineTo(...at(q, grown * k / 16)); c.stroke();
      if (grown < 1 || !live) return; const k = (now / 1900 + phase) % 1, [x, y] = at(q, k); c.fillStyle = `rgb(255 236 228 / ${Math.sin(k * Math.PI)})`; c.beginPath(); c.arc(x, y, 1.6 + s * 1.4, 0, 7); c.fill();
    };
    const rise = ease((since - 0.45) / 0.45), into = new Map(paths.map((p) => [p.j, p.s])), peak = Math.max(...view.hidden, 1e-6);
    paths.forEach(({ j, o, s, by }, n) => { by.forEach(([i, v]) => wire([L + 6, P.words[i][1]], P.neuron[j], s * v, ease(since / 0.55), (n * 0.13 + i * 0.29) % 1)); wire(P.neuron[j], [R - 8, P.out[o][1]], s, ease((since - 0.7) / 0.55), (n * 0.13 + 0.5) % 1); });
    view.hidden.forEach((v, j) => {
      const [x, y] = P.neuron[j], s = into.get(j) ?? 0, r = s ? 5 + s * (small ? 4 : 7) * rise : 2.2 + v / peak * 1.6;
      if (s && rise) { const g = c.createRadialGradient(x, y, 0, x, y, r * 2.8); g.addColorStop(0, `rgb(${HOT} / ${0.45 * s * rise})`); g.addColorStop(1, `rgb(${HOT} / 0)`); c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 2.8, 0, 7); c.fill(); }
      c.fillStyle = s ? `oklch(${0.55 + 0.27 * s * rise} ${0.05 + 0.11 * s * rise} 30)` : `rgb(190 205 232 / ${0.2 + v / peak * 0.3})`; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    });
    const most = Math.max(0.02, ...view.words.map((v) => v.matters)), show = ease((since - 1.05) / 0.4);
    c.textAlign = 'right'; view.words.forEach((v, i) => { const k = picked?.kind === 'word' ? +(picked.i === i) : v.matters / most; c.font = `${k > 0.4 ? 680 : 480} ${size_}px Archivo, sans-serif`; c.fillStyle = `rgb(255 255 255 / ${0.5 + 0.5 * k})`; c.fillText(v.word.length > 13 ? `${v.word.slice(0, 12)}…` : v.word, L - 6, P.words[i][1], L - 8); });
    c.textAlign = 'left'; view.out.forEach((o, i) => { const y = P.out[i][1], on = i === (picked?.kind === 'out' ? picked.i : 0), room = w - R - 8; c.globalAlpha = i ? 0.35 + 0.65 * show : show; c.font = `${on ? 680 : 480} ${on ? size_ + (small ? 1 : 3) : size_ - 1}px Archivo, sans-serif`; c.fillStyle = on ? '#fff' : 'rgb(255 255 255 / .62)'; const pc = `${Math.round(o.sure * 100)}%`; c.fillText(label(o.topic), R + 6, y - (small ? 8 : 0), room - (small ? 0 : 56)); c.textAlign = small ? 'left' : 'right'; c.fillStyle = on ? `rgb(${HOT})` : 'rgb(255 255 255 / .5)'; c.fillText(pc, small ? R + 6 : w - 4, y + (small ? 10 : 0)); c.textAlign = 'left'; }); c.globalAlpha = 1;
    c.font = `500 ${small ? 12.5 : 15}px Archivo, sans-serif`; c.fillStyle = 'rgb(255 255 255 / .55)'; c.textAlign = 'right'; c.fillText(small ? 'Words' : 'Your words', L - 6, 10); c.textAlign = 'center'; c.fillText('64 neurons', (L + R) / 2, 10); c.textAlign = 'left'; c.fillText(small ? 'Guesses' : 'Its guesses', R + 6, 10);
  };
  // Point at a word or a guess to see its own path.
  const pick = (e) => { if (!view.words.length) return; const b = net.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, find = (list, kind) => { const i = list.findIndex((q) => Math.abs(q[1] - y) < 22); return i < 0 ? null : { kind, i }; }, was = JSON.stringify(picked); picked = x < spots.L + 20 ? find(spots.words, 'word') : x > spots.R - 20 ? find(spots.out, 'out') : null; if (JSON.stringify(picked) !== was) { trace(); draw(performance.now()); } };
  net.addEventListener('pointermove', pick); net.addEventListener('pointerdown', pick); net.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && picked) { picked = null; trace(); draw(performance.now()); } });
  const loop = (now) => { if (!seen) return; draw(now); if (!reduced && (!paused || now - t0 < 1600)) requestAnimationFrame(loop); };
  const dpr = Math.min(devicePixelRatio, 2), size = () => { w = net.clientWidth; h = net.clientHeight; net.width = w * dpr; net.height = h * dpr; if (view) draw(performance.now()); };
  const think = () => { view = brain.look(probe.value); picked = null; trace(); t0 = performance.now(); $('#net-says').textContent = !view.words.length ? 'Type a question to start.' : view.out[0].sure < 0.4 ? 'It isn’t sure about that one, so it would ask what you meant.' : brain.says[view.out[0].topic].say.match(/^.+?[.!?](?= |$)/)[0]; const key = view.words.toSorted((a, b) => b.matters - a.matters)[0], top = view.out[0]; net.setAttribute('aria-label', key ? `Best guess: ${label(top.topic)}, ${Math.round(top.sure * 100)}% sure. The word that mattered most was “${key.word}”.` : 'Waiting for a question'); if (seen && (reduced || paused)) requestAnimationFrame(loop); };
  size(); think(); addEventListener('resize', size); let wait; probe.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(think, 180); });
  $$('#try button').forEach((b) => b.addEventListener('click', () => { probe.value = b.textContent; think(); }));
  new IntersectionObserver(([e]) => { const was = seen; seen = e.isIntersecting; if (seen && !was) { t0 = performance.now(); requestAnimationFrame(loop); } }).observe(net);
  motion.addEventListener('click', () => { if (seen) requestAnimationFrame(loop); });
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
