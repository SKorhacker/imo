# Design tooling: what is installed and why

Checked on 2 Dec 2026. Every instruction file was read in full before it was installed, because skills steer future work. Nothing was installed globally, no install script was run, and nothing was committed.

## Installed skills (`.claude/skills/`)

| Skill | Source | Commit | License | Why |
|---|---|---|---|---|
| `frontend-design` | anthropics/skills, `skills/frontend-design` (203k ★, pushed 1 Dec 2026) | `6e83444ffacecd38b93d1be8381967de84a427f6` | Apache-2.0 (LICENSE.txt shipped) | Lists the anti-slop calibration (templated looks, eyebrows, numbered sections, scattered fade-ins) and the plan, review, build, critique loop. Copied verbatim. |
| `web-interface-guidelines` | vercel-labs/web-interface-guidelines (1.3k ★, pushed 5 Oct 2026) | `434b7f91364665f2f733b310ec54809bf8f37937` | MIT | A concrete review checklist: a11y, focus, animation, touch (`touch-action`, `overscroll-behavior`), safe areas, `color-scheme`, `tabular-nums`, gesture alternatives. Upstream `command.md` was rewrapped as SKILL.md (only the frontmatter is new; the body is identical). `install.sh` was not run: it curls `main` into global folders. |
| `impeccable-craft` | pbakaus/impeccable v4.13.0 (121k ★, pushed 2 Dec 2026) | `4580b6df2415cb0ef30331efa3dd01efac54afe6` | Apache-2.0 | Five reference files only: `craft-floor`, `animate`, `delight`, `onboard`, `polish`, plus my own SKILL.md wrapper that states the modification and the spec overrides. |

## Rejected

- **Full impeccable install** (launcher, `.claude/settings.json` hooks, sub-agents, 560 KB browser scripts). On first run the launcher downloads a platform binary from the release channel (it is checksum-verified, but it is still a remote binary). The hooks run that binary on SessionStart, after every Edit/Write and on Stop. That is too much executable surface for a hackathon repo. The reference prose is the useful part.
- **nextlevelbuilder/ui-ux-pro-max-skill** (157k ★, MIT, code is clean with stdlib only). It works as a database of 80 styles, 194 product palettes and 74 font pairings that generates a design system by search. For a brief whose tokens are already pinned, that is the templated default we are trying to avoid, and its UX checklist overlaps with Vercel's guidelines.
- **anthropics/skills `theme-factory`, `canvas-design`, `web-artifacts-builder`**: they generate themes or artifacts and are not relevant to a pinned Next.js game UI.

## Dev tools to install when the Next app is scaffolded (step 1)

Pinned to versions at least 2 weeks old:

```bash
npm i -D @playwright/test@1.65.1 @axe-core/playwright@4.14.0 @lhci/cli@0.16.1 react-scan@0.5.7 leva@0.10.1
npx playwright install chromium
```

| Tool | License | Used in | For |
|---|---|---|---|
| `@playwright/test` | Apache-2.0 | every step | 390 px screenshots of each state, video of animations, `reducedMotion: 'reduce'` runs, the evidence for each step |
| `@axe-core/playwright` | MPL-2.0 | every UI step | automated a11y scan (contrast ≥ 4.5:1, labels, focus) inside the same Playwright specs |
| `@lhci/cli` | Apache-2.0 | steps 4, 10, deploy | Lighthouse budgets (perf, a11y, best practices) on home and pack routes |
| `react-scan` | MIT | steps 3, 4, 7 | flags wasted React re-renders during pack opening, odometers, live price ticks; dev only, never in production builds |
| `leva` | MIT | step 3 (pack sandbox), 7 (furnace) | live sliders for springs, delays, particle counts; dev only, stripped from production |

## How each is used per build step

| Build step | Skill / tool |
|---|---|
| Design plan (end of Phase 0) | `frontend-design` plan → review against brief; `impeccable-craft/craft-floor` |
| 1 Tokens and 3D buttons | `craft-floor` (browser surfaces: selection, caret, scrollbars, focus rings themed); `web-interface-guidelines` review |
| 2 Card | `animate` (tilt and holo as material, bounded filter cost); axe for the rarity gem and label |
| 3 Pack opening | `animate` + `delight`; Leva sandbox; Playwright video normal and reduced; react-scan; Chrome trace at 4× CPU |
| 4 Home hub | `craft-floor`; react-scan on odometers and live ticker; Lighthouse |
| 6 Collection and sheet | `web-interface-guidelines` (overscroll containment in sheets, virtualize > 50 cards) |
| 7 Furnace | `animate`, `delight` (intensity proportional to burn size); gesture needs a tap alternative ("Burn" button) |
| 8 Celebrations | `delight` (proportional to consequence; no celebration for ordinary taps) |
| 9 Onboarding | `onboard` (time to first value, skip option, no separate tutorial mode) |
| End of every step | `polish` + `web-interface-guidelines <changed files>` + axe |

## Rules from these sources that conflict with our spec (the spec wins)

- impeccable bans zero-blur offset shadows outside neobrutalism. Our Duolingo 3D buttons need the 4 px edge, so the button is the one exception.
- impeccable warns against bounce/elastic easing by reflex. Our springs come from the measured teardown, so they are authored, not reflex.
- impeccable treats progress rings and sparklines as decorative chrome. Ours (pack timer, album completion, 7 d chart) carry real state.
- Vercel's guidelines want Title Case on buttons and headings. Our copy is short internet-native English ("Burn the rekt", "Open next"). Keep sentence case for playful copy and Title Case only where it reads naturally.
- Vercel's guidelines say "URL reflects state" and to deep-link tabs. That applies to tabs and album filters, but not to game state (packs, balance), which lives in the store.
- frontend-design warns against all-caps labels and middle-dot meta strings. Our 3D button labels are uppercase like Duolingo's; keep that on buttons only and avoid all-caps eyebrows elsewhere.
