import { fileURLToPath } from "node:url";
import { loadImage } from "@napi-rs/canvas";

export async function loadLaunchLearningLayers(images) {
  const layers = {
    "map-terrain": "./work/launch-map-planes/map-terrain.png",
    "map-world-nodes": "./work/launch-map-planes/map-world-nodes.png",
    "meno-painting": "../public/images/lessons/virtue/socrates-meno.webp",
  };
  for (const [name, path] of Object.entries(layers)) {
    images[name] = await loadImage(fileURLToPath(new URL(path, import.meta.url)));
  }
  const world = images["map-world"];
  for (const name of ["map-terrain", "map-world-nodes"]) {
    if (images[name].width !== world.width || images[name].height !== world.height) {
      throw new Error(name + " does not match the map capture.");
    }
  }
}

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const ink = "#243e36";
const cream = "#f8faf6";
const reading = "#f5f6ee";
const green = "#3e6351";

export function createLaunchLearning(m) {
  const { ctx, W, H, screen, images, rects, box, mix, at, spring, lerpBox, layer, light, fill,
    glow, frame, crop, caption, cursor, cover } = m;
  const center = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const imageBox = name => box(0, 0, images[name].width, images[name].height);

  function measured(name, key, fallback) {
    if (rects[key]) return rects[key];
    const r = imageBox(name);
    return box(fallback[0] * r.w / 1980, fallback[1] * r.h / 1170,
      fallback[2] * r.w / 1980, fallback[3] * r.h / 1170);
  }

  function fit(source, x, y, w) {
    return box(x, y, w, source.h * w / source.w);
  }

  function project(point, source, dest) {
    const scale = dest.w / source.w;
    return { x: dest.x + (point.x - source.x) * scale, y: dest.y + (point.y - source.y) * scale };
  }

  function projectBox(r, source, dest) {
    const p = project(r, source, dest);
    return fit(r, p.x, p.y, r.w * dest.w / source.w);
  }

  function clip(rect, radius, draw) {
    if (rect.w <= 0 || rect.h <= 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, Math.min(radius, rect.w / 2, rect.h / 2));
    ctx.clip();
    draw();
    ctx.restore();
  }

  function plate(rect, radius, color, depth = 0) {
    ctx.save();
    if (depth > 0) {
      ctx.shadowColor = "#09261d48";
      ctx.shadowBlur = depth;
      ctx.shadowOffsetY = depth * .27;
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, Math.min(radius, rect.w / 2, rect.h / 2));
    ctx.fill();
    ctx.restore();
  }

  function line(x1, y1, x2, y2, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function pointer(t, point, hit, x = 98, y = 66) {
    if (t < hit - .48 || t > hit + .42) return;
    const arrive = at(t, hit - .48, hit);
    const alpha = at(t, hit - .48, hit - .30) * (1 - at(t, hit + .11, hit + .42));
    cursor(point.x + x * (1 - arrive), point.y + y * (1 - arrive) - 21 * Math.sin(Math.PI * arrive),
      alpha, (t - hit) / .40);
  }

  // Interpolation is continuous through the camera keys, without independent
  // slow-in / slow-out pauses between consecutive stretches of the map.
  function track(t, times, values) {
    let i = 0;
    while (i < times.length - 2 && t > times[i + 1]) i++;
    const p = clamp((t - times[i]) / (times[i + 1] - times[i]), 0, 1);
    const a = values[Math.max(0, i - 1)];
    const b = values[i];
    const c = values[i + 1];
    const d = values[Math.min(i + 2, values.length - 1)];
    return .5 * (2 * b + (c - a) * p + (2 * a - 5 * b + 4 * c - d) * p ** 2
      + (-a + 3 * b - 3 * c + d) * p ** 3);
  }

  const world = imageBox("map-world");
  const scale = world.w / 5900;
  const era = world.w / 5;
  const mapViewport = measured("map-page", "map-viewport", [119, 381, 1743, 720]);
  const mapPage = cover("map-page", screen, { y: .57 });
  const mapStart = projectBox(mapViewport, mapPage, screen);
  const mapFull = box(-31, -16, W + 62, H + 32);
  const mapDock = box(-18, -8, W + 36, H + 16);
  const platoNode = measured("map-world", "map-world-plato", [149, 426, 141, 141]);
  const plato = center(platoNode);
  const platoCut = box(platoNode.x - platoNode.w * .11, platoNode.y - platoNode.h * .12,
    platoNode.w * 1.22, platoNode.h * 1.63);
  const catalogSrc = measured("catalog", "catalog-pane", [1002, 368, 873, 780]);
  const rowSrc = measured("catalog", "catalog-lesson", [1107, 1053, 707, 93]);
  const catalogRest = fit(catalogSrc, 982, 128, 839);
  const rowRest = projectBox(rowSrc, catalogSrc, catalogRest);
  const startTimes = [10.9, 12.8, 14.72, 16.62, 18.18, 19.48, 21.62];

  function mapCamera(t, dest) {
    const ratio = dest.w / dest.h;
    const initialW = mapViewport.w / imageBox("map-page").w * 1320 * scale;
    const x = era * track(t, startTimes, [.49, .78, 1.34, 1.25, .62, .28, .33]);
    const y = world.h * track(t, startTimes, [.5, .45, .53, .59, .48, .49, .49]);
    const w = Math.min(world.h * ratio, track(t, startTimes, [initialW, 1.07 * era,
      1.22 * era, 1.08 * era, .77 * era, .46 * era, .53 * era]));
    const h = w / ratio;
    return box(clamp(x - w / 2, 0, world.w - w), clamp(y - h / 2, 0, world.h - h), w, h);
  }

  function movePlane(source, dx, dy) {
    return box(clamp(source.x + dx, 0, world.w - source.w),
      clamp(source.y + dy, 0, world.h - source.h), source.w, source.h);
  }

  function mapTrace(t, mapSource, dest) {
    const wave = at(t, 17.95, 19.17);
    if (wave <= 0) return;
    // This cubic is the same real branch route that the course renders.
    const k = [146, 331, 101, 276, 285, 250, 235, 220].map(n => n * scale);
    const color = at(t, 17.92, 18.26) * (1 - at(t, 19.45, 20.13));
    const points = [0, 1, 2, 3].map(i => project({ x: k[i * 2], y: k[i * 2 + 1] }, mapSource, dest));
    layer(color, () => {
      const pointsOnPath = Math.floor(wave * 64);
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i <= pointsOnPath; i++) {
        const z = i / 64;
        const v = 1 - z;
        const p = points.map((_, k) => [v ** 3, 3 * v ** 2 * z, 3 * v * z ** 2, z ** 3][k]);
        ctx.lineTo(p.reduce((a, n, k) => a + n * points[k].x, 0), p.reduce((a, n, k) => a + n * points[k].y, 0));
      }
      ctx.lineCap = "round";
      ctx.strokeStyle = "#f9e6b6";
      ctx.lineWidth = 7;
      ctx.shadowColor = "#f9ca64b2";
      ctx.shadowBlur = 13;
      ctx.stroke();
    });
  }

  function map(t) {
    light(t);
    const open = at(t, 10.45, 11.83);
    const focus = at(t, 18.54, 19.65);
    const catalogOpen = at(t, 19.57, 20.46);
    const board = lerpBox(lerpBox(mapStart, mapFull, open), mapDock, focus);
    const camera = mapCamera(t, board);
    const layerMix = at(t, 10.25, 10.87);
    if (open < 1) frame("map-page", screen, { source: mapPage, radius: 19, alpha: 1 - open });
    if (layerMix <= 0) return;
    const motion = Math.sin((t - 11) * .72) * open * (1 - focus);
    const nodeCamera = movePlane(camera, motion * 19 * scale, -motion * 11 * scale);
    const anchor = project(plato, nodeCamera, board);
    const nodeArea = projectBox(platoCut, nodeCamera, board);
    const lift = at(t, 19.22, 19.71);
    layer(layerMix, () => clip(board, 13 * (1 - open), () => {
      crop("map-terrain", camera, board);
      mapTrace(t, nodeCamera, board);
      crop("map-world-nodes", nodeCamera, board);
      if (lift > 0) clip(nodeArea, 0, () => crop("map-terrain", camera, board, lift));
      const edge = ctx.createLinearGradient(0, 0, W, H);
      edge.addColorStop(0, "#17332c03");
      edge.addColorStop(.52, "#0e271b10");
      edge.addColorStop(1, "#112d2356");
      fill(edge, board);
      layer(focus * .78, () => {
        const spot = ctx.createRadialGradient(anchor.x, anchor.y, 111, anchor.x, anchor.y, 933);
        spot.addColorStop(0, "#142a2000");
        spot.addColorStop(.25, "#142a2020");
        spot.addColorStop(1, "#142a20d9");
        fill(spot, board);
      });
    }));
    if (open > .45) {
      const legible = at(t, 11.18, 12.05) * (1 - at(t, 16.49, 17.23));
      layer(legible, () => {
        const banner = ctx.createLinearGradient(0, 838, 0, H);
        banner.addColorStop(0, "#15322800");
        banner.addColorStop(1, "#152b22c7");
        fill(banner, box(0, 838, W, H - 838));
        line(88, 938, 143, 938, "#e8d5a0", 2);
        caption("Карта философии", 88, 1015, { color: "#f6f7ed", size: 51, weight: 650, align: "left", spacing: -1.5 });
      });
    }
    if (lift > 0) {
      const z = 1 + .17 * spring(lift);
      const raised = fit(platoCut, nodeArea.x - nodeArea.w * (z - 1) / 2 + 28 * lift,
        nodeArea.y - nodeArea.h * (z - 1) / 2 - 36 * lift, nodeArea.w * z);
      ctx.save();
      ctx.shadowColor = "#16342f89";
      ctx.shadowBlur = 24 * lift;
      ctx.shadowOffsetY = 13 * lift;
      crop("map-world-nodes", platoCut, raised, lift);
      ctx.restore();
      const lifted = center(raised);
      const connector = at(t, 19.67, 20.45);
      layer(connector * .76, () => line(lifted.x + raised.w * .64, lifted.y - 28,
        mix(lifted.x + raised.w * .64, catalogRest.x, connector), lifted.y - 28, "#e6edde", 1.6));
    }
    pointer(t, anchor, 19.46);
    if (catalogOpen > 0) {
      const start = box(anchor.x + 46, anchor.y - 16, 50, 32);
      const matte = lerpBox(start, catalogRest, catalogOpen);
      frame(null, matte, { alpha: catalogOpen, radius: 22 });
      clip(matte, 20, () => crop("catalog", catalogSrc, catalogRest));
      const glowAlpha = at(t, 20.47, 20.83) * (1 - at(t, 21.63, 21.90));
      layer(.35 * glowAlpha, () => plate(rowRest, 11, "#c7e4c0"));
      pointer(t, center(rowRest), 21.59, 91, -70);
    }
  }

  const panelRest = box(68, 69, 1784, 951);
  const art = box(110, 289, 801, 534);
  const copyX = 956;
  const copyW = 807;
  const introSpeech = measured("meno", "meno-speaker", [834, 385, 649, 382]);
  const question = measured("answer", "answer-question", [834, 385, 649, 537]);
  const firstOption = measured("answer", "answer-option-1", [834, 520, 649, 96]);
  const questionTitle = box(question.x, question.y, question.w, firstOption.y - question.y - 12);
  const selected = measured("answer-selected", "answer-selected-option-1", [834, 520, 649, 96]);
  const options = [1, 2, 3].map(i => measured("answer", "answer-option-" + i, [834, 520 + (i - 1) * 111, 649, 96]));
  const introNav = measured("meno", "meno-navigation", [834, 806, 649, 93]);
  const answerNav = measured("answer-selected", "answer-navigation", [834, 960, 649, 93]);
  const socratesReading = measured("socrates", "socrates-reading", [789, 291, 739, 801]);
  const socrates = measured("socrates", "socrates-speaker", [834, 626, 649, 283]);
  const socratesTitle = box(socrates.x, socratesReading.y + socratesReading.h * .132,
    socrates.w, socrates.y - socratesReading.y - socratesReading.h * .142);
  const tiles = [1, 2, 3].map(i => measured("gallery", "gallery-card-" + i, [105 + (i - 1) * 487, 366, 451, 456]));

  function mounted(name, source, dest, p, rise = 15) {
    if (p <= 0) return;
    crop(name, source, box(dest.x, dest.y + (1 - p) * rise, dest.w, dest.h), p);
  }

  function highlight(rect, progress, alpha) {
    if (progress <= 0 || alpha <= 0) return;
    layer(alpha, () => {
      ctx.globalCompositeOperation = "multiply";
      plate(box(rect.x, rect.y, rect.w * progress, rect.h), 8, "#c9e4cd");
    });
  }

  function speech(t, alpha) {
    const ready = at(t, 22.57, 23.16);
    const words = fit(introSpeech, copyX + 15, 364, 746);
    const next = fit(introNav, copyX + 15, 821, 746);
    layer(alpha, () => {
      mounted("meno", introSpeech, words, ready, 26);
      const emphasis = .49 * (1 - at(t, 24.17, 24.60));
      highlight(box(words.x + 274, words.y + words.h * .253, 378, 38), at(t, 23.15, 23.61), emphasis);
      highlight(box(words.x - 3, words.y + words.h * .411, 263, 38), at(t, 23.58, 23.98), emphasis);
      mounted("meno", introNav, next, at(t, 23.50, 24.04));
      pointer(t, { x: next.x + next.w * .87, y: next.y + next.h * .62 }, 24.56, 94, -41);
    });
  }

  function task(t, alpha) {
    const select = at(t, 26.19, 26.52);
    const title = fit(questionTitle, copyX + 15, 343, 755);
    layer(alpha, () => {
      mounted("answer", questionTitle, title, at(t, 24.63, 25.02));
      for (const [i, option] of options.entries()) {
        const n = at(t, 24.85 + i * .17, 25.39 + i * .16);
        const dest = fit(option, copyX + 15 + (1 - n) * 19, 510 + i * 116, 755);
        mounted("answer", option, dest, n, 12);
        if (i === 0) crop("answer-selected", selected, dest, select);
      }
      const next = fit(answerNav, copyX + 15, 855, 755);
      mounted("answer-selected", answerNav, next, at(t, 26.33, 26.77));
      pointer(t, { x: copyX + 227, y: 566 }, 26.19);
      pointer(t, { x: next.x + next.w * .87, y: next.y + next.h * .64 }, 27.23, -65, -39);
    });
  }

  function reply(t, alpha) {
    const intro = fit(socratesTitle, copyX + 15, 318, 755);
    const text = fit(socrates, copyX + 15, 615, 755);
    layer(alpha, () => {
      mounted("socrates", socratesTitle, intro, at(t, 27.29, 27.88), 16);
      mounted("socrates", socrates, text, at(t, 27.76, 28.39), 26);
      highlight(box(text.x + 34, text.y + text.h * .60, 352, 30),
        at(t, 28.64, 29.29), .52 * (1 - at(t, 29.58, 30.12)));
    });
  }

  function lessonHeader(t) {
    const p = at(t, 22.06, 22.65) * (1 - at(t, 29.93, 30.19));
    layer(p, () => {
      caption("Добродетель и правильная жизнь · «Менон»", W / 2, 131 + (1 - p) * 8,
        { size: 26, weight: 570, color: green, spacing: -.3 });
      caption("Можно ли научиться быть хорошим?", W / 2, 209 + (1 - p) * 19,
        { size: 58, weight: 635, color: ink, spacing: -1.7 });
    });
    layer(p * .7, () => line(111, 246, W - 111, 246, "#cbdacf", 1.4));
  }

  function gallery(t, alpha) {
    const arrive = at(t, 30.21, 30.60);
    if (arrive <= 0) return;
    layer(alpha * arrive, () => {
      caption("У добродетели много лиц", W / 2, 176 + (1 - arrive) * 18,
        { size: 59, weight: 635, color: ink, spacing: -1.7 });
      caption("Примеры Менона", W / 2, 248 + (1 - arrive) * 9,
        { size: 29, weight: 550, color: green, spacing: -.3 });
      for (const [i, tile] of tiles.entries()) {
        const p = at(t, 30.3 + i * .22, 31.28 + i * .18);
        const lift = spring(p);
        const settled = fit(tile, 156 + i * 555, 330, 499);
        const w = settled.w * (.94 + .06 * lift);
        const rect = fit(tile, settled.x + (settled.w - w) / 2 + (i - 1) * 42 * (1 - p),
          settled.y + 62 * (1 - lift), w);
        frame("gallery", rect, { source: tile, alpha: p, radius: 23, shadow: false });
      }
    });
  }

  function lesson(t) {
    const open = at(t, 21.62, 22.63);
    if (open < 1) map(t);
    layer(open, () => {
      light(t);
      glow(488, 412, 697, "#f3ead762");
    });
    if (open <= 0) return;
    const flow = at(t, 29.92, 30.61);
    const panel = lerpBox(rowRest, panelRest, open);
    plate(panel, mix(7, 27, open), cream, 32 * open);
    clip(panel, 22, () => {
      const bodyAlpha = (1 - flow) * at(t, 21.95, 22.65);
      layer(bodyAlpha, () => {
        lessonHeader(t);
        plate(box(101, 274, 1718, 708), 22, reading);
        const artIn = at(t, 22.04, 22.84);
        const approach = at(t, 23.06, 29.50);
        const artRect = fit(art, art.x + 23 * (1 - artIn), art.y + 18 * (1 - artIn), art.w);
        const source = cover("meno-painting", artRect, { x: .47 + .035 * approach, y: .50, z: 1 + .09 * approach });
        clip(artRect, 17, () => crop("meno-painting", source, artRect, artIn));
        layer(artIn, () => caption("Сократ и Менон · художественная интерпретация", art.x + 16,
          artRect.y + artRect.h + 41, { size: 21, weight: 540, color: green, align: "left" }));
        line(932, 300, 932, 952, "#e1e9df", 1.5);
        clip(box(copyX, 293, copyW, 682), 0, () => {
          speech(t, 1 - at(t, 24.52, 24.81));
          task(t, at(t, 24.70, 25.03) * (1 - at(t, 27.18, 27.47)));
          reply(t, at(t, 27.30, 27.69));
        });
      });
      gallery(t, flow);
    });
  }

  return { map, lesson };
}
