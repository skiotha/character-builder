# Design System — how the app looks and how its design grows

> The durable rules of the app's visual design. It covers the Figma component
> library, the tokens, motion and states, the responsive model, and the
> hand-drawn assets. The catalog picker was designed with these rules, and
> the page redesign extends them (roadmap, Phase 8 "Visual redesign").
> Audience: the user (design authority) and the agents who draft in Figma
> and implement in CSS.

## How this document works

**Anchors & citing.** Every `DS §<anchor>` entry heading below is a stable
anchor. Cite it from code, ADRs, docs and Figma component descriptions as
`DS §<anchor>`. Renaming an anchor is a breaking change for anything that
cites it. Unlike `ADR-NNN §anchor` and `NB-<n>` cites, `DS` cites are not
lint-enforced.

**What lives elsewhere.**

- The Figma file, page and section ids, the canonical frames, the MCP read
  workflow and the write policy → the **ui-figma-source** scoped rule.
- Token **values** (colours, sizes, type) → Figma variables and the
  `Foundations` sheet. Fetch them live; this document names roles, not
  values.
- HTML and CSS conventions → [ADR-012](decisions/012-standards-first-html-css.md)
  and the **hypertext** / **styling** scoped rules.
- What a view shows and how it behaves → the schema, the ADRs and the
  other `docs/`. Figma owns the look, not the content.

**Keeping it true.** When a design discussion settles a rule that outlives
the current work, the rule is recorded here in the same change. Work plans
keep the reasoning behind each choice; this document keeps the rule.

## Library & workflow

### DS §library — component library

- **Where:** the Figma `Components` page holds one section per layer:
  `Foundations`, `Icons`, `Atoms`, `Molecules` and `Organisms`, each with
  its sheet. An `Explorations` section holds boards that compare options
  for the library itself (e.g. palette candidates).
- **Naming:** slash names by layer, `<Layer>/<Name>` (`Atoms/Button`,
  `Molecules/Tooltip`, `Organisms/Ritual card`). Variant properties are
  named for what they change (`State`, `Size`, `Checked`, `Layout`).
  `Icons/*` holds glyphs. `Decor/*` holds drawn pieces that are not icons
  (button borders, focus underlines, chip strokes, the loader).
- **Built from parts:** a component uses lower-layer instances, never
  copies of them, and binds every colour, spacing, radius and type value
  to a variable or text style (`Semantic` for colours).
- **Descriptions:** every component set carries a description: what it
  is for, its properties, its states, and the code it maps to (element,
  ARIA, CSS hooks). The description is what code reads first, so a change
  to the component updates it in the same edit.
- **Nothing is deleted.** A variant or component that loses a design
  choice is marked **Deprecated** (or **Parked**, while a later step may
  still need it) in its description and with a small label beside it on
  its sheet.
- **Placeholders:** a drawing that doesn't exist yet gets a placeholder
  component of the final slot size, whose art layer the drawing replaces
  (DS §assets). Instances never need re-placing.
- **Extend, don't fork.** A new design reuses library pieces first, adds
  variants or properties second, and builds a new component last. A
  one-off drawn by hand in a draft becomes a component before it reaches
  the canonical frames.

### DS §workflow — design rounds

- **Canonical frames hold approved designs only.** Each view has its own
  page. Drafts live on that page, in a `<view> — explorations` section
  beside the canonical frame, one sub-section per round
  (`rN — <theme>`), with frames named `<view> / <width> / rN-<letter>`.
- **Draft → review → record → code.** The agent drafts two to four
  options and screenshots them to catch build errors. The user reviews
  them on the canvas, picks one and may tweak it by hand. The agent
  records the decision. Code follows once a view's layout is settled.
- **Rejected frames stay** in their round, labelled "not chosen".
  State demos (touch, keyboard, edge cases) stay in their round too.
- Approved copies in the canonical frames are built from components, at
  full size, so a component change reaches them.

## Foundations

### DS §tokens — variables and scale

- **Two collections:** `Primitives` (raw values, hidden from pickers) and
  `Semantic` (roles that alias primitives). Components bind only to
  `Semantic`, so the palette can be remapped, or a mode added (e.g. a
  light or inverted one), without redrawing. One mode (`Dark`) today.
