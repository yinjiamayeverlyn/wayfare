// Read bright seven-segment counters on dark displays. Require a full run
// of 4-7 digits; a clock colon or a short fuel-range display cannot qualify.
const patterns = [
  "1110111",
  "0010010",
  "1011101",
  "1011011",
  "0111010",
  "1101011",
  "1101111",
  "1010010",
  "1111111",
  "1111011",
];
export function counter(ctx: CanvasRenderingContext2D) {
  const { width: w, height: h } = ctx.canvas;
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const on = (x: number, y: number) =>
    pixels[4 * (Math.round(y) * w + Math.round(x)) + 1] > 155;
  const candidates = new Map<string, number>();
  for (let y = 2; y < h - 10; y++) {
    for (let x = 2; x < w - 10; x++) {
      if (!on(x, y) || on(x - 1, y)) continue;
      let n = 1;
      while (n < 100 && on(x + n, y)) n++;
      if (n < 9 || n >= 100 || on(x + n / 2, y - 2)) continue;
      // Start at a top bar. The first digit may be a narrow 1.
      for (const ratio of [2.1, 2.25, 2.4, 2.55, 2.7]) {
        const height = n * ratio,
          cy = y + height * 0.04,
          cx = x + n / 2;
        if (
          cy + height > h ||
          on(cx, cy + height * 0.25) ||
          on(cx, cy + height * 0.75)
        )
          continue;
        for (const spacing of [0.76, 0.78, 0.8, 0.82, 0.84]) {
          const pitch = spacing * height;
          if (cx + pitch * 2 > w) continue;
          for (const slant of [0.07, 0]) {
            const digit = (center: number) => {
              if (center < height * 0.3 || center > w - height * 0.3) return -1;
              const sample = (a: number, b: number) =>
                on(center + (a - slant * b) * height, cy + b * height);
              if (
                sample(0, 0.24) ||
                sample(0, 0.72) ||
                sample(0.38, 0.25) ||
                sample(0.38, 0.7)
              )
                return -1;
              let bits = "";
              for (const [a, b] of [
                [0, 0],
                [-0.25, 0.24],
                [0.25, 0.24],
                [0, 0.46],
                [-0.25, 0.71],
                [0.25, 0.71],
                [0, 0.92],
              ]) {
                let hits = 0;
                for (const offset of [-0.11, -0.055, 0, 0.055, 0.11]) {
                  const dx = a === 0 ? offset : 0,
                    dy = a === 0 ? 0 : offset;
                  if (
                    [-0.027, 0, 0.027].some((v) =>
                      sample(a + dx + (a ? v : 0), b + dy + (a ? 0 : v)),
                    )
                  )
                    hits++;
                }
                if (hits > 0 && hits < 4) return -1;
                bits += hits ? "1" : "0";
              }
              return patterns.indexOf(bits);
            };
            if (digit(cx) < 0) continue;
            let left = cx;
            for (let i = 0; i < 7 && digit(left - pitch) >= 0; i++)
              left -= pitch;
            let value = "";
            for (let i = 0; i < 8; i++) {
              const d = digit(left + i * pitch);
              if (d < 0) break;
              value += d;
            }
            if (
              value.length >= 4 &&
              value.length <= 7 &&
              new Set(value).size >= 2
            )
              candidates.set(value, (candidates.get(value) || 0) + 1);
          }
        }
      }
    }
  }
  const best = [...candidates]
    .filter(
      ([s]) => ![...candidates.keys()].some((t) => t !== s && t.includes(s)),
    )
    .sort((a, b) => b[1] - a[1]);
  return best.length &&
    best[0][1] >= 2 &&
    (!best[1] || best[0][1] > 2 * best[1][1])
    ? best[0][0]
    : "";
}
