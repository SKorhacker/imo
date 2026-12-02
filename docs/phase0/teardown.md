# Phase 0.2: reference timing teardown

Measured from public screen recordings of Pokémon TCG Pocket and Duolingo, frame by frame, on 2 Dec 2026.
**We take timings and feelings only.** The clips and frames were analysis material, kept in the session scratchpad. They are not in this repo, and nothing from them ships.

## Sources

| id | URL | What it shows | Clip | Format |
|---|---|---|---|---|
| tcg1 + tcg1b | https://youtu.be/YIjY8fFoU3k (Paldean Wonders, no commentary) | 10-pack bulk opening, 2 Rare reveals, summary grid, cards flying into the collection, "1,500 Collected!" milestone | 2:00–3:45 | 286×640, 30 fps |
| tcg2 | https://youtu.be/Z084WO7pI5E (Extradimensional Crisis, no commentary) | Pack select → stack entry → 10 tears → card reveals → Rare (holo) reveal | 3:00–4:00 | 480×560, 28.9 fps |
| tcg3 | https://youtu.be/J3_lGK5IF30 (1 h of openings) | Card cadence over 8 consecutive packs, one EX reveal | 5:00–6:00 | 1280×720 letterboxed, 30 fps |
| duo1 | https://youtu.be/zG2-cwQ_WHc ("Every Duolingo Animation (After Lesson)") | 9 lesson-end celebration screens, with stat chips and the Continue button | 0:00–1:18 | 336×640, 30 fps |
| duo2 | https://youtu.be/moKBq4PghvM | Lesson-end screens inside a meme edit. Used only to confirm the screen layout | 0:00–0:45 | 30 fps |
| duo5 | https://youtu.be/zl-1oDcZLr4 ("New Score Animation") | Score increase, then a reward chest that upgrades through tiers, opens, and pours gems | 0:00–0:13 | 60 fps |

Three more clips were rejected. One was an ad with no gameplay. One was filmed with a camera pointed at a phone, which is unusable. The third had been taken down.

## Method

- **Motion.** ffmpeg decodes each clip to 64×112 greyscale frames. For each frame I take the mean absolute difference with the previous frame. Runs of frames above max(2× the median, 2.5) become "motion segments" with a start, an end and a peak (`tools/beats.py` in the scratchpad).
- **Sound.** Audio is resampled to 16 kHz mono. Onsets are found by peak-picking the spectral flux of log-magnitude FFT frames (512-sample window, 10 ms hop), with a threshold of median + 3σ.
- **Labelling.** Contact sheets at 2–15 fps, viewed by eye, name each segment (tear, slide, spin…).
- **Easing.** I tracked the card's top edge frame by frame at native fps.
- **Duolingo layout.** For the stat chips and the CTA, I watched the mean brightness of the matching screen region per segment (`tools/duoroi.py`).

**Limits:**
- 30 fps gives ±33 ms of resolution. The duo5 clip is 60 fps (±17 ms).
- YouTube re-encoding can shift audio against video by about ±40 ms. Treat a sound-to-visual offset under 50 ms as "in sync".
- Every TCG recording is a **10-pack bulk opening**. Single-pack tear timings are inferred from them (marked *est.*).
- **The Duolingo XP progress bar (daily goal) was not found** in any public recording clean enough to measure. The XP *counter* count-up was measured instead. See "Gaps".

## Timing table

Times are seconds from the start of the beat. "n" is the number of independent occurrences measured. "Offset" is sound onset minus visual onset (positive means the sound comes later).

### Pokémon TCG Pocket: pack opening

