# Tokencast

## ***Overview***

Tokencast is a weather forecast for AI hardware. A visitor picks a laptop, a desktop graphics card or an AI workstation, picks an open model, and sees how fast it will run before buying.

- **Clear skies**: the model fits in memory, full speed
- **Cloudy**: it spills into system RAM and runs slowly
- **Storm**: it won't load on that machine

The name is **token + forecast**. AI models write in tokens, and Tokencast forecasts how many per second a machine will write.

This is **v0.4, the design build**: an 8-scene story you can get through in about 40 seconds, fixed for phones. A live mini forecast in the hero, three weather scenes, one "why" scene, Compare and Forecast tools, and a closing hook, all on sample data. The data pipeline and the calibrated formula come next.

---

## ***What's Included***

| Part | Details |
|---|---|
| 3D world | three.js r149 (vendored): sky with 6 palettes, hill, clouds, champagne workstation and silver graphics card that both open into labelled insides, bandwidth pulses, hot-air balloon models, rain, lightning, falling tokens |
| Scroll film | 8 scenes: Hook, Clear, Cloudy, Storm, Why, Compare, Forecast, Close |
| Hero | Live mini forecast: machine + model, weather, speed, streaming text |
| Forecast | Machine type, machine, model, precision, context; weather, tok/s, live text stream, memory bar, "everything this machine can run"; storm state with one-tap fixes |
| Compare | Token grid for any two machines, presets, verdict; "Watch it write" race |
| Why | Tap AI workstation or Gaming card to open that machine with labels |
| Chart style | Dots: speed dots and memory dots across the site |
| Docs | `docs/build.html`, the visual build notes |

> Speeds come from `TC.estimate()` in `js/data.js`, a placeholder bandwidth formula. Prices and the community runs are sample data.

---

## ***Run Locally***

No build step and no npm install.

```bash
cd tokencast
npx serve .
# or
python -m http.server 8080
```

Open `http://localhost:3000` (serve) or `http://localhost:8080` (python). Double-clicking `index.html` also works.

> Test on a phone over the same Wi-Fi: open `http://<laptop-ip>:8080`. Mobile is the main target.

---

## ***Project Structure***

| Path | Purpose |
|---|---|
| `index.html` | All scenes and UI markup |
| `css/style.css` | Mobile-first styles |
| `js/data.js` | Machines, models, sample runs, `TC.estimate()` |
| `js/scene.js` | The three.js world |
| `js/app.js` | Scroll film, forecast, compare, ledger |
| `vendor/three.min.js` | three.js r149 (MIT) |
| `assets/favicon.svg` | Icon |
| `docs/build.html` | Visual build documentation |

---

## ***How to Change Things***

| To change | Edit |
|---|---|
| Add a machine | `TC.HW` in `js/data.js` (memory GB, bandwidth GB/s) |
| Add a model | `TC.MODELS` in `js/data.js` (total and active params, KV KB per token) |
| Camera, weather or props of a scene | `K` keyframes in `js/app.js` (one per section, in order) |
| Hardware shape and materials | `js/scene.js` (workstation `WS`, card `GP`) |
| Sky colours | `PAL` in `js/app.js` |
| Scene text | `index.html` |

---

## ***Issues Faced & Resolutions*** {.is-danger}

> - **Camera sat inside the grass, flowers looked huge** → reshaped the ground into a hilltop and kept flowers on it; camera now looks down from above.
> - **Box looked brown and dark** → metal without an environment map renders dark in three.js; lowered metalness and lightened the mesh texture.
> - **Text and box overlapped on phones** → used a camera view offset to place the box above the subtitle panel instead of moving the camera.
> - **Exploded-view labels ran off narrow screens** → labels are clamped to the screen edge, stacked so they never overlap, and minor labels hide under 600 px.
> - **Metal looked flat and white** → added a studio environment map generated in code, darker and warmer so gold and silver read as metal.
> - **Storm state showed a bare hyphen** → replaced with "Won't load", the GB shortfall and one-tap fixes; an old rule enlarged the new text, so the storm styles are scoped to the result card.

---

## ***Next Steps***

1. Feedback on v0.4 design
2. Hugging Face model sync and calibrated formula
3. Choose the default compare view; optional Blender models only if the code-built ones aren't enough
4. Benchmark CLI and real community uploads
5. Move to Next.js + React Three Fiber once data exists

---

## ***Useful Links*** {.is-info}

> - ~ three.js docs: https://threejs.org/docs/
> - ~ NVIDIA DGX Spark performance blog: https://developer.nvidia.com/blog/how-nvidia-dgx-sparks-performance-enables-intensive-ai-tasks
> - ~ Hugging Face hardware docs: https://huggingface.co/docs/hub/hardware
> - ~ LocalScore: https://github.com/cjpais/LocalScore

-----
