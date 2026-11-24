import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { synthesizeScore } from "./render-vestia-video.mjs";

// Capture the actual React /experience route. No replacement page or live registration.
const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;
const DURATION = 48;
const FRAMES = FPS * DURATION;
const SAMPLE_RATE = 44_100;
const VIDEO_JPEG_QUALITY = 98;
const REVIEW_TIMES = [0, 3500, 6500, 8000, 10_500, 13_500, 17_000, 20_000, 23_000, 27_000, 31_000, 34_500, 37_500, 39_500, 41_500, 46_500];
const KEYFRAMES = new Map([[3500, "registration"], [13_500, "photos"], [17_000, "model"], [23_000, "complete"], [37_500, "assistant"], [46_500, "final"]]);
// Chromium can round a handful of antialiased corner pixels by one 8-bit level.
// State remains exact; tolerate only these bounded, recorded raster differences.
const RASTER_TOLERANCE = { differentPixels: 8, maxChannelDelta: 1 };

function parseOptions(args) {
  const settings = { origin: "http://127.0.0.1:5173", out: join(ROOT, "exports", "kiki-experience.mp4"), check: false };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--check") settings.check = true;
    else if (arg === "--origin" && args[index + 1]) settings.origin = args[++index];
    else if (arg === "--out" && args[index + 1]) settings.out = resolve(args[++index]);
    else if (arg === "--help") {
      console.log("node scripts/render-kiki-experience.mjs [--origin http://127.0.0.1:5173] [--out exports/kiki-experience.mp4] [--check]");
      console.log("Default: sample the native React /experience?capture=1 route into 1440 frames, 48 seconds at 30fps, with original music.");
      console.log("--check: verify the bridge, reversible timeline, image readiness and errors; save review images/JSON without exporting MP4.");
      process.exit(0);
    } else throw new Error(`Unknown or incomplete argument: ${arg}`);
  }
  const origin = new URL(settings.origin);
  if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password)
    throw new Error("--origin must be an HTTP(S) origin without embedded credentials.");
  settings.origin = origin.origin;
  if (extname(settings.out).toLowerCase() !== ".mp4") throw new Error("--out must use the .mp4 extension.");
  return settings;
}

function visibleUrl(value) {
  try { const url = new URL(value); return `${url.origin}${url.pathname}`; }
  catch { return "unavailable URL"; }
}

/** Reuse the original instrumental three times; final sample fades to zero. */
export function synthesizeExperienceScore() {
  const source = synthesizeScore();
  if (source.toString("ascii", 0, 4) !== "RIFF" || source.readUInt16LE(22) !== 2 || source.readUInt32LE(24) !== SAMPLE_RATE || source.readUInt16LE(34) !== 16)
    throw new Error("The original score must be stereo 44.1kHz PCM16 WAV.");
  const original = source.subarray(44);
  const samples = DURATION * SAMPLE_RATE;
  const bytes = samples * 4;
  const wav = Buffer.alloc(44 + bytes);
  source.copy(wav, 0, 0, 44);
  wav.writeUInt32LE(36 + bytes, 4);
  wav.writeUInt32LE(bytes, 40);
  for (let offset = 0; offset < bytes; offset += original.length)
    original.copy(wav, 44 + offset, 0, Math.min(original.length, bytes - offset));
  const fadeSamples = Math.round(SAMPLE_RATE * 0.65);
  for (let sample = samples - fadeSamples; sample < samples; sample++) {
    const gain = (samples - 1 - sample) / fadeSamples;
    for (let channel = 0; channel < 2; channel++) {
      const offset = 44 + sample * 4 + channel * 2;
      wav.writeInt16LE(Math.round(wav.readInt16LE(offset) * gain), offset);
    }
  }
  return wav;
}

function run(command, args) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const stdout = [];
    let stderr = "";
    child.stdout.on("data", (data) => stdout.push(data));
    child.stderr.on("data", (data) => { stderr = (stderr + data.toString()).slice(-16_000); });
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolveResult(Buffer.concat(stdout).toString()) : reject(new Error(`${command} exited ${code}: ${stderr}`)));
  });
}

