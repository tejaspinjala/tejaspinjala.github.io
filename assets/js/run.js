// The ride as pure math: everything is a function of distance downhill, so scrolling back is exact.
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };

// Where the backflips happen, in metres downhill.
export const JUMPS = [{ at: 560, len: 70, high: 9 }, { at: 1690, len: 80, high: 11 }];

// A smooth curve through the run's [x, y, z] points, addressed in metres.
export function makeRun(points) {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][2] - points[i - 1][2]));
  const length = at.at(-1);
  const point = (d) => {
    d = clamp(d, 0, length);
    let i = Math.min(points.length - 2, Math.floor((d / length) * (points.length - 1)));
    while (i > 0 && at[i] > d) i--;
    while (i < points.length - 2 && at[i + 1] < d) i++;
    const t = (d - at[i]) / (at[i + 1] - at[i]), p = [i - 1, i, i + 1, i + 2].map((k) => points[clamp(k, 0, points.length - 1)]);
    return [0, 1, 2].map((c) => 0.5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * t + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * t * t + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * t ** 3));
  };
  // Carved turns either side of the line, starting from a standstill.
  const rider = (d) => {
    const a = point(d - 1), b = point(d + 1), n = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, off = carve(d), p = point(d);
    return [p[0] + ((b[2] - a[2]) / n) * off, p[2] - ((b[0] - a[0]) / n) * off];
  };
  return { length, point, rider };
}

export const carve = (d) => smooth((d - 12) / 60) * (6.5 * Math.sin(d * 0.05) + 2.5 * Math.sin(d * 0.117));

export function air(d) {
  for (const { at, len, high } of JUMPS) {
    const t = (d - at) / len;
    if (t > 0 && t < 1) return { y: 4 * high * t * (1 - t), spin: smooth((t - 0.08) / 0.8) * Math.PI * 2 };
  }
  return { y: 0, spin: 0 };
}