| Beat | Duration | Easing / character | Sound offset | n | Spread |
|---|---|---|---|---|---|
| Pack stack flies in and settles (anticipation) | **1.70 s** | Fast arc from the top, long decelerating settle, no bounce. Peak motion at 0.45 s | none measurable (music bed) | 2 | 1.69–1.70 |
| Idle before the player tears | 0.45–0.5 s (player-paced) | Pack bobs gently, a light sweep along the tear line | – | 2 | – |
| Tear: one pack's foil flap peels off | ≈0.2 s per pack, then ~1.0 s of flap flight off screen | Flaps tumble upward and out | sound at each pack's tear, **0.20 s apart** (10 per bulk pack) | 2 | gaps 0.14–0.40, median 0.20 |
| Tear → first card in place (10-pack) | **2.8–2.9 s** | Everything goes blank for ~0.45 s, then the first card rises | – | 2 | 2.8–2.9 |
| Tear → first card in place (single pack) *est.* | ~0.9–1.0 s | 1 flap of 0.2 s + about 0.3 s of flight before the card starts + 0.45 s of rise | – | inferred | – |
| First card slides up from the bottom | **0.50 s** mean | **Ease-out, no overshoot.** 95% of travel at ~0.37 s, settled at ~0.47 s. A slight 3D tilt straightens on the way | **+20 to +80 ms** (sound lands as the card arrives) | 15 | 0.43–0.57 |
| Next card (swipe away and replace) | 0.10 s of transition | Hard cut-swipe, no easing visible at 30 fps | – | 40+ | 0.07–0.14 |
| Rarity gem pops under the card | ~0.28–0.31 s after the card appears | Small pop, together with a tick sound | **tick ≈ +0.30 s after the swipe**, very regular | 13 | 0.28–0.31 |
| Card-to-card cadence (fast tapper, commons) | **0.70 s** median | Player-paced | – | 13 | 0.57–0.80 |
| Whole all-common pack (first card → next pack's first card) | **5.2 s** median | – | – | 7 | 4.6–5.5 |
| **Rare reveal**: full beat from rays on to back to normal | **2.5 s** | 1) rainbow radial rays behind a card that is already face-up; 2) a *tease hold*; 3) a 360° spin (front → back → front); 4) a white flash and light burst; 5) the glow decays; 6) the background fades back | rays **+40 ms**, spin whoosh **+70 ms**, flash **−60 ms** (in sync) | 3 | 1.9–2.7 |
| ↳ tease hold (rays on, card still) | 0.1–0.47 s | Static, only the rays move | – | 3 | 0.1–0.47 |
| ↳ 360° spin | **0.70 s** | Accelerates into edge-on, decelerates out. The card back is visible for ~2 frames | – | 2 | 0.67–0.73 |
| ↳ flash peak after landing | +0.3 s | White wash, then a ray burst | sound in sync | 2 | – |
| ↳ glow decay + background fade | 0.6 s + 0.6 s | Linear-ish fade | – | 2 | – |
| NEW badge / star badge after a Rare lands | +0.9 s / +1.4 s | Small pops | – | 2 | – |
| Summary grid (10 packs) shown | ~2.7 s, then cards fly into the binder for 4.6 s | Cards cascade into the collection | – | 1 | – |
| Collection milestone card ("1,500 Collected!") | ~2.5 s on screen | Full-screen card | – | 1 | – |

### Duolingo: lesson-end celebration (duo1, 9 screens)

| Beat | Start | Duration | Easing / character | Sound | n | Spread |
|---|---|---|---|---|---|---|
| Characters pop in | 0.37 s | ~0.3 s | Scale-up with squash | **A 4-note chime arpeggio: onsets ~0.1 s apart, 0.35–0.5 s in total**, starting with the pop (−23 to +197 ms after the cut) | 9 | consistent pattern |
| "Lesson complete!" title | 0.75 s | **0.33 s** | Letters stretch and squash, one overshoot | part of the chime | 1 labelled | – |
| Characters' celebration loop | 0.9 s | ~1.0 s, then a quieter idle loop | Bouncy | – | 9 | – |
| Layout shifts up to make room for the stats | **2.3 s** | ~0.3 s | Ease-out | – | 6 | 2.23–2.37 |
| XP chip enters | 2.4–2.6 s | ~0.3 s | Fade and scale in | – | 2 | – |
| **XP count-up 0 → N** | right after the chip | **0.4 s** | **Strong ease-out**: 0 → 1 → 10 → 14 → 15 at 10 fps, so most of the count happens in the first 2 frames | – | 2 | 0.375–0.4 |
| Hold on the base XP | – | **0.8–0.9 s** | – | – | 2 | – |
| "Combo bonus" tag + extra XP (+5) | ~3.9 s | **0.2 s** | Tag fades in above the chip, sparkle | – | 2 | – |
| Score chip enters + count 0 → 100% | ~4.6 s | 0.4 s | Same ease-out; "PERFECT!" tag halfway through | – | 2 | – |
| **Continue button becomes active** | **5.8–6.0 s** | – | Dimmed first, then full | – | 5 | 5.80–6.97 (one outlier) |