async function render(page, milliseconds) {
  const state = await page.evaluate(async (time) => {
    await window.KIKI_EXPERIENCE.renderAt(time);
    await document.fonts.ready;
    await Promise.all([...document.images].map(async (image) => {
      await image.decode();
      if (!image.naturalWidth) throw new Error(`Missing image: ${image.getAttribute("src")}`);
    }));
    // Flush committed React styles through the compositor without advancing app time.
    await new Promise((resolvePaint) => requestAnimationFrame(() => requestAnimationFrame(resolvePaint)));
    const value = window.KIKI_EXPERIENCE.getState();
    if (!value || typeof value.phase !== "string" || !("look" in value))
      throw new Error("KIKI_EXPERIENCE.getState() must return a phase string and a look property.");
    return value;
  }, milliseconds);
  const png = await page.screenshot({ type: "png", animations: "disabled", caret: "hide", scale: "css" });
  return { png, state };
}

async function renderVideoFrame(page, milliseconds) {
  // The native bridge already commits React and awaits newly inserted image.decode().
  // Lossless PNG is retained for QA; high-quality JPEG avoids redundant PNG compression
  // across 1440 video samples without omitting frames or changing the timeline.
  await page.evaluate((time) => window.KIKI_EXPERIENCE.renderAt(time), milliseconds);
  return page.screenshot({ type: "jpeg", quality: VIDEO_JPEG_QUALITY, animations: "disabled", caret: "hide", scale: "css" });
}

async function verifyDeterminism(page, paths) {
  const results = [];
  for (const milliseconds of [3500, 11_500, 28_500, 34_500, 40_500, 46_500]) {
    const first = await render(page, milliseconds);
    await render(page, milliseconds < 40_000 ? 47_000 : 1000);
    const repeated = await render(page, milliseconds);
    const hash = (value) => createHash("sha256").update(value).digest("hex");
    const pixelsMatch = hash(first.png) === hash(repeated.png);
    const stateMatches = JSON.stringify(first.state) === JSON.stringify(repeated.state);
    let differentPixels = 0;
    let maxChannelDelta = 0;
    if (!pixelsMatch) {
      const images = await Promise.all([first.png, repeated.png].map((png) => sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
      if (images[0].info.width !== images[1].info.width || images[0].info.height !== images[1].info.height)
        throw new Error("Determinism comparison image dimensions changed.");
      const [a, b] = images.map((image) => image.data);
      for (let offset = 0; offset < a.length; offset += 4) {
        let delta = 0;
        for (let channel = 0; channel < 4; channel++) delta = Math.max(delta, Math.abs(a[offset + channel] - b[offset + channel]));
        if (delta) differentPixels++;
        maxChannelDelta = Math.max(maxChannelDelta, delta);
      }
    }
    const withinRasterTolerance = differentPixels <= RASTER_TOLERANCE.differentPixels && maxChannelDelta <= RASTER_TOLERANCE.maxChannelDelta;
    if (!withinRasterTolerance || !stateMatches) {
      await writeFile(`${paths.prefix}-determinism-${milliseconds}-first.png`, first.png);
      await writeFile(`${paths.prefix}-determinism-${milliseconds}-repeated.png`, repeated.png);
      await writeFile(`${paths.prefix}-determinism-${milliseconds}.json`, JSON.stringify({ pixelsMatch, stateMatches, differentPixels, maxChannelDelta, tolerance: RASTER_TOLERANCE, firstState: first.state, repeatedState: repeated.state }, null, 2));
      throw new Error(`Native React timeline is not deterministic at ${milliseconds} ms (pixels=${pixelsMatch}, state=${stateMatches}); comparison images were saved beside the output.`);
    }
    results.push({ timeMs: milliseconds, phase: first.state.phase, sha256: hash(first.png), repeatedSha256: hash(repeated.png), exactPixels: pixelsMatch, exactState: stateMatches, differentPixels, maxChannelDelta, tolerance: RASTER_TOLERANCE });
  }
  console.log(`PASS: ${results.length} native React phases have exact seek state and repeatable pixels (at most ${RASTER_TOLERANCE.differentPixels} antialiased pixels, channel delta <=${RASTER_TOLERANCE.maxChannelDelta}).`);
  return results;
}

async function review(page, paths) {
  const tiles = [];
  const snapshots = [];
  const overflows = [];
  const capturedOverflowPhases = new Set();
  for (const milliseconds of REVIEW_TIMES) {
    const { png, state } = await render(page, milliseconds);
    const phase = KEYFRAMES.get(milliseconds);
    if (phase) await writeFile(`${paths.prefix}-${phase}.png`, png);
    if (milliseconds === 46_500) await writeFile(paths.poster, png);
    const tile = await sharp(png).resize(480, 270).png().toBuffer();
    tiles.push({ input: tile, left: tiles.length % 4 * 480, top: Math.floor(tiles.length / 4) * 270 });
    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
    }));
    if (layout.scrollWidth > WIDTH + 1 || layout.scrollHeight > HEIGHT + 1) {
      overflows.push({ timeMs: milliseconds, phase: state.phase, ...layout });
      if (!capturedOverflowPhases.has(state.phase)) {
        capturedOverflowPhases.add(state.phase);
        await writeFile(`${paths.prefix}-overflow-${milliseconds}.png`, png);
      }
    }
    snapshots.push({ timeMs: milliseconds, state, layout });
  }
  await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: "#edece5" } }).composite(tiles).png().toFile(paths.contactSheet);
  await writeFile(`${paths.prefix}-layout-check.json`, JSON.stringify({ snapshots, overflows }, null, 2) + "\n");
  if (overflows.length)
    throw new Error(`Page overflows the capture canvas at ${overflows.map((item) => `${item.timeMs}ms (${item.phase}, ${item.scrollWidth}x${item.scrollHeight})`).join(", ")}. Contact sheet and layout-check JSON were saved.`);
  console.log("PASS: all 16 review times fit the 1920x1080 viewport.");
  return snapshots;
}

