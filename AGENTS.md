# dayoblog — repository instructions

A [Hugo](https://gohugo.io) static site (`dayowrites`) using the **hugo-book** theme.
Content lives in `content/`; the site builds to `public/` and deploys via CI on push.

## Content sections

- `content/posts/` — blog posts (self-help, stories, thoughts). Front matter uses
  `title`, `date`, `draft`, `tags`.
- `content/sermons/` — sermon notes (see below).
- `content/docs/` — university / video notes.

## Sermons are mirrored from the Obsidian vault

The **Sermons** section (`content/sermons/*.md`) is **not authored in this repo**. Each
file is a **verbatim copy** of a sermon note kept in the user's Obsidian vault:

```
/Users/dayo/Library/Mobile Documents/iCloud~md~obsidian/Documents/matcha milk tea/020 Faith/Sermons
```

That vault folder is the **source of truth**. The user writes sermon notes there
during/after service, then they are copied into `content/sermons/` so Hugo can publish
them. The copy is 1:1: same filename, same front matter, same body. Sermon notes use these
properties, matching the vault's `170 System/Templates/sermon template.md`:

```yaml
title: "Sermon title"
date: 2026-12-06
series: ""
passage: ""
preacher: ""
tags: []
draft: true
```

`layouts/sermons/single.html` shows series, passage and preacher under the date.
Notes with `draft: true` are never copied, because this repository is public; when a
published note is marked draft, the sync removes its copy. The only file that is *not*
mirrored is `content/sermons/_index.md`, which carries Hugo menu config and is managed here.

### Keeping it in sync

Use the **`sync-sermons`** skill (`.agents/skills/sync-sermons/`). It reports the delta
(new / changed / orphaned) between the vault and the repo and copies new + changed
notes across. Always dry-run first:

```bash
.agents/skills/sync-sermons/sync-sermons.sh           # report delta (read-only)
.agents/skills/sync-sermons/sync-sermons.sh --apply   # copy new + changed notes
```

When the vault paths differ on another machine, override `SERMON_SRC` / `SERMON_DST`.

After syncing, the new `.md` files are untracked/modified in git — commit them only when
the user wants to publish. Pushing to the default branch triggers the CI/CD deploy.

## Shared workflow

- Follow the shared workflow in `~/.agents/AGENTS.md` and track actionable site work in `Dayo Product OS` (`Project = Web`).
- `~/matcha milk tea` symlinks to `/Users/dayo/Library/Mobile Documents/iCloud~md~obsidian/Documents/matcha milk tea`; `sync-sermons.sh` uses `~/matcha milk tea/...` by default and accepts `SERMON_SRC` / `SERMON_DST` overrides.
