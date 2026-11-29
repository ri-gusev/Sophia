import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { writeScore } from "./score.mjs";
import { runTool } from "./media-tools.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
const work = join(here, "work");
const output = join(here, "output");
const launch = process.argv.includes("--launch");
const { DURATION, FPS, HEIGHT, REVIEW_MOMENTS, SAMPLE, WIDTH, makeTimeline } = await import(launch ? "./launch-timeline.mjs" : "./timeline.mjs");
const music = launch ? (await import("./launch-score.mjs")).writeLaunchScore : writeScore;
const { canvas, draw } = await makeTimeline();
const sample = process.argv.includes("--sample");
const firstFrame = sample ? Math.round(SAMPLE.start * FPS) : 0;
const lastFrame = sample ? Math.round(SAMPLE.end * FPS) : DURATION * FPS;
const frameCount = lastFrame - firstFrame;
const duration = frameCount / FPS;
const name = launch ? (sample ? "sophia-launch-pilot" : "sophia-promo-v3") : (sample ? "sophia-map-lesson-preview" : "sophia-promo");

async function credits() {
  if (!launch) return "Original instrumental score. Source and usage information in promo-video/README.md.";
  const { portraits } = JSON.parse(await readFile(join(work, "launch-atlas.json"), "utf8"));
  const sources = new Map();
  const lines = ["Sophia. Original instrumental score, 120 BPM. Images from the Sophia interface.",
    "Earth: Blue Marble: Next Generation, July 2004. Reto Stöckli, NASA Goddard Space Flight Center / NASA Earth Observatory.",
    "Atlas portraits (scaled and cropped inside circular markers). Source, credited artist and original license:"];
  for (const path of portraits) {
    const registry = path.includes("/early-medieval/") ? "EARLY_MEDIEVAL_SOURCES.md"
      : path.includes("/modern/") || path.endsWith("/descartes.jpg") ? "MODERN_SOURCES.md" : "README.md";
    if (!sources.has(registry)) sources.set(registry, await readFile(join(here, "../public/images/philosophers", registry), "utf8"));
    const name = path.split("/").at(-1);
    const row = sources.get(registry).split(/\r?\n/).find(row => row.startsWith("|") && row.includes(String.fromCharCode(96) + name + String.fromCharCode(96)));
    if (!row) throw new Error("Missing Atlas attribution for " + path);
    if (!lines.includes(row)) lines.push(row);
  }
  return lines.join("\n");
}

if (process.argv.includes("--stills")) {
  const where = join(work, launch ? "preview-v3" : sample ? "preview-sample" : "preview");
  await mkdir(where, { recursive: true });
  const moments = REVIEW_MOMENTS.filter(t => t * FPS >= firstFrame && t * FPS < lastFrame);
  for (const time of moments) {
    draw(Math.round(time * FPS));
    await writeFile(join(where, `${time.toFixed(2).padStart(5, "0")}.jpg`), await canvas.encode("jpeg", 94));
  }
  console.log(`Wrote ${moments.length} timeline preview frames.`);
} else {
  await mkdir(output, { recursive: true });
  const silent = join(work, `picture-${process.pid}.mp4`);
  const score = join(work, `score-${process.pid}.wav`);
  const temporary = join(output, `.${name}-${process.pid}.mp4`);
  const start = Date.now();
  let encoder;

  async function* frames() {
    for (let frame = 0; frame < frameCount; frame++) {
      draw(firstFrame + frame);
      yield canvas.data();
      if ((frame + 1) % 300 === 0) console.log(`Rendered ${frame + 1}/${frameCount} frames`);
    }
  }

  try {
    await music(score, DURATION);
    encoder = runTool("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${WIDTH}x${HEIGHT}`, "-framerate", String(FPS), "-i", "pipe:0",
      "-an", "-vf", "scale=out_color_matrix=bt709,setsar=1", "-c:v", "libx264", "-preset", "fast", "-crf", "14",
      "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
      "-frames:v", String(frameCount), silent,
    ], { stdio: ["pipe", "ignore", "inherit"] });
    await Promise.all([pipeline(Readable.from(frames()), encoder.child.stdin), encoder.done]);
    await runTool("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y", "-i", silent, "-ss", String(firstFrame / FPS), "-i", score,
      "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-ar", "48000",
      "-af", "loudnorm=I=-17:TP=-1.5:LRA=8", "-t", String(duration), "-movflags", "+faststart",
      "-metadata", launch ? "title=София — Искусство мыслить" : "title=София — Философствуй",
      "-metadata", "comment=" + await credits(),
      temporary,
    ]).done;
    await rename(temporary, join(launch && sample ? work : output, name + ".mp4"));
    console.log(`Exported ${frameCount} frames in ${((Date.now() - start) / 1000).toFixed(1)} s.`);
  } finally {
    if (encoder?.child.exitCode === null) encoder.child.kill();
    await Promise.all([silent, score, temporary].map(file => rm(file, { force: true })));
  }
}
