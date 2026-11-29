import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";

let atlas;
const suffix = frame => String(frame).padStart(2, "0");
const axisYear = year => year > 0 ? year - 1 : year;

export async function loadAtlasAssets(work) {
  const metadata = JSON.parse(await readFile(join(work, "launch-atlas.json"), "utf8"));
  const assets = await Promise.all(Object.entries(metadata.states).map(async ([name, { file, w, h }]) => {
    const image = await loadImage(join(work, metadata.run, file));
    if (image.width !== w || image.height !== h) throw new Error("Invalid Atlas capture dimensions: " + name);
    return [name, image];
  }));
  atlas = metadata;
  const images = Object.fromEntries(assets);
  // The film's wider timeline occupies the original navigation controls' row.
  // Restore the clean gradient underneath it from adjacent rows in the page plate.
  const page = images["atlas-shell"];
  const plate = createCanvas(page.width, page.height);
  const ctx = plate.getContext("2d");
  ctx.drawImage(page, 0, 0);
  const top = Math.floor(page.height * .694);
  const bottom = Math.ceil(page.height * .788);
  const strip = ctx.getImageData(0, top, page.width, bottom - top + 1);
  const stride = page.width * 4;
  for (let y = 1; y < strip.height - 1; y++) {
    const p = y / (strip.height - 1);
    for (let x = 0; x < stride; x++) {
      strip.data[y * stride + x] = Math.round(strip.data[x] * (1 - p) + strip.data[(strip.height - 1) * stride + x] * p);
    }
  }
  ctx.putImageData(strip, 0, top);
  images["atlas-shell"] = plate;
  return images;
}

