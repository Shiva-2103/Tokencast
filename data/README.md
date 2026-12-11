# Open data

`setup_stats.json` and `setup_stats.csv` are the public summary behind [tokencast.pages.dev](https://tokencast.pages.dev): one row per machine + model + precision + engine, refreshed every week by a GitHub Action.

| Column | Meaning |
|---|---|
| `median_tps`, `min_tps`, `max_tps` | Tokens per second across shared runs |
| `runs`, `devices` | How many runs, from how many machines |
| `verified` | 3+ machines on 3+ networks within 15% of the median (never on cloud GPUs) |
| `min_vram_share` | Lowest share of the model that sat on the GPU (1 = all of it) |

Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit "Tokencast" with a link. Raw runs are not published; they hold salted device and network hashes.