- **One name across tools:** every variable carries its CSS custom
  property name as its WEB code syntax, and CSS uses that name. Each
  name is unique: a `Semantic` variable is named after its own role,
  `--<group>-<name>` in kebab case (`Text/Heading` → `--text-heading`,
  `State/Focus on accent` → `--state-focus-on-accent`), never after the
  primitive it aliases. CSS maps the role to the primitive
  (`--text-heading: var(--color-pale-gold);`), so re-pointing a role in
  Figma changes one CSS line and no name.
- **`1rem` = the browser default (16 px).** No root `font-size` tricks
  (no 62.5 %, no viewport clamp), so the reader's font-size setting and
  zoom work. Sizes are authored in rem; dimensions tied to text
  line-height use `lh`. An explicit design measurement may keep its
  conversion visible with `calc()` — e.g. `calc(65rem / 16)` is
  `4.0625rem`, not a fixed 65 px at every reader font size.
- **A 4 px scale.** Spacing, radii and standard component sizes sit on
  multiples of 4 px (`0.25rem`). Named spacing steps: 8 / 16 / 24 / 32 /
  48 / 80, plus a tight 4 for rows inside one block. Typography and
  explicitly documented text-measured component dimensions may fall
  outside the scale: derive text-aligned dimensions from line-height,
  and name component constraints by role rather than inventing spacing
  steps for them. Do not round them just to force a scale match.
- **Old CSS values are not binding.** A design may add a token whenever
  the existing ones don't fit, following the scale and exceptions above,
  in Figma (`Primitives` / `Semantic` and the `Foundations` sheet) and in
  CSS together.

### DS §palette — one owner per role

Each hue has one job, so colour alone tells the reader what to do with an
element:

- **Yellow** (`Color/Main`) = interactive: buttons, links, field lines,
  live icons, scrollbar thumb.
- **Pale gold** = headings and non-interactive status marks.
- **Ochre** = decoration: frames, squiggles, dividers, rails, the loader,
  tooltip outlines.
- **Red** (`Color/Accent`) = attention only: focus and alerts.
- **Grey** = muted, don't-look-at-me text. **Grey-dim** = disabled.
- **A category pair**, Kind A (verdigris) and Kind B (amethyst), reused
  across catalogs (abilities / boons, spells / sins). Both have equal
  lightness and chroma, so neither outranks the other.

Contrast: text meets WCAG AA (4.5 : 1, or 3 : 1 for large text). Marks
and control boundaries meet 3 : 1. Disabled is exempt. **State never
reads by colour alone** (WCAG 1.4.1): a second cue (shape, a drawing, a
mark, text) always carries it too.

### DS §type — type

- Fonts and the type ramp are text styles (`Fonts/*`) on the `Foundations`
  sheet. Headings step down by role, e.g. dialog title 36 → section
  heading / entry name 28 → card name 22 → rank name 20.
- **English is the primary language**, Russian the second. Captions are
  measured in both, and paired captions should stay close in length.
  Russian copy in drafts is a placeholder the user adapts.
- Button captions are uppercase. **Text a person typed shows
  capitalized** (`text-transform: capitalize`, visual only; matching
  stays case-insensitive), search fields included.
- A placeholder hint appears only while its field is focused, in a style
  that can't be mistaken for an entered value.
- **Served fonts** are three families in `public/common/fonts.css`:
  "Nagara Body" (Philosopher, regular and italic), "Nagara Header" (Zen
  Kurenaido) and "Nagara Display" (TorukSC, cut to the wordmark's
  letters). Each is WOFF2, split into Latin and Cyrillic files by
  `unicode-range`. `python scripts/subset-fonts.py` re-cuts them from the
  originals in `fonts-src/` and rewrites `fonts.css`. A design that
  needs a new glyph, weight or Display text widens the cut there.

## Interaction

### DS §motion — motion and drawn assets in states

- **Drawn SVG assets don't change colour on hover or focus.** Hover →
  rotation and / or scale. Activation → a wobble.
- **Exceptions:** a disabled control turns grey and may swap to a
  "broken" drawing. A colour transition is allowed where colour carries
  the state (e.g. a live vs inert icon).
- **Hand-made tilt:** buttons and chips lean by a small angle (−3°…+3°)
  that is fixed per element (derived from its id, so re-renders don't
  change it). The caption and its drawing lean independently and may
  move by different amounts.
- **Nothing important appears instantly.** Value changes cross-fade or
  slide.
