import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { at, clamp, createMotionDrawing, cursorPath, mix, palette, spring } from "../video/sophia-plato-demo/motion.mjs";
import { createLearningMotion } from "./learning-motion.mjs";

export const WIDTH = 1920;
export const HEIGHT = 1080;
export const FPS = 60;
export const DURATION = 50;
export const SAMPLE = { start: 14.5, end: 26.5 };
export const REVIEW_MOMENTS = [
  .40, 1.56, 2.98, 3.64, 4.92, 5.56, 6.70, 7.27, 8.25, 9.35,
  10.33, 12.15, 14.54, 16.65, 18.52, 19.80, 20.56, 21.35, 22.75,
  24.89, 25.92, 27.25, 28.59, 30.16, 31.23, 33.45, 34.31,
  35.38, 36.48, 37.45, 38.41, 39.63, 40.54, 41.33, 42.42,
  43.44, 44.36, 46.34, 47.39, 48.49, 49.85,
];

const W = WIDTH;
const H = HEIGHT;
const work = fileURLToPath(new URL("./work/", import.meta.url));
const box = (x, y, w, h) => ({ x, y, w, h });
const lerpBox = (a, b, p) => box(mix(a.x, b.x, p), mix(a.y, b.y, p), mix(a.w, b.w, p), mix(a.h, b.h, p));
const screen = box(56, 30, 1808, 1020);
const full = box(0, 0, W, H);

function aspectCrop(region, dest) {
  const w = Math.min(region.w, region.h * dest.w / dest.h);
  const h = w * dest.h / dest.w;
  return box(region.x + (region.w - w) / 2, region.y + (region.h - h) / 2, w, h);
}

