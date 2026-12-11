# Security

## ***Overview***

Please report security problems privately, using **Security → Report a vulnerability** on this repository, not in a public issue. We aim to reply within a week.

---

## ***What is public, what is not***

| Data | Who can see it |
|---|---|
| `setup_stats` (median, range and machine count per machine + model + precision + engine) | Everyone. It is the open dataset the website shows, also exported weekly to `data/`. |
| Raw shared runs (`runs` table) | Only the `submit-run` function and the maintainer. Row Level Security blocks everyone else. |
| `review_queue`, `blocked`, the review functions | Only the maintainer in the Supabase SQL editor. The public key can't read or call them. |
| Device key | Stays on the user's machine (`~/.tokencast`). The server stores a salted SHA-256 hash of it. |
| IP address | Never stored. The server keeps a salted hash, used only for daily limits, blocking and Verified. |
| Prompts, answers, files | Never sent. The benchmark prompt is fixed and the CLI uploads numbers only. |

> The Supabase key inside the website and the CLI is the **publishable** key. It is meant to be public: it can only read `setup_stats`. The secret key and `DEVICE_SALT` live only in Supabase secrets.

> `setup_stats` is a security-invoker view over `private.setup_stats_rows()`, a function in a schema the API doesn't expose. That function is the only thing allowed to read `runs` on the public key's behalf, and it returns summaries only. Security Advisor's remaining notes ("RLS enabled, no policy" on `runs`, `blocked`, `cloud_hardware`) are on purpose: no policy means nobody but the server can read those tables.

---

## ***Threat model***

Anyone can run the CLI, so anything a client sends may be made up. What stops fake numbers from reaching the site:

| Risk | What stops it |
|---|---|
| Wrong machine claimed | The server works out the hardware from the GPU name itself; the client's id is ignored |
| Wrong model claimed | Ollama tags must belong to the model's family; GGUF file names are matched by the server |
| Made-up speed | Held for review when over 3× or under ¼ of the server's own forecast |
| A made-up first run setting the number for everyone | The first run of a setup is held unless it is within 0.5×–1.6× of the forecast |
| One person posing as many | Verified needs 3 machines on 3 different networks within 15%; cloud GPUs (a new machine every session) never become Verified |
| Flooding | 20 runs a day per machine, 40 per network; body size capped at 16 KB |
| A known bad actor | `block_device` / `block_network` refuse future runs and hide past ones |
| Typed-in numbers | The website form is gone; only the CLI can share |
| Scripts injected into the site | Content-Security-Policy: scripts only from the site itself; live values are written as text, never markup |
| A tampered npm package | Publishing from GitHub Actions with provenance (`publish-cli.yml`) |

---

## ***Reviewing held runs***

In the Supabase SQL editor:

```sql
select * from review_queue;                        -- held runs, with the ratio to the forecast
select approve_run('<run id>');                    -- show it on the site
select hide_run('<run id>');                       -- keep it hidden
select block_device('<run id>', 'reason');         -- refuse that machine, hide all its runs
select block_network('<run id>', 'reason');        -- refuse that network
```

> Approve only when the ratio has a reason you can see: a new kind of card, a model the formula handles badly, or a second machine that agrees.

---

## ***Accounts***

| Account | Keep it safe with |
|---|---|
| GitHub | 2FA; `main` protected so tests must pass; secret scanning on |
| npm | 2FA; trusted publishing from `publish-cli.yml` |
| Supabase | 2FA; the database password and secret key never leave the dashboard |
| SerpApi | Key only in the `SERPAPI_KEY` repository secret; regenerate it if it is ever pasted anywhere |

-----