- **Picker timing:** hover poses use 120 ms; search, chip swaps, selection
  paint and popovers use 160 ms; the dialog and pressed wobble use 180 ms;
  counter, preview and footer-content changes use 220 ms. Motion eases
  out; CSS state transitions reverse from their current position. Focus
  underlines and focus-glyph growth stay immediate, static signals.
- **Picker surfaces:** the dialog fades and moves `0.5rem` on opening /
  closing, using `@starting-style` and discrete `display` / `overlay`
  transitions; hints and the preview popover fade without moving their
  anchors. Native close still settles the result and restores focus
  immediately. Only an inert, accessibility-hidden shell survives for the
  exit; reopening removes it before mounting the next picker. Navigation
  and caller abort skip the exit.
- **Picker values:** unchanged counter parts slide to their new positions;
  new or changed numbers fade / slide in. Identical counter values do not
  replay. Selection bars interpolate their paint across card rebuilds;
  changed level discs, preview and footer content fade in without delaying
  selection or commit eligibility. Static caller headers are untouched.
- **Chip swaps:** grey fades as the checked yellow drawing wipes in from
  left to right; unchecking reverses it. Pressed feedback is event-driven,
  not dependent on `:active`, so preventing mouse focus transfer does not
  suppress the wobble. Drawing / caption transforms leave hit areas intact.
- **Loading indicators wait ~300 ms** before showing, so a fast or cached
  load never flashes them. The "Loading…" text is for screen readers
  only (`role="status"`, `aria-busy` on the region). The live status sits
  outside the busy region so its announcement is not deferred until the
  load finishes. Settling the load or closing the dialog cancels the
  pending indicator.
- **`prefers-reduced-motion`:** every transition and animation stops.
  Static end states (a grown glyph, an underline) stay, so no state
  depends on motion. Changing the preference while the picker is open
  cancels running scripted motion as well as CSS motion. Closing releases
  the preference listener and cancels scripted work.

### DS §focus — focus and states

- **Keyboard focus is always visible, and static:**
  - text buttons and chips → a hand-drawn underline under the caption
    (red; yellow under red captions);
  - icon buttons → the glyph grows (×1.25) inside its click area. Hover
    doesn't scale, so focus can't be mistaken for hover;
  - talent level radios → a hand-drawn underline beneath the disc,
    without rotation while focused; single-level talent and untiered
    ritual name buttons use the text-button underline;
  - text fields → the field grows, its top line turns red, and it fills
    yellow with black text.

  The underline sits below its control's box, so a scrolling list reserves
  its height as end scroll padding (`scroll-padding-block-end: 0.75rem`
  on the picker list): when keyboard focus scrolls a control into view,
  its underline is not clipped at the list's bottom edge.
- **Invalid** text fields (filled only) pulse yellow ↔ red; under
  reduced motion they hold steady red. **Read-only** fields draw lines,
  label and value in grey; text fields have no separate disabled state.
- **Disabled** controls are natively `disabled` (skipped by Tab, no hover
  motion) and drawn in Grey-dim.
  Primary actions use the broken border drawing, not a faded enabled
  border. Caption and border keep their independent per-button tilts;
  neither responds to hover while disabled.
  **Unavailable picker ranks** are the exception: `aria-disabled` keeps
  them in the tab order so their adjacent reason (`aria-describedby`)
  can be read. Click, Enter and Space cannot select them; their bodies
  stay readable and their grade discs do not animate on hover.
