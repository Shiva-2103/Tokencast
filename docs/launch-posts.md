# Launch posts

Numbers are live as of 14 Dec 2026: 26 real runs · 13 setups · 3 machine types (RTX 5060 Laptop, RTX 4050 Laptop, Tesla T4). Check the site on posting day and update them.

| Attach | File |
|---|---|
| Launch thread, post 1 | `docs/launch/tokencast-launch-sound.mp4` (12 s) |
| Launch thread, post 5 | your own blue card (open your "Post your card" link, then the download icon) |
| Day 2 post | `docs/launch/tokencast-community-sound.mp4` (25 s) |

---

## X: the launch thread (day 1)

> Put the links in your **first reply**, not in the posts: posts with outside links tend to get less reach on X. Upload the video to X directly (it autoplays muted; the on-screen text tells the story).

**1/** (attach the 12-second video)
```
Will Llama 8B run on a ₹1 lakh laptop?

Spec sheets tell you VRAM and price. Not the one thing you want: how fast it writes.

So I built Tokencast, a weather forecast for AI speed on your machine.
```

**2/**
```
The idea: to write each token, the GPU reads the whole model once.

So speed ≈ memory bandwidth ÷ model size.

Fits on the card: clear skies, full speed
Spills into RAM: cloudy, slow
Too big: storm, won't load
```

**3/**
```
The honest part: forecast vs real runs

RTX 5060 Laptop, Llama 3.1 8B: 45.8 → 51.5
RTX 4050 Laptop, 8B (spills): 19.2 → 21.3
RTX 4050 Laptop, Llama 3.2 3B: 52.6 → 77.5

Close for 8B. Way too low for small models on laptop cards. Real runs fix that.
```

**4/**
```
Real numbers come from owners.

npx tokencast bench

5 minutes on any NVIDIA GPU with Ollama. It times 3 answers and asks before sharing.

Shared: GPU, driver, model, speed.
Never: your prompts, your files, your IP.
```

**5/** (attach your blue card)
```
You get a card to post: "I measured this."

When 3 machines on 3 networks agree, the number turns Verified.

Wanted, no runs yet: RTX 4060, 5050 and 5070 laptops, RTX 3060 12GB, DGX Spark.
```

**6/**
```
Free. Open source (MIT). Open data (CC BY 4.0).

No GPU? Measure a free Tesla T4 on Kaggle in one click.

Links below. Tell me where the forecast is wrong, that's how it gets better.
```

**First reply (links):**
```
Site: tokencast.fyi
Code: github.com/Shiva-2103/Tokencast
Free T4 notebook: kaggle.com/code/shivashanmugam21/tokencast-bench
```

---

## X: follow-up posts (one a day, days 2–7)

**Day 2: the community film** (attach the 25-second video)
```
Every speed on Tokencast is a real machine.

My friend ran it on his RTX 4050 laptop: the forecast said 19.2 tok/s, his laptop did 21.3.

Yours can be next: npx tokencast bench
```

**Day 3: one finding**
```
An 8B model on a 6 GB laptop GPU doesn't crash. It spills.

RTX 4050 Laptop + Llama 3.1 8B: only 75% of the model fits on the GPU, the rest runs from RAM.

Result: 21.3 tokens/sec. Usable, not fast. Know that before you buy.
```

**Day 4: the myth**
```
More VRAM doesn't mean faster AI.

VRAM decides IF a model fits. Memory bandwidth decides HOW FAST it writes.

RTX 5060 Laptop (8 GB, 384 GB/s): 51.5 tok/s on Llama 3.1 8B.
Check any machine before you buy: tokencast.fyi
```

**Day 5: the wanted poster**
```
Wanted: one RTX 4060 laptop owner.

5 minutes, one command, numbers only. You'd set the speed every buyer sees for that laptop.

npx tokencast bench
```

**Day 6: no-GPU path**
```
No GPU? You can still add a real number.

Kaggle gives you a free Tesla T4. Open the Tokencast notebook, Copy & Edit, Save & Run All. It measures and shares in about 10 minutes.
```

**Day 7: the tally** (attach a screenshot of the community page)
```
One week of Tokencast: [N] real runs from [M] machine types.

Still wanted: [list from the Wanted board].

Thank you to everyone who ran it.
```

---

## X: replies you'll need

| They ask | Reply |
|---|---|
| How accurate is it? | Within ~10% for 8B models that fit. It undershoots small models on laptop cards (RTX 4050 3B: 52.6 forecast, 77.5 measured). Every real run is shown next to the forecast, so you can judge. |
| AMD / Apple Silicon? | NVIDIA only for now, because the bench reads the GPU with nvidia-smi. AMD and Macs are next; a pull request is welcome. |
| Is it safe to run? | It only sends GPU name, driver, engine version, model and speed, and asks first. Code is open: github.com/Shiva-2103/Tokencast |
| Why not just use benchmarks online? | Most are one person's run on one machine. Tokencast forecasts machines nobody has run yet, then replaces the guess when owners measure. |
| Someone posts their card | Quote it: "Thank you! That's the first [machine] on Tokencast. Two more and it's Verified." |

## X: posting tips

- Best window for India plus the US: about 8:30–10:00 pm IST.
- Pin the launch thread to your profile for the week.
- Reply to every comment in the first hour; that's when X decides how far a post goes.
- Quote every contributor's card the same day. It's the loop that brings the next one.

---

## LinkedIn

```
I built Tokencast, a weather forecast for AI hardware.

The question it answers: if you buy this laptop or graphics card, how fast will an AI model actually run on it? Spec sheets don't say.

Tokencast forecasts tokens per second from the hardware, then replaces the forecast with real runs that owners share with one command. A friend ran it on his RTX 4050 laptop last weekend: the forecast said 19.2, his laptop did 21.3.

What building it taught me:
• A simple formula (memory bandwidth ÷ model size) lands close for 8B models, and is clearly too low for small ones on laptop GPUs. Real data beats a clever formula.
• Trust was harder than speed: the server re-checks every upload and needs three machines on three networks before it calls a number Verified.
• It all runs on free plans: a no-dependency Node CLI on npm, Supabase, Cloudflare Pages and GitHub Actions.

If you have an NVIDIA GPU: npx tokencast bench (5 minutes, asks before sharing).

https://tokencast.fyi
```

---

## r/LocalLLaMA

**Title:** Tokencast: forecasts tok/s for a model on a GPU before you buy, then shows real runs next to the forecast (open source, open data)

```
Buying a laptop for local models, I kept asking: how fast will it actually write? So I built a forecast: speed ≈ memory bandwidth ÷ bytes per token, with clear (fits), cloudy (spills into RAM) or storm (won't load).

The real runs so far, forecast → measured (4-bit, 4K context):
- RTX 5060 Laptop, Llama 3.1 8B: 45.8 → 51.5
- RTX 4050 Laptop, Llama 3.1 8B (75% on GPU, rest in RAM): 19.2 → 21.3
- RTX 4050 Laptop, Llama 3.2 3B: 52.6 → 77.5 (the formula is clearly too low for small models on laptop cards)
- Free Kaggle Tesla T4: within 10% for models that fit; two sessions gave cards up to 50% apart (70 W power cap)

It needs more machines:
npx tokencast fit llama3.1:8b   # will it fit, before you download
npx tokencast bench             # measures what you have, asks before sharing

Shares GPU name, driver, engine version, model and speed. No prompts, no files, no IP (salted hash for rate limits only). 3 machines on 3 networks that agree make a number Verified. Data CC BY 4.0, code MIT.

Site: https://tokencast.fyi
Code: https://github.com/Shiva-2103/Tokencast

Tell me where the formula is wrong, that's the point.
```

---

## Hacker News (Show HN)

**Title:** Show HN: Tokencast – forecast LLM tokens/sec for a GPU, then check it against owners' runs

**URL:** https://tokencast.fyi

**First comment:**
```
Hi HN, I'm a DevOps engineer in India. Buying a laptop for local LLMs, I couldn't find how fast a given model would run on a given machine, only VRAM and price.

Tokencast forecasts it from memory bandwidth (each token reads the active weights once), then shows real runs from owners next to the forecast. A one-command CLI (`npx tokencast bench`, no dependencies) measures with Ollama or llama.cpp and asks before sharing numbers.

What surprised me: the formula is close for 8B models but too low for 3B models on laptop GPUs (52.6 forecast vs 77.5 measured on an RTX 4050), and two free Kaggle T4 sessions differed by up to 50% because of a 70 W power cap.

The server re-checks every upload, holds results far from the forecast, and only marks a number Verified when three machines on three networks agree. Everything runs on free tiers. Code MIT, data CC BY 4.0: https://github.com/Shiva-2103/Tokencast
```
