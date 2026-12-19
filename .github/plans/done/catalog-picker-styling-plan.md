# Plan — Catalog picker: styling (design → code)

**Status:** closed 2026-12-19, archived. Parts 0–5, the pre-close-out
scrollbar rail-ends gate and close-out are done; the parent's step 2c
is complete. Real catalog formatting, eligibility, pricing, saving and
the open-dialog freshness policy stay with
[`catalog-picker-dialog-plan.md`](../catalog-picker-dialog-plan.md)
(steps 2½–6, review follow-up 2). The hand-drawn assets, token renaming,
the stylesheet merge, Remember / Recall and Russian strings stay with
their roadmap items. The lasting rules live in
[`docs/design-system.md`](../../../docs/design-system.md).
**Owner:** user (design authority, reviews every part in the browser,
commits) + agent (CSS, the behaviour the design adds, browser checks)
**Session note:** sessions start cold. This file, the approved Figma
`picker` frames, the `Components` library and
[`docs/design-system.md`](../../../docs/design-system.md) are the hand-off.
Keep this file current as parts land (✅ divergence blockquotes under
each part).
**Trigger:** The picker's design is approved for all three catalogs at
every layout
([`catalog-picker-design-plan.md`](./catalog-picker-design-plan.md)).
Bringing the dialog up to it was step 2c of
[`catalog-picker-dialog-plan.md`](../catalog-picker-dialog-plan.md), but
the work outgrew one step: chrome, aside, cards, four layouts, states and
motion, plus a few questions left for the browser. This plan owns step
2c; the parent's step 2c is a pointer here.

## Where things live

- **Design source:** Figma file `Nagara`, page `Picker`: the `picker`
  frame (`1389:14`, approved only) with the design rounds in
  `picker — explorations` (`1389:15`) below it; and the `Components`
  page (`944:15`) — node map in the **ui-figma-source** rule. Design
  values come from the library's variables
  (`get_variable_defs`; each carries its CSS name), never from memory.
- **Rules:** `docs/design-system.md` (`DS §anchor`). Component-specific
  reasoning (sizes, markup notes, why an option won) is in the archived
  design plan's decision log, cited here as `design D<n>`.
- **Behaviour (fixed):** the parent plan's S2 / S2b decisions and the
  done steps 2a / 2b. Changing them is a parent-plan decision.
- **Code today:** `public/components/catalog-dialog.mjs` (the dialog),
  `public/utils/catalog-filter.mjs` (search / filter logic), and the
  `@layer picker` / `@scope (dialog.catalog-dialog)` stylesheet at
  `public/common/picker.css`. Assets in
  `public/assets/{icons,strokes}/` (DS §assets).
- **Content extremes** (measured 2026-10-27 from `reference/*.json`;
  re-measure if the catalogs change much) — for the check page's fixed
  set (S), card wrapping (part 3) and narrow layouts (part 4):

  | | abilities en / ru | spells en / ru | rituals en |
  | --- | --- | --- | --- |
  | entries | 75 | 49 | 68 |
  | longest name | 35 "Mystical Tradition: Witches' Circle" / 41 "Исключительный Атрибут: Сообразительность" | 19 "Illusory Correction" / 20 "Иллюзорная Коррекция" | 35 "Rite of Opening and Rite of Sealing" |
  | description median / max | 84 / 120 · 84 / 107 | 72 / 90 · 76 / 105 | 144 / 210 |
  | rank text median / p90 / max | 68 / 97 / 137 · 70 / 95 / 139 | 68 / 88 / 113 | — (untiered) |
  | effects per rank | 1–5, median 1 | 1–3 | — |

  `acrobatics` carries every field at once (starting equipment, a check
  attribute, a reaction) — a good "everything" sample.

## Goals

1. The dialog matches the approved `picker` frames for traits, talents
   and rituals, at every layout (DS §responsive): two columns, slim
   aside, one column, short windows, plus touch.
2. Reusable presentation markup and styles for each catalog's entries
   and compact previews, exercised with fixture inputs rather than
   disposable gallery-only markup. Later callers reuse this presentation
   code when connecting real data (parent steps 4 / 5, Chunk I step 4).
3. The behaviour the design adds (below) works and is tested.
4. One cheap way to check every catalog × layout after a CSS change.

## Non-goals

- Catalog-to-presentation formatting, real eligibility / pricing
  calculations, character-state integration and saving (parent steps
  3 / 4 / 5; Chunk I step 4). Fixtures supply display values and
  availability states; the presentation code does not duplicate those
  domain rules.
- Live character updates while the picker is open. Styling uses frozen
  inputs; the final freshness policy remains a parent-plan obligation
  (review follow-up 2), not a permanent deferral agreed here.
