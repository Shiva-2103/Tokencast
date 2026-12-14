Lots of people in India buy used RTX 30-series cards for local AI. Tokencast doesn't know them yet, so they can't get a forecast.

**Task:** add these desktop cards to `packages/core/data/hardware.json`:

| id | Card | VRAM |
|---|---|---|
| `d3060ti` | RTX 3060 Ti | 8 GB |
| `d3070` | RTX 3070 | 8 GB |
| `d3080` | RTX 3080 10GB | 10 GB |
| `d3090` | RTX 3090 | 24 GB |

**How:**
1. Copy an existing desktop entry (for example `d3060`) and fill in `name`, `match` (lower-case text found in `nvidia-smi`'s GPU name), `memoryGB`, `bandwidthGBs` and `fp16Tflops` from NVIDIA's spec sheet.
2. Keep `"listed": false`. A card shows on the site by itself once someone shares a run.
3. Run `npm run build:site` then `npm test`, and commit the generated files too.
4. Put a spec-sheet link for each card in the pull request.

Read first: [CONTRIBUTING.md](../../CONTRIBUTING.md). Ask anything in the comments.
