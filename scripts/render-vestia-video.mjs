import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import sharp from "sharp";

// No screen recording or wall-clock animation: every frame is sampled from renderAt(t).
const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;
const DURATION = 16;
const FRAMES = FPS * DURATION;
const SAMPLE_RATE = 44_100;

function options(args) {
  const result = { siteDir: join(ROOT, "vestia"), out: join(ROOT, "exports", "vestia-demo.mp4"), check: false };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--check") result.check = true;
    else if (arg === "--site-dir" && args[index + 1]) result.siteDir = resolve(args[++index]);
    else if (arg === "--out" && args[index + 1]) result.out = resolve(args[++index]);
    else if (arg === "--help") {
      console.log("node scripts/render-vestia-video.mjs [--site-dir vestia] [--out exports/vestia-demo.mp4] [--check]");
      console.log("Default: export 480 deterministic frames with original synthesized music. --check: verify readiness and determinism, save poster/contact sheet only.");
      process.exit(0);
    } else throw new Error(`Unknown or incomplete argument: ${arg}`);
  }
  if (extname(result.out).toLowerCase() !== ".mp4") throw new Error("Output must have an .mp4 extension.");
  return result;
}

function midi(note) { return 440 * 2 ** ((note - 69) / 12); }

/** Original six-bar, 90 BPM instrumental. No samples or third-party recordings. */
export function synthesizeScore() {
  const count = DURATION * SAMPLE_RATE;
  const left = new Float32Array(count);
  const right = new Float32Array(count);
  const beat = 60 / 90;
  const tau = 2 * Math.PI;
  const chords = [[48, 60, 64, 67, 71], [45, 57, 60, 64, 67], [41, 53, 57, 60, 64], [43, 55, 59, 62, 64], [38, 50, 53, 57, 60], [43, 55, 59, 62, 65]];
  function tone(start, duration, note, gain, pan = 0, kind = "keys") {
    const from = Math.max(0, Math.round(start * SAMPLE_RATE));
    const to = Math.min(count, Math.round((start + duration) * SAMPLE_RATE));
    const frequency = midi(note);
    const gainL = Math.sqrt((1 - pan) / 2);
    const gainR = Math.sqrt((1 + pan) / 2);
    for (let sample = from; sample < to; sample++) {
      const t = (sample - from) / SAMPLE_RATE;
      const tail = Math.min(1, Math.max(0, (duration - t) / 0.22));
      const attack = Math.min(1, t / (kind === "pad" ? 0.16 : 0.009));
      const envelope = kind === "pad" ? attack * tail * 0.75 : attack * tail * Math.exp(-t / (kind === "bass" ? 0.30 : 0.65));
      const phase = tau * frequency * t;
      const wave = kind === "pad"
        ? Math.sin(phase + 0.10 * Math.sin(tau * 0.6 * t)) + 0.13 * Math.sin(phase * 2)
        : Math.sin(phase) + 0.22 * Math.sin(phase * 2) * Math.exp(-t * 4) + 0.06 * Math.sin(phase * 3);
      const value = gain * envelope * wave;
      left[sample] += value * gainL;
      right[sample] += value * gainR;
    }
  }
  let noiseState = 0x56455354;
  const noise = () => {
    noiseState ^= noiseState << 13;
    noiseState ^= noiseState >>> 17;
    noiseState ^= noiseState << 5;
    return (noiseState >>> 0) / 0x80000000 - 1;
  };
  function percussion(start, kind, gain) {
    const from = Math.round(start * SAMPLE_RATE);
    const duration = kind === "kick" ? 0.26 : kind === "brush" ? 0.15 : 0.055;
    const to = Math.min(count, from + Math.round(duration * SAMPLE_RATE));
    let previousNoise = 0;
    for (let sample = from; sample < to; sample++) {
      const t = (sample - from) / SAMPLE_RATE;
      const n = noise();
      const high = n - previousNoise;
      previousNoise = n;
      const value = kind === "kick"
        ? Math.sin(tau * (43 * t + 2.8 * (1 - Math.exp(-t / 0.022)))) * Math.exp(-t / 0.065)
        : (kind === "brush" ? 0.55 * high + 0.15 * Math.sin(tau * 180 * t) : high) * Math.exp(-t / (kind === "brush" ? 0.036 : 0.012));
      left[sample] += gain * value * 0.72;
      right[sample] += gain * value * 0.68;
    }
  }
  chords.forEach((chord, bar) => {
    const start = bar * beat * 4;
    chord.slice(1).forEach((note, index) => tone(start, beat * 4 + 0.25, note, 0.045, (index - 1.5) * 0.3, "pad"));
    for (let step = 0; step < 8; step++) {
      const note = chord[1 + step % 4] + 12;
      tone(start + step * beat / 2, 0.95, note, step % 2 ? 0.030 : 0.040, step % 2 ? 0.35 : -0.35);
    }
    tone(start, beat * 1.8, chord[0], 0.10, -0.05, "bass");
    tone(start + beat * 2.5, beat * 1.25, chord[0] + 7, 0.07, 0.05, "bass");
    for (let step = 0; step < 4; step++) {
      percussion(start + step * beat, step % 2 ? "brush" : "kick", step % 2 ? 0.045 : 0.10);
      percussion(start + step * beat + beat / 2, "hat", 0.018);
    }
  });
  let peak = 0;
  for (let i = 0; i < count; i++) {
    const fade = Math.min(1, i / (SAMPLE_RATE * 0.15), (count - 1 - i) / (SAMPLE_RATE * 0.50));
    left[i] *= fade;
    right[i] *= fade;
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  const dataLength = count * 4;
  const wav = Buffer.alloc(44 + dataLength);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + dataLength, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24); wav.writeUInt32LE(SAMPLE_RATE * 4, 28);
  wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(dataLength, 40);
  const scale = peak > 0 ? 0.72 / peak : 0;
  for (let i = 0; i < count; i++) {
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, left[i] * scale)) * 32767), 44 + i * 4);
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, right[i] * scale)) * 32767), 46 + i * 4);
  }
  return wav;
}

