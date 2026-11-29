import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { once } from "node:events";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { runTool } from "./media-tools.mjs";
const launch = process.argv.includes("--launch");
const { DURATION, FPS, HEIGHT, REVIEW_MOMENTS, SAMPLE, WIDTH } = await import(launch ? "./launch-timeline.mjs" : "./timeline.mjs");

const sample = process.argv.includes("--sample");
const offset = sample ? SAMPLE.start : 0;
const frameCount = sample ? Math.round((SAMPLE.end - offset) * FPS) : DURATION * FPS;
const duration = frameCount / FPS;
const file = launch ? (sample ? "./work/sophia-launch-pilot.mp4" : "./output/sophia-promo-v3.mp4")
  : (sample ? "./output/sophia-map-lesson-preview.mp4" : "./output/sophia-promo.mp4");
const movie = fileURLToPath(new URL(file, import.meta.url));
const review = fileURLToPath(new URL(launch ? (sample ? "./work/review-v3-pilot/" : "./work/review-v3/") :
  (sample ? "./work/review-sample/" : "./work/review/"), import.meta.url));
await mkdir(review, { recursive: true });
const probe = runTool("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", movie],
  { stdio: ["ignore", "pipe", "inherit"] });
const [probeBuffer] = await Promise.all([
  (async () => {
    const chunks = [];
    for await (const chunk of probe.child.stdout) chunks.push(chunk);
    return Buffer.concat(chunks);
  })(), probe.done,
]);
const metadata = JSON.parse(probeBuffer.toString());
const video = metadata.streams.find(stream => stream.codec_type === "video");
const audio = metadata.streams.find(stream => stream.codec_type === "audio");
assert.equal(video.codec_name, "h264");
assert.equal(video.width, WIDTH);
assert.equal(video.height, HEIGHT);
assert.equal(video.sample_aspect_ratio, "1:1");
assert.equal(video.display_aspect_ratio, "16:9");
assert.equal(video.pix_fmt, "yuv420p");
assert.equal(video.avg_frame_rate, `${FPS}/1`);
assert.equal(video.r_frame_rate, `${FPS}/1`);
assert.equal(Number(video.nb_frames), frameCount);
assert.equal(Number(metadata.format.duration), duration);
assert.equal(audio.codec_name, "aac");
assert.equal(audio.channels, 2);
assert.equal(Number(audio.sample_rate), 48_000);
assert.ok(Math.abs(Number(audio.duration) - duration) < .03);
if (launch) {
  assert.equal(Number(video.duration), duration);
  assert.equal(Number(audio.duration), duration);
  assert.equal(video.color_space, "bt709");
  assert.match(metadata.format.tags.comment, /NASA Earth Observatory/);
  assert.match(metadata.format.tags.comment, /Sailko/);
}
await writeFile(join(review, "ffprobe.json"), JSON.stringify(metadata, null, 2));

const scan = runTool("ffmpeg", [
  "-hide_banner", "-nostats", "-xerror", "-i", movie, "-vf", "blackdetect=d=0.1:pix_th=0.06", "-af",
  "astats=metadata=0:reset=0,silencedetect=n=-48dB:d=0.9", "-f", "null", "-",
], { stdio: ["ignore", "ignore", "pipe"] });
scan.child.stderr.setEncoding("utf8");
let diagnostics = "";
scan.child.stderr.on("data", chunk => { diagnostics += chunk; });
await Promise.all([once(scan.child.stderr, "end"), scan.done]);
assert.doesNotMatch(diagnostics, /black_start:|silence_start:/);
await writeFile(join(review, "decode.txt"), diagnostics);
console.log(`Full decode passed: ${WIDTH}×${HEIGHT}, H.264 60 FPS, ${duration} s, ${video.nb_frames} frames, AAC stereo.`);

const moments = REVIEW_MOMENTS.filter(t => t >= offset && t < offset + duration);
const columns = 4;
const thumbWidth = 440;
const thumbHeight = 247;
const cellHeight = 278;
const sheet = createCanvas(columns * thumbWidth, Math.ceil(moments.length / columns) * cellHeight);
const ctx = sheet.getContext("2d");
ctx.fillStyle = "#1d3028";
ctx.fillRect(0, 0, sheet.width, sheet.height);
for (const [index, time] of moments.entries()) {
  const file = join(review, `${time.toFixed(2).padStart(5, "0")}.png`);
  await runTool("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(time - offset), "-i", movie,
    "-frames:v", "1", file]).done;
  const img = await loadImage(file);
  const x = index % columns * thumbWidth;
  const y = Math.floor(index / columns) * cellHeight;
  ctx.drawImage(img, x, y, thumbWidth, thumbHeight);
  ctx.fillStyle = "#f2f1e4";
  ctx.font = "16px Arial";
  ctx.fillText(`${time.toFixed(2)} s`, x + 12, y + 267);
}
await writeFile(join(review, "contact-sheet.jpg"), await sheet.encode("jpeg", 92));
if (launch && !sample) {
  const still = await loadImage(join(review, "01.62.png"));
  const poster = createCanvas(WIDTH, HEIGHT);
  poster.getContext("2d").drawImage(still, 0, 0);
  await writeFile(fileURLToPath(new URL("./output/sophia-promo-v3-poster.jpg", import.meta.url)), await poster.encode("jpeg", 95));
}
console.log(`Extracted ${moments.length} frames from the encoded MP4 for visual review.`);