- The rest of the sheet and the other pages (roadmap Phase 8 "Visual
  redesign"); the drawings, which replace placeholders later (DS §assets).
- Russian strings (roadmap l10n item); Remember / Recall as a feature
  (roadmap item, `TODO(trait-recall)`); the weapons / armor dialog (S2-11).

## Behaviour the design adds

Moved from the parent's step 2c:

- **Messages** (design D19): the loader shows only after ~300 ms of
  pending `entries`, with "Loading…" announced but not shown. No matches
  gains **Clear filters**, which empties the search and unchecks every
  chip (focus moves to the search field, as Retry does). Texts: "Couldn't
  load the list." / "Nothing left to learn here." / "Nothing matches." /
  "Select a rank to see it here." (the last caller-tunable for untiered
  catalogs).
- **Counter projection** (design D13, D24): while a rank is selected the
  header counter shows old → new balance. The parent's `header` option is
  a static node, so projecting needs a re-render on selection change
  (e.g. `header?: Node | (selection) → Node`).
- **Selection status** (design D18): add a caller-supplied way to describe
  the selection, alongside the dynamic header. The footer has Empty
  (caller-tunable hint), Ready (name, rank / level where applicable,
  cost / gain / free) and Blocked (`canCommit` reason) states. Preserve
  the live `<output>` semantics and `canCommit` as the commit guard;
  presentation does not calculate prices. Settle the API shape in part 1.
- **Search clear ✕** is a scripted button, inert and grey while the field
  is empty (design D25, kept by D29) — not the native cancel control.
- **Responsive interactions** (design D32): the filter toggle and active
  chip count, footer-triggered preview popover, touch autofocus exception
  and keyboard Search action are behaviour, not just CSS. Part 4 owns
  them; tooltips belong to part 3.

## Open items

- **S. Check page.** ✅ _Resolved 2026-11-17._ A dev-only page rendering the picker for every
  catalog at every layout side by side, so one CSS edit + one look covers
  the matrix. Layouts switch on the window size, so each layout needs
  its own iframe viewport. A small, purpose-built story gallery was
  approved on 2026-11-17, not the Storybook package or a general
  component explorer. This amends the parent's S2-9 "no harness file"
  choice for step 2c.
  - **Data:** fixed representative fixtures based on real catalog
    entries, plus clearly identified edge cases. They are refreshed
    deliberately, not fetched from live catalogs on each load.
    Loading / failure states and balances are controlled scenarios;
    fixtures are test specimens, not another source of RPG rules.
  - **Location / serving:** gallery-only files live in a dedicated,
    version-controlled folder outside `public/`. The existing server
    serves them through a dev-only route during normal `npm run start:dev`;
    no separate server or build is needed. Production returns 404 for
    gallery and fixture URLs, including direct-file requests, rather than
    merely hiding a link or falling through to the SPA. Exact folder /
    route names are implementation details for part 0.
  Record viewport width **and height** separately from the expected
  dialog dimensions. The Figma `1200` desktop shell is not a 1200-wide
  browser viewport: design D23's 32 px outer gutters require at least
  1264 px; its 800 px shell height needs 864 px of viewport height.
  The matrix covers desktop, slim aside, floating one-column, 360 and
  320 px phones, and the 844 × 390 short-window case. Map each frame to
  its viewport before comparing; exact breakpoint thresholds settle
  in part 4.
- **F. Tradition chips** (design D31). ✅ _Resolved 2026-11-22._
  Keep source chips only: Ability / Spell for traits, Boon / Sin for
  talents, none for rituals. Neither "My traditions" nor individual
  tradition chips are added; tradition tags remain searchable.
  `Molecules/Filter group` keeps its unused tradition kinds.
- **Chip hover** (design D10). ✅ _Resolved 2026-11-22._
  Rotate the caption by 4° from its stable per-chip tilt; keep the
  stroke and ink unchanged. Only real hover triggers it, and reduced
  motion makes the change instant.
- **Counter markup and motion** (design D24): one cross-fading element or
  two (old slides left, "→ new" fades in). **Resolved in 5b, 2026-12-12:**
  keep the separate parts settled in 1b; unchanged parts slide to their new
  positions and new / changed values fade and slide in. No new pricing logic.
- **Tooltip route** (design D17): implemented in 3d with hint popovers,
  native interest on hover / focus, tap toggling and CSS anchor positioning.
- **Long Traditions value** in the 192 px preview (design D34): follow
  Figma and truncate the value only; keep the mark visible and operable.
- **Search focus across refocus** (exploration, raised by the user
  2026-11-23). **Option 2 approved and implemented 2026-12-12 in
  5b; signed off with 5b 2026-12-12.** Keep the refocus behaviour, but let the
  focused search look persist through quick actions. Every control that
  hands focus back to search does so on `click`: the ✕ clear, mouse chip
  clicks, Clear filters and Retry. Between `mousedown` and `click` the
  field blurs, so its focused look (taller field, raised label, accent
  rule, active fill) drops and returns. Today it snaps. Once 5b animates
  search focus, each such click would replay the collapse / expand.
  - **Option 1: delay the collapse** (the user's suggestion). Only the
    unfocused rule carries a short `transition-delay` (~100–150 ms); the
    focused rule has none. Focusing stays instant, and a refocus inside
    the window cancels the pending collapse. CSS-only. Caveats: every
    focus-driven property needs the delayed transition (field height,
    label position, rule and fill colours, icon margins);
    `--search-height` needs `@property`, or the transitions go on
    `block-size` / `inset-block-end` directly. A press held past the
    delay still replays it, and a real blur lags by the delay. DS
    §motion stops every transition under reduced motion, so a
    delay-only transition needs a DS note there or the snap returns.
  - **Option 2: keep focus from leaving.** Call `preventDefault()` on a
    mouse `mousedown` over those controls. The field never blurs; the
    click still clears / toggles / retries, and the existing refocus
    still covers focus arriving from elsewhere. Touch and keyboard keep
    native focus, as now. This removes the cause, so long presses,
    reduced motion and real blurs need nothing extra. Caveats: gate on
    the pointer type, because touch also fires a compatibility
    `mousedown`. Firefox drops `:active` after a prevented `mousedown`,
    which matters if the 5b pressed wobble keys on `:active`.
  - **Option 3: sticky engaged state.** A scripted `data-*` flag is set
    on focus and cleared on `focusout` only when focus leaves the aside.
    This is the most flexible option, but it adds state to keep in sync.
    Use it only if options 1–2 fall short.
  - **Decision:** preserve focus for mouse quick actions (option 2),
    without a collapse delay or sticky engaged state. Touch and keyboard
    keep native focus behaviour. Implementation prevents mouse
    `pointerdown` and forwards mouse label activation to its checkbox
    without the label's separate focus transfer. Pressed wobble is
    event-driven, not `:active`-dependent; the browser check preserved it.
- **Browser results back into Figma.** When a browser round changes the
  look, the agent proposes the matching Figma change; it writes only
  when the user asks (**ui-figma-source**).
  ✅ _Synced 2026-11-22 at the user's request._
  `Atoms/Search input` (`1460:31`), State = Focused (`1460:41`):
  the grey `Clear` instance (`1598:3337`) moved up 8 px to align with the
  search glyph, as the enabled clear already does. The component
  description now records the scripted clear and mouse-only chip-refocus
  behavior instead of the old native-clear / trial wording.
  ✅ _Synced 2026-11-24 at the user's request._
  `Organisms/Trait entry` (`1573:2144`) gained a `Meta` boolean
  property (on by default), bound to each variant's `Meta` frame
  (`1612:3362`–`1612:3365`). The Russian long-name example (`1574:1669`)
  turns it off, so its empty 46 px frame and 8 px gap are gone (card
  425 → 371 px). The set description and the sheet caption (`1573:1058`)
  list the property.

  Follow-up Figma readback (2026-11-24) confirmed the saved property
  bindings on all four variants and these instance measurements:

  | Instance | `Meta` | Header height | Ranks start |
  | --- | --- | --- | --- |
  | Russian long-name example (`1574:1669`) | Off | 65 px | 89 px |
  | Approved Acrobatics (`1646:9586`) | On | 119 px | 143 px |
  | Approved Anathema (`1646:9587`) | On | 119 px | 143 px |

  The no-meta example retains only the intended 24 px header-to-ranks
  gap. Both metadata-bearing references retain their 46 px metadata
  group, two visible rows and original header geometry. Figma exports
  were also visually checked: [no-meta example](../../../.playwright-mcp/3a-figma-readback-no-meta.png)
  and [Acrobatics](../../../.playwright-mcp/3a-figma-readback-acrobatics.png)
  (local, gitignored; the latter is clipped at the enclosing scrollport,
  but shows the complete header).

  ✅ _Description synced 2026-12-01 at the user's request._
  `Molecules/Meta line` (`1504:299`) now distinguishes entry metadata's
  65 px minimum from compact cards' content-sized columns, per DS
  §controls. It names the component-scoped CSS property and the
  line-height-relative mark box. A follow-up read verified the saved
  description and unchanged geometry; no drawings or Figma variables
  were changed.

  ✅ _Description synced 2026-12-01 at the user's request._
  `Organisms/Ritual entry` (`1672:3599`) now describes its untiered
  Default / Selected states, amethyst name, yellow selection bar,
  Traditions metadata and caller-supplied outside-traditions mark,
  replacing the inherited talent-kind / level-picking wording. It also
  records whole-entry / keyboard selection, caller-owned availability
  and the footer's capacity guard. A follow-up read verified the exact
  saved description and unchanged component properties, variants and
  geometry. No drawings or Figma variables were changed.

## Decisions log

- **2026-12-12 — Search-refocus approach approved for 5b.** Keep focus
  from leaving during mouse quick actions (open item above, option 2).
  No delayed-collapse fallback is planned. This decision does not expand
  5a's states-and-focus scope to motion or refocus behaviour.
- **2026-11-17 — Skeleton boundary approved.** Reusable presentation
  code, not disposable demo markup; fixtures exercise its states.
  Real formatting, eligibility, pricing and saving stay with the
  later integration steps listed under Non-goals.
- **2026-11-17 — Frozen inputs for styling approved.** The Over counter
  and Blocked footer can be demonstrated with fixtures. That does not
  implement D24's external-balance-change scenario or decide the final
  freshness policy; the parent plan explicitly tracks the gap.
- **2026-11-17 — Readiness tightening approved.** Add selection-status
  plumbing, assign tooltip / responsive interactions to parts, and
  verify viewport-to-dialog dimensions explicitly.
- **2026-11-17 — Gallery approved.** One interactive gallery page with
  separate iframe viewports, using the real picker code; no Storybook
  dependency.
- **2026-11-17 — Gallery data and serving approved; S resolved.** Fixed
  representative fixtures with explicit edge cases; gallery-only files
  outside `public/`, served through the existing development server
  during normal `npm run start:dev`. Production refuses the gallery and
  fixture URLs. No character writes or separate gallery server.
- **2026-11-17 — Smaller implementation stops approved.** Keep parts
  1–5 and their scope, but split them into the lettered substeps below.
  Each substep gets its own browser review and user commit; completing a
  substep does not mark its parent part complete.
- **2026-11-19 — Token names fixed in Figma.** Every `Semantic` variable
  now carries its own `var(--<group>-<name>)` WEB code syntax (DS
  §tokens); before, 16 mirrored their primitive's name, 6 carried a
  stale one and 11 had none, so `get_variable_defs` collapsed roles
  into one key. `Opacity/disabled` became `var(--opacity-disabled)`.
  Primitive values already matched the CSS.
- **2026-11-19 — Picker stylesheet: own file, own layer.** New
  `public/common/picker.css`, loaded by a `<link>` right after
  `styles.css` in `public/index.html` and the gallery's `frame.html`.
  The whole file sits in a `picker` layer, appended to the layer
  statement on `styles.css` line 1 so it outranks every old layer.
  Inside the dialog, a `picker.reset` sublayer uses `all: revert` (not
  `revert-layer`, which would fall back to the old layers) to drop the
  old global rules, replacing the leak neutralizers; this also fixes the
  narrow-width leak where the old `media` layer hides the picker header.
  New semantic and type tokens and the breakpoints live only in the new
  file; primitives stay in the old `:root`. Type tokens get new names,
  since `all` does not reset custom properties and the old ones are
  redefined at ≤ 900 px. The old file changes only by the layer name
  and the moved picker block; where an old rule still leaks through,
  commenting it out is the fallback. The file merges into the new main
  stylesheet when the global CSS is refactored. Rejected: `@import`
  (serial download), CSS module scripts (no Safari support) and a
  script-injected `<link>` (unstyled first open).
- **2026-11-19 — Length and type token names deferred.** The `:root`
  semantic tokens stay in `picker.css` and move with the file into the
  new main stylesheet. `picker.css` keeps the old length names, which
  Figma also uses (`--block-outer-pad`, `--md-crns`, …), and temporary
  `--picker-type-*` type names. Reusable names for lengths and other
  non-colour tokens, in CSS and Figma together, belong to the roadmap's
  "Design-token system rework" item; this plan does not rename them.
- **2026-11-22 — Source-only filters and rotation hover approved.**
  Keep the approved source groups and search-only tradition narrowing;
  use caption rotation rather than scale for chip hover. Open item F
  and the hover choice are resolved. Search clear resets only the query,
  not checked chips; the separate Clear filters action remains in 2b.
- **2026-11-22 — Browser review: clear alignment and chip focus.**
  Both clear states follow the search glyph when the field gains focus;
  the lower empty-focused mark was a Figma-variant inconsistency, not
  intentional behavior. Mouse chip activation returns focus to search;
  keyboard and touch activation keep native focus behavior.
- **2026-11-22 — Search component synced in Figma.**
  The user requested the matching design update. Raised the focused
  disabled clear mark and updated the component description to the
  approved clear / focus contract; the other three variants are unchanged.
- **2026-11-24 — Empty trait metadata collapses.** The user chose the
  browser's layout over the reserved empty `Meta` slot in Figma's
  long-name example: an entry without meta lines drops the group and its
  gap. Figma was synced the same day (see "Browser results back into
  Figma" above).
- **2026-12-01 — Entry metadata indentation restored.** Supersedes the
  accepted 3b label-width divergence: the user prefers the indentation in
  the talent and ritual designs. Entry metadata reserves a 65 px minimum
  label column (4.0625rem), growing with longer labels; the 12 px gap and
  zero padding stay unchanged. DS §controls owns the revised rule.
- **2026-12-01 — Sizing intent made explicit.** The entry minimum is
  named `--entry-meta-label-min`, with `calc(65rem / 16)` showing the
  conversion. Metadata and trait action marks use `1lh` rather than a
  duplicated 21 px height. DS §tokens distinguishes standard scale steps
  from typography and documented text-measured component dimensions.
  The full token-system rework remains deferred.

## Steps

Each lettered substep is its own commit and confirmation stop: the agent
builds, checks in the browser (**ui-browser-verify**), and hands over
screenshots; the user reviews and commits. Part 0 and Close-out remain
standalone stops. Parent parts stay open until all their substeps and
their overall **Done when** gate pass; while only some substeps have
landed, record **⏳ Partial** with an explicit list of the remaining
substeps. Substeps run in the listed order.

- **Part 0 — Check page.** Build the gallery agreed under S, without
  character writes. Start with the existing dialog
  and minimal fixture callbacks; parts 1–4 progressively connect their
  real presentation and behaviour, rather than building a second styled
  implementation here. Prepare reproducible cases for loading / error /
  retry / empty / no matches, selection and included tiers, unavailable
  ranks, boon costs / sin gains, ritual capacity, outside-traditions
  badges and long content. Record the viewport-to-dialog matrix.
  **Done when:** the gallery can open each catalog at each target viewport;
  visual fidelity and newly added behaviour are verified in their owning
  parts, not claimed complete here. A production-mode test proves both
  the page and its supporting fixture files are inaccessible, including
  direct static-file URLs.
  > ✅ **Completed 2026-11-17.**
  > Divergences from the text above: none. Talent cost / gain labels are
  > fixed display-only fixture values; no pricing calculations, reusable
  > card presentation, or character writes were added in this part.
- **Part 1 — Base.** The dialog's own `@layer`ed, `@scope`d stylesheet
  with native nesting (**styling** rule; the functional block in
  `styles.css` moves there; a reset sublayer replaces the global-leak
  neutralizers — Decisions log 2026-11-19), design values mapped to
  custom properties in that file, surface and `::backdrop`, header
  (title, counter, ✕), columns and the list | aside divider, footer
  (status line, Cancel, primary). Define and implement the dynamic
  header and selection-status options; preserve existing static-header
  callers and commit guards. **Done when:** the empty-list two-column
  shell matches the 1200-wide design for all three catalogs at the
  recorded viewport, and fixture selections exercise counter projection
  and Empty / Ready / Blocked footer content.
  > ✅ **Completed 2026-11-20.**
  > Divergences from the text above: none beyond those recorded under 1b.
  - **1a — Stylesheet, tokens and desktop shell.** Create
    `public/common/picker.css` (layer, reset and loading per the
    Decisions log), move the dialog block there, map the design tokens,
    and style the surface, backdrop,
    header, columns, divider and footer shell with static content.
    **Done when:** all three empty-list desktop shells match their frames;
    stylesheet loading preserves the existing picker behaviour.
    > ✅ **Completed 2026-11-19.**
    > Divergences from the text above: none.
  - **1b — Counter and footer status.** Settle the counter markup and
    implement dynamic header / selection-status options with fixtures.
    Keep static-header compatibility and `canCommit` guards; animation
    waits for 5b. **Done when:** selection updates old → new balance and
    Empty / Ready / Blocked status for all three catalogs without
    introducing pricing logic.
    > ✅ **Completed 2026-11-20.**
    > Divergences from the text above: keeping static-header
    > compatibility needed a fix in dialog code that predates this plan.
    > The status line, commit button and search input were found with
    > unscoped lookups, so a caller header with its own `<output>` took
    > every status update; the lookups are now scoped to their regions.
    > Counter and status use fixed gallery snapshots; no pricing logic.
    > Review also found the header and footer clipped below 572 px and the
    > status wrapping at phone widths; both belong to 4a.
- **Part 2 — Aside.** Search with the scripted ✕, filter chips (strokes
  from `strokes/`, chip hover settled), preview frame and hint, Remember
  / Recall stubs, the messages and their behaviour. **Done when:** the
  aside matches, Clear filters and the delayed loader work and are
  tested, open item F is decided.
  > ✅ **Completed 2026-11-23.**
  > Divergences from the text above: none beyond those recorded under 2a
  > and 2b. The user's manual browser review of 2b passed, and 2b was
  > committed. Compact preview content is owned by 3d, responsive
  > layouts by part 4, and the remaining state / motion work by part 5.
  - **2a — Search and filters.** Style the search field and scripted
    clear button, build the chip presentation, settle chip hover and
    open item F. **Done when:** search and filter controls match the
    desktop design and work by pointer and keyboard; the clear button
    is inert while the search is empty.
    > ✅ **Completed 2026-11-22.**
    > Divergences from the text above: browser review aligned the disabled
    > clear with the focused search glyph instead of keeping the Figma
    > variant's lower position; Figma was synced on 2026-11-22.
    > Mouse chip activation now refocuses search, while keyboard and touch
    > keep native focus behavior. The optional
    > `search.placeholder` supplies a caller's display-only hint;
    > without it the hint is "Type to search". Chip and focus-underline
    > SVG masks opt out of aspect-ratio preservation so they stretch
    > with the caption; the placeholder drawings themselves are unchanged.
    > Search / chip keyboard focus and hover are included here. The
    > remaining state transitions, check / uncheck wipe and pressed
    > wobble belong to 5b.
  - **2b — Preview area and messages.** Style the preview frame / hint
    and Remember / Recall stubs; implement the delayed loader and
    loading / error / empty / no-matches messages. **Done when:** Retry
    restores entries, Clear filters resets both search and chips, both
    actions focus search, and the loader delay / announcements are
    tested. The real compact preview content follows in 3d.
    > ✅ **Completed 2026-11-23.**
    > Divergences from the text above: none. The preview slot is 192 px
    > when selected; the full-width hint is caller-tunable via
    > `previewHint`. The Compare divider ships, but the design-only tray
    > and artwork placeholder do not. Loading and quiet-message
    > announcements use a persistent live status outside the busy list;
    > loader timers are cancelled on settlement and close. Retry and
    > Clear filters have plain-button hover / keyboard focus, and the
    > loader has a static reduced-motion frame.
    >
    > Browser checks used Chrome Canary, including the exact 299 / 300 ms
    > boundary, cached / fast loads, rejection and retry, late settlement
    > after close, initial filters across multiple groups, and preserved
    > selection after clearing. All three catalogs were checked at
    > 1264 × 864 (1200 × 800 dialog, 410 px aside). Clear filters also
    > worked at 800 × 864 and 844 × 390; those retain the existing desktop
    > geometry / scrolling until 4a, not the approved responsive layouts.
    > Live-region DOM and accessibility snapshots were checked; this was
    > not an audible screen-reader session. Real compact preview markup
    > still follows in 3d.
- **Part 3 — Card skeletons.** Reusable entry markup and styles per
  catalog: name, meta and action lines, description, rank blocks (three
  stacked tiers for traits, levels for talents, none for rituals),
  selected / included ranks, unavailable states, outside-traditions
  badge; the compact preview card. Wire selection callbacks and respect
  fixture-supplied availability without implementing domain rules.
  Build the short-content tooltips (design D17, D34); authored term
  markers remain the parent's separate step-4 task. Settle long
  Traditions wrapping / truncation. **Done when:** each catalog's list
  and preview match the frames using the reusable presentation code;
  unavailable ranks remain readable and focusable but cannot be selected;
  tooltips open on hover / focus / tap, stay while hovered and dismiss
  with Escape without closing the picker.
  > ✅ **Completed 2026-12-01.**
  > Divergences from the text above: none beyond those recorded under
  > 3a–3d. The user approved the final previews and tooltip interactions.
  - **3a — Trait cards.** Build reusable trait presentation, including
    the stacked ranks, selected / included / unavailable states,
    action and meta lines, and outside-traditions badge.
    **Done when:** the representative and long-content fixtures match
    the trait frames; unavailable ranks remain focusable but cannot
    be selected.

    > ✅ **Completed 2026-11-24.**
    > Divergences from the text above: reusable `renderTraitEntry` in
    > `public/components/catalog-entry.mjs` drives the trait gallery,
    > including Street Fighting's special attack and Witches' Circle's
    > long-content case. Fixture text and actions are checked against the
    > reference tiers; prices and availability remain fixture-supplied.
    >
    > - The user approved collapsing the empty metadata group, as the
    >   Witches' Circle card does in the browser, over the reserved slot in
    >   Figma's long-name example. Figma now follows the browser through
    >   the new `Meta` property (synced 2026-11-24, see "Browser results
    >   back into Figma"); DS §controls records the rule.
    > - Unavailable ranks use `aria-disabled`, not native `disabled`,
    >   as specified by design D16; DS §focus now records the exception.
    >   The gallery uses "not at creation", not an affordability reason
    >   contradicting its 70 XP balance.
    > - Dividers appear between visible entries only, not after the
    >   last one (design D21). The rank-name focus underline follows the
    >   text box, about 1.6 px below Figma's fixed offset.
    > - The list now reserves its scrollbar gutter (DS §controls):
    >   filtering a tall list to a single short card no longer widens
    >   the card and rewraps its text.
    > - Action descriptions and the outside-traditions tooltip remain
    >   in **3d**; compact previews are still stand-ins. Russian strings
    >   remain outside this plan. No domain formatting or pricing was added.
    >
    > Part 3 stays open for **3b–3d**.

    Browser verification (Chrome Canary, 2026-11-24): 1264 × 864 viewport,
    1200 × 800 dialog. Acrobatics (`1646:9586`) has a 118.8 px header
    against Figma's 119 px, ranks 132.8 / 140.8 / 169.8 px against
    133 / 141 / 170 px, and total content 586.2 px against 587 px
    (excluding the divider). Card width is 657.2 px against 658 px and
    stays unchanged by filtering. Witches' Circle is 437.2 px tall,
    without clipped or overflowing text. Like Figma's synced Russian
    long-name example, it has no metadata group, though the two cards'
    content differs. Anathema's spell colours, 32 px grade discs and
    16 × 21 px outside-traditions mark were checked.
    Tab reaches unavailable Master and its reason; Enter, Space and
    clicks leave the selected Adept unchanged. Keyboard selection restores
    focus; body clicks also select available ranks. Reduced motion removes
    the hover transition. Filtering, Clear filters, blocked commit and
    the talent / ritual stand-ins also passed.

    Local review captures (gitignored, not regression baselines):
    [desktop](../../../.playwright-mcp/3a-review-desktop.png),
    [Acrobatics lower content](../../../.playwright-mcp/3a-review-acrobatics-bottom.png),
    [Witches' Circle](../../../.playwright-mcp/3a-review-witches-circle.png),
    [Anathema](../../../.playwright-mcp/3a-review-anathema.png),
    [Street Fighting](../../../.playwright-mcp/3a-review-street-fighting.png).

  - **3b — Talent cards.** Build reusable boon / sin presentation with
    level selection and fixture-supplied cost / gain text.
    **Done when:** both sources match their frames and selecting levels
    updates the card state without calculating prices.

    > ✅ **Completed 2026-11-26.**
    > Divergences from the text above: reusable `renderTalentEntry` in
    > `public/components/catalog-entry.mjs` drives the talent gallery.
    > Cartographer, Contacts, Damage and Deceiver cover the approved
    > desktop examples; Bloodthirst retains the original sin fixture with
    > check metadata.
    >
    > - Three-level entries use native radios. Arrow keys change level;
    >   Space selects; Tab leaves the group. Unpicked discs are grey and
    >   picked / included discs use the kind colour (design D30).
    > - Single-level entries have a native name button with whole-card
    >   click forwarding. Their disc is decorative, dim until selected.
    >   Keyboard focus underlines the name; radio focus underlines the
    >   disc. Text selection does not choose an entry.
    >   **Review amendment (2026-11-26):** clicking outside a multi-level
    >   entry's radios now selects its first level if unselected.
    >   Later whole-card clicks preserve the chosen level; only explicit
    >   radio selection changes it. This replaces the initial disc-only
    >   behavior at the user's request.
    > - **Metadata amendment (2026-12-01):** the user reconsidered the
    >   accepted label-width divergence. Entry metadata now reserves a
    >   65 px minimum column, matching the Figma talent and ritual
    >   indentation while allowing longer labels to expand it. The
    >   12 px gap and zero padding remain. DS §controls supersedes
    >   design D27's content-only column for picker entries.
    > - Talent dividers follow their denser approved frames: 32 px before
    >   the divider, no extra gap after it, and no trailing divider.
    >   Trait divider spacing remains unchanged.
    > - The primary action is now "Take"; footer level labels use Roman
    >   numerals while selection details remain numeric. Costs, XP gains,
    >   counter projections and check metadata are all fixed display
    >   fixtures, not domain calculations.
    >
    > Compact previews and tooltips stay in **3d**, responsive geometry
    > and enlarged touch targets in **4a / 4c**. No Figma geometry changes
    > were needed for this step. Part 3 remains open for **3c–3d**.

    **Metadata label width — review history (2026-11-26; amended 2026-12-01).**
    This is not missing padding: the approved Cartographer instance's Attributes
    row (`I1658:10183;1654:3485`) has zero padding and a 12 px column gap,
    like the browser. Its right-aligned Label node
    (`I1658:10183;1654:3485;1504:295`) is fixed at 65 px, so the value
    starts 77 px from the row's left edge. The original browser
    `max-content` column was 60.15 px and the value started at 72.15 px.
    DS §controls, design D27 and `Molecules/Meta line`'s description all
    specified content-sized labels, with no unused indent for a single
    row. The drawn instance disagreed with those instructions. The
    earlier geometry check covered row heights but missed this horizontal
    mismatch. The user initially accepted it, then chose to restore the
    Figma indentation on 2026-12-01. The shared entry grid now uses a
    minimum rather than a rigid width: short labels retain the intended
    indent; longer labels still share a column sized to their content.
    The ritual variants' Traditions rows (`1672:3610`, `1672:3622`) also
    use a 65 px right-aligned label column and a 12 px gap with zero
    padding. Their upcoming renderer can reuse the same `entry-meta`
    styling; no ritual rendering or compact previews were added here.

    > ✅ **Completed 2026-12-01.** Divergences from the text above:
    > entry label sizing is now a minimum, not content-only or fixed.
    > The minimum is a named component property; text-aligned marks
    > derive their height from line-height. The browser and Figma
    > description are now in sync; the drawings remain unchanged.

    Metadata follow-up verification (Chrome Canary 160.0.8194.0,
    2026-12-01): talent labels occupy 65 px, values begin at 77 px,
    and Attributes has a 4.85 px text indent with zero padding.
    Trait two-row groups retain their 46 px height and aligned values;
    metadata-free entries still omit the group. Temporary 240 px card
    probes confirmed wrapped values without overflow, longer English
    and Cyrillic labels expanding the column, and proportional sizing
    with a 20 px root font. A Traditions-row probe uses the same 65 px
    minimum. Talent body clicks, radio keyboard selection and filtering
    retain their behavior.
    The clarity pass retained these default measurements. Additional
    browser probes confirmed that both metadata and trait action mark
    boxes follow a changed body line-height and a larger root font,
    with the original settings restored afterward.

    Browser verification (Chrome Canary 160.0.8184.0, 2026-11-26):
    1264 × 864 viewport, 1200 × 800 dialog, 657.2 px entry width
    against Figma's 658 px. Content heights exclude the divider and its
    spacing:

    | Entry | Browser | Figma | Reference |
    | --- | --- | --- | --- |
    | Cartographer | 163.8 px | 164 px | `1658:10183` |
    | Contacts | 184.8 px | 185 px | `1658:10184` |
    | Damage | 134.8 px | 135 px | `1658:10185` |

    Names are 40.8 px high against 41 px; level blocks start at 52.8 px
    against 53 px. The 32 × 32 discs, 8 px disc gaps, 4 px yellow bar,
    12 px bar-to-body gap and body heights (111 / 132 / 82 px) match.
    All nine fixture choices updated selection, card cost, footer and
    projected balance. Keyboard radios retained focus after re-render;
    single-level Enter / Space and body clicks worked. Hover rotates
    discs 12°; focus removes that rotation; reduced motion has no
    transition and retains the static cue.

    Search and source filters, no matches / Clear filters, selection
    retained while hidden, stable width when filtering down to one entry,
    blocked Take and successful dialog settlement were exercised. Shared
    metadata and click-forwarding changes preserved trait geometry,
    text-selection protection, body selection and unavailable-rank guards;
    ritual placeholders still select. A navigation during a dev-watcher
    restart lost static requests; repeating it after readiness passed.
    The display renderer was also checked with arbitrary caller-supplied
    price strings, literal markup-looking text and empty metadata.
    The final browser pass had no page errors or failed requests.
    Typecheck and the 99 targeted fixture, filter, production-gallery and
    documentation checks passed.

    Local review captures (gitignored, not regression baselines):
    [selected boon](../../../.playwright-mcp/3b-review-selected.png),
    [selected sin](../../../.playwright-mcp/3b-review-sin.png),
    [level focus](../../../.playwright-mcp/3b-review-level-focus.png),
    [single-level focus](../../../.playwright-mcp/3b-review-single-focus.png),
    [lower entries](../../../.playwright-mcp/3b-review-lower-entries.png).

    Review-amendment verification (Chrome Canary, 2026-11-26): an
    unselected title / body click selects level I; repeated whole-card
    clicks preserve levels II and III and their projected balances.
    Direct disc-label clicks and native arrow keys still change levels,
    with focus restored. Text selection does not choose an unselected
    entry. The first-level fallback also stays inert once a native radio
    is checked before the caller re-renders. Single-level body clicks
    and unavailable trait guards still pass. Metadata sizing is unchanged.
    Typecheck and 76 targeted fixture / documentation checks passed.
    [Follow-up capture](../../../.playwright-mcp/3b-review-card-click.png).

  - **3c — Ritual cards.** Build reusable untiered presentation with
    traditions, availability and long-content cases.
    **Done when:** ritual fixtures match their frames and selection /
    capacity-blocked cases work without domain calculations.

    > ✅ **Completed 2026-12-01.**
    > Divergences from the text above:
    >
    > - "Availability" follows the existing parent contract: callers
    >   exclude entries; capacity blocks **Learn**, not browsing or
    >   selection. There is no invented disabled-ritual variant. The
    >   library has Default / Selected states; the gallery's
    >   "Unavailable rank" scenario remains trait-specific.

    The user reviewed and approved the ritual entries in the browser on
    2026-12-01. The description-only Figma follow-up is also complete
    (see **Browser results back into Figma** above). Compact previews
    and tooltips remain scoped to **3d**, responsive / touch work to
    **4a–4c**, and the cross-dialog state / motion sweep to **5a–5b**.

    Implemented `renderRitualEntry` in
    `public/components/catalog-entry.mjs`, reusing the metadata and
    text-selection-safe body-click helpers. The native name button
    exposes selected state and keyboard focus; repeated selection does
    not toggle the choice off. The untiered renderer receives display
    inputs only, with no price, tradition-membership or capacity
    calculations. Talent / ritual title, body-bar and focus styles are
    shared; ritual names use amethyst, with the shared metadata label
    column and line-height-relative mark.

    The gallery now includes the approved Fata Morgana, Fire Stories,
    Fleshcraft, Foresight and Form entries, plus the existing long-name
    Rite of Opening and Rite of Sealing and long-description Telepathic
    Interrogation. Explicit Order-character fixtures mark Fire Stories,
    Fleshcraft and the Rite as outside traditions; the mark is
    informational, not an eligibility restriction.

    Browser verification (Chrome Canary, 1264 × 864 viewport,
    1200 × 800 dialog): all five approved entries measure 123.8 px of
    content against Figma's 124 px. Their 40.8 px names differ from
    Figma's 41 px by the established browser font-rendering difference;
    body height 71 px, title-to-body gap 12 px, content indent 16 px,
    metadata label minimum 65 px and row height 21 px match. Dividers
    retain the 32 px preceding gap between visible entries, without a
    trailing divider.

    All seven choices, repeated clicks, text dragging, Enter / Space,
    focus restoration and the underline passed. Search, no matches /
    Clear filters, selection retained while hidden and Enter-in-search
    safety passed. Capacity-blocked browsing preserves selection and
    projects 3 → 4 / 3 while Learn stays guarded; successful Learn
    closes and returns the dialog's single-selection array with empty
    ritual detail (`[{ entry, detail: {} }]`). Caller exclusion was
    checked separately. Long / unbroken content, literal text,
    empty metadata, reduced motion and local mark / underline assets
    were exercised.

    Shared-style regression checks retained trait geometry and
    unavailable-rank guards, and talent geometry, keyboard radios,
    selected-level preservation on body clicks and single-level
    selection. Typecheck and 70 targeted fixture / ADR-anchor checks
    passed.

    Local review captures (gitignored, not regression baselines):
    [desktop](../../../.playwright-mcp/3c-ritual-desktop.png),
    [long content](../../../.playwright-mcp/3c-ritual-long-content.png),
    [keyboard focus](../../../.playwright-mcp/3c-ritual-focus.png),
    [capacity blocked](../../../.playwright-mcp/3c-ritual-limit.png).

  - **3d — Compact previews and tooltips.** Build the real compact
    previews for all three catalogs, settle long Traditions text and
    the tooltip implementation. **Done when:** previews match the
    frames; tooltips work on hover / focus / tap, remain while hovered,
    and dismiss independently of the picker with Escape.

    > ✅ **Completed 2026-12-01.**
    > Divergences from the text above: none. Long Traditions values
    > truncate without hiding the mark. The user signed off and committed
    > the implementation (`7dc9158`).

    The three preview renderers take display data, not raw catalog rules.
    Grade and level discs are inert. Action names and outside-traditions
    marks are real buttons; tapping them does not select the entry.
    Native `interestfor` and `popovertarget` share one glass hint. For
    browsers without interest invokers, pointer and focus listeners supply
    the hover/focus path. The dialog consumes Escape while a hint is open:
    otherwise Canary can close both layers after hover without a click.

    Chrome Canary, 1264 × 864: all 31 fixture choices exercised. Trait
    previews measured 192 × 236 (78 px head, three 42 px rows); talent
    and ritual previews measured 192 × 60. Anathema's 135 px Traditions
    value truncated in a 100 px text slot without shrinking the 16 × 21
    mark. Checked pointer transfer onto the hint, keyboard focus / Escape,
    and selection with an unavailable rank. In a touch-emulated context,
    one tap opened a hint, a second tap or a tap elsewhere inside the
    dialog closed it, and tapping ordinary rank text still selected it.
    The badge hint fit a 320 px viewport at 288 px wide; that is a hint
    check, not sign-off on the responsive picker or on-screen keyboard.

    Local review captures: [trait](../../../.playwright-mcp/3d-traits.png),
    [talent](../../../.playwright-mcp/3d-talents.png),
    [ritual with mark](../../../.playwright-mcp/3d-ritual-mark.png),
    [action hint](../../../.playwright-mcp/3d-action-hint.png),
    [truncated spell traditions and hint](../../../.playwright-mcp/3d-spell-hint.png).
- **Part 4 — Layouts.** Slim aside, one column, short windows, touch and
  the on-screen keyboard (DS §responsive; design D32, D33). Implement
  the filter toggle with active-chip count and accessible name, the
  footer-triggered preview popover, no search autofocus on touch, and
  the keyboard's Search action moving focus to the first result.
  Preserve selection and filter state across layout changes; keep hidden
  controls out of the tab order. **Done when:** every layout matches its
  frame at the recorded viewport, 320 px reflows, nothing scrolls sideways;
  toggles and counts work; the preview popover opens and dismisses with
  correct focus restoration, without dismissing the picker; touch targets
  and keyboard behaviour are exercised, not inferred from screenshots.

  > ✅ **Completed 2026-12-08.**
  > Divergences from the text above: none beyond those recorded under
  > 4a–4c. Native on-screen-keyboard acceptance is the user's own phone
  > check, recorded under 4c.

  - **4a — Responsive geometry.** Implement slim-aside, floating
    one-column, phone and short-window layouts; settle breakpoints.
    **Done when:** every catalog fits each recorded viewport, including
    320 px without sideways scrolling, and resizing preserves selection
    and filters. Interactive collapsible controls follow in 4b.

    > ✅ **Completed 2026-12-03.** Divergences from the text above:
    >
    > - The user chose **4a only**: filters stay visibly expanded rather
    >   than becoming inaccessible before 4b; the one-column / short
    >   preview is temporarily hidden. No inert filter button or preview
    >   trigger was added. These layouts deliberately are not the final
    >   collapsed-filter / popover screenshots yet.
    > - The gallery's slim and floating one-column viewports are now
    >   864 × 864 and 764 × 864, respectively, to compare 800 × 800 and
    >   700 × 800 shells with Figma, including the 32 px outer gutters.
    > - Very short **and** narrow windows keep separate header / search
    >   rows and a stacked footer with smaller gaps; a single bar cannot
    >   fit both at 320 px. This fallback is recorded in DS §responsive.

    The user signed off and committed the responsive geometry and
    scrollbar rail follow-up on 2026-12-03 (`5a85a1a`). Figma was read,
    not edited.

    The shared `.catalog-tools` wrapper lets CSS place the existing
    search and checkboxes above the list without rebuilding or moving
    their DOM nodes. The slim preview is 192 px wide and independently
    scrollable; Remember / Recall remain wide-only. A preview becoming
    hidden closes its open hint, so an invisible top-layer popover cannot
    consume Escape. Ready footer markup separates the name from its
    rank / level and price: only the name truncates. Blocked reasons wrap.
    The renderer's optional `data-part` hooks are documented on
    `renderSelectionStatus` in `catalog-dialog.mjs`.

    Settled breakpoints are recorded in DS §responsive. At the default
    font: wide ≥ 1064 px; slim 816–1063 px; one column below 816 px;
    full-screen below 480 px; stacked tools / footer below 640 px.
    Height below 500 px overrides the width layout with a full-screen
    short shell. The one-bar short layout applies from 640 px wide.

    Chrome Canary 161.0.8198.0 verification:

    | Layout | Viewport | Dialog |
    | --- | --- | --- |
    | Desktop | 1264 × 864 | 1200 × 800 |
    | Slim aside | 864 × 864 | 800 × 800 |
    | Floating one column | 764 × 864 | 700 × 800 |
    | Phone | 360 × 740 | 360 × 740 |
    | Small phone | 320 × 568 | 320 × 568 |
    | Short window | 844 × 390 | 844 × 390 (390.4 measured, subpixel rounding) |

    All three catalogs passed the six-layout matrix for selected,
    blocked, unavailable, no matches, empty, error, loading and static
    header scenarios, without horizontal scrolling or footer clipping.
    Additional checks covered both sides of each breakpoint, 320 × 390,
    a 20 px root-font probe (restored afterward), long Cyrillic /
    unbroken content, name-only footer truncation, and a two-line ritual
    limit reason. The desktop measurements are unchanged.

    All 31 fixture choices were exercised at small-phone, slim and short
    sizes. Selection, query and checked filters survived resizing through
    all layouts and back; Clear filters, keyboard selection, native radio
    focus restoration, unavailable / blocked guards, Enter-in-search
    safety, Retry, commit, Cancel and Escape passed. Visible hints still
    dismiss independently; hiding an open preview also dismisses its
    hint. The slim preview scrolls without moving the list.
    No page errors or failed requests occurred in the final interaction
    pass. Typecheck and the targeted picker / ADR-anchor tests passed.
    The dev watcher restarted during early navigation; final checks used
    the same development server entry point without the watcher.

    Local review captures (gitignored, not regression baselines):
    [slim traits](../../../.playwright-mcp/4a-traits-slim.png),
    [floating one column](../../../.playwright-mcp/4a-traits-single.png),
    [320 px traits](../../../.playwright-mcp/4a-traits-small-phone.png),
    [phone talents](../../../.playwright-mcp/4a-talents-phone.png),
    [320 px rituals](../../../.playwright-mcp/4a-rituals-small-phone.png),
    [short window](../../../.playwright-mcp/4a-traits-short.png),
    [wrapped blocked reason](../../../.playwright-mcp/4a-ritual-blocked-wrap.png).

    **Review follow-up — scrollbar rail and breakpoint rationale.**

    > ✅ **Completed 2026-12-03.** Divergences from the text above:
    >
    > - The list edge border was not the approved rail: Figma places the
    >   line through the native scrollbar track. It is now a centered
    >   background line; removing the old border returns its width to the
    >   card area. Dialog dimensions and layout breakpoints are unchanged.
    > - The user chose to omit the decorative rail when an overlay
    >   scrollbar reserves no gutter. The native scrollbar remains.

    `ResizeObserver` measures the real gutter from the list's border /
    content boxes, padding and borders; no platform-specific scrollbar
    width is assumed. The observer only updates background presentation,
    disconnects when the dialog closes, and keeps the rail centered when
    native scrollbar width or layout changes. The line remains in the
    stable gutter when filtering removes overflow. DS §controls records
    the rail and overlay policy; Figma geometry already matches the
    centered-rail implementation and was not edited.

    The media-query literals remain native CSS, now with their layout
    meanings and shell-plus-gutter derivations beside the rules.
    `var()` cannot supply media-query conditions; introducing a
    preprocessor or JavaScript breakpoint system just to name these
    thresholds would add machinery without changing their design basis.

    Chrome Canary checks covered all three catalogs at the six layouts
    and either side of every breakpoint, filtering to no matches and
    back, scrolling, RTL, resizing after close, and native `thin` / `auto` /
    `none` width changes. The measured classic gutters were 10.4 and
    15.2 CSS px; both centered correctly. Mobile-emulated contexts
    reported zero gutter for every catalog, omitted the rail and kept
    working native scrolling. Real track clicks and thumb dragging
    scrolled without changing selection. Pixel inspection confirmed
    the rail runs under the thumb. No browser errors or observer-loop
    warnings occurred. Typecheck passed.

    Follow-up captures: [desktop rail](../../../.playwright-mcp/4a-rail-desktop.png),
    [phone rail](../../../.playwright-mcp/4a-rail-phone.png),
    [native overlay, no rail](../../../.playwright-mcp/4a-rail-overlay.png).

  - **4b — Filter and preview controls.** Implement the filter toggle,
    active-chip count / accessible name and footer preview popover.
    **Done when:** controls work by pointer and keyboard, hidden
    controls leave the tab order, and dismissing the popover restores
    focus without closing the picker.

    > ✅ **Completed 2026-12-03.** Divergences from the text above:
    >
    > - The user chose plain footer hint text before selection, rather
    >   than a popover repeating that hint. Blocked selections remain
    >   previewable; their commit guard is unchanged.
    > - The footer uses a native popover-invoker button with the designed
    >   Details marker, not a literal `<summary>`. This gives the native
    >   popover one open state and keeps the live `<output>` separate,
    >   without a second disclosure state to synchronize.
    > - The filter toggle uses the existing `40rem` tools cutoff and the
    >   short-window override, rather than a device-specific phone width.

    The user signed off and committed the implementation on 2026-12-03
    (`dc32039`). This replaces 4a's expanded-filter / hidden-preview
    staging. Figma was read, not edited; DS §responsive records the
    controls, empty-state decision and focus / dismissal contract.

    Filter counts reflect checked chips, including initial checks and
    Clear filters. The badge is decorative; the button carries the count
    and expanded state. Collapsed chips leave the tab order. Disclosure,
    query and checked state survive resizing; rituals have no filter
    button or reserved gap.

    The preview stays the same DOM node in the aside and popover.
    CSS owns the breakpoints; a resize observer watches the controls CSS
    reveals instead of repeating media queries in JavaScript. The
    popover anchors 8 px above the footer, without changing list geometry
    or scrolling. Very short windows constrain its height and scroll the
    card. Escape dismisses nested hints before the preview and restores
    the trigger's focus. Light dismissal inside the picker preserves
    the new focus; the page backdrop still dismisses the picker. Resizing
    away from focused chips / preview controls moves focus to the visible
    toggle or search. Observers and scheduled layout work stop on close.

    Chrome Canary checks covered all three catalogs at the six layouts,
    both sides of each breakpoint, and the short-and-narrow fallback.
    Pointer and keyboard disclosure, active counts, filter clearing,
    hidden controls, selection persistence, nested hint / preview Escape,
    light dismissal and focus across layout changes passed. Empty,
    loading, error and no-match states remain non-interactive until a
    selection exists; blocked choices can be previewed without enabling
    commit. A 20 px root-font probe, RTL anchoring and a 250 px-high
    window passed; the short popover was scrolled using the keyboard.
    Generic-caller probes covered initially checked two-digit counts,
    the default preview without a status renderer, commit return shape,
    abort and reopening. Typecheck and the targeted picker / ADR-anchor
    tests passed. No browser errors or observer-loop warnings occurred
    in the final checks.

    Local review captures:
    [traits](../../../.playwright-mcp/4b-traits-phone.png),
    [talents](../../../.playwright-mcp/4b-talents-phone.png),
    [rituals](../../../.playwright-mcp/4b-rituals-phone.png),
    [expanded filters](../../../.playwright-mcp/4b-filters-expanded.png),
    [short window](../../../.playwright-mcp/4b-short.png),
    [scrolling short preview](../../../.playwright-mcp/4b-short-scrolling.png),
    [wrapped blocked reason](../../../.playwright-mcp/4b-rituals-blocked.png),
    [desktop regression](../../../.playwright-mcp/4b-desktop-regression.png).

  - **4c — Touch and on-screen keyboard.** Implement touch autofocus
    rules and the keyboard's Search action; verify tap targets and
    tooltip taps. **Done when:** touch does not autofocus search, Search
    moves focus to the first result without committing, and the picker
    remains usable with the on-screen keyboard open. Record actual
    touch / keyboard evidence, not just a resized desktop viewport.

    > ✅ **Completed 2026-12-08.** Divergences from the text above:
    >
    > - Native on-screen-keyboard acceptance was verified by the user
    >   on his phone, separately from the agent's emulated-touch checks.
    >   Implementation divergences are recorded below.

    **Implementation and emulated-touch checks**

    > ✅ **Completed 2026-12-08.** Divergences from the text above:
    >
    > - Search focuses the first visible result's stable list-item
    >   wrapper, not its first control: a control could be a tooltip
    >   or radio. No choice is selected. Tab continues into the result.
    > - Nearby touch zones reserve extra space where needed rather
    >   than overlapping: search actions, talent levels, tooltip rows
    >   and the compact footer. The artwork retains its drawn size.

    `pointer: coarse` disables search autofocus before `showModal()`;
    native opening focus lands on Close. Fine-pointer opening still
    focuses search. `enterkeyhint="search"` advertises the keyboard
    action; Enter moves focus without committing, leaves search focused
    when there are no visible results, and ignores IME confirmation.
    The app and direct fixture declare `interactive-widget=resizes-visual`
    so supporting browsers need not reflow the layout viewport around
    the keyboard. DS §responsive records this contract.

    Chrome Canary checks used mobile contexts with `hasTouch: true`
    and `isMobile: true`, a matching coarse primary pointer, and
    trusted `pointerType: "touch"` events from touchscreen taps.
    All three catalogs passed opening focus, query / Search, Tab into
    results, selection preservation, clear / chip controls, preview
    dismissal and 44 px hit-area probes. Radio corner taps selected the
    intended level. Action and outside-traditions hints opened and
    closed on successive taps without selecting the underlying choice.
    IME confirmation was checked with a synthetic composing event.
    Desktop search autofocus, keyboard selection and explicit commit
    still work. Loading, error, empty and no-match states retain search
    focus; blocked and unavailable choices keep their commit / selection
    guards. Touch Cancel closes the picker. Typecheck and targeted picker /
    ADR-anchor tests passed.

    Touch-layout checks at 360 × 740, 320 × 568, 844 × 390 and
    1264 × 864 found no horizontal overflow or clipped footer.
    These are touch-emulation results, **not native keyboard evidence**:
    Playwright Enter does not exercise a phone keyboard's Search key,
    and its viewport override did not shrink `visualViewport` separately
    from the layout viewport. The agent did not open a native keyboard.

    **Native keyboard acceptance — user verified, 2026-12-08.**
    Device: Mi 9T running Android; browser: Chrome; keyboard: the
    standard on-screen keyboard, with no separately installed keyboard
    app. The user accessed the app from his phone and reported smooth
    operation, then explicitly confirmed the native-keyboard acceptance
    check: no keyboard on opening; usable while typing with the keyboard
    open; Search reaches the first result without selecting or committing;
    controls remain usable after keyboard dismissal. He signed off 4c.
    Browser / keyboard versions were not recorded.

    Local review captures (emulated touch, not regression baselines):
    [traits](../../../.playwright-mcp/4c-traits-touch.png),
    [talents](../../../.playwright-mcp/4c-talents-touch.png),
    [rituals](../../../.playwright-mcp/4c-rituals-touch.png),
    [320 px ritual preview](../../../.playwright-mcp/4c-ritual-preview-touch.png).
- **Part 5 — States and motion.** Hover, `:focus-visible` (focus
  underlines), selected, disabled across every control; open / close
  with `@starting-style`; counter motion; everything instant under
  `prefers-reduced-motion` (DS §motion, DS §focus). **Done when:** a
  keyboard-only run reaches and shows every control; reduced motion
  turns the animation off.
  > ✅ **Completed 2026-12-12.**
  > Divergences from the text above: none beyond those recorded under
  > 5a–5b. The final cross-plan gate stays in **Close-out**, after the
  > **Pre-close-out — Scrollbar rail ends** gate.
  - **5a — States and focus.** Complete hover, focus-visible, selected
    and disabled presentation across the dialog, cards and popovers.
    **Done when:** the keyboard-only pass reaches every available
    control with visible focus and all relevant states match the design.
    > ✅ **Completed 2026-12-12.**
    > Divergences from the text above: none. The existing placeholder
    > SVGs remain in use per DS §assets; transitions and search-refocus
    > handling were not added in this substep.

    **User sign-off — 2026-12-12.** The user confirmed that every expected
    state change occurs and accepted 5a as the foundation for motion.
    Most state changes are intentionally instant until 5b; a few earlier
    hover transitions and the loader animation already exist. Final artwork
    assessment waits for the hand-drawn SVG replacements under DS §assets,
    not for additional 5a work.

    Figma's Button / Icon button variants and approved header / footer
    were read against DS §focus and DS §motion. The remaining shell gaps
    are filled: text actions share caption underlines and independent,
    id-stable caption / border tilts; the primary uses the whole / broken
    drawing and Grey-dim disabled ink rather than faded yellow. Close uses
    the existing dialog SVG with hover rotation and keyboard-focus growth.
    Disabled controls remain native and do not react to hover.

    Keyboard focus takes precedence over icon hover. Expanded filters
    hold their approved 8-degree pose instead of losing it when the mouse
    leaves. Action-name hints switch their dotted line to solid on hover;
    ritual entry names gain a small hover nudge. These browser-only hover
    details are recorded in DS §focus / DS §controls. Figma was not edited.
    Selection bars, included ranks / levels, blocked reasons and the
    existing tooltip / preview dismissal contracts are unchanged.

    Chrome Canary verification covered a full keyboard cycle in all three
    catalogs, including action hints and unavailable ranks; search clear;
    radio arrow navigation and focus after card rebuild; Retry and Clear
    filters; caption clicks / Enter to commit, Cancel and Close; disabled
    Tab skipping; compact filters and chip state; preview and nested-hint
    Escape handling with focus restoration. Static focus survives reduced
    motion. Touch-emulated opening, preview taps and caption commit still
    work; no new native on-screen-keyboard claim is made.

    Geometry checks used viewport → dialog sizes of 1264 × 864 → 1200 ×
    800, 864 × 864 → 800 × 800, 764 × 864 → 700 × 800, 360 × 740 → 360 ×
    740, 320 × 568 → 320 × 568, and 844 × 390 → approximately 844 × 390.
    All three catalogs kept the footer visible without horizontal overflow,
    including blocked choices. Typecheck, targeted picker / SVG tests and
    SVG normalization passed. The full-suite close-out gate is not claimed.

    Local review captures (not regression baselines):
    [traits](../../../.playwright-mcp/5a-traits-desktop.png),
    [talents](../../../.playwright-mcp/5a-talents-desktop.png),
    [rituals](../../../.playwright-mcp/5a-rituals-desktop.png),
    [phone preview](../../../.playwright-mcp/5a-traits-phone.png),
    [blocked at 320 px](../../../.playwright-mcp/5a-traits-blocked-320.png).
  - **5b — Motion and reduced motion.** Add open / close transitions and
    counter motion using the settled markup; finish search focus / clear
    state transitions (implementing the approved option 2 for "Search
    focus across refocus"), the chip check / uncheck wipe and pressed wobble.
    **Done when:** transitions behave correctly during interaction and
    reduced motion makes them instant without changing selection,
    dismissal or focus behaviour.
    > ✅ **Completed 2026-12-12.** Divergences from the text above:
    >
    > - Search focus preservation cancels mouse `pointerdown` (not just
    >   `mousedown`) and activates a chip's native checkbox directly,
    >   because the label's own click still moved focus to the checkbox.
    > - The pressed wobble is event-driven (Web Animations), not keyed on
    >   `:active`.
    > - Closing keeps a closed, inert, accessibility-hidden exit shell
    >   until the CSS exit ends, so settlement and focus restoration stay
    >   immediate.
    > - Selection paint (bars, discs, ranks) fades across card rebuilds,
    >   which the text above did not list.
    > - Added from review: hovering an unselected multi-level talent card
    >   rotates the disc a card click would select (see the sign-off
    >   paragraph below).
    >
    > The full-suite and final cross-plan gate stay in **Close-out**;
    > final SVG replacement remains the separate DS §assets work.

    **User sign-off — 2026-12-12.** The user reviewed the motion in the
    browser and accepted 5b and Part 5 on one condition: hovering the
    card of an unselected multi-level talent should rotate the disc that
    a card click selects, as single-level cards and individual discs
    already did. The forwarded level's label now carries
    `data-card-click`; card hover rotates its disc unless the level group
    is hovered or a control inside the card has keyboard focus. Disc hover
    still rotates only that disc, and selected entries get no card-hover
    preview. The renderer accepts a caller-supplied `ownedLevel`, separate
    from the pending selection, and shares the first unowned level as its
    hover / click target: I with none owned, II with one owned, III with
    two owned, no target with all owned. Both renderer actions are built;
    wiring actual character ownership, learned-level presentation,
    eligibility and upgrade pricing remains the parent's step-5 obligation.
    The scrollbar rail gate below is scheduled, not built.

    Chrome Canary checked the Cartographer fixture: card name and
    description hover rotate the first unowned disc only and animate.
    `browse`, `owned-one`, `owned-two` and `owned-all` verified hover and
    whole-card click targets I, II, III and none respectively. These are
    fixed gallery inputs, not live ownership or incremental-price tests.
    Hovering an individual disc rotates only that disc; the gap between
    discs previews nothing. After selection, card hover rotates
    nothing while disc hover still works. Keyboard focus suppresses the
    preview, single-level hover is unchanged, and reduced motion applies
    the pose without an animation. Selecting another card and returning
    restores the ownership-aware target; touch selects the next level
    without a hover pose. No console errors. Typecheck and targeted picker
    tests passed. Local captures:
    [unowned talent](../../../.playwright-mcp/5b-talent-card-hover.png),
    [two levels owned: level III hover](../../../.playwright-mcp/5b-talent-owned-two-hover.png).

    CSS owns surface open / close, hover poses, search geometry / colours
    and the grey-fade / yellow-wipe chip swap. Web Animations handle
    replaced counter / preview / footer content, selection paint across
    card rebuilds, and pressed wobble without relying on `:active`.
    Timing and lifecycle contracts are recorded in DS §motion.
    Existing markup chooses D24's separate-parts route: unchanged counter
    parts slide to their new positions and new / changed values fade in;
    unchanged values do not replay. Static-header callers are untouched.

    Search remains focused throughout mouse Clear, source-chip, Clear
    filters and Retry actions, including a held press. Native label click
    forwarding needed special handling: cancelling pointerdown alone
    still let the label briefly focus its checkbox. The mouse-only path
    now activates the native checkbox without that transfer. Keyboard
    and touch behaviour is unchanged; no delayed collapse was introduced.

    Native dismissal still settles once and restores focus immediately.
    A closed, inert, accessibility-hidden shell remains only until its
    CSS exit ends; reopening removes it before new ids are mounted.
    Navigation / abort remove it without animation. The infinite loader
    cannot delay removal. Reduced motion disables CSS and scripted motion,
    including a preference change during an animation, while preserving
    focus indicators and end states.

    Chrome Canary checks measured intermediate opening / closing,
    search-height, counter and chip-wipe states, rather than inferring
    motion from the final screenshot. All three catalogs passed counter
    projection, unchanged-value handling, long mouse presses without
    search blur, selection / commit guards, keyboard focus, nested hint /
    preview dismissal, and reduced-motion checks. Close, Cancel, Escape,
    backdrop, navigation, abort and commit each retained their result,
    single settlement, restored focus and immediate-reopen behaviour.
    Retry, static headers, text-node previews and late load settlement
    after close were checked separately. Touch emulation retained
    opening focus, native chip focus, preview taps and commit; no new
    native on-screen-keyboard claim is made.

    The six viewport / dialog pairs recorded in 5a were rechecked for
    all three catalogs in the blocked state: no horizontal overflow,
    footer still visible, and compact previews within the viewport.
    Rapid talent radio-arrow changes preserved focus, the final level /
    counter and a fully settled animation state; unavailable trait ranks
    still rejected click, Space and Enter.

    Typecheck and targeted picker tests passed. Local settled-state
    captures (not motion recordings or regression baselines):
    [traits](../../../.playwright-mcp/5b-traits-desktop.png),
    [talents](../../../.playwright-mcp/5b-talents-desktop.png),
    [rituals](../../../.playwright-mcp/5b-rituals-desktop.png);
    blocked previews at 320 px:
    [traits](../../../.playwright-mcp/5b-traits-320.png),
    [talents](../../../.playwright-mcp/5b-talents-320.png),
    [rituals](../../../.playwright-mcp/5b-rituals-320.png).
- **Pre-close-out — Scrollbar rail ends.** Scheduled by the user on
  2026-12-12 as a gate before close-out. With classic scrollbars, the
  user's Chrome draws arrow buttons at both ends of the native track, and
  the ochre rail (DS §controls) runs on past them to the list's edges.
  The line beyond the arrows looks untidy. Options, in the user's order
  of preference:
  1. **Remove the arrow buttons.** Investigate whether a standards-only
     route exists. DS §controls allows `scrollbar-width`,
     `scrollbar-color` and `scrollbar-gutter`, not
     `::-webkit-scrollbar-button` (D12). Confirm browser support rather
     than assuming native buttons can be hidden.
  2. **End the rail at the arrows when they exist.** Standard CSS can't
     detect or measure the buttons, and whether they appear depends on
     platform, browser and scrollbar mode. Classic buttons are often
     square to the gutter, so one candidate is a vertical inset of one
     measured gutter width at each end. Decide how that looks where a
     classic gutter has no buttons. Overlay scrollbars already omit the
     rail.
  3. **Remove the rail entirely**, including its Figma components:
     the `Atoms/Scrollbar` (`1479:95`) Rail = true variants, the rail
     example (`1479:108`) and the Row / Rail dialog shell (D12, D29).
     The rail is also the list | aside divider. Scrollbar Rail = false
     and the separate-divider shells are currently deprecated, so this
     option revives one of them or leaves the columns unruled. The Figma
     removal is a write: do it only when the user asks
     (**ui-figma-source**).

  **Done when:** the user approves the rail ends in his browser at the
  classic-scrollbar layouts; DS §controls (and Figma, if option 3)
  matches; overlay and phone layouts keep their native scrolling.

  > ✅ **Completed 2026-12-12.** Divergences from the text above:
  >
  > - Option 2, with a half-gutter inset rather than the one-gutter
  >   candidate. Classic buttons are not square (Chromium's thin Fluent
  >   buttons are 12 DIP long in a 10 DIP bar) and their arrow glyph is
  >   centered, so a rail that stops half a measured gutter from each
  >   edge ends under the glyph, between its tip and base. A one-gutter
  >   inset left a visible gap between each arrow and the line.
  > - Option 1 has no standards route: no standard property hides the
  >   buttons. `::-webkit-scrollbar-button` stays excluded (DS
  >   §controls, D12), and Chrome 121+ ignores it anyway once the
  >   standard properties are set. Firefox 146+ draws buttons on thin
  >   Windows scrollbars too.
  > - Option 3 was not needed: the rail and its Figma components stay,
  >   and Figma was not edited.

  **User sign-off — 2026-12-12.** The user confirmed the half-gutter
  inset in his own browser and approved applying it.

  The rail's `background-size` is now
  `1px calc(100% - var(--list-scrollbar-gutter))`, centered vertically
  in LTR and RTL. No script changed: the existing `ResizeObserver` still
  supplies the gutter, and layouts without one still omit the rail.
  DS §controls records the inset.

  Chrome Canary checks diffed each list end against the same capture
  without the rail, with the list scrolled so both arrows were live.
  At the user's 1.25 scale (traits, talents and rituals; traits also in
  RTL), the old rule showed about 3 CSS px of rail past each arrow tip;
  the new rule shows none, and the line emerges from under the glyph.
  Headed launches at device scale factors 1 and 2 (traits) matched.
  Without buttons (the no-matches scenario, no overflow), the rail stops
  5–6 px short of each edge. A mobile-emulated 360 × 740 context still
  reports a zero gutter and no rail, and scrolls natively. Firefox 162
  was checked only during the investigation, with the same declarations
  injected: its arrows show only on hover and then cover the ends.

  Local comparison sheets, old rule against new, magnified (not
  regression baselines):
  [scale 1.25, LTR / RTL / no buttons](../../../.playwright-mcp/rail-ends-dpr125.png),
  [scale factors 1 and 2](../../../.playwright-mcp/rail-ends-dpr1-dpr2.png).
- **Close-out.** The pre-close-out gate above is signed off; the
  parent's step-2c gate below passes; the parent's Progress ticks
  step 2c; this plan moves to `done/`.

  > ✅ **Completed 2026-12-19.** Divergences from the text above:
  >
  > - The final keyboard pass found a focus regression. When forward
  >   Tab scrolled a list control into view, the control stopped flush
  >   with the list's bottom edge, and the list clipped its focus
  >   underline, which is drawn below the control's box. Traits and
  >   rituals were affected at several layouts, most at 844 × 390;
  >   talents and backward Tab were not. The list now reserves
  >   `scroll-padding-block-end: 0.75rem`, the underline's height, and
  >   DS §focus records the rule. It was found and fixed before commit,
  >   so it has no NB id.
  > - Lifted out of this plan before archiving: the check-gallery recipe
  >   into the **ui-navigation-playbook** rule, and the `picker.css`
  >   merge intent into the roadmap's "Visual redesign" item.
  > - Figma, at the user's request: the `Atoms/Scrollbar` (`1479:95`)
  >   description now records the browser's half-gutter rail-end inset;
  >   the drawing keeps its full-length rail. That write exposed
  >   double-escaped HTML entities in 21 library descriptions, left by
  >   earlier read-modify-write syncs: the Plugin API reads
  >   `description` escaped and escapes it again on write. With the
  >   user's approval all 21 are plain text again; no drawing, property
  >   or geometry changed. The **ui-figma-source** rule records the
  >   gotcha.

  **User sign-off — 2026-12-19.** The user reviewed the close-out
  captures against the `picker` frames, approved them, and kept the
  focus fix in this close-out rather than deferring it as a bug.

  Chrome Canary 162.0.8225.0 checks used the check gallery. All three
  catalogs, in the selected state, kept the recorded dialog sizes with
  no page or dialog sideways scrolling and the footer visible. The only
  overflow is the primary button's 2 px border tilt, inside the
  dialog's padding.

  | Layout | Viewport | Dialog |
  | --- | --- | --- |
  | Desktop | 1264 × 864 | 1200 × 800 |
  | Slim aside | 864 × 864 | 800 × 800 |
  | Floating one column | 764 × 864 | 700 × 800 |
  | Phone | 360 × 740 | 360 × 740 |
  | Small phone | 320 × 568 | 320 × 568 |
  | Short window | 844 × 390 | 844 × 390.4 (subpixel rounding) |

  Keyboard: Tab reached every control in all three catalogs and in the
  phone, no-matches, error and typed-search states, each with a visible
  focus change (chips show it on their label). After the fix, forward
  and backward Tab in every catalog at desktop, phone and short-window
  sizes left no underline clipped; static captures are pixel-identical
  with and without it. Hints open on hover and focus, stay while hovered
  and close on hover-out; Escape closes only the hint, keeping the
  picker and focus. On a phone the first Escape closes a hint inside the
  preview and the second closes the preview, returning focus to its
  toggle; light dismissal inside the picker keeps the picker open.

  Emulated touch (mobile context, coarse pointer): opening focus lands
  on Close, not search; Search moves focus to the first result without
  selecting or committing; hint taps open and close without selecting;
  rank and preview taps and Cancel work. Every probed control (Close,
  Clear, filter toggle, Cancel, primary, terms, ranks, marks, chips,
  talent levels) still hits 21 px from its center in each direction,
  and a corner tap picks the intended level. Native on-screen-keyboard
  evidence remains the user's 2026-12-08 phone check. Reduced motion
  leaves no running animation on open, selection or chip changes, and
  the dialog leaves the DOM at once on close.

  The 2a / 2b paths, driven through `openCatalogDialog` directly, still
  pass: Enter in search neither closes nor commits; ✕, Cancel, Escape,
  a backdrop click, `hashchange` and an aborted `signal` each resolve
  `null`, restore focus and leave no `<dialog>`; a second open resolves
  `null`; `returnFocus` covers a removed opener. The delayed loader
  shows, Retry recovers and focuses search, search / chips / `exclude`
  narrow the list, a hidden selection survives, a blocked selection
  disables the primary with its reason, Remember / Recall stay
  disabled, and commit resolves `[{ entry, detail }]`. Every catalog ×
  scenario at desktop and phone loaded without console errors, page
  errors or failed requests. `npm run typecheck` clean; `npm test`
  green.

  Local review captures (gitignored, not regression baselines):
  traits [desktop](../../../.playwright-mcp/closeout-traits-desktop.png),
  [slim](../../../.playwright-mcp/closeout-traits-slim.png),
  [one column](../../../.playwright-mcp/closeout-traits-single.png),
  [phone](../../../.playwright-mcp/closeout-traits-phone.png),
  [small phone](../../../.playwright-mcp/closeout-traits-small-phone.png),
  [short](../../../.playwright-mcp/closeout-traits-short.png);
  talents [desktop](../../../.playwright-mcp/closeout-talents-desktop.png),
  [slim](../../../.playwright-mcp/closeout-talents-slim.png),
  [one column](../../../.playwright-mcp/closeout-talents-single.png),
  [phone](../../../.playwright-mcp/closeout-talents-phone.png),
  [small phone](../../../.playwright-mcp/closeout-talents-small-phone.png),
  [short](../../../.playwright-mcp/closeout-talents-short.png);
  rituals [desktop](../../../.playwright-mcp/closeout-rituals-desktop.png),
  [slim](../../../.playwright-mcp/closeout-rituals-slim.png),
  [one column](../../../.playwright-mcp/closeout-rituals-single.png),
  [phone](../../../.playwright-mcp/closeout-rituals-phone.png),
  [small phone](../../../.playwright-mcp/closeout-rituals-small-phone.png),
  [short](../../../.playwright-mcp/closeout-rituals-short.png);
  [focus underline at the list's bottom edge](../../../.playwright-mcp/closeout-focus-scroll-padding.png).

## Verification

The parent's step-2c gate, owned here:

- screenshots at desktop and narrow widths, reviewed by the user against
  the `picker` frames, with viewport and dialog dimensions recorded;
- a keyboard-only run through every control shows focus;
- tooltips and preview popovers dismiss independently of the picker,
  with focus preserved / restored as appropriate;
- touch checks cover tap targets, tooltip taps, no search autofocus and
  the on-screen keyboard / Search action; a resized desktop viewport
  alone is not evidence that the keyboard behaviour works;
- reduced motion disables the animation;
- the 2a / 2b paths still pass (S2-9 browser checks);
- frozen-input fixtures do not count as verification of live updates or
  save-time freshness checks; those remain with the parent integration;
- `npm run typecheck` clean; `npm test` green.

## References to sweep on completion

- No outstanding code-side TODOs owned by this plan; both picker-tooltip
  sites were implemented in 3d. Confirmed at close-out (2026-12-19).
- `TODO(trait-recall)` in `catalog-dialog.mjs` cites the roadmap item,
  not this plan, and stays.

## Progress

- [x] Part 0 — Check page
- [x] Part 1 — Base
  - [x] 1a — Stylesheet, tokens and desktop shell
  - [x] 1b — Counter and footer status
- [x] Part 2 — Aside
  - [x] 2a — Search and filters
  - [x] 2b — Preview area and messages
- [x] Part 3 — Card skeletons
  - [x] 3a — Trait cards
  - [x] 3b — Talent cards
  - [x] 3c — Ritual cards
  - [x] 3d — Compact previews and tooltips
- [x] Part 4 — Layouts
  - [x] 4a — Responsive geometry
  - [x] 4b — Filter and preview controls
  - [x] 4c — Touch and on-screen keyboard
- [x] Part 5 — States and motion
  - [x] 5a — States and focus
  - [x] 5b — Motion and reduced motion
- [x] Pre-close-out — Scrollbar rail ends
- [x] Close-out
