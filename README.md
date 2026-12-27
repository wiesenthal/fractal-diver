# Fractal Diver

[Dive](https://fractaldiver.com/) · [Drop](https://fractaldiver.com/#drop) · [Explore](https://explore.fractaldiver.com/) · [Battle](https://battle.fractaldiver.com/) · [Run locally](#run-locally) · [Contribute](#contribute)

Fly along the Mandelbrot set and see how far you can zoom before the screen turns one color. The fractal under your wings generates the soundtrack as you fly.

[![Fractal Diver start screen with Bug selected and the Dive and Drop controls](docs/fractal-diver.jpg)](https://fractaldiver.com/)

## Explore

[Explore the Mandelbrot set](https://explore.fractaldiver.com/) without a ship, collisions or a score. Drag to pan. On a computer, scroll to adjust zoom speed, steer with the pointer and click to stop. On a phone, pinch to zoom and tap to stop the momentum. Double-click or double-tap a detail to double its size.

**Auto** follows the fractal’s edge from your current view. If detail disappears, it zooms out to find another branch. Click or tap the fractal to pause, or start steering to take over. **New view** cycles through five locations and keeps Auto running. Reset stops Auto and returns to the full set.

**Zen** hides the controls and cursor. Use it with Auto or keep exploring by hand. Tap or click once, press Z, or press Esc to bring the controls back without stopping Auto.

Press Space to start or pause Auto, or to stop a manual zoom. Press Z to toggle Zen. Pan with WASD or the arrow keys, zoom with + and −, reset with R and return to the menu with Esc when controls are visible.

## Play in VR

Open [Fractal Diver](https://fractaldiver.com/) in a headset browser with WebGL 2 and immersive WebXR support. Select **Enter VR** in the middle of the page and allow VR if prompted. **Play in 2D** brings back the regular start screen. The headset icon in the toolbar lets you enter VR later.

Point at a menu button and pinch or pull the trigger to select it. Do the same during play to pause. Choose **Exit VR** to return to the page.

- **Dive** and **Drop** fill a 180° dome. Choose Hand or Head and adjust the speed before starting. In Dive, your hand or controller steers the ship while your head sets the zoom center. In Head mode, looking steers both. In Drop, point or look where you want to zoom.
- **Explore** wraps all the way around you. Switch between automatic zoom, looking where you want to zoom, and zooming out. You can turn depth on or off. With controllers, use the left stick to pan and the right stick to zoom.

VR runs start at 50% speed with a four-second countdown. Hold a pinch or trigger after the countdown to boost. VR scores stay in the headset session. The leaderboards and replays below apply to 2D runs.

## How to play

Start with Bug or use the vehicle button beside the speaker to choose Spaceship, Dragon, Rocket, Submarine, Plane or [Pirate Ship](https://fractaldiver.com/?icon=boat). Each has its own 3D hull, trail and fractal colors. The nose pitches into the screen as you speed up. The browser remembers your choice and the Explore link carries your palette over.

In both scored modes, the gray aura marks the long, flat needle at the far left. Entering makes the entire run unranked; normal collisions still apply. Explore lets you visit the entire set.

### Drop

[Drop](https://fractaldiver.com/#drop) lets you straddle the boundary and cross it as often as you like. After the two-second opening, zoom and boost run at 2× the Dive rate at the same depth. Keep detail on screen. Entering the gray stripe makes your run unranked; a solid view ends the run, even inside the stripe. Your selection sets the colors, and the zoom target stays clear of vehicles and trails.

### Dive

The shield gives you two seconds to choose a starting point. You can cross the boundary while the shield is up. A red ship means your hull overlaps the edge. When the countdown ends, the center of your ship determines which side you need to stay on.

- **Black** means you're inside. Stay inside the set.
- **Color** means you're outside. Keep the hull clear of the set.
- **A solid screen** ends the dive on either side. The camera pulls straight back out.

The nose and wings count as part of the ship. The exhaust is safe. If you straddle the boundary when the shield drops, you have until the hull clears it for the first time. Phone dives accelerate more gently to give you time to steer.

### Scores and controls

Your score is the zoom multiplier reached from the start of the run. Three doublings give you **8×**. For large scores the game uses scientific notation, such as **2 × 10⁶⁰**. The leaderboard and local record keep the original hundredths of a doubling so previous scores and ranks carry over.

| Action | Desktop | Phone |
| --- | --- | --- |
| Start or retry | Space or the start button | Tap Start dive or Dive again |
| Steer | Mouse, WASD or arrow keys | Tilt or drag |
| Boost | Hold Shift or the mouse button | Hold a second finger down |
| Pause or resume | Esc or Space | Pause or Resume |
| Toggle sound | M or the speaker | Tap the speaker |
| Full screen | F or the expand icon | Expand where supported |

In Drop, the fractal follows your finger as you swipe. In Dive, dragging steers your vehicle. On phones, hold the device at a comfortable angle and tap the target to recenter. You can turn off tilt before starting.

If mouse capture is unavailable, point directly where you want to dive.

## Replays and sharing

**Watch replay** lets you scrub through the flight and crash, loop the run and change speed from 0.25× to 4×. Dive also lets you hide the vehicle. Press Space to pause. Left and Right step by a quarter second, or a full second with Shift.

**Share dive** or **Share drop** creates a video on your device with your score and music when enabled. Browsers without video recording share a score image. Save your replay before starting another run, returning to the menu or closing the page.

Copy the address bar link to share your selected icon and mode. For example, [Drop with the Pirate Ship palette](https://fractaldiver.com/?icon=boat#drop) uses `?icon=boat#drop`. Opening a link leaves your saved favorite intact.

**Post score** submits your chosen name and best run to the Mobile or Desktop leaderboard for the selected mode. The top 25 names on each board are public. Dive and Drop have separate personal bests and global ranks. Each global rank uses the best score for each player across both devices in that mode. You can play without posting.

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
- [Flight](public/game.js) · Dive checks the swept hull as the ship moves and turns. Drop skips hull checks and uses only the rendered image. The [vehicle models](public/vehicles.js) use 3D meshes. The [rasterizer](public/rocket.js) caches each pitch for both rendering and collision detection.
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

The browser suite includes `node tests/vr.cjs`. It simulates a WebXR session in Chromium with two eye views and exercises the real WebGL 2 renderer. Set `VR_CAPTURE` to an existing directory to save entry and eye images. Check performance, comfort and physical tracking on a headset. The entry flow follows [WebXR application setup](https://www.w3.org/TR/webxr/#application-flow) and [Meta’s WebXR guidance](https://developers.meta.com/vr/documentation/web/webxr-overview/).

For gameplay changes, include the browser, input method and steps to reproduce the behavior in your pull request. For rendering changes, include a screenshot and the viewport size.

## Hosting and rankings

Vercel deploys pushes to `main` to [fractaldiver.com](https://fractaldiver.com/) and [explore.fractaldiver.com](https://explore.fractaldiver.com/). Both hosts use the same files. The Explore host opens straight into free navigation. Local and offline builds use `#explore`. The Vercel status on each [commit](https://github.com/wiesenthal/fractal-diver/commits/main/) links to its deployment.

Vercel serves `public/` and runs [api/scores.js](api/scores.js) as a Node.js function. The frontend has no build step. For an independent deployment, connect a private Vercel Blob store and keep `BLOB_READ_WRITE_TOKEN` on the server. Set the API base in [leaderboard.js](public/leaderboard.js) and the allowed origins in [scores.js](api/scores.js) to match your own host. The optional `SCORES_EXTRA_ORIGIN` variable allows one additional trusted origin.

Starting a dive requests an anonymous timing ticket. Posting sends the ticket, chosen name, score, duration and random local player ID. The server hashes the ID, checks the timing and keeps personal bests. Only the top 25 entries show names. Rank previews use scores without names.

To run the optional storage integration test, supply a dedicated test store's token in the environment and run `node tests/storage.mjs`. It checks concurrent writes and ranking under a temporary prefix, then removes the test objects.

## License

[MIT](LICENSE)