- **Selection has one signal** (e.g. the picker's rank bars), not
  several that could disagree. A live status (`<output>`) describes the
  current selection only. A reason that blocks a choice sits beside
  that choice, not in the status, so the status message doesn't come and go.
- **Tooltips carry short things only:** a term, a quality, a one-line
  aside. They open on hover **and** focus, stay while hovered, close on
  Esc, and open on tap on touch, so their trigger is a real control.
  Picker action names show the term and its definition; the outside-
  traditions mark shows its warning. Both use a glass popover 8 px
  from the trigger. Escape dismisses the hint without dismissing the
  picker or moving focus. Tapping the trigger again closes the hint;
  interacting with a hint never selects its rank or entry.
  Action-name hints have a dotted underline that becomes solid on hover;
  keyboard focus adds the separate hand-drawn focus underline.
  **Long content that a choice depends on** goes behind a native
  `<details>` toggle that opens in place, never into a hover tooltip.

### DS §controls — kinds of control and labels

- **Actions, toggles and labels look different by shape**, not colour:
  - **actions** are text buttons with uppercase captions. Only the
    primary action carries a hand-drawn border; the others are plain
    text. A glyph-only action is an icon button with an accessible name
    (e.g. "Close");
  - **toggles** (filter chips) have no border: a brush stroke fills
    behind a sentence-case caption, and checked differs from unchecked
    in the stroke's shape and angle. In code each is a native checkbox
    inside its `<label>`, groups are a `<fieldset>` + `<legend>`, and a
    legend may be hidden visually but stays for screen readers;
  - **labels and tags** are plain text: no fill, no border, no hover, so
    they never pass for a toggle or an action.
- **Picker source chips:** Ability / Spell for traits, Boon / Sin for
  talents, none for rituals. Start unchecked; tradition tags are searched,
  not repeated as chips. Hover rotates the caption without changing the
  stroke or ink. Mouse activation returns focus to search after toggling;
  keyboard and touch activation do not redirect focus.
- **Search focus during mouse quick actions:** when search already has
  focus, Clear, source chips, Clear filters and Retry must not blur it
  between press and release, including a held press. Prevent mouse
  `pointerdown` focus transfer; for a chip label, forward its mouse click
  to the native checkbox without the label's extra focus transfer.
  Activations from elsewhere retain their existing return-to-search path.
  Keyboard and touch keep native focus; real blurs animate immediately,
  with no collapse delay or sticky engaged state.
- **Search clear** is a scripted button outside the field: always present,
  natively disabled and Grey-dim while empty. Clearing returns focus to
  search and leaves any checked filter chips alone. Its alignment follows
  field focus in both enabled and disabled states.
- **Picker messages:** no matches offers **Clear filters**, which clears
  the query and every chip without clearing the selection; an empty
  catalog has no reset action. Load failure offers **Retry** when the
  caller can reload. Both actions return focus to search. Quiet messages
  use muted italic text and a polite live status; failures use an alert.
- **Picker preview:** "On your sheet" heads a 192 px compact-card slot;
  the empty hint spans the aside and names the caller's choice (rank,
  talent or ritual). Remember / Recall remain natively disabled plain
  buttons below a divider; design-only compare trays are not rendered.
  A trait preview reserves a 78 px head and three two-line rank rows
  (32 px discs); the chosen and earlier ranks are shown as learned.
  Talent and ritual previews are 60 px tall: the talent shows its current
  24 px level disc and one summary line, the ritual just its name and
  traditions. Grades and levels aren't controls in the preview. Compact
  names and metadata truncate on one line; only the value truncates on
  a marked Traditions row, never the warning button. Full text remains
  in the list.
- **Talent entries:** three-level choices use native radio groups, with
  arrow-key navigation and Space to select. Unpicked discs are grey; the
  selected level and preceding levels use the talent's kind colour.
  Clicking the rest of an unselected multi-level entry selects its first
  unowned level, and hovering there rotates that level's disc as a preview.
  The caller supplies `ownedLevel` (default 0), separately from the pending
  `selectedLevel`: zero / one / two owned levels target I / II / III.
  If no levels remain, there is no whole-card hover / click target. The
  gaps between discs and the discs themselves don't preview it (a disc
  rotates only when hovered itself). Once selected, whole-card clicks
  preserve that level and hovering the card previews nothing; only the
  radio group changes it. Native disc / label clicks remain independent.
  The owned-level input only determines the default card target;
  eligibility, learned-level presentation and upgrade pricing are
  caller-owned, not inferred by this renderer.
  A single-level talent has one name button and whole-card click
  forwarding, not a one-option radio; its decorative disc is Grey-dim
  until selected. Text selection must not choose the entry.
  A yellow bar identifies the selected entry for both boons and sins;
  disc colours identify the included levels. Costs are caller-formatted
  cumulative values, with sins' gains in amethyst. The primary action
  reads "Take".
- **Ritual entries:** one name button and whole-card click forwarding,
  without level controls. Click, Enter and Space select without committing
  or toggling the choice off; text selection must not choose an entry.
  The name is amethyst and a yellow bar identifies the selected entry.
  The body carries the description and Traditions metadata, including a
  caller-supplied outside-traditions mark; there is no Attributes row.
  Whole-entry hover nudges the name `0.125rem` to the right;
  keyboard focus holds it still and adds the focus underline.
  Availability remains caller-owned: excluded entries are absent, while
  a capacity block leaves entries selectable and disables the footer's
  "Learn" action with its reason. Counts and the "free" summary are display
  inputs, not calculations performed by the entry.