### Duolingo: reward chest (duo5, 60 fps, n = 1)

| Beat | Start | Duration | Notes | Sound offset |
|---|---|---|---|---|
| Chest appears (lowest tier) | 0 | 0.2 s | White background | – |
| Tier upgrade on tap (Regular → Rare → Epic) | +0.5 s | **~0.17 s per tier** | The background colour swaps fully (white → blue → purple), with a swirl ring | +50 / −30 ms |
| Hold on the final tier | – | ~0.8 s | Tier label shown | – |
| Lid pops open | +1.5 s | 0.1 s | Sparkles | **0 ms** |
| Glow builds up | – | 0.6 s | – | – |
| White-out | – | 0.2–0.3 s | Full-screen flash | – |
| Reward pours in (gems pile up, bounce) | – | 0.8 s | Label "+50" lands 0.5 s in, the button 0.4 s in | – |

### Patterns across both apps

1. **Sound lands on contact, not on the start of the motion.** Card arrivals put the sound 20–80 ms after the motion starts. Pops, opens and flashes are within ±60 ms.
2. **TCG motion is calm. Duolingo motion is bouncy.** TCG cards ease out with **no overshoot**: the drama comes from the background, light and spin. Duolingo characters and the title squash and overshoot.
3. **Rewards are staged, never dumped.** The Duolingo end screen spreads 4 reveals over 6 s, and the CTA is held back until ~6 s. TCG holds the NEW and star badges 0.9–1.4 s after a Rare lands.
4. **Tension is a hold, not a slowdown.** The TCG Rare reveal holds the rays for 0.1–0.47 s before the spin. The Duolingo chest holds ~0.8 s on the final tier before opening.
5. **The fast path is really fast.** A seasoned TCG player clears an all-common pack in **~5.2 s**, at **0.7 s per card**, and the game allows it: there is no forced dwell on commons.

## Translate to STONKS

### Motion tokens (Motion springs, mass 1; overshoot and settle computed by simulation)

| Token | Value | Overshoot | 95% / settled (2%) | Use | Grounded in |
|---|---|---|---|---|---|
| `card.enter` | stiffness 160, damping 25 | ~0% | 0.37 s / 0.45 s | Card rising into place, summary row, sheets | TCG card slide (0.50 s, no overshoot) |
| `card.fan` | **stiffness 300, damping 30** | 0.4% | 0.22 s / 0.25 s | Cards fanning out of the pack, staggered 60 ms | TCG's calm motion. **Changes the spec**, see below |
| `pop` | stiffness 350, damping 24 | 7% | 0.14 s / 0.32 s | Badges, gems, title, chips, mascot reactions | Duolingo title and character squash |
| `snappy` | stiffness 600, damping 40 | 1% | 0.14 s / 0.16 s | Button release, toggles | – |
| `flip.common` | 0.45 s tween, ease-in-out (180°) | – | – | Tap-to-flip for Common and Rare | Spec value, kept |
| `flip.big` | **0.70 s**, 360° (front-back-front), ease-in-out | – | – | Epic and Legendary reveal | TCG Rare spin 0.67–0.73 s |
| `countup` | **0.40 s**, cubic-out | – | – | $STONK, XP and price odometers | Duolingo XP count (0.375–0.4 s) |
| `countup.bonus` | 0.20 s | – | – | Combo multiplier, burn bonus | Duolingo combo bonus |
| `gem.delay` | 0.30 s after the card lands, with a tick sound | – | – | Rarity gem pop | TCG gem tick (0.28–0.31 s) |

### Checking the spec's own numbers against the measurements

