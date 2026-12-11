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
- Evidence: [`evidence/`](./evidence/) — 20 French screenshots, each 750×1334 px (a 375×667 viewport at 2× scale), default and 200 % text. Captured from `index.html` at phone width, not from a resized desktop window.
- Design sources: [collection filter](../../collection-filter.md), [copy tone](../../copy-tone.md), [design tokens](../../tokens.md).

## How to review

1. Open `index.html` in a browser at desktop width. The review panel (outside the frame) sets language (FR/EN), text size (200 %), the **Dino en sourdine** variant, and the scenario.
2. Start at the launch screen → **Ouvrir**. Record care with **Enregistrer le prochain soin** or a row’s **Marquer fait**; the status line and counts update.
3. To see the frame at phone size, resize the window to 375×667 (or any width under 500 px). The frame then fills the screen and the panel is hidden; change the panel controls at desktop width first.

## Layout order (top to bottom, default text)

1. Status-bar safe area (1.5 em) and header: brand, and **Profil** (Back in profile, manage and away views).
2. Pet scope row: **Tous**, then one chip per pet, horizontally scrollable. Tags show *Partagé* and *En sourdine*.
3. Summary line (**n en retard · m à venir**) with a **Résumé** toggle that opens a panel. The panel states the scope and that the summary ignores the filter.
4. Filter button (**Filtre : …**), which opens the options list. A filter that matches nothing shows the no-match message and **Réinitialiser le filtre**.
5. Care list, overdue first, then upcoming, paused, muted and done. The first overdue row and its record action sit above the dock at default text.
6. Suggestion and safeguard card (Dino scope or all pets, while a dose is overdue for Dino who is not muted).
7. Toast (transient confirmation), then the persistent dock: primary record action, **Absence**, and a scoped **Rapport** (or *Rapport : Dino* for one pet).
8. Navigation-bar safe area (1.25 em).

## Layout decisions

- **Report is scoped to one pet, with one eligibility rule.** From **Tous**, **Rapport** opens a chooser of pets (no household export). From a selected pet, **Rapport : {pet}** emits that pet’s report only. A muted pet gets no report from either entry point: the chooser lists it as unavailable, and the selected-pet action is marked unavailable and explains why when tapped (*Rapport indisponible : {pet} est en sourdine.*).
- **Dock is persistent and outside the scroll area.** Filter, pets and summary scroll with the list; the dock never scrolls away.
- **Summary counts respect scope, not the filter.** Filtering changes only the list; the summary keeps the underlying counts, which the panel explains.
- **Muted items are recordable, shown, but not counted.** A muted pet or muted item shows *En sourdine* and keeps its record action; it is excluded from overdue and upcoming totals. It keeps its due-based filter membership, so a muted overdue item stays visible under *En retard* (still not counted). The primary record action only targets counted overdue care.
- **Status is text first, colour second.** *En retard* uses the `boundaryInputError` token with a ⚠ glyph; *À venir*, *Fait aujourd’hui*, *En pause* and *En sourdine* are plain words.
- **Overdue rows carry a left rule** in `boundaryInputError` in addition to the text status.
- **Actions are buttons, not gestures.** Pet switching, filtering, recording and the dock need only taps; the pet row scrolls by swipe but every chip is also reachable by Tab.
- **Profile and management stay out of the care flow.** Profile → Gérer les animaux → Retour returns through a simple back stack. The passed-away pet sits in a collapsed disclosure, with its care no longer shown.
- **Colours use the token names** `landingPlum` (primary action), `landingTeal` and `landingTealDeep` (focus, context), `landingTealSoft` (selected chip), `noticeSurface` (pet tags and notices) and `petCareCollection` (list group). Hex values stay in `tokens.md`.

## Cutover fixtures

