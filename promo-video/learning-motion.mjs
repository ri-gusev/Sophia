const mint = "#d7ead9";

export function createLearningMotion(m) {
  const {
    ctx, screen = { x: 56, y: 30, w: 1808, h: 1020 }, images, beats, rects = {},
    box, mix, at, layer, light, fill, frame, crop, cursor,
  } = m;
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const center = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const full = name => box(0, 0, images[name].width, images[name].height);
  const scaled = (name, x, y, w, h) => {
    const bitmap = images[name];
    return box(x * bitmap.width / 1980, y * bitmap.height / 1170,
      w * bitmap.width / 1980, h * bitmap.height / 1170);
  };
  const measured = (name, key, fallback) => rects[key] ?? scaled(name, ...fallback);
  const aspect = screen.w / screen.h;

  function project(point, src, dest) {
    const scale = dest.w / src.w;
    return { x: dest.x + (point.x - src.x) * scale, y: dest.y + (point.y - src.y) * scale };
  }

  function projectBox(rect, src, dest) {
    const p = project(rect, src, dest);
    const scale = dest.w / src.w;
    return box(p.x, p.y, rect.w * scale, rect.h * scale);
  }

  function coverWithin(bounds, ratio, cx, cy, requestedWidth) {
    const w = Math.min(bounds.w, bounds.h * ratio, requestedWidth);
    const h = w / ratio;
    return box(clamp(cx - w / 2, bounds.x, bounds.x + bounds.w - w),
      clamp(cy - h / 2, bounds.y, bounds.y + bounds.h - h), w, h);
  }

  function pageSource(name, left, top, width) {
    const region = scaled(name, left, top, width, 0);
    const bounds = full(name);
    const w = Math.min(region.w, bounds.w - region.x, (bounds.h - region.y) * aspect);
    return box(region.x, region.y, w, w / aspect);
  }

  function clipped(rect, radius, draw) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, Math.min(radius, rect.w / 2, rect.h / 2));
    ctx.clip();
    draw();
    ctx.restore();
  }

  function pointer(t, target, arrive, hit, fromX = 108, fromY = 68) {
    if (t < arrive - .65 || t >= hit + .56) return;
    const p = at(t, arrive - .65, arrive);
    const alpha = at(t, arrive - .65, arrive - .41) * (1 - at(t, hit + .08, hit + .56));
    cursor(target.x + fromX * (1 - p), target.y + fromY * (1 - p) - Math.sin(Math.PI * p) * 24,
      alpha, (t - hit) / .44);
  }

  function target(name, key, src, dest) {
    const p = beats[key];
    const bitmap = images[name];
    return p ? project({ x: p[0] * bitmap.width / 1320, y: p[1] * bitmap.height / 780 }, src, dest) : center(dest);
  }

  function tint(rect, strength) {
    if (strength <= 0) return;
    layer(strength, () => {
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = mint;
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, Math.min(8, rect.h / 2, rect.w / 2));
      ctx.fill();
    });
  }

  // Camera keys follow the actual DOM panorama. Cubic interpolation keeps
  // the same velocity across neighboring keys without stepped scrolling.
  function track(t, times, values) {
    let index = 0;
    while (index < times.length - 2 && t > times[index + 1]) index++;
    const p = clamp((t - times[index]) / (times[index + 1] - times[index]), 0, 1);
    const [a, b, c, d] = [values[Math.max(0, index - 1)], values[index], values[index + 1],
      values[Math.min(index + 2, values.length - 1)]];
    return .5 * (2 * b + (c - a) * p + (2 * a - 5 * b + 4 * c - d) * p ** 2
      + (-a + 3 * b - 3 * c + d) * p ** 3);
  }

  const mapView = measured("map-page", "map-viewport", [119, 381, 1743, 720]);
  const mapPage = pageSource("map-page", 64, 97, 1854);
  const mapImage = images["map-world"] ? "map-world" : "map-page";
  const world = mapImage === "map-world" ? full(mapImage) : mapView;
  const eraWidth = mapImage === "map-world" ? world.w / 5 : world.w;
  const plato = center(rects["map-world-plato"] ?? box(world.x + eraWidth * .084, world.y + world.h * .43,
    eraWidth * .08, world.h * .14));
  const mapNativeDest = projectBox(mapView, mapPage, screen);
  const mapWorldWidth = eraWidth * (mapView.w / images["map-page"].width) / (1180 / 1320);
  const panelCatalog = pageSource("catalog", 64, 97, 1854);
  const rowCatalog = measured("catalog", "catalog-lesson", [1107, 1053, 707, 93]);
  const catalogTarget = center(projectBox(rowCatalog, panelCatalog, screen));
  const times = [18.30, 21.1, 24.87, 27.87, 31.60, 33.45];

  function panorama(t) {
    const x = world.x + eraWidth * track(t, times, [.49, .85, 1.4, .93, .32, .30]);
    const y = world.y + world.h * track(t, times, [.50, .47, .53, .56, .52, .51]);
    const width = track(t, times, [mapWorldWidth, 1.12 * eraWidth, 1.33 * eraWidth, 1.04 * eraWidth,
      .70 * eraWidth, .69 * eraWidth]);
    return coverWithin(world, mapNativeDest.w / mapNativeDest.h, x, y, width);
  }

  function nodeFocus(dest, p, amount) {
    if (amount <= 0) return;
    clipped(dest, 29, () => {
      const edge = ctx.createRadialGradient(p.x, p.y, 94, p.x, p.y, 740);
      edge.addColorStop(0, "#20312b00");
      edge.addColorStop(.5, "#20312b08");
      edge.addColorStop(1, "#20312b40");
      layer(amount, () => fill(edge, dest));
    });
  }

  function map(t) {
    light(t);
    const showCatalog = at(t, 32.36, 33.42);
    if (showCatalog === 1) {
      frame("catalog", screen, { source: panelCatalog, radius: 29 });
      const row = projectBox(rowCatalog, panelCatalog, screen);
      const marked = at(t, 33.63, 34.38) * (1 - at(t, 35.5, 36.35));
      tint(box(row.x + 7, row.y + 4, row.w - 14, row.h - 8), marked * .62);
      pointer(t, center(row), 34.79, 35.34, 132, -60);
      return;
    }

    frame("map-page", screen, { source: mapPage, radius: 29 });
    const motion = at(t, 17.87, 18.63);
    if (motion > 0) {
      const src = panorama(t);
      const node = project(plato, src, mapNativeDest);
      clipped(mapNativeDest, 12, () => crop(mapImage, src, mapNativeDest, motion));
      nodeFocus(mapNativeDest, node, at(t, 29.9, 31.95));
      pointer(t, node, 31.96, 32.28, 92, 70);
    }
    if (showCatalog > 0) {
      const edge = screen.x + screen.w * (1 - showCatalog);
      clipped(screen, 29, () => clipped(box(edge, screen.y, screen.w * showCatalog, screen.h), 0,
        () => crop("catalog", panelCatalog, screen)));
    }
  }

  const introPage = pageSource("meno", 90, 119, 1810);
  const choicePage = pageSource("answer", 90, 119, 1810);
  const selectedPage = pageSource("answer-selected", 90, 119, 1810);
  const socratesPage = pageSource("socrates", 90, 119, 1810);
  const galleryPage = pageSource("gallery", 90, 119, 1810);

  function withCamera(page, zoom, x = .69, y = .56) {
    return coverWithin(page, aspect, page.x + x * page.w, page.y + y * page.h, page.w / zoom);
  }

  // Wipes preserve spatial alignment. The identical left illustration and
  // header never become translucent duplicate UI while the right column changes.
  function replaceRegion(name, src, dest, p) {
    if (p <= 0) return;
    clipped(dest, 28, () => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(dest.x, dest.y, p * dest.w, dest.h);
      ctx.clip();
      crop(name, src, dest);
      ctx.restore();
    });
  }

  function quoteTint(t, src, dest, name, key, fallback, start, stop, clear) {
    const p = at(t, start, stop);
    const alpha = .45 * (1 - at(t, clear, clear + .6));
    if (p <= 0 || alpha <= 0) return;
    const row = measured(name, key, fallback);
    const region = projectBox(box(row.x + row.w * .05, row.y + row.h * .52, row.w * .80, row.h * .12), src, dest);
    clipped(dest, 28, () => tint(box(region.x, region.y, region.w * p, region.h), alpha));
  }

  function lesson(t) {
    const arrive = at(t, 35.98, 37.13);
    if (arrive < 1) {
      map(t);
      if (arrive > 0) {
        const left = mix(catalogTarget.x, screen.x, arrive);
        const top = mix(catalogTarget.y, screen.y, arrive);
        const right = mix(catalogTarget.x, screen.x + screen.w, arrive);
        const bottom = mix(catalogTarget.y, screen.y + screen.h, arrive);
        clipped(screen, 29, () => clipped(box(left, top, right - left, bottom - top), 14 * (1 - arrive),
          () => crop("meno", introPage, screen)));
      }
      return;
    }
    light(t);
    const nudge = at(t, 37.1, 40.0) * (1 - at(t, 40.15, 41.03));
    const focus = at(t, 41.7, 43.55) * (1 - at(t, 50.96, 53.24));
    const move = .026 * nudge + .05 * focus;
    const introSrc = withCamera(introPage, 1 + move);
    const answerSrc = withCamera(choicePage, 1 + move);
    const selectedSrc = withCamera(selectedPage, 1 + move);
    const socratesSrc = withCamera(socratesPage, 1 + move);
    const gallerySrc = withCamera(galleryPage, 1 + .045 * at(t, 54.0, 57.56), .49, .47);
    const dest = screen;
    const answer = at(t, 40.78, 41.73);
    const select = at(t, 44.20, 44.54);
    const returnTo = at(t, 46.88, 47.79);
    const examples = at(t, 52.46, 53.51);

    if (examples === 1) {
      frame("gallery", dest, { source: gallerySrc, radius: 29 });
    } else if (returnTo === 1) {
      frame("socrates", dest, { source: socratesSrc, radius: 29 });
      replaceRegion("gallery", gallerySrc, dest, examples);
    } else if (answer === 1) {
      const name = select === 1 ? "answer-selected" : "answer";
      const src = select === 1 ? selectedSrc : answerSrc;
      frame(name, dest, { source: src, radius: 29 });
      if (select > 0 && select < 1) {
        const row = measured("answer-selected", "answer-selected-option-1", [834, 520, 649, 96]);
        clipped(dest, 28, () => crop("answer-selected", row, projectBox(row, selectedSrc, dest), select));
      }
      replaceRegion("socrates", socratesSrc, dest, returnTo);
    } else {
      frame("meno", dest, { source: introSrc, radius: 29 });
      replaceRegion("answer", answerSrc, dest, answer);
    }

    if (answer < 1) {
      quoteTint(t, introSrc, dest, "meno", "meno-speaker", [834, 385, 649, 382], 37.8, 39.08, 40.2);
      pointer(t, target("meno", "nextBeat", introSrc, dest), 40.35, 40.75);
    } else if (returnTo < 1) {
      pointer(t, target("answer", "answer", answerSrc, dest), 43.77, 44.19, 124, -68);
      pointer(t, target("answer-selected", "toSocrates", selectedSrc, dest), 46.56, 46.88);
    } else if (examples === 0) {
      quoteTint(t, socratesSrc, dest, "socrates", "socrates-speaker", [834, 626, 649, 283], 48.51, 49.77, 51.79);
    }
  }

  return { map, lesson };
}
