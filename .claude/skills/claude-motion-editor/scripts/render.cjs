#!/usr/bin/env node
// Renders an HTML animation to MP4, frame by frame, so timing never depends on machine speed.
// The page must define window.seek(seconds) and draw that exact moment (no CSS animations or timers).
// Usage: node render.cjs scene.html out.mp4 --dur 8 [--fps 30] [--size 1080x1920] [--audio voice.wav] [--from 0]
const { spawn } = require('child_process');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const [html, out, ...rest] = process.argv.slice(2);
const opt = { dur: '', fps: '30', size: '1080x1920', audio: '', from: '0' };
for (let i = 0; i < rest.length; i += 2) {
  const key = rest[i].replace(/^--/, '');
  if (!(key in opt) || rest[i + 1] === undefined) fail(`Bad option: ${rest[i]}`);
  opt[key] = rest[i + 1];
}

const dur = Number(opt.dur);
const fps = Number(opt.fps);
const from = Number(opt.from);
const [width, height] = opt.size.split('x').map(Number);
if (!html || !out || !(dur > 0) || !(fps > 0) || !(from >= 0) || !width || !height) {
  fail('Usage: render.cjs scene.html out.mp4 --dur SECONDS [--fps 30] [--size 1080x1920] [--audio file] [--from 0]');
}

async function main() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('requestfailed', (r) => errors.push(`Not loaded: ${r.url()}`));
    await page.goto(pathToFileURL(path.resolve(html)).href);
    await page.evaluate(() => document.fonts.ready);
    const ready = await page.evaluate(() => typeof window.seek === 'function');
    if (!ready) errors.push('window.seek is missing');
    if (errors.length) throw new Error(errors.join('\n'));

    const args = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-'];
    if (opt.audio) {
      args.push('-ss', String(from), '-i', opt.audio, '-map', '0:v', '-map', '1:a');
      args.push('-af', 'loudnorm=I=-14:TP=-1:LRA=11,apad', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000');
    }
    args.push('-t', String(dur), '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p');
    args.push('-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709');
    args.push('-c:v', 'libx264', '-profile:v', 'high', '-crf', '18', '-movflags', '+faststart', out);

    const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] });
    ff.stdin.on('error', () => {}); // the exit code below reports the failure
    const done = new Promise((resolve, reject) => {
      ff.on('error', reject);
      ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${c}`))));
    });
    done.catch(() => {});

    const total = Math.round(dur * fps);
    for (let f = 0; f < total && ff.exitCode === null; f++) {
      await page.evaluate((t) => window.seek(t), from + f / fps);
      const shot = await page.screenshot({ type: 'jpeg', quality: 95 });
      if (!ff.stdin.write(shot)) {
        await Promise.race([new Promise((r) => ff.stdin.once('drain', r)), done]);
      }
    }
    ff.stdin.end();
    await done;
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(`${out}: ${total} frames, ${dur}s, ${width}x${height}@${fps}`);
  } finally {
    await browser.close();
  }
}

main().catch((e) => fail(e.message));
