// The page's assistant: a small network (trained by tools/train_ask.py) that picks which written answer fits a question.
export const split = (text, short) => text.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean).map((w) => (Object.hasOwn(short, w) ? short[w] : w));
export function features(text, dim, stop, short) {
  const words = split(text, short), v = new Float64Array(dim);
  const add = (s, w) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; v[h % dim] += w; };
  words.forEach((w, i) => {
    const plain = stop.has(w);
    add(`w ${w}`, 1.6 * (plain ? 0.22 : 1));
    if (i) add(`p ${words[i - 1]} ${w}`, plain && stop.has(words[i - 1]) ? 0.35 : 0.8);
    if (!plain) for (const n of [3, 4]) for (let j = 0; j + n <= w.length + 2; j++) add(`<${w}>`.slice(j, j + n), 0.45);
  });
  const len = Math.hypot(...v) || 1;
  return v.map((x) => x / len);
}

export function readModel(raw) {
  const n = new DataView(raw).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))), { dim, hidden, topics, s1, s2 } = meta, stop = new Set(meta.stop);
  let at = 4 + n; const take = (T, k) => { const a = new T(raw.slice(at, at + k * T.BYTES_PER_ELEMENT)); at += k * T.BYTES_PER_ELEMENT; return a; };
  const b1 = take(Float32Array, hidden), b2 = take(Float32Array, topics.length), w1 = take(Int8Array, dim * hidden), w2 = take(Int8Array, hidden * topics.length);
  // hidden activations and one probability per topic
  const run = (text) => {
    const x = features(text, dim, stop, meta.short), h = Float64Array.from(b1), z = Float64Array.from(b2);
    x.forEach((v, i) => { if (v) for (let j = 0; j < hidden; j++) h[j] += v * w1[i * hidden + j] * s1; });
    h.forEach((v, j) => { if (v > 0) for (let k = 0; k < z.length; k++) z[k] += v * w2[j * z.length + k] * s2; });
    const top = Math.max(...z), e = z.map((v) => Math.exp(v - top)), sum = e.reduce((a, b) => a + b);
    return { hidden: h.map((v) => Math.max(0, v)), sure: e.map((v) => v / sum) };
  };
  // → [{ topic, sure }], best first
  const rank = (text) => { const { sure } = run(text); return topics.map((topic, k) => ({ topic, sure: sure[k] })).sort((a, b) => b.sure - a.sure); };
  // The same pass, opened up: what each word pushes, which units fire, and how much confidence is lost without each word.
  const look = (text) => {
    const words = split(text, meta.short).slice(0, 9), whole = words.join(' '), { hidden, sure } = run(whole), order = [...sure.keys()].sort((a, b) => sure[b] - sure[a]).slice(0, 5), top = order[0];
    return {
      hidden: [...hidden], words: words.map((word, i) => {
        const x = features(word, dim, stop, meta.short), push = new Array(hidden.length).fill(0); x.forEach((v, f) => { if (v) for (let j = 0; j < push.length; j++) push[j] += v * w1[f * push.length + j] * s1; });
        return { word, push, matters: Math.max(0, sure[top] - run(words.filter((_, k) => k !== i).join(' ')).sure[top]) };
      }),
      out: order.map((k) => ({ topic: topics[k], sure: sure[k], pull: [...hidden].map((v, j) => v * w2[j * topics.length + k] * s2) })),
    };
  };
  return { rank, look, meta };
}

export async function loadAssistant() {
  const get = async (src, tries = 3) => { try { const r = await fetch(src); if (!r.ok) throw new Error(`${r.status} ${src}`); return r; } catch (e) { if (tries < 2) throw e; await new Promise((ok) => setTimeout(ok, 500)); return get(src, tries - 1); } };
  const [raw, says] = await Promise.all([get('assets/ask/model.dat').then((r) => r.arrayBuffer()), get('assets/ask/topics.json').then((r) => r.json())]);
  return { ...readModel(raw), says };
}