async function main() {
  const settings = parseOptions(process.argv.slice(2));
  const directory = dirname(settings.out);
  const prefix = join(directory, basename(settings.out, ".mp4"));
  const paths = {
    prefix, video: settings.out, score: `${prefix}-score.wav`, poster: `${prefix}-poster.png`,
    contactSheet: `${prefix}-contact-sheet.png`, report: `${prefix}-report.json`, check: `${prefix}-check.json`,
  };
  await mkdir(directory, { recursive: true });
  const url = new URL("/experience", settings.origin);
  url.searchParams.set("capture", "1");
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--force-color-profile=srgb", "--hide-scrollbars"] });
  let encoder;
  let encoderDone;
  const errors = { console: [], page: [], assets: [], requests: [], blockedMutations: [] };
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, locale: "zh-TW", timezoneId: "Asia/Taipei", reducedMotion: "reduce" });
    page.setDefaultTimeout(30_000);
    page.on("pageerror", (error) => errors.page.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.console.push(message.text()); });
    page.on("response", (response) => {
      if (!response.ok() && !response.url().endsWith("favicon.ico")) errors.assets.push(`${response.status()} ${visibleUrl(response.url())}`);
    });
    page.on("requestfailed", (request) => errors.requests.push(`${request.method()} ${visibleUrl(request.url())}: ${request.failure()?.errorText}`));
    // This capture must never sign up with Supabase or mutate a real backend.
    await page.route("**/*", async (route) => {
      const request = route.request();
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) {
        errors.blockedMutations.push(`${request.method()} ${visibleUrl(request.url())}`);
        await route.abort("blockedbyclient");
      } else await route.continue();
    });
    await page.goto(url.href, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForFunction(() => typeof window.KIKI_EXPERIENCE?.renderAt === "function" && typeof window.KIKI_EXPERIENCE?.getState === "function" && window.KIKI_EXPERIENCE_READY, undefined, { timeout: 30_000 });
    await page.evaluate(async () => { await window.KIKI_EXPERIENCE_READY; await document.fonts.ready; });
    await page.addStyleTag({ content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}" });
    function assertClean() {
      if (Object.values(errors).some((items) => items.length)) throw new Error(`Capture encountered page/network errors: ${JSON.stringify(errors)}`);
    }
    assertClean();
    const snapshots = await review(page, paths);
    const determinism = await verifyDeterminism(page, paths);
    assertClean();
    const baseReport = {
      source: url.href, nativeReactPage: true, width: WIDTH, height: HEIGHT, duration: DURATION, fps: FPS, frames: FRAMES,
      renderedBy: "KIKI_EXPERIENCE.renderAt(t), independently sampled native React frames; not screen recording or a replacement website.",
      reviewImageFormat: "Lossless PNG",
      determinism, snapshots, errors, files: paths,
    };
    await writeFile(paths.check, JSON.stringify({ ...baseReport, mode: "check", verified: true }, null, 2) + "\n");
    if (settings.check) {
      console.log(JSON.stringify({ check: paths.check, poster: paths.poster, contactSheet: paths.contactSheet, verified: true }, null, 2));
      return;
    }
    await writeFile(paths.score, synthesizeExperienceScore());
    let encoderLog = "";
    let inputError;
    encoder = spawn("ffmpeg", [
      "-hide_banner", "-loglevel", "warning", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-vcodec", "mjpeg", "-i", "pipe:0",
      "-i", paths.score, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
      "-r", String(FPS), "-frames:v", String(FRAMES), "-c:a", "aac", "-b:a", "192k", "-t", String(DURATION), "-movflags", "+faststart", paths.video,
    ], { stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
    encoder.stderr.on("data", (data) => { encoderLog = (encoderLog + data.toString()).slice(-16_000); });
    encoder.stdin.on("error", (error) => { inputError = error; });
    encoderDone = new Promise((resolveDone, reject) => {
      encoder.once("error", reject);
      encoder.once("close", (code) => code === 0 ? resolveDone() : reject(new Error(`ffmpeg exited ${code}: ${encoderLog}`)));
    });
    encoderDone.catch(() => {});
    for (let frame = 0; frame < FRAMES; frame++) {
      if (inputError || encoder.exitCode !== null)
        throw new Error(`ffmpeg input ended before capture finished: ${inputError?.message || encoderLog}`);
      const frameBytes = await renderVideoFrame(page, frame * 1000 / FPS);
      if (!encoder.stdin.write(frameBytes)) await Promise.race([
        once(encoder.stdin, "drain"),
        encoderDone.then(() => { throw new Error("ffmpeg ended before all frames were submitted."); }),
      ]);
      if ((frame + 1) % (FPS * 2) === 0) console.log(`Captured ${frame + 1}/${FRAMES} frames (${(frame + 1) / FPS}/${DURATION}s).`);
    }
    encoder.stdin.end();
    await encoderDone;
    assertClean();
    const probe = JSON.parse(await run("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,nb_read_frames,duration,sample_rate,channels:format=duration,size", "-of", "json", paths.video]));
    const video = probe.streams.find((stream) => stream.codec_type === "video");
    const audio = probe.streams.find((stream) => stream.codec_type === "audio");
    if (!video || video.width !== WIDTH || video.height !== HEIGHT || video.r_frame_rate !== "30/1" || Number(video.nb_read_frames) !== FRAMES || !audio || audio.channels !== 2 || Math.abs(Number(probe.format.duration) - DURATION) > 0.035 || Math.abs(Number(audio.duration) - DURATION) > 0.035)
      throw new Error(`Unexpected MP4 metadata: ${JSON.stringify(probe)}`);
    const report = {
      ...baseReport, mode: "export", verified: true, probe,
      frameInput: { format: "JPEG", quality: VIDEO_JPEG_QUALITY, ffmpegCodec: "mjpeg", independentlySampledFrames: FRAMES },
      videoEncoding: { codec: "libx264", preset: "veryfast", crf: 18, pixelFormat: "yuv420p" },
      videoBytes: (await stat(paths.video)).size,
      music: "Original 90 BPM synthesized instrumental reused in three 16-second sections, with final fade-out; no third-party samples.",
    };
    await writeFile(paths.report, JSON.stringify(report, null, 2) + "\n");
    console.log(JSON.stringify({ video: paths.video, report: paths.report, bytes: report.videoBytes, duration: DURATION, frames: FRAMES, fps: FPS, videoCodec: video.codec_name, audioCodec: audio.codec_name, verified: true }, null, 2));
  } finally {
    if (encoder && encoder.exitCode === null) {
      encoder.stdin.destroy(); encoder.kill();
      await encoderDone?.catch(() => {});
    }
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
