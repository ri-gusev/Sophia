import { fileURLToPath } from "node:url";
import { createCanvas } from "@napi-rs/canvas";
import { WIDTH, HEIGHT, FPS, loadCapturedUI, makeDrawing } from "./timeline.mjs";
import { at, mix, progress } from "../video/sophia-plato-demo/motion.mjs";
import { createLaunchBookends, homeButton, loadLaunchHome } from "./launch-bookends.mjs";
import { createLaunchLearning, loadLaunchLearningLayers } from "./launch-learning.mjs";
import { createLaunchAtlas, loadAtlasAssets } from "./launch-atlas.mjs";
import { createLaunchLibrary } from "./launch-library.mjs";

export { WIDTH, HEIGHT, FPS };
export const DURATION = 60;
export const SAMPLE = { start: 17, end: 29 };
export const REVIEW_MOMENTS = [
  .06, .78, 1.62, 3.25, 3.99, 4.56, 5.45, 6.98, 7.60, 8.71, 9.61, 10.23,
  11.56, 13.35, 15.87, 17.95, 19.48, 20.86, 21.88, 22.79, 24.19, 25.65,
  26.89, 28.85, 31.07, 33.28, 34.16, 35.71, 37.36, 38.87, 40.08, 41.37,
  42.84, 44.32, 45.09, 46.79, 47.76, 49.62, 50.73, 52.19, 53.49, 54.62,
  56.24, 57.15, 57.82, 58.65, 59.91,
];

const cuts = [[0, 0], [3.68, 4.31], [9.65, 10.34], [21.62, 21.62], [33.69, 34.32],
  [43.68, 44.33], [52.73, 53.31], [56.68, 57.30]];
const work = fileURLToPath(new URL("./work", import.meta.url));

function sceneList(m, meta) {
  const { opening, home, ending } = createLaunchBookends(m, meta);
  const { map, lesson } = createLaunchLearning(m);
  const { library, courses } = createLaunchLibrary(m);
  return [opening, home, map, lesson, createLaunchAtlas(m), library, courses, ending];
}

function matte(ctx, i, t, p, meta) {
  ctx.beginPath();
  if (i === 1 || i === 4 || i === 7) {
    const [x, y] = i === 1 ? [1399, 526] : i === 4 ? [957, 559] : [1447, 540];
    const radius = Math.max(Math.hypot(x, y), Math.hypot(WIDTH - x, y),
      Math.hypot(x, HEIGHT - y), Math.hypot(WIDTH - x, HEIGHT - y)) + 3;
    ctx.arc(x, y, Math.max(.01, radius * p), 0, Math.PI * 2);
  } else if (i === 2 || i === 5) {
    const origin = i === 2 ? homeButton(t, meta) : { x: 1203, y: 190, w: 565, h: 576 };
    // A local opening in the pressed button/card becomes the next view. The shape
    // keeps round corners while the interior is rendered at its own native scale.
    const seed = at(p, 0, .23);
    const growth = at(p, .02, 1);
    const w = mix(origin.w * seed, WIDTH + 4, growth);
    const h = mix(origin.h * seed, HEIGHT + 4, growth);
    const x = mix(origin.x + origin.w / 2, WIDTH / 2, growth);
    const y = mix(origin.y + origin.h / 2, HEIGHT / 2, growth);
    ctx.roundRect(x - w / 2, y - h / 2, w, h,
      Math.max(0, Math.min(w / 2, h / 2, (i === 2 ? origin.h / 2 : 18) * (1 - growth))));
  } else {
    // Book columns turn over in sequence and share shelf edges with the course cards.
    for (let n = 0; n < 4; n++) {
      const s = at(p, n * .094, .718 + n * .094);
      if (s > 0) ctx.rect(n * WIDTH / 4 - .25, HEIGHT * (1 - s), WIDTH / 4 + .5, HEIGHT * s + 1);
    }
  }
  ctx.clip();
}

export async function makeTimeline() {
  const { images, beats, rects } = await loadCapturedUI();
  const meta = await loadLaunchHome(images, work);
  await loadLaunchLearningLayers(images);
  Object.assign(images, await loadAtlasAssets(work));
  const canvas = createCanvas(WIDTH, HEIGHT);
  const buffer = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d", { alpha: false });
  const incoming = buffer.getContext("2d", { alpha: false });
  const clips = sceneList(makeDrawing(ctx, images, beats, rects), meta);
  const next = sceneList(makeDrawing(incoming, images, beats, rects), meta);
  return {
    canvas,
    draw(frameIndex) {
      const t = frameIndex / FPS;
      const i = cuts.findLastIndex(([start]) => t >= start);
      const [start, end] = cuts[i];
      if (t >= end) {
        clips[i](t);
        return;
      }
      clips[i - 1](t);
      next[i](t);
      ctx.save();
      const p = i === 2 || i === 5 || i === 6 ? progress(t, start, end) : at(t, start, end);
      matte(ctx, i, t, p, meta);
      ctx.drawImage(buffer, 0, 0);
      ctx.restore();
    },
  };
}
