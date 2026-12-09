# Security

## ***Overview***

Please report security problems privately, using **Security → Report a vulnerability** on this repository, not in a public issue. We aim to reply within a week.

---

## ***What is public, what is not***

| Data | Who can see it |
|---|---|
| `setup_stats` (median speed per machine + model + precision + engine) | Everyone. It is the open dataset the website shows. |
| Raw shared runs (`runs` table) | Only the `submit-run` function and the maintainers. Row Level Security blocks everyone else. |
| Device key | Stays on the user's machine (`~/.tokencast`). The server stores a salted SHA-256 hash of it. |
| IP address | Never stored. The server keeps a salted hash, used only for daily limits and for Verified. |
| Prompts, answers, files | Never sent. The benchmark prompt is fixed and the CLI uploads numbers only. |

> The Supabase key inside the website and the CLI is the **publishable** key. It is meant to be public: it can only read `setup_stats`. The service role key and `DEVICE_SALT` live only in Supabase secrets.

-----
