import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function binary(name) {
  const override = process.env[`SOPHIA_PROMO_${name.toUpperCase()}`];
  if (override) return override;
  const local = {
    ffmpeg: "../artifacts/sophia-demo-tools/ffmpeg-installer-win32-x64-4.1.0/package/ffmpeg.exe",
    ffprobe: "../artifacts/sophia-demo-tools/ffprobe-installer-win32-x64-5.1.0/package/ffprobe.exe",
  };
  const preferred = fileURLToPath(new URL(local[name], import.meta.url));
  return existsSync(preferred) ? preferred : name;
}

export function runTool(name, args, { stdio = "inherit" } = {}) {
  const child = spawn(binary(name), args, { stdio, windowsHide: true });
  const done = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", code => {
      if (code === 0) resolve();
      else reject(new Error(`${name} exited with status ${code}.`));
    });
  });
  return { child, done };
}
