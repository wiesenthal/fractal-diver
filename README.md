# Fractal Diver

[Play Fractal Diver](https://fractaldiver.com/) · [Explore](https://fractaldiver.com/#explore) · [Battle](https://battle.fractaldiver.com/) · [Run locally](#run-locally) · [Contribute](#contribute)

Fly along the edge of the Mandelbrot set. Keep the boundary in sight, stay on your side and see how deep you can go. The fractal under your wings generates the soundtrack as you fly.

[![Fractal Diver start screen with the Mandelbrot boundary in turquoise and orange](docs/fractal-diver.jpg)](https://fractaldiver.com/)

## Explore

[Explore the Mandelbrot set](https://fractaldiver.com/#explore) without a ship, collisions or a score. Drag to pan. On a computer, scroll to adjust zoom speed, steer with the pointer and click to stop. On a phone, pinch to zoom and tap to stop the momentum. Double-click or double-tap a detail to double its size.

**New view** cycles through five locations. Reset returns to the full set. You can also pan with WASD or the arrow keys, zoom with + and −, stop with Space, reset with R and return to the menu with Esc.

## How to play

Use the vehicle button beside the speaker to choose Spaceship, Bug, Dragon, Rocket, Submarine, Plane or Boat. Each has its own hull, trail and fractal colors. The browser remembers your choice. Explore uses the same palette.

The shield gives you two seconds to choose a starting point. You can cross the boundary while the shield is up. A red ship means your hull overlaps the edge. When the countdown ends, the center of your ship determines which side you need to stay on.

- **Black** means you're inside. Stay inside the set.
- **Color** means you're outside. Keep the hull clear of the set.
- **A solid screen** ends the dive on either side. The camera pulls straight back out.

The nose and wings count as part of the ship. The exhaust is safe. If you straddle the boundary when the shield drops, you have until the hull clears it for the first time. Phone dives accelerate more gently to give you time to steer.

Your score is the zoom multiplier reached from the start of the dive. Three doublings give you **8×**. For large scores the game uses scientific notation, such as **2 × 10⁶⁰**. The leaderboard and local record keep the original hundredths of a doubling so previous scores and ranks carry over.

| Action | Desktop | Phone |
| --- | --- | --- |
| Start or retry | Space or the start button | Tap Start dive or Dive again |
| Steer | Mouse, WASD or arrow keys | Tilt or drag |
| Boost | Hold Shift or the mouse button | Hold a second finger down |
| Pause or resume | Esc or Space | Pause or Resume |
| Toggle sound | M or the speaker | Tap the speaker |
| Full screen | F or the expand icon | Expand where supported |

If mouse capture is unavailable, point directly where you want to dive. On phones, hold the device at a comfortable angle and tap the target to recenter. You can turn off tilt before starting.

## Replays and sharing

**Watch replay** lets you scrub through the flight and crash, loop the run, hide the vehicle and change speed from 0.25× to 4×. Press Space to pause. Left and Right step by a quarter second, or a full second with Shift.

**Share dive** creates a video on your device with your score and music when enabled. Browsers without video recording share a score image. Save your replay before starting another dive, returning to the menu or closing the page.

**Post score** submits your chosen name and best run to the Mobile or Desktop leaderboard. The top 25 names on each board are public. Your global rank uses the best score for each player across both boards. You can play without posting.

## Run locally

The browser game runs directly from the source in [public/](public/). You need Python 3 for the local server.

```sh
git clone https://github.com/wiesenthal/fractal-diver.git
cd fractal-diver
python3 -m http.server 8000 --directory public --bind 127.0.0.1
```

Open [127.0.0.1:8000](http://127.0.0.1:8000/). The game, replays and personal bests work without a backend. The local static server leaves online rankings unavailable.

For a single HTML file you can open offline, run `python3 offline.py Fractal-Diver-Game.html`. The script embeds the CSS and JavaScript from the same source files.

## How it works

- [Renderer](public/mandelbrot.js) · WebGL 2 computes the fractal directly at first. Deeper dives use a fixed-point camera, a high-precision reference orbit and per-pixel perturbations. An occlusion query checks whether the view has gone flat.
- [Flight](public/game.js) · The game checks the swept hull as the ship moves and turns. The [vehicle models](public/vehicles.js) use 3D meshes. The [rasterizer](public/rocket.js) caches each pitch for both rendering and collision detection.
- [Start screen](public/splash.js) · The camera stays on a boundary point. Two overlapping renders blend as you zoom while the GPU draws the next level in strips.
- [Music](public/music.js) · Inspired by [Mandelbrot Symphony](https://icefractal.com/mandelbrot-symphony/), the synthesizer samples three orbits under the ship and wings. Repeating cycles sustain tones. Changes in harmonics trigger new voices.
- [Replay](public/replay.js) · Playback interpolates recorded camera positions at the original precision, so you can scrub at deep magnifications without saving every rendered frame.

## Contribute

Use a current Node.js LTS release with npm. Run the math and sound checks, then install the test browsers.

```sh
npm ci
npm test
npx playwright install chromium webkit
```

With the local server running on port 8000, run `npm run test:browser` for Chromium and WebKit gameplay, replay controls, vehicle selection, Explore gestures and isolated leaderboard checks. You can also run individual scripts in [tests/](tests/), such as `node tests/splash.cjs` or `node tests/controls.cjs`.

For gameplay changes, include the browser, input method and steps to reproduce the behavior in your pull request. For rendering changes, include a screenshot and the viewport size.

## Hosting and rankings

Vercel deploys pushes to `main` to [fractaldiver.com](https://fractaldiver.com/). The Vercel status on each [commit](https://github.com/wiesenthal/fractal-diver/commits/main/) links to its deployment.

Vercel serves `public/` and runs [api/scores.js](api/scores.js) as a Node.js function. The frontend has no build step. For an independent deployment, connect a private Vercel Blob store and keep `BLOB_READ_WRITE_TOKEN` on the server. Set the API base in [leaderboard.js](public/leaderboard.js) and the allowed origins in [scores.js](api/scores.js) to match your own host. The optional `SCORES_EXTRA_ORIGIN` variable allows one additional trusted origin.

Starting a dive requests an anonymous timing ticket. Posting sends the ticket, chosen name, score, duration and random local player ID. The server hashes the ID, checks the timing and keeps personal bests. Only the top 25 entries show names. Rank previews use scores without names.

To run the optional storage integration test, supply a dedicated test store's token in the environment and run `node tests/storage.mjs`. It checks concurrent writes and ranking under a temporary prefix, then removes the test objects.

## License

[MIT](LICENSE)