- **0.6 s anticipation: agree, for a single pack.** TCG's 1.7 s entry animates a 10-pack stack. A single pack doesn't need it. Keep the 0.6 s float-and-wobble, then an idle loop (bob + a light sweep along the tear line, like TCG) until the player swipes. Don't add an extra forced wait.
- **0.45 s flip: agree for Common and Rare, too short for Epic and up.** The TCG rarity moment is a **0.70 s 360° spin** after a **0.1–0.47 s tease hold** with rays already on. Use 0.45 s for normal cards and 0.7 s plus a 0.4 s tease for Epic and Legendary.
- **Fan spring stiffness 300 / damping 20: disagree.** That spring overshoots **10.7%** and settles in 0.34 s. Five cards each wobbling 10% reads cheap next to TCG's zero-overshoot motion. Use **300 / 30** (0.4%, settled at 0.25 s). Keep the bounce for the `pop` token (badges, mascot), where Duolingo uses it.
- **Fix in the step 1 design plan:** its `spring.bouncy` (260/12) overshoots **28%** and takes 0.66 s to settle. That's far beyond either reference. Replace it with `pop` (350/24, 7%).
- **The Legendary's 0.8 s pause is plausible but long.** No measured reveal holds still for more than 0.47 s. Keep the 0.8 s for Legendary only (3% of packs), and only if the rays and the dimmed screen keep moving during it, never a frozen frame.
- **Rarity-escalating sound is a spec addition, and it is consistent with the references.** Put sounds on contact (arrival, landing, open), not on the start of the motion. Allow 20–80 ms after the start of a slide.
- **New from the references:**
  - an empty beat of ~0.45 s between the tear and the first card;
  - the gem tick 0.3 s after each card;
  - holding the "Open next" CTA until the summary has finished staging, about 1.5 s for a pack. Duolingo holds Continue for 5.8–6.0 s after a whole lesson; a pack is a smaller unit.

### Per-opening time budget (from the tap on the pack to the active summary CTA, excluding the player's own wait)

| Path | Beats | Budget | Reference |
|---|---|---|---|
| **Fast path** (all Common or Rare, after the first 3 openings). The player taps the face-down fan once and all 5 cards flip in sequence | entry 0.6 + tear 0.3 + empty beat 0.3 + fan 0.25 + auto-flip 5 × 0.45 staggered by 0.12 (≈0.95) + summary staging 0.6 | **≈ 3.0 s, ceiling 4.0 s** | TCG fast tapper: 5.2 s per pack (4.6–5.5) |
| **Full ritual** (best card Rare, tap to flip each) | entry 0.6 + tear 0.4 + empty beat 0.45 + fan 0.25 + 5 × (0.45 flip + 0.3 gem tick) = 3.75 + summary 1.0 | **≈ 6.5 s of animation**, plus taps at ~0.7 s each | TCG: 0.7 s per card |
| **Epic** (last card) | full ritual + 0.4 tease + 0.70 spin instead of 0.45 + 0.3 flash + 0.6 glow decay | **≈ 8.0 s** | TCG Rare reveal 1.9–2.7 s |
| **Legendary** (last card) | full ritual + dim 0.3 + 0.8 hold with live rays + 0.70 spin + 0.3 flash + 1.2 confetti and glow + 1.0 mascot reaction; NEW badge at +0.9 s, CTA held until ~+2.5 s | **≈ 10.5 s, ceiling 12 s** | Longest TCG reveal 2.7 s, Duolingo CTA held 6 s. Acceptable because it happens in about 3% of packs |

**Rules:**
- The fast path switches on automatically after 3 openings, but **never for a pack that holds an Epic or better**. Those always get the full ritual.
- The pack glow already hints at the best rarity during anticipation, so the fast path never feels like it hid something.
- A tap during any reveal finishes the current beat instantly (skip), except during the 0.8 s Legendary hold.

## Gaps and what would close them

1. **The Duolingo XP / daily-goal progress bar fill** (its hold, overshoot and settle) wasn't measured: no clean public recording turned up. Closing it takes 1 minute: record your own Duolingo session-end on an iPhone (60 fps screen recording) and I'll run the same scripts on it.
2. **The TCG single-pack tear** is inferred from bulk openings. A 60 fps recording of one single pack, from your phone, would turn the "*est.*" row into a measurement.
3. **The sound-to-visual offsets** carry the ±40 ms uncertainty of YouTube encoding. Phone recordings would cut that to ±17 ms.
