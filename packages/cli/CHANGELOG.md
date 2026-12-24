# Tokencast CLI changelog

## 0.3.0

Fixes from a field test on an RTX 5090, which ran at 452 tok/s where Tokencast forecast 212.

- **Fast cards are no longer capped.** The fixed 3 ms per token, which stopped every forecast at 333 tok/s, is now set per kind of GPU. That RTX 5090 forecast is now 451.
- **`bench` fills the conversation** to half of `--ctx` before timing. `--fill 0` asks only the short question, as before. Results will read a little slower than with 0.2.
- **`fit` reads the precision from the name**, such as Q6 or Q8. It stops if the name and `--bits` disagree.
- **`fit` and `bench` check free graphics memory** and tell you if a model fits on an idle card but not right now.
- **`bench --json` reports every model** as `ok`, `skipped` or `failed` with a reason, and exits 1 if nothing was measured or a model you named failed.