export function makeDrawing(ctx, images, beats, rects) {
  ctx.imageSmoothingQuality = "high";
  const { layer, solid, glow, cursor: drawCursor } = createMotionDrawing(ctx, W, H);

  function fill(color, rect = full) {
    solid(color, rect.x, rect.y, rect.w, rect.h);
  }

  function light(t) {
    fill(palette.white);
    glow(1240 + 74 * Math.sin(t / 6), 495 - 23 * Math.sin(t / 4), 830, "#ddf2d5b5");
    glow(550 - 68 * Math.sin(t / 7), 580 + 25 * Math.sin(t / 5), 705, "#d9ddf86c");
  }

  function complete(name) {
    const img = images[name];
    if (!img) throw new Error("Missing compositing asset " + name + ".");
    return box(0, 0, img.width, img.height);
  }

  function cover(name, dest, { x = .5, y = .5, z = 1 } = {}) {
    const img = images[name];
    const width = Math.min(img.width, img.height * dest.w / dest.h) / z;
    const height = width * dest.h / dest.w;
    return box(clamp(img.width * x - width / 2, 0, img.width - width),
      clamp(img.height * y - height / 2, 0, img.height - height), width, height);
  }

  function crop(name, from, dest, alpha = 1) {
    if (alpha <= 0 || dest.w <= 0 || dest.h <= 0) return;
    const source = aspectCrop(from ?? complete(name), dest);
    layer(alpha, () => ctx.drawImage(images[name], source.x, source.y, source.w, source.h, dest.x, dest.y, dest.w, dest.h));
  }

  function frame(name, dest, { source, alpha = 1, radius = 18, shadow = true } = {}) {
    if (alpha <= 0 || dest.w <= 0 || dest.h <= 0) return;
    layer(alpha, () => {
      ctx.beginPath();
      ctx.roundRect(dest.x, dest.y, dest.w, dest.h, Math.min(radius, dest.w / 2, dest.h / 2));
      ctx.fillStyle = palette.reading;
      if (shadow) {
        ctx.shadowColor = "#20332a26";
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 4;
      }
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.clip();
      if (name) crop(name, source, dest);
      ctx.strokeStyle = "#ffffffb0";
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  function caption(text, x, y, { size = 42, weight = 580, color = palette.ink, align = "center", spacing = 0,
    family = "Manrope Cyrillic" } = {}) {
    ctx.font = weight + " " + size + 'px "' + family + '"';
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = align;
    ctx.letterSpacing = spacing + "px";
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function cursor(x, y, alpha, ripple = -1) {
    drawCursor({ x, y }, alpha, ripple);
  }

  return { ctx, W, H, images, beats, rects, screen, palette, box, mix, at, spring, lerpBox, layer, light, fill,
    glow, frame, crop, caption, cursor, cover, complete };
}

function createScenes(m) {
  const { ctx, images, rects, beats, light, fill, glow, layer, frame, crop, caption, cursor, cover, complete } = m;
  const education = createLearningMotion(m);

  function wordmark(y, size, ink, dot) {
    ctx.font = '800 ' + size + 'px "Manrope Cyrillic"';
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.letterSpacing = (-size * 2 / 33) + "px";
    const start = (W - ctx.measureText("софия.").width) / 2;
    const markWidth = ctx.measureText("софия").width;
    ctx.fillStyle = ink;
    ctx.fillText("софия", start, y);
    ctx.fillStyle = dot;
    ctx.fillText(".", start + markWidth, y);
  }

  function opening(t) {
    light(t);
    const brand = at(t, 0, .50);
    const text = at(t, .23, .85);
    layer(brand, () => wordmark(520 + 14 * (1 - spring(brand)), 170, palette.ink, palette.logoDot));
    layer(text, () => caption("Философия начинается с вопроса", W / 2, 641 + 12 * (1 - text),
      { size: 48, weight: 560, color: palette.green, spacing: -1.6 }));
  }

  function inScreen(draw) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(screen.x, screen.y, screen.w, screen.h, 17);
    ctx.clip();
    draw();
    ctx.restore();
  }

  // Reveal the next page at its final scale. Only one set of glyphs occupies any pixel.
  function reveal(amount, draw, fromRight = false) {
    if (amount <= 0) return;
    if (amount >= 1) { draw(); return; }
    ctx.save();
    ctx.beginPath();
    const width = Math.round(screen.w * amount);
    ctx.rect(fromRight ? screen.x + screen.w - width : screen.x, screen.y, width, screen.h);
    ctx.clip();
    draw();
    ctx.restore();
  }

  function onScreen(sourcePoint, view) {
    const scale = screen.w / view.w;
    return { x: screen.x + (sourcePoint.x - view.x) * scale, y: screen.y + (sourcePoint.y - view.y) * scale };
  }

  function gesture(t, to, start, hit, end) {
    if (t <= start || t >= end) return;
    const from = { x: to.x + 84, y: to.y + 46 };
    const point = cursorPath(from, to, at(t, start, hit), 12);
    cursor(point.x, point.y, at(t, start, start + .09) * (1 - at(t, hit + .08, end)), (t - hit) / .28);
  }

  function beatPosition(name, shot, view) {
    const [x, y] = beats[name];
    const scale = images[shot].width / 1320;
    return onScreen({ x: x * scale, y: y * scale }, view);
  }

  function home(t) {
    light(t);
    frame(null, screen);
    inScreen(() => {
      const focus = at(t, 3.58, 4.79);
      const result = at(t, 5.97, 6.14);
      const view = cover("home", screen, { x: .50 + .012 * focus, y: .45 + .038 * result, z: 1 + .035 * focus * (1 - result) });
      const choice = at(t, 4.96, 5.07);
      const profile = at(t, 7.68, 7.93);
      if (profile < 1) {
        if (result < 1) {
          crop(choice >= 1 ? "quiz-selected" : "home", view, screen);
          if (choice > 0 && choice < 1) reveal(choice, () => crop("quiz-selected", view, screen), true);
        }
        reveal(result, () => crop("quiz-result", view, screen), true);
        gesture(t, beatPosition("quiz-choice", "home", view), 4.42, 4.98, 5.27);
        gesture(t, beatPosition("quiz-confirm", "home", view), 5.43, 5.98, 6.29);
      }
      const profileView = cover("profile", screen, { x: .5, y: .44, z: 1 + .012 * at(t, 8.05, 9.62) });
      reveal(profile, () => crop("profile", profileView, screen), true);
    });
  }

  function library(t) {
    light(t);
    frame(null, screen);
    inScreen(() => {
      const search = at(t, 35.86, 36.09);
      const descend = at(t, 36.23, 37.42);
      const open = at(t, 37.98, 38.34);
      if (open < 1) {
        const view = cover("library", screen, { x: .5, y: .12, z: 1 });
        if (search < 1) crop("library", view, screen);
        const page = images["library-results-page"];
        const detailHeight = view.h * .78;
        const detail = box(0, Math.max(0, page.height - detailHeight - 8), view.w * .78, detailHeight);
        const resultView = lerpBox(view, detail, descend);
        reveal(search, () => {
          crop("library-results-page", resultView, screen);
          if (descend > 0) {
            const headerHeight = rects["home-header"].h;
            const zoom = screen.w / view.w;
            crop("library-match", box(0, 0, view.w, headerHeight),
              box(screen.x, screen.y, screen.w, headerHeight * zoom));
          }
        });
        const tagline = at(t, 34.98, 35.31) * (1 - at(t, 37.65, 37.95));
        layer(tagline, () => caption("Первоисточники всегда под рукой", screen.x + screen.w - 90,
          mix(358, 400, descend), { size: 36, color: palette.green, align: "right", spacing: -.8 }));
        const button = rects["library-results-button"];
        gesture(t, onScreen({ x: button.x + button.w * .71, y: button.y + button.h * .53 }, resultView),
          37.49, 38.00, 38.24);
      }
      if (open <= 0) return;
      const zoom = at(t, 38.62, 39.61) * (1 - at(t, 40.99, 41.71));
      const view = cover("reader", screen, { x: .5, y: .42, z: 1 + .115 * zoom });
      const selected = at(t, 39.39, 39.59);
      const saved = at(t, 40.40, 40.51);
      const drawer = at(t, 41.55, 41.83);
      reveal(open, () => {
        if (drawer < 1) {
          crop(saved >= 1 ? "reader-quote" : selected >= 1 ? "reader-selection" : "reader", view, screen);
          if (selected > 0 && selected < 1) reveal(selected, () => crop("reader-selection", view, screen));
          if (saved > 0 && saved < 1) reveal(saved, () => crop("reader-quote", view, screen));
          const line = rects["reader-quote-line-1"];
          const pos = onScreen(line, view);
          const drawing = at(t, 38.98, 39.42) * (1 - selected);
          if (drawing > 0) {
            ctx.fillStyle = "#b6e0c878";
            ctx.fillRect(pos.x, pos.y, line.w * screen.w / view.w * drawing, line.h * screen.w / view.w);
          }
          gesture(t, beatPosition("save-quote", "reader", view), 39.87, 40.43, 40.73);
          gesture(t, beatPosition("bookmarks", "reader", view), 41.05, 41.57, 41.83);
        }
        reveal(drawer, () => crop("bookmark", cover("bookmark", screen, { y: .22 }), screen), true);
      }, true);
    });
  }

  function courses(t) {
    light(t);
    frame(null, screen);
    inScreen(() => {
      const grad = ctx.createLinearGradient(screen.x, screen.y, screen.x + screen.w, screen.y + screen.h);
      grad.addColorStop(0, "#f6f2e8");
      grad.addColorStop(1, "#edf4ee");
      fill(grad, screen);
      const header = box(0, 0, images.courses.width, rects["home-header"].h);
      const navHeight = header.h * screen.w / header.w;
      crop("courses", header, box(screen.x, screen.y, screen.w, navHeight));

      const grid = complete("course-grid");
      const gridHeight = 811;
      const gridWidth = grid.w / grid.h * gridHeight;
      const gridBox = box(screen.x + screen.w - 70 - gridWidth, screen.y + navHeight + 39, gridWidth, gridHeight);
      const railX = gridBox.x - 38;
      fill("#d3ded4", box(railX, gridBox.y, 1, gridHeight));
      const opacity = at(t, 42.90, 43.37);
      layer(opacity, () => {
        caption("За пределами", screen.x + 70, 458, { family: "Georgia", size: 67, weight: 500,
          color: palette.ink, align: "left", spacing: -2.1 });
        caption("курса", screen.x + 70, 535, { family: "Georgia", size: 67, weight: 500,
          color: palette.ink, align: "left", spacing: -2.1 });
        fill("#89a18d", box(screen.x + 74, 583, 78, 3));
        caption("Совсем скоро", screen.x + 70, 656, { size: 43, weight: 650, color: palette.green,
          align: "left", spacing: -1.5 });
      });
      const shown = at(t, 42.95, 44.10);
      ctx.save();
      ctx.beginPath();
      ctx.rect(gridBox.x, gridBox.y, gridBox.w, Math.round(shown * gridBox.h));
      ctx.clip();
      crop("course-grid", grid, gridBox);
      ctx.restore();
    });
  }

  function closing(t) {
    fill(palette.dark);
    glow(1240 + 15 * Math.sin(t / 2), 410, 920, "#3e635170");
    glow(400, 780, 790, "#293b3cbd");
    const brand = at(t, 46.88, 47.36);
    const lead = at(t, 47.07, 47.64);
    const finish = at(t, 47.30, 47.96);
    const link = at(t, 47.49, 48.07);
    layer(brand, () => wordmark(417 + 22 * (1 - spring(brand)), 126, palette.white, palette.mint));
    layer(lead, () => caption("Не просто изучай философию.", W / 2, 560 + 16 * (1 - lead),
      { size: 60, weight: 570, color: palette.white, spacing: -2.05 }));
    layer(finish, () => caption("Философствуй.", W / 2, 651 + 16 * (1 - finish),
      { size: 72, weight: 710, color: palette.mint, spacing: -2.5 }));
    layer(link, () => {
      caption("sophialearn.ru", W / 2, 774 + 10 * (1 - link),
        { size: 39, weight: 640, color: palette.white, family: "Manrope Latin", spacing: -.4 });
      caption("18+", 1769, 972, { size: 29, weight: 620, color: palette.white, family: "Manrope Latin" });
    });
  }

  const map = t => education.map(17 + (t - 10) * 19 / 11);
  const lesson = t => education.lesson(36 + (t - 21) * 22 / 14);
  return [opening, home, map, lesson, library, courses, closing];
}

export async function loadCapturedUI() {
  const { run, shots, beats, rects = {} } = JSON.parse(await readFile(join(work, "capture.json"), "utf8"));
  for (const [subset, alias] of [["cyrillic", "Manrope Cyrillic"], ["latin", "Manrope Latin"]]) {
    const font = fileURLToPath(new URL("../node_modules/@fontsource-variable/manrope/files/manrope-" + subset +
      "-wght-normal.woff2", import.meta.url));
    if (!GlobalFonts.registerFromPath(font, alias)) throw new Error("Font unavailable: " + font);
  }
  const images = Object.fromEntries(await Promise.all(Object.entries(shots).map(async ([name, file]) =>
    [name, await loadImage(join(work, run, file))])));
  return { images, beats, rects };
}

export async function makeTimeline() {
  const { images, beats, rects } = await loadCapturedUI();
  images.profile = await loadImage(fileURLToPath(new URL("./assets/demo-profile.png", import.meta.url)));
  const canvas = createCanvas(W, H);
  const other = createCanvas(W, H);
  const ctx = canvas.getContext("2d", { alpha: false });
  const incoming = other.getContext("2d", { alpha: false });
  const clips = createScenes(makeDrawing(ctx, images, beats, rects));
  const inset = createScenes(makeDrawing(incoming, images, beats, rects));
  const { layer } = createMotionDrawing(ctx, W, H);
  // Clip 3 handles the map→lesson handoff internally, carrying the map and catalog layers through the transition.
  const cuts = [[0, 0], [2.63, 2.98], [9.89, 10.13], [21, 21], [34.87, 35.14], [42.88, 43.14], [46.87, 47.18]];
  return {
    canvas,
    draw(frameIndex) {
      const t = frameIndex / FPS;
      let index = 0;
      while (index + 1 < cuts.length && t >= cuts[index + 1][0]) index++;
      const [start, end] = cuts[index];
      if (!index || end === start || t >= end) {
        clips[index](t);
        return;
      }
      clips[index - 1](t);
      inset[index](t);
      const transition = at(t, start, end);
      if (index === 1 || index === cuts.length - 1) {
        layer(transition, () => ctx.drawImage(other, 0, 0));
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, Math.round(W * transition), H);
        ctx.clip();
        ctx.drawImage(other, 0, 0);
        ctx.restore();
      }
    },
  };
}
