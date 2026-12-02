---
name: impeccable-craft
description: Craft floor, motion, delight, onboarding and polish checklists (reference-only subset of pbakaus/impeccable). Use before any STONKS UI edit (craft-floor), when building animations or celebrations (animate, delight), the onboarding flow (onboard), and the final pass of each build step (polish).
license: Apache-2.0 (see LICENSE)
---

# Impeccable craft references (STONKS subset)

Source: https://github.com/pbakaus/impeccable at commit 4580b6df2415cb0ef30331efa3dd01efac54afe6 (skill v4.13.0), Apache-2.0.
Modified: only five files from `skill/reference/` are copied verbatim; this SKILL.md replaces upstream's. The launcher, the downloaded engine binary, the browser scripts, the hooks and the sub-agents were NOT installed (they download a binary on first run and add hooks on every edit).

## How to use here

- Read `reference/craft-floor.md` immediately before any UI edit.
- Read `reference/animate.md` for pack opening, furnace, odometers and celebrations; `reference/delight.md` for celebrations and mascot reactions; `reference/onboard.md` for the 30-second onboarding; `reference/polish.md` for the end-of-step pass.
- Any `{{scripts_path}}/impeccable <verb>` command, `impeccable context`, `motion-capture`, critique storage or `impeccable-motion-reviewer` agent mentioned in these files is unavailable. Substitute: Playwright screenshots at 390 px, Playwright video for motion (normal and `reducedMotion: 'reduce'`), and a Chrome performance trace. `{{command_prefix}}impeccable polish` means: read `reference/polish.md`.

## STONKS spec overrides these files where they conflict

The STONKS brief wins (impeccable itself says "the brief wins"). Known conflicts:

- **Hard offset shadow ban** (craft-floor): our Duolingo-style 3D buttons use a zero-blur 4 px bottom edge on purpose. Keep it on buttons only, never as a card shadow.
- **Bounce/elastic easing "by reflex"** (animate): our springs (stiffness 300 / damping 20, the XP overshoot) are authored and measured in the Phase 0 teardown, not reflex. Keep them; avoid bounce elsewhere.
- **Progress rings / sparklines as decorative chrome** (craft-floor): our pack timer ring, album rings and 7 d chart carry real state and data, so they are content. Do not add rings or sparklines that carry nothing.
- **Monospace as costume** (craft-floor): use tabular figures in Fredoka/Nunito for numbers, not a mono face.
- **Glyph/emoji icons ban**: agrees with our spec. Flames, gems, coins and arrows are authored SVG, never emoji.
- **"One authored moment"**: the pack opening is the focal moment. Everything else stays quick feedback.
