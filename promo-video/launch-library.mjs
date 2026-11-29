import { cursorPath } from "../video/sophia-plato-demo/motion.mjs";

export function createLaunchLibrary(m) {
  const { ctx, images, rects, beats, screen, palette, box, mix, at, lerpBox, layer, light, fill,
    frame, crop, caption, cursor, cover, complete } = m;

  function mask(rect, radius, draw) {
    if (rect.w <= 0 || rect.h <= 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, Math.min(radius, rect.w / 2, rect.h / 2));
    ctx.clip();
    draw();
    ctx.restore();
  }

  function page(name, warm, cool) {
    const gradient = ctx.createLinearGradient(screen.x, screen.y, screen.x + screen.w, screen.y + screen.h);
    gradient.addColorStop(0, warm);
    gradient.addColorStop(.68, cool);
    gradient.addColorStop(1, "#f8faf6");
    fill(gradient, screen);
    const header = rects["home-header"];
    crop(name, header, box(screen.x, screen.y, screen.w, header.h * screen.w / header.w));
  }

  function gesture(t, target, start, hit, end, x = 93, y = 54) {
    if (t <= start || t >= end) return;
    const from = { x: target.x + x, y: target.y + y };
    const p = cursorPath(from, target, at(t, start, hit), 16);
    const alpha = at(t, start, start + .09) * (1 - at(t, hit + .07, end));
    cursor(p.x, p.y, alpha, (t - hit) / .28);
  }

  function place(source, view, dest) {
    return {
      x: dest.x + (source.x - view.x) * dest.w / view.w,
      y: dest.y + (source.y - view.y) * dest.h / view.h,
    };
  }

  function pointer(name, shot, view) {
    const [x, y] = beats[name];
    const scale = images[shot].width / 1320;
    return place({ x: x * scale, y: y * scale }, view, screen);
  }

  function cutAcross(amount, fromRight, draw) {
    const width = amount * screen.w;
    mask(box(screen.x + (fromRight ? screen.w - width : 0), screen.y, width, screen.h), 0, draw);
  }

  function catalogue(t, morph) {
    page("library", "#f4f0e3", "#e4eee4");
    const scale = screen.w / images.library.width;
    const entry = at(t, 43.83, 44.38);
    const alpha = 1 - .33 * at(t, 46.15, 47.08);
    const heading = rects["library-heading"];
    const controls = rects["library-controls"];
    const headingDest = box(screen.x + heading.x * scale, screen.y + 166 + 23 * (1 - entry),
      heading.w * scale, heading.h * scale);
    const controlsDest = box(headingDest.x, screen.y + 381, controls.w * scale, controls.h * scale);
    crop("library", heading, headingDest, entry * alpha);
    const filter = at(t, 45.37, 45.62);
    crop(filter < 1 ? "library" : "library-match", controls, controlsDest, alpha);
    if (filter > 0 && filter < 1) {
      mask(box(controlsDest.x, controlsDest.y, controlsDest.w * filter, controlsDest.h), 0,
        () => crop("library-match", controls, controlsDest, alpha));
    }
    const search = pointer("library-search", "library", controls);
    const searchTarget = {
      x: controlsDest.x + (search.x - screen.x) * controlsDest.w / screen.w,
      y: controlsDest.y + (search.y - screen.y) * controlsDest.h / screen.h,
    };
    gesture(t, searchTarget, 44.92, 45.31, 45.62);

    const cardY = screen.y + 485;
    const lift = at(t, 45.93, 46.87);
    for (let i = 1; i <= 3; i++) {
      const card = rects[`library-card-${i}`];
      const start = 44.03 + (i - 1) * .13;
      const show = at(t, start, start + .53);
      const hide = at(t, 45.36 + (i - 1) * .06, 45.64 + (i - 1) * .06);
      const source = box(card.x, card.y, card.w, Math.min(card.h, images.library.height - card.y - 2));
      const cardOpacity = show * (1 - hide);
      const dest = box(screen.x + card.x * scale + 33 * hide, cardY + 35 * (1 - show) + 26 * hide,
        source.w * scale, source.h * scale);
      mask(box(dest.x, dest.y, dest.w, dest.h * show), 15, () => {
        frame("library", dest, { source, alpha: cardOpacity, radius: 15, shadow: false });
      });
    }

    const native = complete("book-meno");
    const card = rects["library-results-book"];
    const width = card.w * scale;
    const from = box(screen.x + card.x * scale, cardY, width, width * native.h / native.w);
    const toWidth = 510;
    const toHeight = toWidth * native.h / native.w;
    const to = box(960 - toWidth / 2, 533 - toHeight / 2, toWidth, toHeight);
    const book = lerpBox(from, to, lift);
    frame("book-meno", book, { radius: 15, alpha: at(t, 45.48, 45.86) * (1 - morph) });

    const nativeCard = rects["library-meno-card"];
    const nativeButton = rects["library-meno-button"];
    const read = place({
      x: nativeButton.x + nativeButton.w * .68,
      y: nativeButton.y + nativeButton.h * .51,
    }, nativeCard, book);
    gesture(t, read, 46.82, 47.37, 47.65);
    return book;
  }

  function openReader(t) {
    const close = at(t, 48.51, 49.18) * (1 - at(t, 50.87, 51.67));
    const view = cover("reader", screen, { x: .5, y: .23, z: 1 + .075 * close });
    const select = at(t, 48.96, 49.21);
    const saved = at(t, 50.09, 50.29);
    const drawer = at(t, 51.14, 51.80);
    const drag = at(t, 48.60, 48.99) * (1 - select);
    crop(saved >= 1 ? "reader-quote" : select >= 1 ? "reader-selection" : "reader", view, screen);
    if (select > 0 && select < 1) cutAcross(select, false, () => crop("reader-selection", view, screen));
    if (saved > 0 && saved < 1) cutAcross(saved, false, () => crop("reader-quote", view, screen));
    if (drag > 0) {
      const firstLine = rects["reader-quote-line-1"];
      const origin = place(firstLine, view, screen);
      fill("#a9ddc975", box(origin.x, origin.y, firstLine.w * screen.w / view.w * drag,
        firstLine.h * screen.h / view.h));
    }
    gesture(t, pointer("save-quote", "reader", view), 49.51, 50.08, 50.35);
    gesture(t, pointer("bookmarks", "reader", view), 50.75, 51.16, 51.45, -64, 50);
    if (drawer > 0) {
      layer(.48 * drawer, () => fill("#232e25", screen));
      const source = rects["bookmark-pane"];
      const w = source.w * screen.h / source.h;
      const pane = box(screen.x + screen.w - w * drawer, screen.y, w, screen.h);
      crop("bookmark", source, pane);
    }
  }

  function library(t) {
    light(t);
    frame(null, screen);
    mask(screen, 18, () => {
      const morph = at(t, 47.38, 48.23);
      const book = morph < 1 ? catalogue(t, morph) : null;
      if (morph <= 0) return;
      if (morph >= 1) openReader(t);
      else mask(lerpBox(book, screen, morph), mix(18, 0, morph), () => openReader(t));
    });
  }

  function courses(t) {
    light(t);
    frame(null, screen);
    mask(screen, 18, () => {
      page("courses", "#f6f2e8", "#ebf2ec");
      const text = at(t, 52.85, 53.44);
      layer(text, () => {
        const slide = 22 * (1 - text);
        caption("За пределами", 135 - slide, 434, { family: "Georgia", size: 65, weight: 500,
          color: palette.ink, align: "left", spacing: -2.05 });
        caption("курса", 135 - slide, 511, { family: "Georgia", size: 65, weight: 500,
          color: palette.ink, align: "left", spacing: -2.05 });
        fill("#8caa96", box(138, 567, 72 * text, 3));
        caption("Совсем скоро", 135 - slide, 644, { size: 43, weight: 690, color: palette.green,
          align: "left", spacing: -1 });
      });
      const gridWidth = 1085;
      const left = screen.x + screen.w - 73 - gridWidth;
      const top = screen.y + 166;
      const gap = 22;
      const cardWidth = (gridWidth - gap) / 2;
      const rowHeight = 418;
      fill("#d3e0d5", box(left - 35, top, 1, 809 * text));
      for (let i = 0; i < 4; i++) {
        const name = `course-${i + 1}`;
        const source = complete(name);
        const start = 53.00 + i * .21;
        const enter = at(t, start, start + .67);
        const dest = box(left + (i % 2) * (cardWidth + gap), top + Math.floor(i / 2) * rowHeight + 32 * (1 - enter),
          cardWidth, cardWidth * source.h / source.w);
        mask(box(dest.x, dest.y, dest.w, enter * dest.h), 15, () => {
          frame(name, dest, { source, alpha: .62 + .38 * enter, radius: 15, shadow: false });
        });
      }
    });
  }

  return { library, courses };
}