- **Red never means "clickable"**: it already means focus and alert.
  Interactivity shows through shape, hover motion and the pointer.
- **Scrollbars use the standard properties only** (`scrollbar-width:
  thin`, a yellow thumb on a transparent track, `scrollbar-gutter:
  stable` so content doesn't shift), never `::-webkit-scrollbar`.
  The list's ochre **rail runs through the center of the gutter, under
  the native thumb**, in every layout; it is not a separate edge border.
  Measure the actual reserved gutter rather than assuming a platform
  width: border-box inline size minus content-box inline size, inline
  padding and borders. The 1 px background line's center sits half a gutter
  inward from the edge. Its ends stop half a gutter short of the list's
  top and bottom edges, so classic arrow buttons' glyphs cover them;
  where a gutter has no buttons, the line simply stops short. Overlay
  scrollbars reserve no gutter: omit the decorative rail there and
  retain the browser's native scrollbar.
- **Label / value groups** are one `<dl>` grid with right-aligned labels
  sharing a column that grows to fit the group's longest label. Rows are
  4 px apart. Picker entries define the component-scoped property
  `--entry-meta-label-min: calc(65rem / 16)` (**4.0625rem; 65 px at the
  default 16 px root**) for that column, with a **0.75rem (12 px)** gap
  before the value. The grid is
  `minmax(var(--entry-meta-label-min), max-content) minmax(0, 1fr)`.
  This reproduces the talent and ritual designs' indentation without
  padding; longer labels expand the shared column instead of being forced
  into a fixed width. The minimum applies to entry metadata, not compact
  preview cards; it is a component constraint, not a general spacing step.
  Trait entries with no metadata omit the group and its spacing rather
  than reserving an empty slot (in Figma, turn `Organisms/Trait entry`'s
  `Meta` property off).

### DS §responsive — sizes, touch and short windows

- **Expected use:** the app is used at a desktop with a keyboard. Phones
  and tablets are rare but must never look broken (user, 2026-11-14).
  Informative features (browsing, reading) work everywhere. Features
  that need involved thought (e.g. comparing entries) may stay
  wide-layout only, but **zoom counts as narrow** (WCAG 1.4.10 Reflow:
  1920 px at 200 % is ~960 CSS px). Such a feature needs a narrow
  fallback, designed together with the feature.
- **Layouts by width, found by drawing.** The catalog picker set the
  pattern: two columns from its full width down to ~1000; a slim side
  column down to ~750; one column below. It floats down to ~480 and goes
  full-screen below that (16 px padding, no radius).
  The picker's settled **viewport** thresholds are `66.5rem` for the
  410 px aside, `51rem` for the 192 px aside, and `30rem` for the
  floating shell: at the default font these are 1064, 816 and 480 px.
  Floating shells reserve 32 px gutters on both sides; a Figma 800 px
  shell therefore needs an 864 px viewport, not an 800 px viewport.
  Below `40rem`, the footer stacks and the search ends with a filter
  toggle; disclosed chips occupy their own row rather than squeezing
  the search text.
  These are content-fit choices, not device categories. Their literal
  lengths remain in the native media queries, whose conditions cannot
  reference CSS custom properties with `var()`.
- **Headers and tool rows never wrap.** At phone widths, type steps down
  a level, secondary text shortens, and rarely used controls fold behind
  a toggle (e.g. a filter button with a count badge).
- **Picker filter disclosure:** below `40rem`, or in a short window,
  chip groups start collapsed behind the filter button. Its accessible
  name includes the number of checked chips; the decorative count badge
  appears only when the row is collapsed and the count is nonzero.
  The expanded filter glyph holds an 8-degree tilt; collapsed hover
  tilts it -12 degrees. Keyboard focus grows it by 1.25 without adding
  the hover tilt.
  The disclosure choice, checked chips and search query survive resizing.
  Wider layouts show the same checkboxes without a toggle. Catalogs with
  no filter groups have no filter button; search uses the freed space.
- **Picker preview popover:** below `51rem`, or in a short window, the
  footer status opens the same card shown in the aside at wider widths.
  The trigger is a native button styled as the Details toggle, not a
  second `<details>` disclosure: `popover="auto"` owns the open state and
  light dismissal. The live status remains a separate `<output>`.
  Before selection the status is plain hint text; a selected choice can
  be previewed even when committing it is blocked.
  The outlined panel sits 8 px above the footer at its inline start,
  with 16 px padding around the 192 px card, a 1 px Border/Decor border
  and Radius/sm corners. It scrolls within the available height rather
  than changing the list's height or scroll position.
  Escape dismisses an open hint first, then the preview, returning focus
  to its trigger without closing the picker. Clicking elsewhere inside
  the picker dismisses the preview without stealing the new focus;
  clicking the page backdrop retains the picker's normal dismissal.
  Returning to an aside layout closes the popover without rebuilding
  its card. If resizing hides a focused control, focus moves to its
  visible disclosure button, or to search when that button also hides.
- **Short windows** (below `31.25rem` / 500 px tall, at any width) get their own
  layout, independent of width: one top bar, everything secondary behind
  toggles or popovers, a one-row footer. A phone held sideways lands
  here. Below `40rem` wide as well, a single top bar cannot fit: retain
  the separate header / search and stacked footer, with 8 px gaps to
  preserve reading space.
- **Touch** (`pointer: coarse`): small controls get invisible 44 px tap
  zones and keep their drawn size. Reserve space between adjacent
  targets so the zones do not overlap; tooltip rows and the compact
  footer status may grow to fit them. A tap opens what hover would.
  Search autofocus is enabled only when the primary pointer is not
  coarse; on coarse pointers the native dialog focuses Close instead.
  The search field advertises `enterkeyhint="search"`. Enter / Search
  focuses the first visible result's list item, not a choice or tooltip,
  without selecting or committing; Tab continues into that result.
  With no results, focus stays in search. IME confirmation is untouched.
  The on-screen keyboard may cover the footer; the layout stays still
  rather than reflowing around it. The app and picker fixture viewport
  use `interactive-widget=resizes-visual`, leaving the layout viewport
  unchanged in supporting browsers; no keyboard-height resize handler
  is installed.

### DS §decor — decorative artwork

- Decorative drawings (squiggles, the side-column artwork) are hidden
  from assistive tech (`alt=""` or a CSS background), never focusable,
  and never take pointer events.
- **Unbounded:** a drawing may overflow anywhere: under other elements,
  out of its container, out of the window. A layout area only places its
  centre. In CSS it is an out-of-flow layer (absolute,
  `pointer-events: none`, behind the content) on a box that doesn't clip
  it.
- **It never adds height** and never makes anything scroll. It only fills
  room the layout already has.

## Assets

### DS §assets — hand-drawn assets

The app's look rests on hand-drawn marks and strokes. The user draws them
in Illustrator with artistic brushes. Outlines are not fully predictable,
so the briefs below are briefs, not specs.

**Hand-off.**

1. Illustrator *Export As → SVG*: presentation attributes, outlined text,
   no embedded images, 2 decimals, Responsive on. The user's `.ai`
   sources stay with the user.
2. The agent drops the file into its role folder and runs
   `node scripts/clean-svg.mts <file>`, which strips editor ids and
   metadata, keeps the viewBox, and replaces baked fills with
   `currentColor` or a custom property (e.g. `var(--icon-secondary)`;
   grade discs use one property for the disc and one for the letter).
   Custom properties inherit into `<use>` shadow trees, so one file
   serves every colour and the disabled state.
3. The cleaned SVG in the repo is the one shipped copy. Figma imports
   that same file into the asset's placeholder component (DS §library).
   The current placeholders were exported *from* Figma, so the import
   starts with the real drawings.

**Files and colour.** Assets live under `public/assets/` in three role
folders, without an `icon-` prefix:

- `icons/` — glyphs, drawn through `<svg><use href="…">`. They take
  `color` (default `--color-main`) plus the role properties
  `--icon-secondary` (red), `--icon-ink`, `--icon-light`; grade and level
  discs take `--grade-disc` and `--grade-letter`. Contact icons sit in
  `icons/hero/`.
- `strokes/` — brush strokes (button borders, chip strokes, focus
  underlines, loader). They are painted as `mask-image` over a
  `background-color`, so one file per **shape** serves every colour and
  stretches. Primary buttons draw the border on `::before`; a site
  picks the shape with `--button-border: url(…)`.
  Masks that must stretch non-uniformly (chip fills and caption focus
  underlines) set `preserveAspectRatio="none"` on the SVG root; otherwise
  the drawing keeps its aspect ratio inside the resized mask.
- `decor/` — multi-tone illustrations used as CSS images (isle, keep,
  ship, cannon, name background). An image can't take CSS colours, so
  these keep their baked colours and are only cleaned.

The cleaner picks its colour mode from the folder and file name, and
rejects any colour outside the palette. `test/svg-assets.test.mts` fails
on any asset the cleaner would still change.

**Text-aligned marks.** Picker metadata and trait action marks occupy
`1rem`-wide, `1lh`-high boxes. Their height follows the inherited body
line-height (21 px at the default 14 px / 1.5 typography), rather than
duplicating it as an independent size.

**Placeholders ship until a drawing exists.** Each drawing replaces its
placeholder file at the same slot size. Design-only placeholders (dashed
boxes marking an area) ship as nothing. Delivery is tracked by the
roadmap's Phase 8 "Visual redesign" item. When drawings land, one check
round follows, in Figma and in the browser at desktop and narrow widths.

**Briefs.** "Placeholder" = a placeholder component exists in Figma.
"Candidate" = considered during design but unused in the approved
designs (some have a slot that is switched off); draw it only if a later
design adopts it.

| Asset | Role | Brief | State |
| --- | --- | --- | --- |
| Button border | primary button | Draw at 128 × 48; stretches a little for longer captions | placeholder |
| Button border, broken | disabled primary | The same 128 × 48 frame, visibly broken or interrupted; shown grey | placeholder |
| Focus underline | keyboard focus on every text button and chip | A brush stroke under the caption; draw at 112 × 12 (the longest caption, ЗАПОМНИТЬ); squeezes for shorter ones, so add a short version if a 58 px caption looks wrong. Several shapes to vary per caption (count open); red by default, yellow under red captions | placeholder (3 shapes) |
| Chip stroke, unchecked / checked | filter chip fill | One wide brush stroke at S 64 / M 96 / L 128 × 32 (6 drawings). The checked one differs in **shape and angle**, not just colour; the tilt lives inside the canvas; colours come from CSS (grey / yellow) | placeholder |
| Close ✕ | dialog dismiss (24), search clear (24, mirrors the search glyph), card remove (24) | Visual mass centred (it rotates on hover); reads at ~16–28 px; clearly not a "+"; the three may be distinct drawings | placeholder |
| Tick | check mark (16) | Reads at 16 px; no current use (chips mark "checked" by stroke shape); keep for a later sheet checkbox or drop | placeholder |
| Search glyph | search field (24) | Reads at ~20–24 px | placeholder |
| Filter glyph | filter toggle ending a search row (24) | Reads at ~20–24 px as "filter", not "menu"; sits on the icon button | placeholder |
| Alert mark | before a blocked reason (16) | Small red "blocked / attention" mark, readable at 16 px beside Body-14 text; distinct from the outside-traditions mark; colour from CSS | placeholder |
| Outside-traditions mark | spell / ritual badge | Small red mark, readable at ~16 px, meaning "not your tradition"; stands alone, with a tooltip | placeholder (a dot) |
| Special attack / reaction marks | action line kind (16) | Two small marks told apart by shape, readable at 16 px beside Body-14 text; colour from CSS | placeholder |
| Loader | list loading state (48 × 48) | Animated (frames or a rotating / drawing stroke), plus a static frame for reduced motion. It shows **alone** (the text is for screen readers only), so the static frame must still read as "loading" | placeholder |
| Details marker | details toggle (~12) | Small mark beside Body-14; points right when closed and turns (or is redrawn) to point down when open | placeholder |
| Background squiggle | dialog surface decoration | Decorative, behind content; must tolerate cropping at narrow widths (DS §decor) | not drawn, no placeholder |
| Side-column artwork | the free space in a dialog's side column | Decorative (DS §decor). Two areas: beside the preview card in the wide side column (~202 wide, as tall as the heading and card: 293 for trait cards, 117 for talent and ritual cards), and below the card in the slim one (192 wide, 0 to several hundred px tall). The areas only place the drawing's centre; sizes settle once it's drawn | design-only placeholder |
| Spell / ability kind marks | entry kind | A sibling pair (mark, edge or ornament) differing in shape, colour or place; neither kind louder than the other | candidate |
| Equipment / attributes / traditions icons | meta line labels | Small icons that may replace the text labels (e.g. a sword for equipment) | candidate |
| Swap hint mark | entry head | Small mark hinting that a rank lets the character swap an attribute | candidate |
| Applied-by-sheet mark | effect line | Tells "the sheet applies this for you" from "remember this at the table"; one mark on one side, or a sibling pair | candidate |
