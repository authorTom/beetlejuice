# README house style — authorTom projects

The shape every README follows. Sections in this order; omit one only when the
project genuinely has nothing to say under it, never reorder.

```
# Project Name

**One sentence saying what it is.** Then two or three sentences on who it is
for and what problem it solves. No badges, no emoji, no centred divs.

![Hero screenshot](docs/screenshots/hero.png)

| Secondary shot | Secondary shot |
| --- | --- |
| ![…](…) | ![…](…) |

## Why it exists          <- the argument. What you did before, why that hurt.
## What it does           <- features, as bold-led bullets
## Run it                 <- ### With Docker (recommended) / ### From source
## Configuration          <- table of env vars, then "everything else is in the UI"
## How it's built         <- tree diagram + a paragraph of consequence
## Security               <- only where the project handles accounts or data
## Backing up             <- only where there is state worth losing
## Licence
```

## Rules

**Voice.** Second person, present tense, plain English. Say what a thing does
for the reader, not what it is. Prefer "your notes stay on your machine" over
"local-first architecture".

**British English throughout.** Licence (noun), organise, catalogue, colour,
behaviour, whilst→while. American spellings appear in Lumina ("catalog") and
Nib; normalise them.

**Headings.** Sentence case. No emoji anywhere in headings. "Run it", not
"🚀 Getting started (about 10 minutes)".

**No badges.** No shields.io rows, no `<div align="center">`. They add noise
and date badly (Lumina's "Next.js 16" badge is a maintenance liability).

**One-sentence pitch is bold.** It is the first thing after the H1 and the
thing GitHub search results show.

**Screenshots.** Hero image immediately after the pitch. Further shots in a
two-column table with bold captions. Alt text describes what is *in* the shot
for someone who cannot see it — never "screenshot".
Paths: `docs/screenshots/`. (SimHub currently uses `public/screenshots/`;
leave the files where they are, it is a served directory.)

**Run it.** Always Docker first, headed "### With Docker (recommended)", then
"### From source". Always include what to do *after* it starts — the first
URL, the first account, the first thing to create. A quick start that ends at
"it is running" is only half the instruction.

**Configuration.** A table: `| Variable | Default | What it does |`. Runtime
knobs only. Anything editable in the app's own UI is named as such, so nobody
goes looking for an env var that does not exist.

**"What it is not".** Where a project invites a fair comparison (SimHub vs a
commercial platform), keep the honest limitations. It is the most trustworthy
paragraph in the file. Keep it short and unapologetic.

**Licence.** Always the last section, always spelled "Licence", always links
to the LICENSE file. If there is no LICENSE file, do not claim a licence.
