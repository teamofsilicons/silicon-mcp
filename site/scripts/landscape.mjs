// Render once for the static site. Run npm run artwork with Chrome installed
// to regenerate the mobile, tablet and desktop versions of the lake.
import { chromium } from "playwright-core";
import { writeFile } from "node:fs/promises";

function paint([w, h]) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const horizon = Math.floor(h * 0.824);
  const shore = Math.min(w * 0.28, h * 0.56);
  let seed = 2525;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const pick = (colors) => colors[Math.floor(random() * colors.length)];
  function rect(x, y, dx, dy, fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(dx), Math.ceil(dy));
  }
  function fade(y, bottom, stops) {
    const g = ctx.createLinearGradient(0, y, 0, bottom);
    stops.forEach(([offset, color]) => g.addColorStop(offset, color));
    return g;
  }
  rect(
    0,
    0,
    w,
    horizon,
    fade(0, horizon, [
      [0, "#fff"],
      [0.31, "#fff"],
      [0.5, "#f6fbff"],
      [0.7, "#e2f2ff"],
      [1, "#a8d5ff"],
    ]),
  );
  rect(
    0,
    horizon,
    w,
    h - horizon,
    fade(horizon, h, [
      [0, "#afd9ff"],
      [1, "#71baf9"],
    ]),
  );
  // Broken horizontal glints get wider toward the near edge of the lake.
  for (let i = 0; i < w * 0.031 * (h - horizon); i++) {
    const t = random();
    rect(
      random() * w,
      horizon + t * (h - horizon),
      (random() * 28 + 2) * (0.45 + t),
      random() > 0.9 ? 2 : 1,
      pick([
        "#ffffffb8",
        "#e4f7ffba",
        "#448ee233",
        "#3879d050",
        "#b8dcffcc",
        "#e7f7ff9c",
      ]),
    );
  }
  function cloud(x, y, size) {
    for (let i = 0; i < 5; i++) {
      const r = size * (0.24 + random() * 0.19) * (i === 2 ? 1.5 : 0.92);
      const cx = x + size * (i - 2) * 0.32;
      for (let dy = 0; dy < r; dy += 2) {
        const dx = Math.ceil(Math.sqrt(r * r - dy * dy));
        rect(cx - dx, y - dy, dx * 2, 2, "#f8fcff");
      }
    }
    for (let i = 0; i < 6; i++)
      rect(
        x + size * (random() * 1.8 - 1.1),
        y + 2 + Math.floor(random() * 4) * 2,
        size * (0.15 + random() * 0.5),
        1,
        "#ffffffba",
      );
  }
  const span = Math.min(w * 0.096, h * 0.19);
  for (const [x, y, scale] of [
    [0.04, 0.49, 0.97],
    [0.15, 0.544, 0.82],
    [0.276, 0.65, 0.93],
    [0.76, 0.595, 1.12],
    [0.86, 0.52, 0.95],
    [0.99, 0.454, 0.95],
  ])
    cloud(x * w, y * h, span * scale);
  function bird(x, y) {
    for (let i = 0; i < 5; i++) {
      rect(x + i, y - Math.floor(i / 2), 1, 1, "#456fb4");
      rect(x - i - 1, y + 1 - Math.floor(i / 2), 1, 1, "#456fb4");
    }
  }
  if (w > 720) {
    bird(w * 0.17, h * 0.4);
    bird(w * 0.185, h * 0.441);
    bird(w * 0.197, h * 0.383);
    bird(w * 0.815, h * 0.459);
    bird(w * 0.83, h * 0.43);
  }
  // Fractal ridgelines, with darker and sharper tree silhouettes up close.
  const profile = (points, t) => {
    const x = t * (points.length - 1);
    const i = Math.floor(x);
    return points[i] + ((points[i + 1] ?? points[i]) - points[i]) * (x - i);
  };
  function ridge(points, top, base, roughness, trees) {
    const gradient = fade(h * 0.54, horizon, [
      [0, top],
      [1, base],
    ]);
    const noise = [5, 13, 26, 61, 166, 440].map((n) =>
      Array.from({ length: n }, () => random() - 0.5),
    );
    for (let x = 0; x < w; x++) {
      const t = x / w;
      const shift = noise.reduce(
        (sum, layer, i) => sum + (profile(layer, t) * roughness) / (i + 1),
        0,
      );
      const y = Math.floor(
        horizon - (profile(points, t) + shift) * Math.min(440, h),
      );
      if (y >= horizon) continue;
      rect(x, y, 1, horizon - y, gradient);
      const depth = horizon - y;
      if (random() > 0.49)
        rect(x, y + 2, 1, depth * random(), pick(["#ffffff12", "#2464b912"]));
      if (trees) {
        const treeH = trees * (0.3 + random() * 0.7);
        rect(x, y - treeH, 1, treeH + 1, gradient);
        if (random() > 0.4) rect(x, y - treeH - 2, 1, 1, top);
      }
    }
  }
  ridge(
    [
      0.28, 0.21, 0.18, 0.255, 0.155, 0.14, 0.086, 0.05, 0.14, 0.166, 0.21,
      0.165, 0.277, 0.295,
    ],
    "#84b4f3",
    "#d7ebff",
    0.072,
    2,
  );
  ridge(
    [
      0.23, 0.17, 0.125, 0.185, 0.127, 0.07, 0.012, 0.062, 0.098, 0.147, 0.116,
      0.204, 0.17, 0.27,
    ],
    "#649ae0",
    "#badbfc",
    0.061,
    2,
  );
  ridge(
    [
      0.22, 0.148, 0.091, 0.075, 0.119, 0.056, 0.01, -0.02, 0.03, 0.063, 0.126,
      0.09, 0.142, 0.133, 0.218,
    ],
    "#477fce",
    "#92bff3",
    0.039,
    4,
  );
  ridge(
    [
      0.19, 0.12, 0.074, 0.061, 0.024, 0.012, -0.012, -0.06, -0.022, 0.016,
      0.041, 0.09, 0.095, 0.18,
    ],
    "#1957a7",
    "#6da5ed",
    0.018,
    7,
  );
  function pine(x, y, size, fill) {
    const H = Math.floor(size);
    rect(x, y - H, 1, H, fill);
    for (let row = 3; row < H; row++) {
      const scale = row / H;
      const branch =
        0.15 + (0.85 * (row % Math.max(2, Math.round(H / 7)))) / (H / 7);
      const r = Math.ceil(
        H * scale * (0.048 + 0.11 * branch) * (0.5 + random() * 0.7),
      );
      rect(x - r, y - H + row, r * 2 + 1, 1, fill);
      if (random() < 0.3) rect(x + r, y - H + row, 1, 1, "#8cbefc44");
    }
  }
  function bank(side, reach, level, colors, size) {
    const n = shore * reach;
    const px = (x) => (side ? w - 1 - x : x);
    for (let x = 0; x < n; x++) {
      const t = x / n,
        edge = horizon + (h - horizon) * level;
      const bottom = edge + 3 * Math.sin(t * 6) + random() * 2;
      const top = bottom - (1 - t) ** 1.6 * (32 + random() * 7) - 2;
      rect(px(x), top, 1, bottom - top, colors[0]);
      if (x % 2 === 0)
        pine(
          px(x),
          top + 3,
          (0.16 + 1 - t) * size * (0.23 + random() * 0.77),
          pick(colors),
        );
      if (x % 3 === 0) rect(px(x), bottom, 1, random() * 7, "#3271c880");
    }
    for (let i = 0; i < n * 0.65; i++) {
      const x = random() * n;
      rect(
        px(x),
        horizon + (h - horizon) * level + random() * 10,
        random() * 14,
        1,
        pick(["#bde1ff", "#ffffffb5", "#608dda67"]),
      );
    }
  }
  for (const side of [0, 1]) {
    bank(side, 1.02, 0.023, ["#447cca", "#5387d2", "#4276c1"], 23);
    bank(side, 0.78, 0.225, ["#2762b4", "#3972bf", "#2058aa"], 38);
    bank(side, 0.49, 0.47, ["#15498f", "#1c519f", "#2055a1"], 53);
    bank(side, 0.28, 0.79, ["#103976", "#123f82", "#144284"], 73);
    for (let i = 0; i < 14; i++) {
      const x = random() * shore * 0.25;
      pine(
        side ? w - x : x,
        h + 1,
        (0.16 + random() * 0.57) *
          Math.min(125, h * 0.34) *
          (1 - x / (shore * 0.33)),
        pick(["#0c316c", "#123a73", "#103877"]),
      );
    }
  }
  function sail(x, y, size) {
    rect(x, y - size, 1, size, "#4278bc");
    for (let i = 2; i < size - 1; i++) {
      const span = Math.ceil(i * 0.51);
      rect(x - span, y - size + i, span, 1, "#fff");
      rect(x + 2, y - size + i, Math.floor(i * 0.35), 1, "#eef8ff");
    }
    rect(x - size * 0.58, y, size * 1.1, 2, "#3c68a8");
    rect(x - size * 0.38, y + 2, size * 0.8, 1, "#29549a");
    for (let i = 0; i < 8; i++)
      rect(
        x + random() * size - size * 0.5,
        y + 3 + random() * 6,
        random() * size * 0.75,
        1,
        "#eaf8ff90",
      );
  }
  for (const side of [0, 1]) {
    const edge = side ? w - 1 : 0,
      dir = side ? -1 : 1;
    pine(edge + dir * shore * 0.058, h - 2, h * 0.34, "#103674");
    pine(edge + dir * shore * 0.108, h - 8, h * 0.24, "#143e83");
    pine(edge + dir * shore * 0.17, h + 6, h * 0.15, "#123879");
    pine(edge + dir * shore * 0.24, h + 8, h * 0.101, "#103674");
  }
  if (w > 740) {
    sail(w * 0.255, horizon + h * 0.02, 11);
    sail(w * 0.745, horizon + h * 0.061, 17);
  }
  return canvas.toDataURL("image/png").split(",")[1];
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  for (const [name, w, h] of [
    ["mobile", 368, 484],
    ["tablet", 668, 412],
    ["wide", 960, 440],
  ]) {
    const image = await page.evaluate(paint, [w, h]);
    await writeFile("public/landscape/" + name + ".png", image, "base64");
  }
} finally {
  await browser.close();
}
