<p align="center">
  <a href="https://tokencast.fyi"><img src="docs/launch/tokencast-launch.gif" alt="Will Llama 8B run on a ₹1 lakh laptop? RTX 4050 Laptop: Cloudy, 21.3 tok/s. RTX 5060 Laptop: Clear skies, 51.5 tok/s. Tokencast: know the speed before you spend." width="100%"></a>
</p>

<p align="center">
  ▶ With sound: <a href="docs/launch/tokencast-launch-sound.mp4">12-second launch film</a> · <a href="docs/launch/tokencast-community-sound.mp4">25-second community film</a>
</p>

<p align="center">
  <a href="https://tokencast.fyi"><b>tokencast.fyi</b></a> ·
  <a href="https://tokencast.fyi/community.html">Community</a> ·
  <a href="https://www.npmjs.com/package/tokencast">npm</a> ·
  <a href="docs/TECHNICAL.md">How it's built</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

---

You're about to spend ₹1 lakh on a laptop to run AI on your own machine.
The shop lists the GPU, the memory, the price. It doesn't tell you the one thing you want to know:

**How fast will it actually write?**

Tokencast answers that in tokens per second, the speed an AI model writes at. A token is roughly a word.

## It reads like a weather forecast

<img src="docs/img/weather.svg" alt="Clear: the model fits on the graphics card, full speed. Cloudy: part of it sits in RAM, slow. Storm: too big, won't load." width="100%">

Pick a machine and a model. Tokencast tells you whether it's **clear**, **cloudy** or a **storm**, and how many tokens a second you'll get.

## How a number is born

<img src="docs/img/born.svg" alt="Estimate 45.8 tok/s from the formula, then Measured 51.5 tok/s by an owner, then Verified when 3 machines agree" width="100%">

1. **Estimate.** Speed comes mostly from memory: to write each word, the machine reads the model once. So *speed ≈ memory speed ÷ model size*. Every machine gets a forecast from its spec sheet.
2. **Measured.** Someone who owns the machine runs `tokencast bench`. Their real number replaces the guess.
3. **Verified.** When three machines on three different networks agree within 15%, the number is Verified.

## How close is the formula?

<img src="docs/img/measured.svg" alt="Forecast vs measured: RTX 5060 Laptop and Tesla T4, mostly within 10%" width="100%">

| Machine | Model | Forecast | Measured |
|---|---|---|---|
| RTX 5060 Laptop | Llama 3.1 8B | 51.7 | **51.5** |
| RTX 4050 Laptop (6 GB, spills into RAM) | Llama 3.1 8B | 20.2 | **21.3** |
| RTX 5060 Laptop | Llama 3.2 3B | 118 | **107** |
| RTX 4050 Laptop | Llama 3.2 3B | 60.5 | **77.5** |
| RTX 5090 (desktop), short question | Llama 3.2 3B | 451 | **452** |
| RTX 5090, 4K half full | Llama 3.2 3B | 451 | **422** |
| RTX 5090, 16K half full | Llama 3.2 3B | 360 | **345** |

Close for 8B models, too low for small models on laptop cards. The free Kaggle Tesla T4 is within 10% for models that fit (it was tuned once: it's a 70 W card that slows itself down). More machines are how the formula gets fixed. That's where you come in.

## Add your machine

Five minutes, any NVIDIA GPU. You need [Node.js](https://nodejs.org) 18+ and [Ollama](https://ollama.com/download).

```bash
ollama pull llama3.2:3b
npx tokencast bench
```

Thinking of a bigger model? `npx tokencast fit gpt-oss:20b` checks memory and disk before you download it.

It finds your GPU, times three answers and **asks before sharing anything**.
It shares the GPU, driver, model and speed. Never your prompts, your files or your IP address.

No GPU? Measure a free Tesla T4: open the [Kaggle notebook](https://www.kaggle.com/code/shivashanmugam21/tokencast-bench), press **Copy & Edit**, then **Save & Run All**. It uses your own free Kaggle GPU hours. [More](kaggle/README.md).

## Under the hood

| | |
|---|---|
| **Formula** | One small JavaScript file shared by the website, the CLI and the server, so all three always agree. |
| **CLI** | [`tokencast`](https://www.npmjs.com/package/tokencast) on npm. No dependencies. Measures with Ollama or llama.cpp, and checks memory before loading. |
| **Data** | Supabase. Every upload is checked on the server; only summaries are public, and they're exported weekly to [`data/`](data). |
| **Website** | Cloudflare Pages, a 3D scroll film in plain JavaScript and three.js. |
| **Prices** | Flipkart and Amazon India, refreshed weekly by a GitHub Action. |

Everything runs on free plans. The full story, from setup to every design decision, is in **[docs/TECHNICAL.md](docs/TECHNICAL.md)**.

---

<p align="center">
  Code under <a href="LICENSE">MIT</a> · shared numbers under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a><br>
  Not affiliated with NVIDIA or any model maker.
</p>