These match the umbrella’s integrated acceptance (#2973).

| Fixture | Purpose |
|---------|---------|
| **Dino** (owner): *Antiparasitaire*, due 9 Dec, overdue | First overdue row and record action above the dock; suggestion card |
| **Dino muted variant** (review panel: *Dino en sourdine*): *Antiparasitaire* stays listed as *En sourdine*, recordable, and drops out of both counts (summary reads 0 en retard · 1 à venir); Dino’s chip and manage view show *En sourdine*; no suggestion card | Muted pet keeps its overdue item visible and recordable, excluded from counts |
| **Dino**: *Vermifuge*, due 8 Dec, muted item | Recordable, shown as *En sourdine*, excluded from counts |
| **Poppy** (shared): *Brossage*, due 14 Dec, upcoming (*À venir*) | Up-to-date pet with a future item; shared tag |
| **Oscar** (muted pet): *Repas*, overdue | A muted pet’s items never count; no report from the chooser or the selected-pet action |
| **Maximilien-Augustin de la Garenne-Lacroix** (long name, no care) | Long-name truncation and the no-care message |
| **Nougat, Pixel, Lulu, Gaston** (no care) | Many-pet navigation (eight pets in the scope row) |
| **Biscuit** (passed away, 3 March 2026) | Shown only under Gérer les animaux, in a disclosure |

Scenarios switch the same fixtures: *no pets* (add-pet prompt only), *no care planned* (per pet), *paused only* (all items paused, banner), *all clear* (everything done, banner), *loading* (skeleton, aria-busy), and *error* (alert with Réessayer).

## Accessibility behaviour observed

- **Focus order** follows the visual order: Profil, pet chips (Tous, then each pet), summary toggle, filter, list actions, suggestion, dock. After an action, focus stays on the same control when it still exists; otherwise it moves to the control that replaces it (record → dock record action, or the first pet chip when none is left; open → Profil; Escape → filter toggle). Focus never falls to the document body. Escape closes the filter options.
- **Focus ring:** a 3 px outline in `landingPlum` with a 6 px halo from `boundaryFocusRing`.
- **Pet chips** expose their name and tag together (for example “Poppy, Partagé”), so ownership and muted state are announced.
- **Tap targets:** every enabled button is at least 44 px tall at default text (measured in Chromium at 375×667).
- **Tap independent of drag:** no action needs a drag; the pet row can be swiped, but each chip is a button.
- **Larger text (200 %):** the frame keeps its 375×667 size and text reflows. The header wraps (Profil drops to its own line), the summary wraps, the filter label wraps, and each list row stacks its status under the title. Dock buttons keep their full text height. The scroll area keeps a usable height, though it is small at this size (about 130 px, enough for the pet row). The dock is capped at 45 % of the frame and scrolls internally. Every button was scrolled into view in each checked state, and each landed fully inside the frame.
- **Many pets:** the scope row scrolls horizontally with eight pets; the selected chip is announced with `aria-pressed`.
- **Live updates:** the summary is an `aria-live` region; toasts use `role="status"`; the error state uses `role="alert"`; loading uses `aria-busy`.
- **Disabled-looking actions:** the muted pet’s **Rapport** keeps `aria-disabled="true"` (focusable, so the reason can be read from the toast), not `disabled`.

## Unresolved issues

1. **Dock at 200 % text.** The dock scrolls internally at 45 % of the frame, so **Rapport** is partly visible until the dock is scrolled. Reachability is verified; the owner still needs to decide whether secondary actions move into a menu or the dock becomes a single line at large text.
2. **Overdue row at 200 % text.** The first overdue row is not visible above the dock without scrolling the list, and the scroll area is small at this size (about 130 px). The default-text requirement is met; the larger-text requirement only asks for usable scrolling, which holds.
3. **French copy** is a first draft in `copy-tone` style and needs the owner’s review, including *Garde-fou* and the dose suggestion wording.
4. **Icons** are plain Unicode glyphs (⚠, ▾, ✓, ⏸) marked `aria-hidden`; no icon set is chosen.
5. **Not in the prototype:** adding a pet, real persistence, real reports, and the actual away-mode rules (the toggle only shows the banner).

## Verification

Run on the committed `index.html` in headless Chromium at 375×667, with `deviceScaleFactor` 2 for the screenshots, loaded from a `file://` URL:

- **Evidence:** all 20 French screenshots in `evidence/` were regenerated at 750×1334 px from the phone-width frame, including the default and 200 % filtered states, the muted-Dino variant and the report states.
- **Reachability:** in each of seven checked states (default, 200 %, overdue filter at 200 %, muted Dino at 200 %, report chooser at 200 %, a many-pet scope at 200 %, and the manage view at 200 %), every enabled button was scrolled into view and confirmed fully inside the frame, and the dock sat inside the frame. At default text, the first overdue row and its record action sat above the dock.
- **Behaviour:** recording, the overdue filter and its no-match state, the muted-Dino counts and suggestion, the report rule from both entry points, and the Tab order from Profil were exercised. The overdue row’s record action moves focus to the first pet chip once no counted care remains.
- **Console and network:** no console errors on any run; no requests other than the page’s own `file://` load.
- **Not checked here:** real touch hardware and a real screen reader. Those are open for the owner’s review.
