// Frame-time primitives used by both Sophia trailers.
export const palette = {
  white: "#f8faf7", mint: "#bcefe0", lavender: "#d9ddf8", ink: "#293b3c",
  green: "#3e6351", logoDot: "#658b70", reading: "#fafcf9", dark: "#182d29",
};

export const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const progress = (time, start, end) => clamp((time - start) / (end - start));
export const ease = x => x ** 3 * (10 + x * (-15 + 6 * x));
export const at = (time, start, end) => ease(progress(time, start, end));
export const mix = (a, b, p) => a + (b - a) * p;
export const camera = (a, b, p) => ({ x: mix(a.x, b.x, p), y: mix(a.y, b.y, p), z: mix(a.z, b.z, p) });
export const point = (rect, x = 0.5, y = 0.5) => ({ x: rect.x + rect.width * x, y: rect.y + rect.height * y });
export const rectangle = (a, b, p) => ({
  x: mix(a.x, b.x, p), y: mix(a.y, b.y, p),
  width: mix(a.width, b.width, p),
  height: mix(a.height, b.height, p),
});

export function spring(p) {
  if (p >= 1) return 1;
  return 1 - Math.exp(-7.5 * p) * (Math.cos(8 * p) + 0.9375 * Math.sin(8 * p));
}

export function cursorPath(from, to, p, bend) {
  return { x: mix(from.x, to.x, p), y: mix(from.y, to.y, p) - Math.sin(Math.PI * p) * bend };
}

export function createMotionDrawing(ctx, width, height) {
  function layer(opacity, draw) {
    if (opacity <= 0) return;
    ctx.save();
    try {
      ctx.globalAlpha *= clamp(opacity);
      draw();
    } finally {
      ctx.restore();
    }
  }

  function solid(color, x = 0, y = 0, w = width, h = height) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function glow(x, y, radius, color) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, color.slice(0, 7) + "00");
    solid(gradient);
  }

  function world(current, anchor, ratio, draw) {
    ctx.save();
    try {
      ctx.scale(ratio, ratio);
      ctx.translate(anchor.x, anchor.y);
      ctx.scale(current.z, current.z);
      ctx.translate(-current.x, -current.y);
      draw();
    } finally {
      ctx.restore();
    }
  }

  function cursor(p, opacity, click = -1) {
    layer(opacity, () => {
      ctx.translate(p.x, p.y);
      if (click >= 0 && click < 1) {
        ctx.beginPath();
        ctx.arc(1.5, 1.5, 6 + 19 * ease(click), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(105, 160, 135, ${0.62 * (1 - click)})`;
        ctx.lineWidth = 1.9;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 19);
      ctx.lineTo(4.7, 14.7);
      ctx.lineTo(8.7, 22);
      ctx.lineTo(12, 20.3);
      ctx.lineTo(8.2, 13);
      ctx.lineTo(14.5, 12.7);
      ctx.closePath();
      ctx.shadowColor = "#182d2950";
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1.4;
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineJoin = "round";
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    });
  }

  return { layer, solid, glow, world, cursor };
}