async function staticServer(directory) {
  const root = resolve(directory);
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff" };
  const server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname);
      const segments = pathname.split("/");
      if (segments.some((segment) => segment.startsWith("."))) throw new Error("Hidden path");
      const file = resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
      if (!file.startsWith(root + sep)) throw new Error("Outside site root");
      const data = await readFile(file);
      res.writeHead(200, { "Content-Type": types[extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" });
      res.end(data);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
    }
  });
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

function childResult(command, args) {
  return new Promise((resolveResult, reject) => {
    const process = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const stdout = [];
    let stderr = "";
    process.stdout.on("data", (data) => stdout.push(data));
    process.stderr.on("data", (data) => { stderr = (stderr + data.toString()).slice(-12_000); });
    process.once("error", reject);
    process.once("close", (code) => code === 0 ? resolveResult(Buffer.concat(stdout).toString()) : reject(new Error(`${command} exited ${code}: ${stderr}`)));
  });
}

async function render(page, milliseconds) {
  await page.evaluate(async (time) => {
    await window.VESTIA.renderAt(time);
    // Selection updates may insert fresh thumbnails even when their URLs are cached.
    // Await their decoding rather than sampling a partially painted browser frame.
    await Promise.all([...document.images].map((image) => image.decode()));
  }, milliseconds);
  return page.screenshot({ type: "png", animations: "disabled", caret: "hide", scale: "css" });
}

async function verifyDeterminism(page, outDir) {
  const first = await render(page, 7350);
  await render(page, 12_650);
  const repeated = await render(page, 7350);
  const hash = (buffer) => createHash("sha256").update(buffer).digest("hex");
  if (hash(first) !== hash(repeated)) {
    await writeFile(join(outDir, "vestia-determinism-first.png"), first);
    await writeFile(join(outDir, "vestia-determinism-repeated.png"), repeated);
    throw new Error("renderAt(t) is not deterministic: revisiting 7350 ms produced a different image. Comparison images saved beside the output.");
  }
  console.log("PASS: renderAt(t) is deterministic after seeking backwards.");
}

async function makeReviewImages(page, outDir) {
  const times = [0, 2500, 4500, 6500, 8500, 10_500, 12_500, 15_000];
  const tiles = [];
  for (const time of times) {
    const frame = await render(page, time);
    if (time === 10_500) await writeFile(join(outDir, "vestia-poster.png"), frame);
    const tile = await sharp(frame).resize(480, 270).png().toBuffer();
    tiles.push({ input: tile, left: (tiles.length % 4) * 480, top: Math.floor(tiles.length / 4) * 270 });
  }
  await sharp({ create: { width: WIDTH, height: 540, channels: 3, background: "#eeeae2" } }).composite(tiles).png().toFile(join(outDir, "vestia-contact-sheet.png"));
}

