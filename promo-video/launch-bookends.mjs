import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadImage } from "@napi-rs/canvas";
import { at, cursorPath, progress, spring } from "../video/sophia-plato-demo/motion.mjs";

const ivory = "#f7f4e8";
const mint = "#b6dab9";
const stage = { x: 56, y: 30, w: 1808, h: 1020 };
const unit = stage.w / 1320;
const tau = 2 * Math.PI;

export async function loadLaunchHome(images, work) {
  const directory = join(work, "launch-home");
  const metadata = JSON.parse(await readFile(join(directory, "layers.json"), "utf8"));
  const names = ["home-ground", ...Object.keys(metadata.parts)];
  await Promise.all(names.map(async name => {
    images["lh-" + name] = await loadImage(join(directory, name + ".png"));
  }));
  images["launch-bust"] = await loadImage(fileURLToPath(new URL("../public/images/lessons/plato/09-plato-bust.webp", import.meta.url)));
  images["launch-profile"] = await loadImage(fileURLToPath(new URL("./assets/demo-profile.png", import.meta.url)));
  return metadata;
}

function camera(t) {
  const register = at(t, 3.55, 5.46);
  const press = at(t, 7.60, 9.81);
  const scale = unit * (1.037 - .037 * register + .51 * press);
  const pivot = { x: 187, y: 592 };
  return { scale, x: stage.x + pivot.x * (unit - scale) + 147 * press,
    y: stage.y + pivot.y * (unit - scale) - 103 * press };
}

export function homeButton(t, meta) {
  const c = camera(t);
  const r = meta.parts.cta.bounds;
  return { x: c.x + r.x * c.scale, y: c.y + r.y * c.scale, w: r.width * c.scale, h: r.height * c.scale };
}

