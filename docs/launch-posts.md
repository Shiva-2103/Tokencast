# Launch posts (drafts)

Edit freely before posting. Numbers are the real ones as of 11 Dec 2026; check the site the day you post and update them if more runs came in.

---

## r/LocalLLaMA

**Title:** I made a free tool that forecasts tok/s for a model on a GPU before you buy, then checks the forecast against real runs

**Body:**

Buying a laptop or a card for local models, I kept asking the same question: how fast will it actually write? Spec sheets give VRAM and bandwidth, not tokens per second.

So I built Tokencast. Pick a machine and a model and it gives a forecast: clear (fits on the card), cloudy (spills into RAM, slow) or storm (won't load), plus tok/s.

The formula is simple: to write each token the GPU reads the model's active weights once, so speed ≈ memory bandwidth ÷ bytes per token, plus a small fixed cost. The interesting part is checking it:

- RTX 5060 Laptop, Llama 3.2 3B: forecast 90.8, measured 90.4
- RTX 5060 Laptop, Llama 3.1 8B: forecast 45.8, measured 51.5
- Free Kaggle Tesla T4, dense models that fit: within 10%
- Two Kaggle sessions gave two different T4s, one 15–50% slower than the other. The GPU log showed a 70 W power cap, never heat
- MoE models (gpt-oss-20b, Qwen3 30B-A3B) ran at about half the forecast on the T4, so that's now a per-card knob

It needs more machines. If you have an NVIDIA GPU and Ollama:

```
npx tokencast fit llama3.1:8b   # will it fit? memory and disk, before downloading
npx tokencast bench             # measures what you have, asks before sharing
```

It shares GPU name, driver, engine version, model and speed. No prompts, no files, no IP (salted hash for rate limits only). Three machines on three networks that agree make a number Verified. Data is CC BY 4.0, code MIT.

Site: https://tokencast.pages.dev
Code: https://github.com/Shiva-2103/Tokencast
No GPU? Free Kaggle T4 notebook: https://www.kaggle.com/code/shivashanmugam21/tokencast-bench

Happy to hear where the formula is wrong, that's the point of it.

---

## Ollama Discord (#showcase)

Made a small CLI on top of Ollama's timings: `npx tokencast bench` measures tok/s for the models you have pulled (warm-up + 3 runs, median) and compares it with a forecast from your GPU's memory bandwidth. `npx tokencast fit <model>` tells you if a model will fit in VRAM + RAM before you pull it, which would have saved my laptop's C: drive from Windows' page file this week.

Results can be shared (numbers only) to https://tokencast.pages.dev so people can see real speeds before buying a GPU. Would love runs from cards I don't have.

---

## X / Twitter (thread)

1/ Before you spend ₹1 lakh on a laptop for local AI: how fast will it actually write? I built Tokencast to forecast tokens/sec for any model on any GPU, then check the forecast against real runs. https://tokencast.pages.dev

2/ The formula: each token, the GPU reads the model once. Speed ≈ memory bandwidth ÷ model size. On an RTX 5060 laptop it said 90.8 tok/s for Llama 3.2 3B. Measured: 90.4.

3/ The free Kaggle Tesla T4 taught me more: two sessions, two different cards, one 15–50% slower. Both hit the 70 W power cap at ~800 MHz. MoE models ran at half the forecast. Now the formula knows.

4/ Have an NVIDIA GPU and Ollama? `npx tokencast bench` takes 5 minutes, asks before sharing, sends numbers only. Three machines that agree make a number Verified. Code: https://github.com/Shiva-2103/tokencast

---

## LinkedIn

I spent the last few evenings building Tokencast, a weather forecast for AI hardware.

The question it answers: if you buy this laptop or graphics card, how fast will an AI model actually run on it? Spec sheets don't say. Tokencast forecasts tokens per second from the hardware, then replaces the forecast with real runs that owners share.

What I learned building it on free tiers only:
- A simple formula (memory bandwidth ÷ model size) lands within 10% for models that fit on the card
- The same cloud GPU isn't the same GPU: two free Tesla T4 sessions on Kaggle differed by up to 50%
- The hardest problem wasn't the formula, it was trust: the server re-checks every upload, holds anything far from its own forecast, and needs three machines on three networks before it calls a number Verified

Stack: a no-dependency Node CLI on npm, Supabase (Postgres, Row Level Security, an Edge Function), Cloudflare Pages, GitHub Actions. Total cost so far: ₹0.

If you have an NVIDIA GPU, `npx tokencast bench` takes five minutes and helps the next buyer.

https://tokencast.pages.dev
