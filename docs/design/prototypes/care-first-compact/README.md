---
title: Care-first compact prototype — handoff (01B)
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-11
tags: [design, ux, prototype, care-first, accessibility]
---
# Care-first compact prototype — handoff (01B)

Design artifact for [#2977](https://github.com/AgathaTrack/AgathaTrack/issues/2977) under umbrella [#2973](https://github.com/AgathaTrack/AgathaTrack/issues/2973). It is a clickable static prototype in a 375×667 device frame, not production Flutter. The owner verdict on this prototype gates the integrated layout and [#2982](https://github.com/AgathaTrack/AgathaTrack/issues/2982); it is not a delivery DoD item.

- Prototype: [`index.html`](./index.html) (self-contained: inline CSS and JS, no build step, no network requests, fictional data only).
- Evidence: [`evidence/`](./evidence/) — 375×667 French screenshots at 2× scale, default and 200 % text.
- Design sources: [collection filter](../../collection-filter.md), [copy tone](../../copy-tone.md), [design tokens](../../tokens.md).

## How to review

1. Open `index.html` in a browser (or in a 375×667 responsive viewport).
2. Start at the launch screen → **Ouvrir**. Record care with **Enregistrer le prochain soin** or a row’s **Marquer fait**; the status line and counts update.
3. Use the review panel (outside the frame) for the other states: language (FR/EN), text size (200 %), and scenario (no pets, no care planned, paused only, all clear, loading, error).

## Layout order (top to bottom, default text)

1. Status-bar safe area (1.5 em) and header: brand, and **Profil** (Back in profile, manage and away views).
2. Pet scope row: **Tous**, then one chip per pet, horizontally scrollable. Tags show *Partagé* and *En sourdine*.
3. Summary line (**n en retard · m à venir**) with a **Résumé** toggle that opens a panel. The panel states the scope and that the summary ignores the filter.
4. Filter button (**Filtre : …**), which opens the options list. A filter that matches nothing shows the no-match message and **Réinitialiser le filtre**.
5. Care list, overdue first, then upcoming, paused, muted and done. The first overdue row and its record action sit above the dock at default text.
6. Suggestion and safeguard card (Dino scope or all pets, while a dose is overdue).
7. Toast (transient confirmation), then the persistent dock: primary record action, **Absence**, and a scoped **Rapport** (or *Rapport : Dino* for one pet).
8. Navigation-bar safe area (1.25 em).

## Layout decisions

- **Report is scoped to one pet.** From **Tous**, **Rapport** opens a chooser of pets (no household export); muted pets are listed as unavailable. From a selected pet, **Rapport : {pet}** emits that pet’s report only.
- **Dock is persistent and outside the scroll area.** Filter, pets and summary scroll with the list; the dock never scrolls away.
- **Summary counts respect scope, not the filter.** Filtering changes only the list; the summary keeps the underlying counts, which the panel explains.
- **Muted items are recordable but not counted.** A muted pet or muted item shows *En sourdine* and keeps its record action; it is excluded from overdue and upcoming totals.
- **Status is text first, colour second.** *En retard* uses the `boundaryInputError` token with a ⚠ glyph; *À venir*, *Fait aujourd’hui*, *En pause* and *En sourdine* are plain words.
- **Overdue rows carry a left rule** in `boundaryInputError` in addition to the text status.
- **Actions are buttons, not gestures.** Pet switching, filtering, recording and the dock need only taps; the pet row scrolls by swipe but every chip is also reachable by Tab.
- **Profile and management stay out of the care flow.** Profile → Gérer les animaux → Retour returns through a simple back stack. The passed-away pet sits in a collapsed disclosure, with its care no longer shown.
- **Colours use the token names** `landingPlum` (primary action), `landingTeal` and `landingTealDeep` (focus, context), `landingTealSoft` (selected chip), `noticeSurface` (pet tags and notices) and `petCareCollection` (list group). Hex values stay in `tokens.md`.

## Cutover fixtures

These match the umbrella’s integrated acceptance (#2973).

| Fixture | Purpose |
|---------|---------|
| **Dino** (owner): *Antiparasitaire*, due 9 Dec, overdue | First overdue row and record action above the dock |
| **Dino**: *Vermifuge*, due 8 Dec, muted item | Recordable, shown as *En sourdine*, excluded from counts |
| **Poppy** (shared): *Brossage*, due 14 Dec, upcoming (*À venir*) | Up-to-date pet with a future item; shared tag |
| **Oscar** (muted pet): *Repas*, overdue | A muted pet’s items never count |
| **Maximilien-Augustin de la Garenne-Lacroix** (long name, no care) | Long-name truncation and the no-care message |
| **Nougat, Pixel, Lulu, Gaston** (no care) | Many-pet navigation (eight pets in the scope row) |
| **Biscuit** (passed away, 3 March 2026) | Shown only under Gérer les animaux, in a disclosure |

Scenarios switch the same fixtures: *no pets* (add-pet prompt only), *no care planned* (per pet), *paused only* (all items paused, banner), *all clear* (everything done, banner), *loading* (skeleton, aria-busy), and *error* (alert with Réessayer).

## Accessibility behaviour observed

- **Focus order** follows the visual order: Profil, pet chips (Tous, then each pet), summary toggle, filter, list actions, suggestion, dock. After an action, focus stays on the same control when it still exists; otherwise it moves to the control that replaces it (record → dock record action, or the first pet chip when none is left; open → Profil; Escape → filter toggle). Focus never falls to the document body. Escape closes the filter options.
- **Focus ring:** a 3 px outline in `landingPlum` with a 6 px halo from `boundaryFocusRing`.
- **Pet chips** expose their name and tag together (for example “Poppy, Partagé”), so ownership and muted state are announced.
- **Tap targets:** every button is at least 44 px tall at default text (checked with Playwright).
- **Tap independent of drag:** no action needs a drag; the pet row can be swiped, but each chip is a button.
- **Larger text (200 %):** the frame keeps its 375×667 size and text reflows. The header wraps (Profil drops to its own line), the summary wraps, the filter label wraps, and each list row stacks its status under the title. Long names wrap inside rows and truncate with an accessible name in pet chips.
- **Many pets:** the scope row scrolls horizontally with eight pets; the selected chip is announced with `aria-pressed`.
- **Live updates:** the summary is an `aria-live` region; toasts use `role="status"`; the error state uses `role="alert"`; loading uses `aria-busy`.

## Unresolved issues

1. **Dock at 200 % text.** The dock grows to its natural height capped at 50 % of the frame and scrolls internally. The secondary **Rapport** button can sit partly below the visible dock until the dock is scrolled. Decide whether the secondary actions move into a menu or the dock becomes a single line at large text.
2. **Overdue row at 200 % text.** The first overdue row is not visible above the dock without scrolling the list. The default-text requirement is met; the larger-text requirement only asks for usable scrolling, which holds.
3. **French copy** is a first draft in `copy-tone` style and needs the owner’s review, including *Garde-fou* and the dose suggestion wording.
4. **Icons** are plain Unicode glyphs (⚠, ▾, ✓, ⏸) marked `aria-hidden`; no icon set is chosen.
5. **Not in the prototype:** adding a pet, real persistence, real reports, and the actual away-mode rules (the toggle only shows the banner).

## Verification

- Flow test in Chromium: launch → record → counts update; overdue filter with no matches; scope and filter reset; panel open and close; profile → manage → back; away on/off; report chooser from All and scoped report toast; all seven scenarios render with no console errors.
- Focus after open, report, record, Escape and scope change checked: each lands on a real control.
- No external requests in the page (checked by recording every request).
- Keyboard: Tab order checked from Profil through the scope row.
- Tap targets: all buttons ≥ 44 px at default text.