export function createLaunchAtlas(m) {
  if (!atlas?.years?.length) throw new Error("Run launch-atlas-capture.mjs before rendering the Atlas.");
  const { ctx, W, screen, palette, images, at, box, caption, crop, cursor, fill, frame, layer, light, mix } = m;
  const { years, orbitFrames, rects, grouped, deviceScaleFactor } = atlas;
  const lastYear = years.length - 1;
  const scaleToImage = (b, s) => box(b.x * s, b.y * s, b.width * s, b.height * s);

  function round(b, radius) {
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, radius);
  }

  function scaledImage(name, x, y, w) {
    return box(x, y, w, w * images[name].height / images[name].width);
  }

  function drawSlider(b, year) {
    const ratio = b.w / rects.timeline.width;
    const left = b.x + rects.slider.x * ratio;
    const top = b.y + rects.slider.y * ratio;
    const width = rects.slider.width * ratio;
    const height = rects.slider.height * ratio;
    const track = (year + 650) / 2675;
    const diameter = 25 * ratio;
    const knobX = left + diameter / 2 + (width - diameter) * track;
    const knobY = top + height / 2;
    fill("#ffffff", box(left - 9 * ratio, top - 12 * ratio, width + 18 * ratio, height + 24 * ratio));
    round(box(left, top, width, height), height / 2);
    ctx.fillStyle = "#dfe8e0";
    ctx.fill();
    round(box(left, top, width * track, height), height / 2);
    ctx.fillStyle = "#648b75";
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(knobX, knobY, diameter / 2, 0, Math.PI * 2);
    ctx.shadowColor = "#294a3a40";
    ctx.shadowBlur = 9 * ratio;
    ctx.shadowOffsetY = 2 * ratio;
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.beginPath();
    ctx.arc(knobX, knobY, diameter / 2 - 4 * ratio, 0, Math.PI * 2);
    ctx.fillStyle = palette.green;
    ctx.fill();
    ctx.restore();
    return { x: knobX, y: knobY };
  }

  function cursorTo(t, point, start, hit, end, dx, dy) {
    const p = at(t, start, hit);
    const a = at(t, start, start + .15) * (1 - at(t, hit + .1, end));
    cursor(point.x + dx * (1 - p), point.y + dy * (1 - p) - Math.sin(Math.PI * p) * 18, a, (t - hit) / .38);
  }

  const pageImg = images["atlas-shell"];
  const shell = box(0, 0, pageImg.width, pageImg.width * screen.h / screen.w);
  const originalSphere = scaleToImage(rects.globe, deviceScaleFactor);
  const timePane = scaledImage("atlas-year-time-00", (W - 1470) / 2, 744, 1470);
  const biography = scaledImage("atlas-biography", 1203, 190, 565);
  const group = grouped ? scaledImage("atlas-biography-group", 1246, 192, 452) : biography;

  function revealCard(name, b, p) {
    if (p <= 0) return;
    const moving = box(b.x + (1 - p) * 85, b.y + (1 - p) * 22, b.w, b.h);
    ctx.save();
    round(moving, 21);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(moving.x, moving.y, moving.w * p, moving.h);
    ctx.clip();
    frame(name, moving, { shadow: false, radius: 20 });
    ctx.restore();
  }

  return function renderAtlas(t) {
    light(t);
    frame("atlas-shell", screen, { source: shell, shadow: false, radius: 18 });
    ctx.save();
    round(screen, 18);
    ctx.clip();

    const entry = at(t, 33.86, 34.68);
    const orbit = at(t, 34.96, 36.79);
    const travel = at(t, 36.96, 40.11);
    const current = mix(axisYear(years[0]), axisYear(years[lastYear]), travel);
    const yearIndex = Math.max(0, years.findLastIndex(year => axisYear(year) <= current + 1e-7));
    const open = at(t, 40.57, 41.23);
    const detail = grouped ? at(t, 41.82, 42.18) : open;
    const width = mix(mix(680, 736, orbit), 575, open);
    const x = mix(W / 2, 755, open) - width / 2;
    const top = mix(133 + (1 - entry) * 12, 259, open);
    const globe = box(x, top, width, width * originalSphere.h / originalSphere.w);
    const globeName = t < 36.79
      ? "atlas-orbit-" + suffix(Math.round(orbit * (orbitFrames - 1)))
      : "atlas-year-globe-" + suffix(yearIndex);
    crop(globeName, null, globe, entry);

    const timeLayer = box(timePane.x, timePane.y + 29 * (1 - entry), timePane.w, timePane.h);
    let knob;
    layer(entry, () => {
      frame("atlas-year-time-" + suffix(yearIndex), timeLayer, { shadow: false, radius: 22 });
      knob = drawSlider(timeLayer, current);
    });
    if (knob) {
      const visible = at(t, 36.67, 36.95) * (1 - at(t, 40.11, 40.36));
      cursor(knob.x + (1 - at(t, 36.69, 36.98)) * 49, knob.y + (1 - at(t, 36.69, 36.98)) * 36, visible, (t - 36.97) / .35);
    }
    const title = at(t, 34.09, 34.71) * (1 - at(t, 40.45, 40.86));
    layer(title, () => caption("Сквозь пространство", 1273, 308 + 14 * (1 - title),
      { size: 42, weight: 660, color: palette.ink, spacing: -1.1, align: "left" }));
    const secondLine = at(t, 34.29, 34.92) * (1 - at(t, 40.45, 40.86));
    layer(secondLine, () => caption("и время", 1273, 361 + 14 * (1 - secondLine),
      { size: 42, weight: 660, color: palette.green, spacing: -1.1, align: "left" }));
    layer(entry, () => caption("NASA Earth Observatory", screen.x + screen.w - 35, screen.y + screen.h - 13,
      { align: "right", family: "Manrope Latin", size: 16, color: "#526b60" }));

    if (rects.marker && t < 40.89) {
      const mark = {
        x: globe.x + rects.marker.x * globe.w / rects.globe.width,
        y: globe.y + rects.marker.y * globe.h / rects.globe.height,
      };
      cursorTo(t, mark, 40.08, 40.58, 40.89, 89, 57);
    }
    if (grouped && open > 0 && detail < 1) {
      ctx.save();
      if (detail > 0) {
        const edge = biography.x + biography.w * detail;
        ctx.beginPath();
        ctx.rect(edge, screen.y, screen.x + screen.w - edge, screen.h);
        ctx.clip();
      }
      revealCard("atlas-biography-group", group, open);
      ctx.restore();
      const choice = {
        x: group.x + rects.choice.x * deviceScaleFactor * group.w / images["atlas-biography-group"].width,
        y: group.y + rects.choice.y * deviceScaleFactor * group.h / images["atlas-biography-group"].height,
      };
      cursorTo(t, choice, 41.31, 41.82, 42.14, 110, 76);
    }
    revealCard("atlas-biography", biography, detail);
    ctx.restore();
  };
}
