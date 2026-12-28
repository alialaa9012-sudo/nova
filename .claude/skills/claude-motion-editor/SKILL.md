---
name: claude-motion-editor
description: Use when the user wants motion graphics or a designed edit made by Claude - a promo or launch video, animated titles, captions or explainers, a talking-head reel or YouTube opening with graphics, or mentions Claude Motion, "موشن جرافيك", "فيديو إعلاني", "أنيميشن" or "إديت بـ Claude". Builds scenes in HTML and renders MP4, with Arabic RTL text. For plain clipping of long videos (cut, reframe, captions only) use shorts-auto-editor.
---

# Claude Motion Editor

Turn an idea, or raw footage plus its script, into a finished MP4. Claude draws the motion in code; real footage stays real. Background and sources: `references/video-notes.md`.

## 1. Pick the route

| Situation | Route |
|---|---|
| Default, and always for exact timing, batches or brand templates | **Code:** HTML scene + `scripts/render.cjs` |
| The user has Claude Motion (beta, Team and Enterprise plans) and wants to edit by hand | **Claude Motion:** in chat, Output > Motion. Max 60s per added video, 12 videos, 5 min total. No audio upload |
| A shot that code can't draw (a place, a realistic object) | Generate only that shot, then composite it. Tell the user the credit cost first |

## 2. Get the inputs

Needed: topic, format (9:16 or 16:9), length, and where it will be posted. For a talking video also the raw file and its script. Optional: 1 to 3 style references and brand colors and logo.

Ask once for anything missing that changes the result. Otherwise use: 9:16, 1080x1920, 30 fps, 20 to 45s for a reel, 6 to 15s for a promo. References give the feel; never copy one shot for shot.

## 3. Write the beat sheet before any code

One row per beat: `time | words spoken | what is on screen | how it turns into the next beat`.

- **Start at the hook.** The first words are already readable on frame one.
- **Every visual lands on the word it belongs to.** Take times from word timestamps (faster-whisper), never by guess.
- **Something new every 1 to 2s** in a reel, and slower where there is something to read.
- **Match scenes to the topic.** If a scene doesn't fit the words, swap the object and keep the style, or drop it.
- **One type system:** two title fonts or weights at most, one accent color, and one highlight plate for the key words.
- **Connect scenes.** Zoom through, slide or morph into the next one; keep plain cuts for the talking footage.
- **The camera drifts all the time:** fast in, slow while reading, fast out. Foreground moves more than background.
- **Vary the size of the speaker:** wide, medium and close.

For a talking video, cut pauses and repeats first and lock that cut. All graphics are timed to the locked cut. Keep the order of the speaker's thoughts and their real voice.

## 4. Build

### Setup
```bash
npm pack @fontsource-variable/cairo && tar xzf fontsource-variable-cairo-*.tgz
cp package/files/cairo-arabic-wght-normal.woff2 cairo-arabic.woff2
cp package/files/cairo-latin-wght-normal.woff2 cairo-latin.woff2
```
Put the fonts next to the scene file. Needs ffmpeg and Playwright with Chromium.

### Scene
Start from `examples/nova-promo.html`: a 6s promo in the NOVA brand (black #101010, lime #9BEA20, white #F5F5F5, Cairo).

- Define `window.seek(t)`. It draws the exact frame at `t` seconds from `t` alone. No CSS animations, `setTimeout`, `Date` or `Math.random`.
- Put all times in one object at the top, so timing fixes touch one place.
- **Arabic:** keep `<html>` LTR and put `dir="rtl"` on each scene; an RTL page shifts sideways when anything overflows. Animate whole words, never single letters, because Arabic letters must stay joined. Keep line-height at 1.3 or more so dots aren't cut.
- **Safe zones (9:16):** nothing important in the top 10%, the bottom 20% or the right 12%.

### Render
```bash
node scripts/render.cjs scene.html out.mp4 --dur 6
node scripts/render.cjs scene.html out.mp4 --dur 30 --audio voice.wav
node scripts/render.cjs scene.html test.mp4 --dur 2 --from 4    # check one part quickly
```
It stops with an error if a font or image is missing. A 6s vertical clip took about 10s to render.

### Real footage
Export the graphics and join them to the locked cut with ffmpeg: full-screen graphic scenes with `concat`, titles over footage as ASS subtitles or a PNG sequence with alpha through `overlay`.
For a title **behind** the speaker, stack three layers: footage, title, then the speaker cut out of the same footage. A few letters may be covered, but the word must still read. Test the cut-out on 2 seconds first; if the edges flicker, put the title in the empty space above the head.

### Sound
Voice first, at -14 LUFS (`--audio` does this). Music only if it is licensed for the platform, about 20 dB under the voice, with its hits on the scene changes.

## 5. Check, fix, then deliver

1. Make a contact sheet and look at it: `ffmpeg -i out.mp4 -vf "fps=2.5,scale=270:-1,tile=5x3" -frames:v 1 sheet.png`. Raise the tile count for longer videos so it covers the whole film.
2. Look at full-size frames at the start, middle and end of every scene, and in the middle of every transition.
3. Fix: covered eyes or mouth, misspelled or cut-off text, text early or late against the voice, empty stretches, two scenes that look alike, full-screen flashing, frozen frames.
4. Check size, fps, length and audio with ffprobe.
5. Render again and repeat the check on what changed.

Deliver the MP4, the scene file, and a list of photo or music sources. For a polish round, name what must not change (words, voice, length), keep the previous version, and list the changes.

## Rules

- Never generate or alter a real person's face, body or voice, and never make a photo of a real person or event. Use new crops of the real footage for "new angles".
- Archive photos: only free-to-use ones, with the source noted (Wikimedia Commons, Library of Congress).
- Client and campaign rules win over this style.
- Never invent results, prices or customer quotes in a promo.
- Say the cost before spending credits. Never post; the user posts.

## Request template

```
Use claude-motion-editor.
Video: [raw file + script] or [idea in one sentence]
Goal and platform: [for example a NOVA promo for Instagram Reels]
Size and length: [1080x1920, 20s]
Style: [references], colors [..], accent [..]
Must include: [logo, offer, CTA]
Don't change: [voice, words, order]
Finish it yourself, check real frames, fix problems, then send the MP4.
```