export function createLaunchBookends(m, meta) {
  const { ctx, images, W, H, crop, cover, layer, light, glow, cursor } = m;

  function circle(x, y, radius, color) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, tau);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function arc(x, y, r, a, b, color, width) {
    ctx.beginPath();
    ctx.arc(x, y, r, a, b);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function forest() {
    const ground = ctx.createLinearGradient(0, H, W, 0);
    ground.addColorStop(0, "#102722");
    ground.addColorStop(.57, "#1a372c");
    ground.addColorStop(1, "#345740");
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, W, H);
  }

  function type(size, serif = false, weight = 600) {
    ctx.font = serif ? 'italic ' + size + 'px Georgia' : weight + ' ' + size + 'px "Manrope Cyrillic", "Manrope Latin"';
    ctx.letterSpacing = (serif ? -.033 : -.050) * size + "px";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  // The wordmark uses the site's Manrope weight, tracking and separately coloured full stop.
  function wordmark(t, start, x, y, size, centered = false) {
    type(size, false, 800);
    ctx.letterSpacing = -size * 2 / 33 + "px";
    const letters = "софия";
    const length = ctx.measureText(letters + ".").width;
    const left = centered ? x - length / 2 : x;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left - 5, y - size * 1.05, length + size * .68, size * 1.33);
    ctx.clip();
    const settled = t >= start + .59;
    if (settled) {
      ctx.fillStyle = ivory;
      ctx.fillText(letters, left, y);
    } else {
      for (let i = 0; i < letters.length; i++) {
        const p = progress(t, start + i * .043, start + i * .043 + .40);
        const offset = ctx.measureText(letters.slice(0, i)).width;
        layer(at(p, 0, .26), () => {
          ctx.fillStyle = ivory;
          ctx.fillText(letters[i], left + offset, y + (1 - spring(p)) * size * .53);
        });
      }
    }
    const dot = progress(t, start + .22, start + .85);
    layer(at(dot, 0, .27), () => {
      ctx.fillStyle = mint;
      ctx.fillText(".", left + ctx.measureText(letters).width + (1 - spring(dot)) * size * .69,
        y - Math.sin(Math.PI * dot) * (1 - dot) * size * .44);
    });
    ctx.restore();
  }

  function risingText(copy, x, y, size, t, start, color, serif = false) {
    const p = progress(t, start, start + .59);
    if (!p) return;
    type(size, serif, 610);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 5, y - size * 1.04, 1000, size * 1.25);
    ctx.clip();
    ctx.fillStyle = color;
    ctx.fillText(copy, x + (1 - at(p, 0, 1)) * 18, y + (1 - spring(p)) * size * 1.35);
    ctx.restore();
  }

  function opening(t) {
    forest();
    const open = at(t, -.65, 1.45);
    const last = at(t, 2.35, 4.31);
    const x = 1418 + 43 * (1 - open) - 19 * last;
    const y = 535 - 9 * last;
    const radius = 383 + 35 * open + 14 * last;
    const square = { x: x - radius, y: y - radius, w: 2 * radius, h: 2 * radius };
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, tau);
    ctx.clip();
    crop("launch-bust", cover("launch-bust", square, { x: .345 + .012 * open, y: .48, z: 1.025 + .05 * last }), square);
    ctx.restore();
    arc(x, y, radius + 14, 0, tau, "#dce2bf70", 1.8);
    const angle = -1.30 + .45 * open + 1.08 * at(t, .43, 3.96);
    arc(x, y, radius + 39, -.73 + t * .05, 3.72 + t * .05, "#d8ddbd56", 1.3);
    arc(x, y, radius + 39, angle - .54, angle, "#d4e5be", 2.7);
    circle(x + (radius + 39) * Math.cos(angle), y + (radius + 39) * Math.sin(angle), 7.6, mint);
    wordmark(t, -.27, 126, 192, 92);
    risingText("Философия", 119, 462, 119, t, -.19, ivory);
    risingText("начинается", 119, 601, 119, t, .62, ivory);
    risingText("с вопроса", 126, 754, 138, t, 1.00, mint, true);
  }

  function home(t) {
    light(t);
    const c = camera(t);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(stage.x, stage.y, stage.w, stage.h, 21);
    ctx.clip();
    ctx.translate(c.x, c.y);
    ctx.scale(c.scale, c.scale);
    const ground = images["lh-home-ground"];
    ctx.fillStyle = "#f6faf5";
    ctx.fillRect(-1320, -780, 4000, 2400);
    ctx.drawImage(ground, 0, 0, ground.width / meta.scale, ground.height / meta.scale);
    function bitmap(name, dx = 0, dy = 0) {
      const img = images["lh-" + name];
      const r = meta.parts[name];
      ctx.drawImage(img, r.x + dx, r.y + dy, img.width / meta.scale, img.height / meta.scale);
    }
    function part(name, start, shift = 16, delay = .48) {
      const p = progress(t, start, start + delay);
      if (!p) return;
      const r = meta.parts[name];
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
      ctx.clip();
      layer(at(p, 0, .46), () => bitmap(name, 0, (1 - spring(p)) * shift));
      ctx.restore();
    }
    part("brand", 3.74, 8);
    part("nav", 3.89, 10);
    part("kicker", 3.88, 15);
    const headline = meta.parts.headline;
    for (let i = 0; i < 3; i++) {
      const pos = 4.03 + i * .105;
      const p = progress(t, pos, pos + .47);
      if (!p) continue;
      const h = (headline.bounds.height / 3);
      const rowTop = headline.y + i * h + (i ? 4 : 0);
      const rowBottom = i === 2 ? headline.y + headline.h : headline.y + 4 + (i + 1) * h;
      ctx.save();
      ctx.beginPath();
      ctx.rect(headline.x, rowTop, headline.w, rowBottom - rowTop + .15);
      ctx.clip();
      // Clip the source row as well as its destination so adjacent lines never bleed during the rise.
      const dy = (1 - spring(p)) * 48;
      ctx.translate(0, dy);
      ctx.beginPath();
      ctx.rect(headline.x, rowTop, headline.w, rowBottom - rowTop + .15);
      ctx.clip();
      bitmap("headline");
      ctx.restore();
    }
    part("description", 4.57, 23);
    part("cta", 4.76, 18);
    part("secondary", 4.86, 16);
    part("note", 5.02, 8);
    const shell = progress(t, 4.21, 4.96);
    layer(at(shell, 0, .43), () => {
      const s = .962 + .038 * spring(shell);
      ctx.translate(970, 432);
      ctx.scale(s, s);
      ctx.translate(-970, -432);
      bitmap("quiz-shell");
    });
    part("quiz-top", 4.62, 11);
    part("quiz-meta", 4.78, 10);
    part("quiz-question", 4.88, 18);
    part("quiz-choice-0", 5.14, 14);
    part(t < 6.22 ? "quiz-choice-1" : "quiz-picked", 5.28, 14);
    part("quiz-choice-2", 5.43, 14);
    part(t < 6.22 ? "quiz-submit" : "quiz-submit-active", 5.58, 12);
    if (t >= 5.75) {
      const target = { x: 900, y: 520 };
      const start = cursorPath({ x: 1047, y: 592 }, target, at(t, 5.75, 6.22), 13);
      const point = cursorPath(start, { x: 206, y: 615 }, at(t, 7.43, 9.34), 76);
      cursor(point.x, point.y, at(t, 5.75, 5.94), (t - (t < 8 ? 6.22 : 9.54)) / .35);
    }
    ctx.restore();
    if (t > 6.43 && t < 8.79) profileInsert(t);
    ctx.beginPath();
    ctx.roundRect(stage.x, stage.y, stage.w, stage.h, 21);
    ctx.strokeStyle = "#819d8845";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function profileInsert(t) {
    const img = images["launch-profile"];
    const enter = at(t, 6.43, 6.88);
    const leave = at(t, 8.32, 8.79);
    const scale = stage.w / 792;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(stage.x, stage.y, stage.w, stage.h, 21);
    ctx.clip();
    ctx.translate(stage.x, stage.y);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(792 * leave, 0, 792 * (enter - leave), 468);
    ctx.clip();
    ctx.fillStyle = "#f8faf7";
    ctx.fillRect(0, 0, 792, 468);
    const slice = (x, y, w, h, start) => {
      const p = at(t, start, start + .32);
      if (!p) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h * p);
      ctx.clip();
      ctx.drawImage(img, x * img.width / 792, y * img.width / 792, w * img.width / 792, h * img.width / 792,
        x, y + 7 * (1 - p), w, h);
      ctx.restore();
    };
    slice(0, 0, 792, 65, 6.24);
    slice(49, 65, 692, 142, 6.39);
    slice(62, 208, 336, 66, 6.74);
    slice(398, 208, 330, 66, 6.80);
    slice(62, 274, 336, 66, 6.87);
    slice(398, 274, 330, 66, 6.93);
    slice(63, 341, 660, 127, 7.08);
    ctx.restore();
  }

  function ending(t) {
    forest();
    const slide = at(t, 56.66, 58.21);
    const cx = 970 + (1 - slide) * 86;
    const radius = 743 + 45 * slide + 4 * Math.sin((t - 57.9) * .93);
    glow(960, 503, 819, "#62876c2b");
    arc(cx, 527, radius, -2.85, -.32, "#cee1bf3d", 1.5);
    arc(cx, 527, radius, .30, 2.83, "#cee1bf3d", 1.5);
    const dotA = -2.75 + .56 * at(t, 56.82, 59.96);
    circle(cx + radius * Math.cos(dotA), 527 + radius * Math.sin(dotA), 5.2, "#b5d6a9");
    wordmark(t, 56.97, W / 2, 508, 204, true);
    const tagline = progress(t, 57.35, 57.95);
    layer(at(tagline, 0, .58), () => {
      type(66, true);
      ctx.textAlign = "center";
      ctx.fillStyle = mint;
      ctx.fillText("Искусство мыслить", W / 2, 637 + (1 - spring(tagline)) * 22);
    });
    const info = at(t, 57.85, 58.28);
    layer(info, () => {
      ctx.font = '550 38px "Manrope Latin"';
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.letterSpacing = "-.8px";
      ctx.fillStyle = ivory;
      ctx.fillText("sophialearn.ru", W / 2, 840 + (1 - info) * 9);
      ctx.font = '550 29px "Manrope Latin"';
      ctx.letterSpacing = "0px";
      ctx.strokeStyle = "#b7d0b58c";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(1657, 913, 91, 53, 26.5);
      ctx.stroke();
      ctx.fillText("18+", 1702, 950);
    });
  }
  return { opening, home, ending };
}