async function main() {
  const settings = options(process.argv.slice(2));
  await access(join(settings.siteDir, "index.html"));
  const outDir = resolve(settings.out, "..");
  await mkdir(outDir, { recursive: true });
  const { server, origin } = await staticServer(settings.siteDir);
  let browser;
  let encoder;
  let encoderDone;
  const pageErrors = [];
  const failedAssets = [];
  try {
    browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--force-color-profile=srgb", "--hide-scrollbars"] });
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, locale: "en-US", timezoneId: "UTC", reducedMotion: "reduce" });
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("response", (response) => { if (!response.ok() && !response.url().endsWith("favicon.ico")) failedAssets.push(`${response.status()} ${response.url()}`); });
    await page.goto(`${origin}/?demo=1&capture=1`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => typeof window.VESTIA?.renderAt === "function" && window.VESTIA_READY, { timeout: 30_000 });
    await page.evaluate(async () => {
      await window.VESTIA_READY;
      await document.fonts.ready;
      await Promise.all([...document.images].map(async (image) => {
        if (!image.complete || !image.naturalWidth) await image.decode();
        if (!image.naturalWidth) throw new Error(`Image did not load: ${image.getAttribute("src")}`);
      }));
    });
    await page.addStyleTag({ content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}html,body{overflow:hidden!important}" });
    if (pageErrors.length || failedAssets.length) throw new Error(`Page failed to initialize: ${[...pageErrors, ...failedAssets].join("; ")}`);
    await verifyDeterminism(page, outDir);
    await makeReviewImages(page, outDir);
    if (settings.check) {
      console.log(`PASS: page and image preload checks. Review images saved in ${outDir}`);
      return;
    }
    const scorePath = join(outDir, "vestia-score.wav");
    await writeFile(scorePath, synthesizeScore());
    let encoderError = "";
    encoder = spawn("ffmpeg", ["-hide_banner", "-loglevel", "warning", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-vcodec", "png", "-i", "pipe:0", "-i", scorePath, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS), "-frames:v", String(FRAMES), "-c:a", "aac", "-b:a", "192k", "-t", String(DURATION), "-movflags", "+faststart", settings.out], { stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
    encoder.stderr.on("data", (data) => { encoderError = (encoderError + data.toString()).slice(-16_000); });
    // Keep EPIPE attached so an ffmpeg startup/encoding failure is reported cleanly.
    let inputError;
    encoder.stdin.on("error", (error) => { inputError = error; });
    encoderDone = new Promise((resolveDone, reject) => {
      encoder.once("error", reject);
      encoder.once("close", (code) => code === 0 ? resolveDone() : reject(new Error(`ffmpeg exited ${code}: ${encoderError}`)));
    });
    // Attach a handler immediately; the awaited error is still propagated below.
    encoderDone.catch(() => {});
    for (let frame = 0; frame < FRAMES; frame++) {
      if (inputError) throw new Error(`ffmpeg input closed: ${inputError.message}. ${encoderError}`);
      if (encoder.exitCode !== null) throw new Error(`ffmpeg stopped early: ${encoderError}`);
      const png = await render(page, frame * 1000 / FPS);
      if (!encoder.stdin.write(png)) await once(encoder.stdin, "drain");
      if ((frame + 1) % FPS === 0) console.log(`Captured ${frame + 1}/${FRAMES} frames (${(frame + 1) / FPS}s).`);
    }
    encoder.stdin.end();
    await encoderDone;
    if (pageErrors.length || failedAssets.length) throw new Error(`Page errors during capture: ${[...pageErrors, ...failedAssets].join("; ")}`);
    const probe = JSON.parse(await childResult("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,nb_read_frames,duration,sample_rate,channels:format=duration", "-of", "json", settings.out]));
    const video = probe.streams.find((stream) => stream.codec_type === "video");
    const audio = probe.streams.find((stream) => stream.codec_type === "audio");
    if (!video || video.width !== WIDTH || video.height !== HEIGHT || Number(video.nb_read_frames) !== FRAMES || video.r_frame_rate !== "30/1" || Math.abs(Number(probe.format.duration) - DURATION) > 0.035 || !audio) {
      throw new Error(`Unexpected video metadata: ${JSON.stringify(probe)}`);
    }
    const report = {
      video: settings.out, width: WIDTH, height: HEIGHT, frames: FRAMES, fps: FPS,
      duration: Number(probe.format.duration), videoCodec: video.codec_name,
      audioCodec: audio.codec_name, music: "Original synthesized six-bar 90 BPM instrumental; no sampled or third-party recordings.",
      rendering: "480 independent renderAt(t) samples, PNG pipe to ffmpeg; no screen recording.",
      actionTimesMs: [2000, 4000, 6000, 8000, 10_000, 12_000, 14_000],
      pageErrors, failedAssets,
    };
    await writeFile(join(outDir, "vestia-video-report.json"), JSON.stringify(report, null, 2) + "\n");
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (encoder && encoder.exitCode === null) {
      encoder.stdin.destroy();
      encoder.kill();
      await encoderDone?.catch(() => {});
    }
    await browser?.close();
    await new Promise((resolveClose) => server.close(resolveClose));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
