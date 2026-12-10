# Tokencast · website

This folder is the website served at [tokencast.pages.dev](https://tokencast.pages.dev): plain HTML, CSS and JavaScript, no build step.

| File | What it is |
|---|---|
| `index.html` | The scroll film, the forecast and Compare |
| `about.html` | How a number is born, privacy, rules, versions |
| `docs/build.html` | Build notes with screenshots, per version |
| `js/data.js` | Generated from `packages/core` by `npm run build:site`; don't edit by hand |
| `functions/api/stats.js` | Cloudflare Pages Function: the 5-minute cache of the live numbers |

The full guide is in [`docs/TECHNICAL.md`](../docs/TECHNICAL.md).
