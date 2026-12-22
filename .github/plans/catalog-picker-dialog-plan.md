# Plan — Catalog picker dialog: traits & talents (XP, traditions, creation parity)

**Status:** active (2026-09-19) — direction agreed with the user; the
second-opinion follow-ups below remain open for step planning (the
XP-transition decision gate closed 2026-12-19). Step-0 metadata decisions recorded 2026-10-23
(see "Step-0 metadata decisions"); step 0 done 2026-10-24. Step-1
decisions recorded 2026-10-24 (see "Step-1 decisions"). Step-2
decisions recorded 2026-10-24 (see "Step-2 decisions"); step 2a done
2026-10-25. Step-2b decisions recorded 2026-10-25 (see "Step-2b
decisions"); step 2b done 2026-10-25. The dialog's visual design ran in
[`catalog-picker-design-plan.md`](./done/catalog-picker-design-plan.md)
(2026-10-25 – 2026-11-15); step 2c ran in
[`catalog-picker-styling-plan.md`](./done/catalog-picker-styling-plan.md)
(2026-11-15 – 2026-12-19); step 2 done 2026-12-19. Step-2½ decisions
recorded 2026-12-19 (see "Step-2½ decisions"); step 2½ done 2026-12-19.
Step-3 decisions recorded 2026-12-19 (see "Step-3 decisions"); step 3
split into 3a / 3b / 3c (S3-6). Step-3c decisions
recorded 2026-12-22 (see "Step-3c decisions"): 3c splits into 3c-i – 3c-iv
and a units step 3d joins it. Step 3, including 3e (NB-79), done
2026-12-22. Step 4 (traits picker) is next. This plan blocks
[`phase6-chunkI-plan.md`](./phase6-chunkI-plan.md) step 3, which is now a
pointer here.
**Owner:** user (design authority + catalog authoring) + agent
(implementation)
**Session note:** every step from 1 on is executed in a fresh agent session
with no memory of this one — this file, the Figma frames named below, the
docs it cites and the **ui-navigation-playbook** rule are the complete
hand-off. Keep this file current as steps land (✅ divergence blockquotes
under each step, same as the Chunk I plan).
**Trigger:** The Chunk I step-3 readiness review (2026-09-19) found that
"traits & talents pickers" is not a one-step job. Traits and talents need
different UX (tiered abilities/spells with rich previews vs. levelled
boons/sins), the Figma design calls for a **popup picker** (search, filter,
preview) rather than an inline `<select>`, and every mechanism the popup
depends on is missing: there is no dialog primitive, XP is never modelled,
`traditions[]` has an ambiguous contract, the catalogs lack the fields the
cards display, and the creation form has no seam for staged picks.
Building all of that inside Chunk I would swallow the chunk; this plan
does it once, properly, and hands Chunk I a finished picker.

## Findings (verified 2026-09-19, nothing modified)

- **Dialog:** `public/components/modal.mjs` is empty; `public/index.html`
  ships a legacy unused `<dialog id="modal">`. No component opens a dialog.
- **Dead controls:** `trait-list.mjs` renders `button[data-action="trait-add"]`,
  `talent-list.mjs` renders `talent-add` / `update-talent-level` — none has
  a handler. Both components are display-only; `trait-list` fetches the
  catalog through a module-scope `ensureLibrary()` at `navigator.language`
  (not `CATALOG_LOCALE`, violating Chunk I decision 9).
- **API client:** `api.getTraits()` exists but is not locale-pinned; there is
  **no** `api.getTalents()`.
- **Catalogs** (`reference/abilities` 76 / `spells` 49 / `boons` 51 /
  `sins` 17 / `rituals` 68): entry keys `id,name,category,description,tags,
  tiers|levels`; tier keys `description,effects,reactions,specialAttacks`;
  effects never carry `name`; 50 `specialAttacks` + 62 `reactions` across 53
  entries; only ~6 talents have effects. **Absent:** any compact summary,
  starting-equipment, structured tradition, creation-availability. The 8
  tradition abilities are `mystical-tradition-*`; `mystical-powers` is a
  placeholder (0 stored characters reference it). Spell `tags` carry
  tradition keys (`sorcery, circle, theurgy, order, tribe, sirens,
  symbolism, runes, witchcraft`) that do **not** match the ability ids
  (`witches-circle`, `rune-magic`; no `witchcraft` ability).
- **Primary-raising abilities:** exactly the 8 `exceptional-attribute-*`
  entries, each `{kind:"primary", stat}` `addFlat +1` per tier — so the
  Figma "enhanced-attribute" card line is fully derivable from effects.
- **Schema** (`src/models/character.mts`): `traits` / `talents` are player
  arrays with `component` overrides; `traditions` is a hidden player-writable
  array validated by `checkTraditions` (curated ability ids) — but nothing
  writes it and the sibling docs describe it as "tradition name strings".
  `experience.total` (hidden, min 50) / `experience.unspent` (min 0, shown as
  "EXP" on the character card) exist, but catalog purchases do not adjust
  them.
- **NB-51:** fresh characters omit array fields entirely
  (`generateDefaultCharacter` only seeds `field.default`).
- **Creation view:** `collectFormData(form)` by `field.name`; the portrait is
  staged and read at submit via
  `form.querySelector("nagara-portrait")?.getPortraitData()` — the seam for
  staged pickers. `handleCreateCharacter` already runs `validateCatalogRefs`
  on the payload.
- **Vault rules** (`rpg/ru/01-core`): ability/spell tiers cost 10 / +20 /
  +30 XP (cumulative 10 / 30 / 60); spells are acquired like abilities;
  boons cost 5 XP per level; sins **grant** 5 XP per level; rituals are free
  and untiered; creation budget is 50 XP (covering "5 novice" and
  "2 novice + 1 adept"). Budget alone does not define creation
  eligibility: master-tier traits remain forbidden even after sin grants
  raise the budget (decision 15). Some
  faction / profession abilities are not available at creation; the italic
  word opening a rank text in the vault is its check attribute, but that
  markup is absent from the English catalog descriptions (review follow-up 5).
- **Figma** (`fileKey` `n61wtRUXEaxhSc2gnL640J`): popup `1166:237`
  `ability-select-popup` — title, stacked ability cards (name /
  starting-equipment / enhanced-attribute / description / three rank
  texts), vertical divider, right column with search ("…filter mystical
  powers") and a **recall** area ("remember abilities and recall them to
  compare"), CANCEL action. Panel `1017:14` — "Abilities" + unspent XP
  (`15`), compact cards (Equipment / Stats lines, N/A/M line), big yellow
  plus = vacant card, yellow line = horizontal scrollbar.

## Decisions locked (2026-09-19, with the user)

1. **One prerequisite plan, iterated.** Traits and talents share one
   dialog primitive but ship as separate steps; Chunk I step 3 becomes a
   pointer to this plan and flips when it closes.
2. **XP is client arithmetic, with server non-negativity and ceiling
  checks.** The
  client computes the
   cost delta from rule constants (`public/utils/xp.mjs`) and sends
   `experience.unspent` (and `experience.total` for sins) **in the same
   atomic PATCH** as the `traits` / `talents` change ("atomic" = one
   validated batch written once; it is not concurrency protection, NB-60). The server's existing
  `min: 0` on `unspent` rejects negative submitted balances with 422, and
  step 3 adds an `unspent ≤ total` ceiling (S2½-2); neither
  detects stale balances or proves correct charging.
  Client-side pricing remains the ADR-003 trusted-posture choice; the
  concurrency policy is reassessed under review follow-up 2. Sins add
  `+5 × level` to **both** `total` and `unspent`. Refunds are symmetric
  on downgrade / remove for **traits only** (abilities and spells),
  capped by that ceiling under the policy locked at step 2½
  (S2½-1 – S2½-4). Talents
  are not refundable (decision 9).
3. **`traditions[]` becomes engine-derived.** The engine fills it at recalc
   from learned traits that carry an authored `tradition: "<key>"` field;
   the schema marks it `derived` + `serverControlled`; the picker never
   writes it; `checkTraditions` goes away. The stored values are tradition
  **keys** shared with structural spell / ritual `traditions` metadata,
  not localized display tags. The key vocabulary is reconciled in step 0
  (see open item A); contract coordination is low priority (review
  follow-up 3).
4. **`mystical-powers` is retired.** It was a placeholder for spells; spells
   are ordinary traits (`source: "spell"`). Authoring is the user's (step 0).
5. **Creation mode gets the picker in this plan** — amends Chunk I
   decision 5 for traits / talents only. Staged / deferred-buffer mode via
   the `getPortraitData()`-style seam; XP is pure client math, so the
   Phase 8 preview endpoint is **not** a prerequisite. Abilities not
   available at creation carry an authored `availability` flag and are
   hidden in create mode.
6. **Observability:** `specialAttacks` / `reactions` (and effects) are shown
   **in full detail in the picker** and **in compact form on the sheet
   cards**. Compact lines are **derived by a client formatter** from
  mechanized effects / actions; authored summaries cover prose-only
  mechanics (Tier C), including those within otherwise mechanized
  entries. Summary placement and granularity must be settled in step 0
  before the authoring sweep (review follow-up 5).
7. **No authored `attribute` field.** The Figma "enhanced-attribute" line is
   derived from `primary` effects (verified: only the 8
  `exceptional-attribute-*` abilities raise primaries). A rank's check
  attribute is a separate concept, not supplied by a `setBase` summary;
  it is an authored structural `check` field (Step-0 metadata decision
  S0-2).
8. **Tier / level choice is "both":** pick the tier / level in the popup
  **and** change it later on the sheet card. Traits allow up / down /
  remove; talents allow level up only. Creation also obeys decision 15.
9. **Talents share the dialog** with a simpler card: boons + sins, `source`
  filter, level `1..levels`, sins shown as XP-granting. **Neither boons
  nor sins are refundable:** no player downgrade or removal action.
  Exceptional corrections belong to DM / administrator maintenance,
  potentially direct character-file edits, not a dedicated removal API
  or editor in this plan. Unsubmitted draft semantics are open item D.
10. **Remember / recall is out** (roadmap Phase 8 UX item); the dialog
    layout leaves the right column free for it.
11. **NB-51 is folded into step 1** (`default: []` on array fields so fresh
    characters carry `traits: []`, `talents: []`, `traditions: []`, …).
12. **Dialog primitive shape** (agent's call, user deferred): a
    function-style module `public/components/catalog-dialog.mjs` over a
    native `<dialog>` created on demand and removed on close (ADR-012
    native widgets), `showModal()`, Promise-returning, **not** a
    `NagaraElement` and not schema-bound — it is a transient picker, not a
    sheet region. The legacy `<dialog id="modal">` and empty `modal.mjs`
    are removed.
13. **No duplicates:** entries already learned are omitted from the list
    (mirrors Chunk I decision 13). **Scheduled exception, 2026-12-12:**
    partially owned multi-level talents should remain available for an
    upgrade in step 5, without adding a duplicate learned entry.
    Fully owned talents are still omitted.
14. **Locale:** all picker fetches pin `CATALOG_LOCALE` (Chunk I decision
    9). Stored `traits[]` / `talents[]` entries keep the wire shape
    `docs/data-contracts.md` §1.2 already specifies (`id`, `tier` |
   `level`, `source` only); display strings are resolved from the catalog,
   not cloned into learned entries. The traditions ownership / value
   change is recorded separately under review follow-up 3, without
   claiming compatibility merely because its JSON type stays the same.
15. **Creation has an adept tier ceiling.** Preserve the creation rule in
   [traits.md](../../rpg/ru/01-core/traits.md): neither an ability nor a
   spell may be selected or raised to master during creation, even when
   sins make 60 or more XP available. Affordability and tier eligibility
   are separate guards; step 6 must cover both picking and submission.

## Review follow-ups (2026-09-19)

These concerns were accepted by the user in the second-opinion review.
They are **step-planning obligations**, not fully specified solutions:
reassess each in isolation at the owning steps below, and record the
decision there before implementing the affected behavior. Existing API
sketches remain provisional where a follow-up changes their assumptions.

1. **High — Shared creation state (steps 3 / 6).** Independent 50-XP
  balances for traits and talents would double-spend the creation budget.
  Establish one draft balance shared by both pickers; merging two
  component-owned experience objects at submit is not sufficient. Also
  derive draft tradition membership from staged traits for spell filters.
  _Model settled 2026-12-19 (S3-3): the draft balance is derived from the
  staged picks, never stored. Wiring it into both pickers stays with
  step 6._
2. **High — Stale XP and concurrent writes (steps 3–6, with dialog
  integration in step 2).** Atomic batches and `min: 0` do not protect
  calculations made from an old balance. Reassess local operation
  serialization, confirmation against current state, SSE changes while a
  picker is open, and an explicit detected-conflict versus accepted-risk
  policy for other tabs / clients. Do not silently turn this into a
  server-pricing rewrite.
  _Outstanding after the 2026-11-17 styling readiness review: design
  D24 shows the held selection becoming unaffordable after an external
  balance change, but S2-5 freezes the dialog's inputs. Step 2c uses
  frozen fixtures and does not implement that scenario. Settle the final
  policy in step 3 before caller integration in steps 4–6: retain the
  snapshot with save-time revalidation and reconcile the design's live
  expectation, or amend S2-5 and specify which state updates in the open
  dialog, including selection invalidation and subscription cleanup.
  Verify the chosen policy with real state changes during integration;
  styling fixtures are not evidence that freshness handling is complete._

  > ⏳ **Partial — open-dialog half settled 2026-12-19** (S3-1, S3-2:
  > option B, live balance without re-rendering cards). Deferred parts and
  > where each lands (S3-5, same list there):
  > - Full live refresh of cards, ownership and `exclude` (option C) —
  >   NB-67, after the NB-66 containment check; unscheduled until the user
  >   says ready.
  > - Per-sheet PATCH serialization — NB-65; confirm or deny first, then
  >   built before step 4 enables sheet spending if confirmed.
  > - Cross-client conflict policy (accepted risk vs. relative updates vs.
  >   an optimistic precondition) — NB-60, NB-61, NB-62, NB-63; the
  >   interim stance is accepted risk (ADR-003) plus the S2-5 save-time
  >   re-check.
  > - SSE resilience (dead stream, no catch-up) — NB-64; the S2-5
  >   re-check stays the backstop.
3. **Low — Tradition contract coordination (steps 0 / 1 / 7).** Writable
  ability IDs becoming server-owned tradition keys is a **breaking
  behavior change**, despite retaining `string[]`. Its operational
  gravity is low here: contracts are provisional, siblings are not
  actively developed, and they will adapt. Record the new meanings and
  existing-data handling without making coordinated sibling releases a
  prerequisite. Canonical-key validation must catch unknown keys; locale
  parity alone does not establish correctness.
  _Settled 2026-10-24 (S1-2 / S1-4): pre-launch, nothing reads the
  contracts and there is no data to carry over. The new meaning is
  recorded in the authoritative docs only; the contract docs catch up
  at launch. Key validation stays in `checkPickerMetadata` (step 0)._
4. **Medium — Existing-character XP (step 2½, before steps 3–6).** Earlier
  picks may never have been charged, and earlier sins may never have
  credited their XP. Refunding an unpaid trait would manufacture XP.
  Lock the baseline / transition policy early, including how legacy and
  exceptional DM / administrator adjustments are treated, before enabling
  spending or refunds. Do not assume that current totals reconstruct
  acquisition history.
  _Input recorded 2026-10-24 (S1-2): there is no production data and
  development characters are disposable, so a wipe-and-rebuild baseline
  is available. The policy itself is still locked at step 2½._
  _Settled 2026-12-19 (S2½-1 – S2½-4): clean-slate baseline, an
  `unspent ≤ total` ceiling on refunds, the gift-as-XP convention for
  free traits, and no history reconstruction._
5. **Medium — Formatter and authoring contract (steps 0 / 3).** None of
  the 375 English rank descriptions checked in the review begins with
  the proposed italic check-attribute markup. Attribute replacement is
  not a substitute for check-attribute metadata. The Order tradition
  mixes mechanized and prose-only effects within a tier, so an
  entry-wide fallback can omit rules; settle per-tier / per-effect
  summary needs before authoring. Specify cumulative tier effects,
  higher-tier action replacement by ID, and the distinction between
  catalog grants and resolved character effects in formatter coverage.
  _Metadata half settled 2026-10-23 (S0-2 / S0-3 below); the formatter
  coverage half stays with step 3._
  _Formatter rule settled 2026-12-19 (S3-4); its tests stay with step 3._
6. **Medium — Dialog ownership and failure paths (steps 2 / 4–6).** A
  body-mounted dialog is outside its caller's automatic subtree cleanup.
  Define owner-disconnect / navigation cancellation, settle-once cleanup,
  focus restoration, stale selection handling, and dropping late
  responses after teardown. Include catalog-load and mutation failure /
  retry behavior, not just pick / Escape success paths.
7. **Medium — Observable engine verification (step 4).** The actual
  `polearm` entry grants +2 bonus damage at novice and Reach Strike at
  adept, not qualities or flags. Weapon slots currently do not display
  flags. Choose accurate fixtures and explicit display locations for
  resolved outputs before claiming the G.2-deferred verification is
  discharged; catalog previews alone do not prove engine application.

## Step-0 metadata decisions (2026-10-23, with the user)

Locked before the authoring sweep, per open item A and review
follow-ups 3 / 5. Data observations behind them were verified the same day
against `reference/*.en.json` and `rpg/ru/03-reference/*.md`.

- **S0-1. Tradition keys.** The canonical set is the existing spell-tag
  spelling: `order`, `circle`, `theurgy`, `tribe`, `sorcery`, `sirens`,
  `symbolism`, `runes` — one per `mystical-tradition-*` ability
  (`mystical-tradition-witches-circle` → `circle`,
  `mystical-tradition-rune-magic` → `runes`). **`witchcraft` is not a
  tradition:** it is an ordinary magical ability (id `witchcraft`, not a
  spell) and carries no `tradition` field. The `witchcraft` tag on the
  spell `anathema` was an authoring mistake: its `traditions` are
  `["runes", "theurgy", "circle"]`, and its tag should be corrected to
  match during the sweep. Validation rejects any key outside this set.
- **S0-2. Check attribute = structural `check` field.** Optional, holds a
  non-empty array of unique `PrimaryAttributeName`s (`accurate`,
  `cunning`, `discreet`, `appealing`, `quick`, `resolute`, `vigilant`,
  `strong`) — alternatives for **one** roll (OR), since the system lets
  the same activity be tested with different attributes; a single
  attribute is still a one-element array, so consumers never branch on
  shape (amended 2026-10-24 from a scalar after boon authoring showed
  alternatives). **Not localized** (must be identical in en / ru; not on
  the drift allowlist), validated against the primary keys. Placement
  (amended 2026-10-24 to follow the user's authoring): `check` on the
  Tier B / C object in `tiers.<rank>.effects[]` whose description states
  the rolled mechanic — so a rank with two rolls keeps them apart and a
  card can show each roll next to its rule; never on Tier A stat math
  ("X instead of Y" substitutions are `setBase` effects), at rank level
  or inside actions (spells vault has none today). Boons / sins carry an
  entry-level `check` (talents have a single description and numeric
  `levels`).
  Rank prose is left unchanged; no text parser, no delimiter templating.
  Siblings read the field directly.
- **S0-3. `summary` is per rank on traits.** `tiers.<rank>.summary`
  (localized, drift-allowlisted) is a short line for that rank's
  prose-only mechanics; the sheet card shows formatter output for
  mechanized effects / actions plus that rank's `summary`, so mixed tiers
  (34 of 375 trait ranks; e.g. the Order tradition) lose nothing. No
  entry-wide or per-effect summary. Whether talents get an entry-level
  `summary` for the simpler talent card is left to step 5 (13 talents
  carry `effects` today). Context: every trait rank already encodes at
  least one effect / action, 269 ranks are Tier C only, and Tier C effects
  already carry a ~100-char `description`; the summary is the card-sized
  line, not a replacement for those descriptions. Length (added
  2026-10-24): aim ≤ 90 characters in English, lint hard cap 140 code
  points per locale; style rules live in `docs/reference-authoring.md`
  §0.8.
- **S0-4. `startingEquipment` = structured catalog references** (settled
  2026-10-24, resolves open item C). Non-empty array of
  `{ kind: "weapon" | "armor", id, count? }` on ability entries; each `id`
  must resolve in the `kind`'s catalog, `count` is a positive integer
  (default 1), duplicates are rejected. **Not localized** — the picker
  renders item names from the catalogs. Hand-authored by the user: an
  item (usually the cheapest variant) for each weapon type, kind or
  specific weapon the ability names. New `kind`s arrive with new item
  catalogs. Granting the items into a new character's inventory is out of
  scope here (Non-goals); the data is shaped so a later consumer can.

## Step-1 decisions (2026-10-24, with the user)

Settled at the step-1 readiness review. The project is **pre-launch**
(recorded in `AGENTS.md` "Project
Status"): no production data exists, development characters are
disposable, and the cross-project contract docs are provisional drafts.

- **S1-1. NB-51 is fixed in full, not just for arrays.** A fresh character
  carries every non-required, client-visible field the schema declares:
  `[]` for every `type: "array"` field without an authored default
  (generic seeding in `generateDefaultCharacter`), `""` for the optional
  strings (`location`, `background.shadow`, `background.profession`), and
  a complete `portrait` object. Target portrait shape: `{ path: "", crop:
  { x: 0, y: 0, scale: 1, rotation: 0 }, dimensions: { width: 0, height:
  0 }, status: "unset" }` (`"unset"` matches the client's
  `DEFAULT_CHARACTER`; only `"uploaded"` is meaningful to readers). Step 1
  chooses between generic seeding and explicit `default:`s per field. NB-51
  then moves to `resolved.md` with nothing split off.
- **S1-2. No migration, no read-path backfill.** Existing development
  characters are wiped (`scripts/hard-delete.mts --all`) after step 1
  lands instead of being migrated; stale or absent `traditions` on them
  is moot. This also records the follow-up 3 "existing `traditions`
  values" treatment.
- **S1-3. `schemaVersion` stays `2`.** Nothing reads it before launch;
  the project-status note says it is not bumped for pre-launch shape
  changes.
- **S1-4. Contract docs are not step-1 obligations.**
  `docs/data-contracts.md` (now banner-marked provisional),
  `docs/addon-integration.md` and `docs/bot-integration.md` are not
  updated for the `traditions` change; they are rewritten at launch.
  Review follow-up 3 is settled by this (see there). Authoritative docs
  still move in lockstep: `docs/rpg-engine-semantics.md`,
  `docs/reference-authoring.md`, `docs/roadmap.md`.

## Step-2 decisions (2026-10-24, with the user)

Settled at the step-2 readiness review; they answer review follow-ups 2 / 6
for the dialog primitive and replace the provisional API sketch.

- **S2-1. Select, then commit; the caller saves.** Clicking in the left
  column only **selects** (card renderers receive a `select(detail)`
  callback — e.g. a trait card's rank block selects that entry at that
  rank) and marks the selection. A **primary footer button** (caller
  label, e.g. "Learn") commits it; it is disabled until something is
  selected and while the caller's `canCommit(selection)` returns a reason
  string, which the footer shows (affordability, creation tier ceiling).
  No double-click commit — a commit spends XP. Committing resolves the
  promise and closes the dialog; the dialog never PATCHes. The caller
  then saves (one atomic PATCH, or a creation-draft update) and surfaces
  any 422 on the sheet. The promise resolves `Selection[] | null` —
  always an array, one element in this plan — so the roadmap multi-pick
  item turns the single selection into a set without touching callers.
  A selection survives search / filter changes that hide its card (the
  preview and footer keep showing it).
- **S2-2. Dismissal: ✕, Cancel, Escape, outside click.** ✕ in the header
  and Cancel in the footer (Figma's CANCEL) are `<form method="dialog">`
  buttons; Escape is the native `cancel`; an outside click uses
  `closedby="any"` plus a small backdrop-click fallback (Safari lacks
  `closedby` as of 2026-10). All resolve `null`.
- **S2-3. Mounted on `document.body`, closed on navigation.** `showModal()`
  puts the dialog in the top layer, so DOM placement is about lifetime,
  not looks. Inside the host it would die on every `rebuild()` and would
  nest inside the creation `<form>`; on `body` it survives re-renders but
  nothing removes it when the view changes underneath (browser Back while
  it is open). So it closes itself (`null`) on `hashchange` and accepts an
  optional `signal: AbortSignal` for any other caller teardown. Settles
  exactly once; the element is removed on close.
- **S2-4. Opens instantly; loading lives inside.** `entries` is an array
  **or** a promise (e.g. a `createCatalogCache` `get()`). While pending the
  list shows a loader; on rejection, an error line with a Retry button
  that calls a caller-supplied `reload()` (typically `cache.get()` again).
  Callers warm their catalog cache when the sheet / creation form
  renders, so the loader is normally never seen.
- **S2-5. Frozen copy, re-checked on save.** The dialog renders from data
  captured at open; SSE updates while it is open do not re-render it.
  After a pick the caller re-checks against current state (already
  learned, still affordable, still eligible) before saving, and reports
  instead of saving when the pick went stale.
  _2026-11-17: remains the styling contract. The conflict with design
  D24's live balance-change example is explicitly pending under review
  follow-up 2; approval of frozen styling inputs does not close it._
  _**Amended 2026-12-19 (S3-1).** The card list, `exclude` and every
  card's availability marks stay frozen at open, but the counter,
  projection, footer status and commit verdict re-evaluate from current
  state while the dialog is open. The save-time re-check described above
  is unchanged and still mandatory._
- **S2-6. Focus.** Opening focuses the search box. On close, focus returns
  to the opener if it is still connected, else to a caller-given
  `returnFocus` fallback (hosts `rebuild()` their children, so the opener
  button is often gone by then).
  Clearing the query and mouse-activating a filter chip return focus to
  search. Keyboard and touch chip activation do not redirect focus
  (browser review, 2026-11-22).
  _Step 2c amendment (design D32): no search autofocus on touch screens;
  the keyboard's Search action moves focus to the first result without
  committing. The styling plan's part 4 implements and verifies this
  exception; desktop opening focus and close-time restoration remain._
- **S2-7. One dialog at a time.** Opening while a catalog dialog is
  already open resolves `null` immediately.
- **S2-8. Right column: search, filters, preview, recall stubs.** Left
  column: **full-detail cards** (Figma `ability-select-popup`). Right
  column, top to bottom: search + filter chips; a **preview** of the
  current selection as it will look on the sheet (the compact card in the
  frame — Equipment / Stats lines, one line per rank), rendered by an
  optional caller `renderPreview(selection) → Node`, with an empty-state
  hint when nothing is selected; then disabled stub buttons for the
  roadmap remember / recall item (`TODO(trait-recall)`; captions
  **Remember** / **Recall** — open item E). Space check
  against the 1200 × 600 frame: the right column is ~410 px wide, search
  + filters take ~180 px of height, the compact card ~150 × 180 px, the
  stubs one row — it fits; on short viewports the column scrolls
  (design D23: the dialog is now viewport − 64 tall and the card 192 px
  wide, so the column scrolls at common heights too).
  Step 2 ships the slot; step 4 fills it once the step-3 formatter
  exists. If the preview proves cramped in practice, it is dropped
  without touching callers (the option is optional).
- **S2-10. Enter must not dismiss or commit by accident.** In a
  `<form method="dialog">`, Enter in the search box triggers implicit
  submission through the form's **first** submit button in tree order —
  the header ✕ would close the dialog. Keep the search input outside the
  dismiss form (or swallow Enter there); Enter commits only from the
  focused primary button.
- **S2-11. Not the weapons / armor dialog.** The roadmap's weapon-card
  `<dialog>` (Phase 8) will be its own design; this primitive is shaped
  for traits, talents and (Chunk I step 4) rituals only.
- **S2-9. Verification without a harness file.** The step-2 check imports
  `/components/catalog-dialog.mjs` dynamically in the browser
  (Playwright) on a running sheet, against the **traits** catalog (pinned
  in this step), not the weapons catalog. Search / filter / exclude
  logic lives in a pure module so `node:test` covers it.
  _Amended 2026-11-17 for step 2c: the user approved a dev-only interactive
  gallery with separate iframe viewports, using the real picker code and
  no Storybook dependency. It uses fixed representative fixtures, with
  gallery-only files outside `public/`, served by the existing server
  during normal `npm run start:dev`; production returns 404 for gallery
  and fixture URLs. The styling plan's item S records the settled scope;
  part 0 implements it. The completed 2a / 2b checks remain regression
  obligations._

## Step-2b decisions (2026-10-25, with the user)

Settled at the step-2b readiness review, after 2a landed. They fill the
contract gaps the step-2 sketch left open and amend its `filters` /
`exclude` / `search` shapes (the sketch under step 2 is updated to match).

- **S2b-1. Selection shape.** A `Selection` is `{ entry, detail }`:
  the frozen catalog entry plus the object the card passed to
  `select(detail)` (e.g. `{ tier: "adept" }`, `{ level: 2 }`; `{}` when
  omitted). Identity is `entry.id`. Selecting again replaces the
  selection (same entry with a new detail, or another entry); there is no
  click-again-to-deselect (Cancel covers backing out). Commit resolves
  `[selection]`.
- **S2b-2. Re-render only the affected cards.** On a selection change the
  dialog calls `renderCard` again for the previously selected card and
  the newly selected one (with the new `selection`) and swaps them in
  place; the rest of the list is untouched. Focus is restored to the
  control at the same position among the new card's focusable elements,
  so a keyboard user stays on the rank block they activated. The
  dialog marks the selected card's `<li>` itself; the renderer marks the
  selected rank from `selection`. The 2a `renderCard` signature is
  unchanged.
- **S2b-3. Search fields and matching.** `search: { fields }` where each
  field is an entry key **or** an accessor `(entry) => string | string[]`
  (step 4 needs derived summary text, which is not a stored key). Array
  values (e.g. `tags`) are searched element-wise. Matching: the query is
  split on whitespace and **every** token must occur in some field;
  case-insensitive and diacritic-insensitive (NFD, combining marks
  stripped) on both sides. Empty query matches everything.
  Optional `search.placeholder` describes the searched fields; it is
  display-only and defaults to "Type to search".
- **S2b-4. Filter groups.** `filters: [{ legend, options: [{ label,
  predicate, checked? }] }]`, one `<fieldset>` of checkboxes per group.
  Options are **OR**-ed within a group, groups are **AND**-ed, and a
  group with nothing checked does not restrict (same composition rule as
  ADR-015 conditions). `checked` sets the initial state. Data note: in all
  four trait / talent catalogs `category` equals the stamped `source`, so
  step 4 needs no separate category group; tags (62 distinct on
  abilities) stay in search, not chips.
- **S2b-5. `exclude` is ids.** `exclude?: Iterable<string>` of entry ids,
  removed from the list entirely (decision 13). Other entry-level
  restrictions — e.g. hiding `availability: "faction"` in create mode
  (step 6) — are applied by the caller to `entries` / `reload()` before
  the dialog sees them (`.then(filter)` on a promise).
- **Agent's calls (not user decisions).** Search and filters toggle
  `hidden` on list items rather than re-rendering; a "No matches" line
  shows when everything is hidden; the `canCommit` reason sits in a
  footer status line; the chips stay outside the dismiss forms (S2-10).

## Step-2½ decisions (2026-12-19, with the user)

Settled at the step-2½ decision gate, before any XP code exists. They answer
review follow-up 4 and fix the ledger the step-3 XP model relies on.
Review result: `data/` held **no characters** on 2026-12-19 (`index.json`
empty; `characters/`, `backups/` and `uploads/portraits/` empty), so the
S1-2 wipe had already happened and there is no unpaid trait or uncredited
sin to reconcile. The current server guards only `unspent ≥ 0` (probed
2026-12-19: creation and PATCH accept any `total` / `unspent`, and `traits`
is writable without a charge).

- **S2½-1. Clean-slate baseline.** The XP ledger starts when the first
  spending step (step 4) ships. No migration, normalization, read-path
  backfill or grandfather flag. A character that surfaces from before then
  (another machine's `data/`, a restored backup) is deleted with
  `scripts/hard-delete.mts` and recreated, or corrected by the DM — never
  migrated. Characters made by the current build have `traits: []`,
  `talents: []` and, by form default, `unspent = total = 50`, so they are
  consistent by construction. **Transition work:** user-owned data gate,
  **before step 4's first in-browser spend** — every character under
  `data/` either has empty `traits` / `talents` with `unspent = total`, or
  has been wiped. The agent never changes character data without explicit
  approval.
- **S2½-2. The ledger and its ceiling.** For a character built under the
  picker, `total − unspent = Σ trait cumulative costs + Σ boon level costs`
  (sins add equally to both fields and cancel; a DM XP grant raises both).
  The ledger is a convention, never reconstructed or enforced as a whole.
  The one enforced addition is a **ceiling: `experience.unspent ≤
  experience.total`**, so a refund can never recover more than was ever
  spent.
  - *Server:* a schema validator on the `experience` field (the pattern
    `attributePointsValid` uses), so it fires at creation and on PATCHes
    touching `experience.*` — not in `validateRPGRules`, which runs on every
    write and would lock a rule-violating character out of unrelated
    edits. No server pricing: `total` stays owner-settable (ADR-003).
  - *Client:* `refund = min(price delta, total − unspent)`. Lowering or
    removing a trait stays allowed when the refund is capped to 0; only the
    refund shrinks, and the inline confirmation names the capped amount.
  - Lands in **step 3** with tests; `ES §xp-ledger` and the Experience /
    Out-of-engine lines of `docs/rpg-engine-semantics.md` change in that
    same commit (lockstep — the digest must not lead the code).
- **S2½-3. Refund eligibility and free grants.** Only traits refund
  (abilities and spells alike, S2½-4), at any time — no acquisition
  history exists, so there is no time window. Downgrade refunds the
  dropped tiers (adept → novice 20, master → adept 30, master → novice
  50); removal refunds the held tier's cumulative cost (10 / 30 / 60).
  Talents never refund (decision 9). The vault has no respec rule, so this
  is a house convenience (decision 2), not rules-as-written. **Gift-as-XP
  convention:** a DM grants a free trait by adding it and raising `total`
  by its price in the same PATCH, which makes it an ordinary refundable
  trait; DM XP grants raise `total` and `unspent` together. A DM who edits
  traits or XP by hand keeps the ledger; the picker never reconciles drift.
  No per-entry `free` marker (decision 14's wire shape is unchanged).
  Accepted residual risk: a free trait added without the convention
  refunds only up to the XP actually spent (the ceiling).
- **S2½-4. Spells refund like abilities.** `rpg/ru/01-core/magic.md`:
  forgetting a spell never clears its permanent corruption. Corruption is
  sibling-owned and the picker never touches `corruption.*`, so a refund
  neither helps nor hurts there.
- **S2½-5. Where the record lives.** This section is the decision record;
  step 3 adds `ES §xp-ledger` as the stable cite target for `xp.mjs` and the
  guard. Contract docs are not updated (S1-4).

**Worked cases** (`total` / `unspent`; refunds already capped):

| Case | Start | Action | Result |
| --- | --- | --- | --- |
| New: 2 novice + 1 adept | 50 / 0 | remove the adept | 50 / 30 |
| New: sin 2, same picks, 1 boon | 60 / 5 | remove the adept | 60 / 35; boon and sin stay |
| Legacy: pre-picker, nothing learned | 50 / 50 | buy a novice | 50 / 40 |
| Legacy: free adept, nothing spent | 50 / 50 | remove it (raw +30) | 50 / 50, refund 0 |
| Legacy: free adept, 20 spent on two novices | 50 / 30 | remove it (raw +30) | 50 / 50, refund 20 |
| DM gift by convention: free adept, `total` +30 | 80 / 50 | remove it | 80 / 80 |
| Legacy: uncredited sin 2 | 50 / 50 | none | sin stays; DM may credit both fields |
| DM raised `total` only (+20) | 70 / 50 | refund a trait | cap is 70, so the +20 becomes spendable only through refunds — grant both fields |

## Step-3 decisions (2026-12-19, with the user)

Settled at the step-3 readiness review, before any step-3 code. They answer
review follow-ups 1, 2 and 5 where those concern step 3, and record the
gaps and drifts found while preparing it. The gaps are filed as
`NB-60` – `NB-67`; the ones not yet reproduced carry a confirm / deny test.
Step 3a's browser check later filed `NB-68` (creation-form error surfacing).

- **S3-1. Open-dialog freshness: option B.** While the dialog is open, a
  change to `experience`, `traits` or `talents` makes the caller refresh
  it: the dialog re-evaluates the header renderer (counter and projection),
  the selection status, the commit verdict and the commit button from
  **current** state — the caller's `canCommit` reads current balance,
  ownership and eligibility, not the snapshot taken at open. The card list,
  `exclude`, `ownedLevel` and each rank's availability mark stay frozen
  (NB-67); a held selection whose entry was learned elsewhere is blocked
  with a reason, not cleared. The hook's shape (an option or a controller)
  is chosen in step 4 with the first caller; the subscription belongs to
  the caller and ends when the dialog settles (close, `hashchange`,
  `signal`), with no refresh after that. The S2-5 save-time re-check stays
  mandatory — the SSE stream can be down (NB-64). The dialog's own commit
  closes it before the PATCH, so its own echo never arrives while open.
- **S3-2. Telling the player: reuse the existing design.** The counter
  cross-fades as design D24 draws it (instant under reduced motion), an
  unaffordable held selection shows D18's Blocked footer with the
  `canCommit` reason, and the dialog's live region announces "XP balance
  changed to N". No new visual component and no Figma round; if the real
  thing needs a visible notice, that opens a design round then.
- **S3-3. Creation draft accounting is derived** (follow-up 1). A pure
  function over the staged picks gives the balance: `CREATION_BUDGET +
  Σ sin grants − Σ trait cumulative costs − Σ boon costs`. Both pickers
  read the one staged draft; nothing stores or merges a balance, and
  tradition membership derives from the staged traits the same way. Step 3
  ships the function with tests; step 6 wires the staging. Nothing is
  committed until the POST, so removing a staged pick is editing, not a
  refund; open item D (un-staging a talent) is still answered in step 6,
  but it can no longer be a ledger question.
- **S3-4. Formatter stacking: merge when lossless** (follow-up 5).
  _Amended 2026-12-22 (S3c-1): the compact card shows each rank's own
  effects; the merge below is a recipe only if a future preview wants
  totals. Neither current card uses it._
  `traitCardLines(entry, tier, names, options)` reads **catalog grants**,
  not resolved character output (follow-up 7 owns that). A totals helper
  would collect the effects of every tier up to `tier` (ES §tier-stacking),
  sum same-target `addFlat` into one line (+1, +1 → +2 Quick), keep
  `setBase`, `multiply`, `cap` and `remove` as separate lines, drop a line
  that merges to zero, and let a
  higher-tier action replace the lower-tier one with the same `id` while
  different ids coexist (ES §actions-declarative). Catalog check
  2026-12-19 (124 abilities and spells): 22 same-target repeats across
  tiers, 16 `remove` modifiers, one negative `addFlat` (`axe-patterns`
  adept, a standalone penalty), no cross-tier cancellation. Tests for totals
  should cover each of these shapes, not one case per effect kind.
- **S3-5. The hardening path stays deferred, not forgotten.** The user
  will say when to go through it. Filed: NB-60 (no concurrency control),
  NB-61 (suspected cross-field clobber), NB-62 (`increment` / `push`
  half-usable), NB-63 (no server pricing), NB-64 (SSE dead end), NB-65 (no
  PATCH serialization), NB-66 (list re-render cost), NB-67 (frozen cards).
  Suggested order: run the confirm / deny tests for NB-61, NB-64 and NB-65;
  the NB-66 containment check; option C (NB-67); the PATCH queue (NB-65);
  then the conflict policy (NB-60, NB-62). Interim stance: accepted risk
  (ADR-003) plus the S2-5 re-check. `docs/roadmap.md` Phase 8 carries the
  same item; step 7 reconciles every NB entry (fixed, denied, re-deferred
  or given a roadmap home).
- **S3-6. One plan, three sub-steps.** _Amended 2026-12-22 (S3c-10): 3c
  split into 3c-i – 3c-iv and a units step 3d was added, still in this
  plan._ Step 3 stays in this plan — its
  decisions are settled (S2½, S3-1 – S3-5) and a second plan would
  duplicate them and add another sweep list. It is split into 3a (server
  ceiling + ledger docs), 3b (`xp.mjs`) and 3c (`trait-format.mjs`), run in
  that order, each its own commit. The split isolates the risk: 3a and 3b
  are small with final decisions; 3c carries the one open design question
  (display names for the formatter) and a catalog-wide gate, so a problem
  there cannot stall the XP model. The hardening path (S3-5) is the one
  piece of work that does warrant its own plan, when the user opens it.

**Drifts acknowledged and patched** (earlier decisions that technical
findings or changed expectations overtook):

| Earlier claim | What is true now | Amendment |
| --- | --- | --- |
| S2-5: SSE updates while open do not re-render the dialog; design D24 shows a live balance | Both cannot hold | S2-5 amended in place (S3-1) |
| AGENTS.md "Domain Layer", `architecture.md` §3.6, ADR-013 layer table: the domain layer owns the write lock | The lock lives in storage (ADR-013 change 3) and covers only the final read-merge-write; the handler's read and validation sit outside it (NB-61) | Reworded in all three; ADR-013 non-goals point to NB-60 / NB-61. The archived NB-30 status wording stays as history |
| ADR-013: lost-update prevention is "tracked separately" | No tracker existed | Filed as NB-60 |
| Decision 2: "atomic PATCH" | One validated batch written once; not concurrency protection | Clarified in decision 2 |
| `catalog-dialog.mjs` header: "The rendered data is frozen at open" | Partly stale once S3-1 lands | Rewritten with the hook in step 4, same commit |
| `public/api.mjs` `patchCharacter` documents `{ field, value }` only | The server also accepts `operation` | Tracked as NB-62; documented when that is addressed |
| ES §tier-stacking: cancellation cases are "re-tiered as narrative"; `reference-authoring.md` §0.3: undo a lower-tier effect with a negative `addFlat` / `remove` | The wording disagrees; no catalog entry cancels across tiers today | Reconcile in step 3, in the same commit as `ES §xp-ledger` |
| ES "Experience": pricing and spending "happen at the table" | The picker does client-side pricing with a server ceiling (S2½-2) | Already scheduled with `ES §xp-ledger` in step 3 |

## Step-3c decisions (2026-12-22, with the user)

Settled in the design discussion that opened step 3c, after the design
rounds (D15 – D29 of
[`catalog-picker-design-plan.md`](./done/catalog-picker-design-plan.md))
had already fixed what the compact card shows. The pre-design 3c outline
is rewritten (see step 3c below). Gaps found on the way are filed as
`NB-71` – `NB-76`; the drifts are in the table at the end of this section.

- **S3c-1. A rank row shows the rank's own effects, not running totals**
  (D22). The S3-4 cumulative merge stays a helper the preview may use if
  it ever wants totals; the compact card does not.
- **S3c-2. Derive a line only when the data alone determines the text.**
  When it does not, the row shows a marker and the Term tooltip (D17)
  carries the effect's own `description`. **Settled 2026-12-22:** a
  supported weapon or armor gate adds a trailing `*` instead of a list
  of conditions (`+d2 Damage *`). A weapon-gated secondary (NB-34) shows
  only `*`, never a number the sheet does not apply. Conditions present
  only in prose are not inferred (Beast Sense, NB-80). The marker is `*` for now,
  standing in for an SVG the user will draw; its accessible name is
  "conditional" (or "see description" where a line is withheld).
  A trailing marker can fall under the two-line clamp (D22), which is
  acceptable because the tooltip holds the full text. **Figma follow-up:**
  the compact rank needs the marker drawn.
- **S3c-3. Fallback chain for a rank with no mechanized output:** authored
  `summary` (S0-3), else the rank `description`. The literal
  `[placeholder]` counts as absent and is never printed. Mixed ranks
  append the prose `summary` to the grants, or a trailing `*` when the
  summary is missing. The catalog-wide
  test reports the fallback ranks as a shrinking todo count, not a
  failure.
- **S3c-4. Display names.** Names inside lines come from the catalogs and
  the vocabulary (S3c-5); trait headings follow D22 (the `Prefix:` is cut:
  16 names, 8 "Exceptional Attribute: X" and 8 "Mystical Tradition: X",
  leaving the attribute or tradition name). Cut only those two id families,
  not every colon. An **optional localized `shortName`** takes precedence
  on compact cards only; the full `name` stays everywhere else. Agreed
  English cuts: "Naval Warfare and Artillery" → "Naval Warfare" and
  "Composite Weapon Mastery" → "Composite Mastery". Leave other long names
  to ellipsis (D28) until a layout needs more.
- **S3c-5. A vocabulary catalog, `reference/vocabulary.{en,ru}.json`.**
  Entries `{ id, kind, name, abbr? }` for the primary and secondary
  attributes, weapon types and trigger phrases (the word "terms" is
  avoided: it clashes with the D17 Term tooltip). Weapon and armor names
  stay in their own catalogs; qualities come through a `getQualities()`
  the step-4 resolver adds. The locale-drift lint allow-lists `abbr`. A
  missing Russian `abbr` falls back to the English one and a lint `todo`
  lists the gap; nothing is visible in Russian today (`CATALOG_LOCALE =
  "en"`). Russian forms are `TODO(vocabulary-ru)` unless a visual decision
  depends on the strings.
- **S3c-6. Attribute abbreviations (agreed).** Primaries: `accurate` Acc,
  `cunning` Cun, `discreet` Dis, `appealing` App, `quick` Qck, `resolute`
  Res, `vigilant` Vig, `strong` Str. Secondaries (confirmed 2026-12-22):
  `toughness` Tgh, `defense` Def, `armor` Arm, `painThreshold` PTh,
  `corruptionThreshold` CTh, `corruptionMax` CMx, `bonusArmor` BAr
  (added in 3d). They live in the
  vocabulary catalog, and the authoring guide names the catalog.
- **S3c-7. Flags.** A flag line uses the effect's own `description` as its
  label for now. A `reference/flags.{en,ru}.json` registry tied to
  `EffectFlag` by lint, and possibly a gallery, come later (NB-75).
- **S3c-8. Damage and armor are dice; the fields already hold the units.**
  The four conventions are recorded in `ES §dice-conventions`: a flat
  amount on the result, growth of the die, an extra die, and a swapped
  die. The user's classification (2026-12-22): `+dN` in prose is growth,
  a bare `+N` is flat, **extra dice are special attacks only** (`damageBonus`)
  and swapped dice are special attacks' own `damage`, so **no passive
  effect adds an extra die**. All 18 trait effects on `bonusDamage` are
  growth, as are the 4 on `secondary.armor`; growth is cumulative in faces
  (d6 + d4 + d2 = d12, d8 + d4 + d2 = d14) and `axe-patterns` lowers the
  die (d8 to d6). So the earlier "a field per unit" shape (a) reduces to:
  `baseDamage` = die faces, `bonusDamage` = flat on the result (the two
  fields keep their names), the 17 growth effects that fit move to
  `baseDamage` (NB-72), and armor gets a flat field, `bonusArmor`, for
  `fortified`'s +1 (NB-71). `armored-mystic.master` and `berserk.adept`
  work with any armor. Filed: NB-71 (contract and armor flat), NB-72 (the
  retarget), NB-73 (an action's die), NB-74 (deferred: no passive extra
  die exists), NB-76 (roll procedures that stay prose), NB-77 (quality
  reactions are not engine objects; deferred) and NB-78 (deferred rename of
  `armor` to `baseArmor`). The work is step 3d. **Settled:** `bonusArmor`,
  and the composite adept's die growth goes prose-only for now — the
  quality reaction should become a real reaction that traits rewrite by id
  (NB-77), later.
- **S3c-9. Phrase table.** Trigger labels and standalone weapon types
  agreed and cataloged in 3c-i; 3c-iii composes them with `isFree` and
  the remaining predicate wording. **Settled 2026-12-22:** keep 3c-iii
  formatter-only. Step 3e replaced the interim mixed-kind marker with
  explicit `anyOf` groups (NB-79). Still withhold the entire weapon phrase
  and mark the line `*` ("see description") when any weapon id has no
  catalog name (one-handed axe, NB-81).
- **S3c-10. 3c is split** into 3c-i – 3c-iv, plus the units step 3d (see
  the steps). Each is its own commit with its own confirmation stop.

### Phrase table (English agreed; Russian is `TODO(vocabulary-ru)`)

An action line reads `Name (<phrases joined by "; ">): description`, as D16
draws it (`Feint (free; precise or short weapons): Perform a Feint
attack.`). A special attack (`manual`) carries the SA mark instead of a
trigger phrase.

| Trigger | Phrase | Where it comes from |
| --- | --- | --- |
| `manual` | — (the SA mark) | 50 actions |
| `onAttacked` | when attacked | 14 |
| `onHit` | after your attack hits | 18 |
| `onMiss` | after your attack misses | 4 |
| `onDodged` | after avoiding an attack | 4: an enemy misses you, or your Defense check succeeds |
| `onAllyAttacked` | when an ally is attacked | 6 |
| `onAdvantage` | with advantage | 2 |
| `onContact` | when an enemy closes to melee | 1 |
| `onEnemyMovement` | when an enemy moves | 1 |
| `onDamaged` | after you take damage | 2 |
| `onResisted` | when a mental attack against you fails | 1: a failed mental attack against you |
| `onSpellCast` | when a spell is cast | 5 |
| `onNewDay` | each new day | 1 |
| `onProne` | when knocked prone | 1 |
| `onCheck` | on a check | 2: "reroll any failed check", "force reroll any check" |
| `isFree` | free | 13 |

Predicate wording for `appliesTo` on an action or a line:

| Predicate | Wording |
| --- | --- |
| `any` | no text |
| `type` | standalone type phrases joined by "or" (`heavy weapons or polearms`, `bows or firearms`) |
| `quality` | the quality names joined by "or", then "weapons" (`precise or short weapons`) |
| `id` | the weapon names from the weapon catalog, joined by "or" |
| `anyOf` | alternatives joined by "or" (`short or light weapons` for novice Off-Hand Strike, NB-79) |
| multiple entries | AND across entries. Parenthesize alternatives, including multi-value leaves, e.g. `(short or light weapons) and precise weapons`. |

Weapon-type names are in `reference/vocabulary.en.json`. `light` is
"light weapons" to avoid conflating the type with the `short` quality.

**Step-3c drifts acknowledged and patched:**

| Earlier claim | What is true now | Amendment |
| --- | --- | --- |
| Step 3c outline: `traitCardLines(entry, tier)` → `{ equipment, stats, actions }`, `SA · name · trigger`, `+2 Defense (heavy armor)` | D16, D22, D28 and D29 settled the card after the outline was written: one Body-14 line per rank, two-line clamp, tooltip carries the rest | 3c rewritten as 3c-i – 3c-iv |
| S3-4: the formatter collects every tier up to `tier` and sums | The compact card shows each rank's own effects (S3c-1) | S3-4 amended in place; the merge stays as a helper |
| S3-6: one plan, three sub-steps (3a – 3c) | 3c carries more than one open design question and the units work | S3-6 amended in place: 3c splits and a units step is added |
| ADR-016, `done/phase6-chunkF-prereqs-plan.md`: `deep_wounds` adds `+1` to `baseDamage` | The registry authors it on `bonusDamage`, the right field for a flat amount (`baseDamage` is the die) | ADR-016 amended in place (NB-71); the archived plan stays as history |
| ES "Gameplay loop": damage on a hit is "the weapon's damage plus accumulated bonus damage", one number | Damage and armor are dice with four kinds of change (S3c-8) | Reworded in place; `ES §dice-conventions` added; authoring guide updated in 3d |
| Design plan D15 (referenced by D16): the trigger keys and `appliesTo` need phrases "assigned to parent step 4" | The phrase table is a 3c deliverable (S3c-9) | Pointer added at the original D15 action-line note |

## Open items (settle at the step named)

- **A. Tradition key vocabulary (step 0, user).** ✅ _Resolved 2026-10-23
  — see S0-1._ Spell tags and ability ids
  disagree (`circle` vs `witches-circle`, `runes` vs `rune-magic`,
  `witchcraft` has no ability). Pick one key set, author `tradition` on the
  8 abilities and `traditions: []` on spells / rituals with it, and make
  `docs/reference-authoring.md` name it. Structural keys, not localized
  `tags`, become the matching contract; document the sibling-facing change
  at low coordination priority (review follow-up 3).
- **B. Spell filtering in the picker (step 4).** Proposed: show all spells;
  a "my traditions" chip restricts to spells whose `traditions[]`
  intersects the character's derived `traditions[]`; spells outside it
  carry a small "outside your traditions" badge. Adjust if the user wants
  the default inverted. _Design status 2026-11-15: all spells are shown;
  the badge is settled (design D34: a red mark ending the Traditions
  line, for rituals too, hidden for a character with no tradition); the
  tradition chips are dropped for now (design D31, open item F)._
- **C. `startingEquipment` shape (step 0).** ✅ _Resolved 2026-10-24 — see
  S0-4 (structured weapon / armor references, not prose)._
- **D. Unsubmitted talent choices (step 6).** Decision 9 rules out player
  talent refunds. Define when a creation-draft choice becomes committed
  and how cancellation / revision of an unsubmitted draft works; do not
  silently assume a refund exception for the creation form.
- **E. Remember / recall stub captions (step 2, user).** ✅ _Resolved
  2026-10-24: **Remember** / **Recall** (the Figma wording). "Store" was
  floated and dropped — it collides with the planned gold shop (roadmap
  acquisition items)._

## Goals

1. A player can add, upgrade / downgrade and remove traits (abilities +
  spells), and add / upgrade talents (boons + sins), through a searchable,
  filterable popup with full previews. XP is charged / granted correctly;
  only traits offer player refunds.
2. The same picker works on the creation form against the 50-XP budget,
  adjusted by sins and shared across both pickers, with no master-tier
  traits, producing a valid POST payload.
3. `traditions[]` is trustworthy and engine-owned; the catalogs carry every
   field the cards display; the reference-authoring contract documents them.
4. The engine's `specialAttacks` / `reactions` / effects become
   UI-observable per trait (compact) and per catalog entry (full).

## Non-goals

- Remember / recall (roadmap Phase 8 UX item; only disabled stubs here);
  styling beyond "usable" outside the catalog dialog (Chunk I step 5 owns
  that pass; the dialog itself is styled in step 2c); RU l10n (Phase 8).
- Rituals picker (Chunk I step 4 — but it reuses `catalog-dialog.mjs`).
- Server-side XP bookkeeping / audit, DM XP grants UI (Phase 8; the DM can
  still PATCH `experience.total` directly).
- Player talent downgrade / removal / refunds; a dedicated DM or
  administrator talent-removal API or editor. Exceptional correction is
  maintenance, not a new picker workflow.
- Weapon / armor acquisition from ability grants (roadmap acquisition
  items); `startingEquipment` is data only here (S0-4) — nothing is
  granted to a character yet.
- Corruption computation (sibling apps own it; we only supply keys).
- Traditions **display** surface beyond what the spell cards show
  (roadmap Phase 8 item stays, narrowed to "display").

## Steps

Each step is its own commit and confirmation stop with a verifiable gate.
The policy-only step 2½ may be settled earlier, but must be locked before
step 3 or any spending / refund workflow. The review follow-ups above are
revisited during planning of their owning steps, not deferred to close-out.

- **Step 0 — Authoring sweep (user) + catalog contract (agent).** Agent
  first: extend `docs/reference-authoring.md` with the optional keys
  `tradition` (abilities; one S0-1 key), `traditions` (spells, rituals;
  S0-1 key array), `startingEquipment` (abilities; catalog references —
  S0-4), `availability`
  (abilities; `"creation"` default when absent, `"faction"` hides at
  creation), `check` (on Tier B / C effects in `tiers.<rank>.effects[]`
  on abilities / spells,
  entry-level on boons / sins; an array of primary keys, structural — S0-2) and
  `summary` (`tiers.<rank>.summary` on traits; S0-3). Name the canonical
  tradition keys and the `check` vocabulary there, and make the catalog
  lint reject keys outside them (review follow-up 3). Add
  `summary` to the locale-drift
  allowlist (`test/reference-locale-drift.test.mts`); make any catalog-shape
  lint accept the keys. User then: retire `mystical-powers`, author
  `tradition` × 8, `traditions` on spells + rituals (fix `anathema`'s
  `witchcraft` tag per S0-1), `startingEquipment` where an ability names
  a weapon, `availability: "faction"` where the vault says "not at creation",
  `check` where a vault rank names its roll, and per-rank
  `summary` for prose-only mechanics — in both locales. **Done when:**
  `npm test` green (drift lint proves en/ru
  alignment); a node one-liner lists 8 abilities with `tradition`, 0
  spells without `traditions`, 0 entries named `mystical-powers`.

  > 🔄 **Agent half done 2026-10-23.** Divergences / notes:
  > - Contract lives in `docs/reference-authoring.md` §0.8 (key table,
  >   tradition-key table, per-key rules) plus updated §0.1 / §0.6 /
  >   §1–§5 shapes and the §12 checklist. The §2 "corruption from
  >   `traditions` vs spell tags" sentence is left for step 1, which
  >   changes what the character-side `traditions` holds.
  > - Canonical keys live in `TRADITION_ABILITY_BY_KEY` in
  >   `test/rules/reference-lint.test.mts` (key → owning ability id);
  >   `checkPickerMetadata` rejects unknown keys, a key on the wrong
  >   ability, misplaced keys (entry-level `check` / `summary` on traits,
  >   `summary` on talents / rituals, `check` on rituals, ability-only
  >   keys elsewhere) and non-primary `check` values. Unit tests cover
  >   the failure paths.
  > - The "done when" one-liner is now a test: `picker metadata is fully
  >   authored (en)` runs as `todo` (reports gaps without failing; 126 at
  >   hand-off = 8 abilities + 49 spells + 68 rituals + the placeholder).
  >   **Drop its `todo` option when the user's sweep lands** — that flip
  >   closes step 0.
  > - The vault has no starting-equipment prose and no explicit faction
  >   heading (the faction / profession group is only described as "at
  >   the bottom" of `rpg/ru/03-reference/abilities.md`); both are user
  >   authoring calls. The vault names the tribe tradition "Стихии"
  >   while the RU catalog says "Племя" — flagged to the user, not a
  >   key concern.
  > - **2026-10-24 amendment** (S0-2 / S0-3 / S0-4): `check` became an
  >   array placed on the rolled effect (the user's 25 boon/sin and 45
  >   ability-effect scalars per locale were wrapped in place),
  >   `startingEquipment` became structured catalog references and left
  >   the drift allowlist, and `summary` gained the 140-code-point cap.
  >   `checkPickerMetadata` now walks every entry at any depth against a
  >   per-topic placement table, so a §0.8 key in the wrong object fails
  >   (the previous top-level-only checks missed effect-level keys). The
  >   tradition half of the sweep has landed (the completeness test
  >   reports 0 gaps but stays `todo` until the user finishes `check` /
  >   `summary` / `startingEquipment` / `availability`, which the lint
  >   cannot see as missing).

  > ✅ **Step 0 done 2026-10-24.** The completeness test is a regular
  > gate (0 gaps). Final state, identical in en/ru: 8 `tradition`
  > abilities; `traditions` on all 49 spells and 68 rituals, each
  > matching its tradition tags (`anathema` → `["runes", "theurgy",
  > "circle"]`, stray `witchcraft` / RU `круг` tags fixed); no
  > `mystical-powers`; 6 `faction` abilities; `check` on 45 ability
  > effects, 28 boons, 8 sins. Deferred authoring, outside this gate:
  > - `summary` is `"[placeholder]"` on all 300 ranks per locale that
  >   carry a Tier C effect (154 ability + 146 spell ranks); real text
  >   is authored iteratively against the §0.8 style rules.
  > - `startingEquipment` is on 23 / 75 abilities — weapons / armor
  >   only; abilities naming other items wait for their catalogs.
- **Step 1 — Server groundwork: NB-51 defaults + derived traditions.**
  Applies S1-1 … S1-4.
  - **Defaults (NB-51, S1-1).** `generateDefaultCharacter` seeds `[]` for
    every `type: "array"` field without an explicit default, `""` for the
    optional strings, and the full `portrait` shape. Two traps:
    `portrait.crop` has no `type: "object"`, so the traversal never walks
    into it, and `portrait.path` / `portrait.status` are
    `serverControlled`, which the traversal skips. Their seed has to come
    from somewhere else: the create stamp in `createCharacter`, or a
    targeted seed like the `natural_weapon` one. NB-51 → resolved, moved
    to `resolved.md`.
  - **Derived traditions.** The registry exposes each trait's `tradition`
    (either a field on `TraitLookupResult` or a separate lookup; update the
    test stub `test/helpers/registry.mts`, including `emptyRegistry`).
    `recalculate()` **always** writes `traditions` = sorted unique keys of
    learned abilities carrying one, at any tier (spells do **not**
    contribute — a tradition is granted by its ability). It resets the
    field like `flags`. This reset is what puts `traditions: []` on a fresh
    character: `generateDefaultCharacter` skips server-controlled paths, so
    once `traditions` is server-controlled it is never seeded there.
  - **Schema.** `traditions` → `derived: true, serverControlled: true`,
    stays `ui.hidden`. `checkTraditions` is removed along with its tests
    (`test/reference-validation.test.mts` "traditions" block) and the
    then-unused `abilityIds` in `CatalogIndexes`.
  - **Tests.** New engine tests: learn `mystical-tradition-order` →
    `["order"]`; remove → `[]`; spell alone → `[]`; two traditions →
    sorted. The API gate needs a seeded ability carrying `tradition` in
    `startTestServer` (`test/helpers/http.mts` seeds only `test-ability`
    today).
  - **Docs, same commit.** `docs/rpg-engine-semantics.md` gains an
    `ES §traditions` entry. Its rule comes from the vault:
    `rpg/ru/01-core/abilities.md` "Мистические традиции" (membership is
    a separate ability) and `rpg/ru/01-core/magic.md` (traditions shield
    their own spells' corruption). Also update `ES §phase-order`'s
    sequence and the out-of-engine corruption row.
    `docs/reference-authoring.md` §2: update the "sibling apps compute
    corruption from `traditions` vs spell tags" sentence to "character
    `traditions` (derived keys) vs the spell's `traditions`". Roadmap: the
    "Traditions display surface" item is narrowed (it still says "curated
    ability ids"). Contract docs are skipped per S1-4. ADR-014's
    historical mention stays.
  - **After landing:** wipe the development characters (S1-2).
  **Done when:** `npm test` green; API test: POST fresh character → body
  has `traits: []`, `talents: []`, `rituals: []`, `traditions: []`,
  `effects: []`, `affiliations: []`, `location: ""` and the full
  `portrait` shape (no absent non-required field); PATCH `traits` with a
  tradition ability → `traditions` populated; client PATCH of
  `traditions` → 422 with a `FORBIDDEN` error entry (server-controlled).
  > ✅ **Completed 2026-10-24.** Divergences from the text above:
  > - The portrait `path` / `status` seed is a targeted post-traversal seed
  >   in `generateDefaultCharacter` (not the create stamp), so the
  >   default-shape tests see it without going through `createCharacter`.
  > - `generateDefaultCharacter` now `structuredClone`s authored defaults —
  >   `combat.carried`'s default tuple was previously shared by reference
  >   across every fresh character.
  > - The registry carries `tradition` as an optional field on
  >   `TraitLookupResult` (spread onto every tier), not a separate lookup.
  > - `ES §phase-order`'s sequence was also corrected while there: clamps
  >   come after flags, then per-slot combat fanout → action collection →
  >   tradition derivation.
  > - `docs/reference-authoring.md` gained a Tradition-keys bullet: the
  >   ability's `tradition` is now engine-read (feeds the derived field).
  > - `test/helpers/fixtures.mts` portrait status `"none"` → `"unset"` to
  >   match the new creation seed.
  > - `deferred-tasks.md` orphan note on `traditions` updated (no longer
  >   curated ability ids).
  > - Dev characters wiped (S1-2).
- **Step 2 — Dialog primitive + API plumbing.** Applies S2-1 … S2-11
  and S2b-1 … S2b-5.
  `public/components/catalog-dialog.mjs`: `openCatalogDialog({ title,
  header?, entries, reload?, exclude?: Iterable<id>, search: { fields:
  (key | (entry) → string | string[])[], placeholder?: string }, filters: [{ legend, options:
  [{ label, predicate, checked? }] }], renderCard(entry, select,
  selection) → Node, renderPreview?(selection) → Node, commitLabel,
  canCommit?(selection) → true | string, signal?, returnFocus? }) →
  Promise<Selection[] | null>`, `Selection = { entry, detail }`.
  Split into three sub-steps (user, 2026-10-24), each its own commit and
  confirmation stop; the in-browser checks run per S2-9.
  - **Step 2a — Shell.** Native `<dialog>` appended to `document.body`,
    `showModal()`, with the frame's regions as empty containers: header
    (title, caller `header` node such as the XP balance, ✕); left column
    (scrollable list); vertical divider; right column holding the
    `<input type="search">` (present for focus and the Enter guard, not
    yet filtering — 2b wires it); footer (Cancel + primary commit button,
    disabled until 2b wires selection). Dismissal
    (S2-2), close on `hashchange` / `signal` (S2-3), settle-once +
    removal on close, one instance (S2-7), focus in / out (S2-6), Enter
    handling (S2-10), loader / error + Retry for a promised `entries`
    (S2-4). Only the CSS needed to see the regions. Remove `<dialog
    id="modal">` from `index.html` and delete `modal.mjs`. `api.mjs`:
    pin `getTraits()` to `CATALOG_LOCALE` and make it throw on non-2xx
    like `getWeapons()` (it has no callers), add `getTalents()`;
    consumers wrap them in `createCatalogCache` (steps 4 / 5).
    **Done when:** the dialog opens from the traits catalog with a
    throwaway `renderCard`; Enter in search neither closes nor commits;
    ✕, Cancel, Escape and an outside click each resolve `null`; a
    `hashchange` and an aborted `signal` each close it; a pending
    `entries` promise shows the loader and a rejected one shows Retry,
    which recovers; a second open while one is open resolves `null`;
    focus starts in search and returns to the opener (or `returnFocus`
    when the opener is gone); `document.querySelector("dialog")` is
    `null` after every path; `npm test` green.

    > ✅ **Completed 2026-10-25.** Divergences from the text above:
    >
    > - `returnFocus` accepts an element **or** a function returning one,
    >   so a host that rebuilds its subtree while the dialog is open can
    >   hand back the fresh button at close time.
    > - The 2b-only options (`exclude`, `search`, `filters`,
    >   `renderPreview`, `canCommit`) are accepted but ignored; the commit
    >   button stays disabled and `renderCard` receives a no-op `select`
    >   and a `null` selection. The three sites carry
    >   `TODO(catalog-dialog-selection)`, which 2b removes.
    > - "Only the CSS needed to see the regions" also had to neutralize
    >   global layout-layer rules that leak into the dialog: the fixed
    >   `header` (`position: fixed`, `row-reverse`), the 12rem × 5rem
    >   `button`, the reset's `input { all: unset }` (loses
    >   `box-sizing`), and the `p:first-of-type::first-letter` drop cap.
    >   The rules live in an `@scope (dialog.catalog-dialog)` block at the
    >   end of the `layout` layer in `public/common/styles.css`; 2c may
    >   move them into their own sheet.
    > - With no `closedby` support, a backdrop-click fallback (target is
    >   the dialog itself and the point lies outside its box) provides the
    >   outside-click dismissal.
  - **Step 2b — Contents.** Pure search / filter / exclude logic in
    `public/utils/catalog-filter.mjs`, tested in
    `test/client-catalog-filter.test.mts`. Right column: search
    `<input type="search">`, filter chips (`<fieldset>` of checkboxes),
    preview slot with an empty-state hint, disabled **Remember** /
    **Recall** stubs (S2-8). Selection state, selected-card marking,
    primary button enablement and the `canCommit` reason line (S2-1).
    The search input already exists from 2a; 2b wires it to the filter
    module. CSS stays functional: columns, scroll, divider, a visible
    selected state.
    **Done when:** search narrows the list; a filter chip toggles;
    `exclude` hides entries; clicking a card selects it and updates the
    preview; the selection survives a search that hides its card; the
    primary button is disabled with nothing selected and while
    `canCommit` returns a reason (shown), and commits `[selection]`
    otherwise; the stubs are present and disabled; the 2a paths still
    pass; `npm test` green.

    > ✅ **Completed 2026-10-25.** Divergences from the text above:
    >
    > - `renderCard` receives the selection only when it belongs to that
    >   card's entry (`null` otherwise), so "re-render only the old and
    >   new cards" (S2b-2) stays sound — no other card can depend on it.
    > - Hiding is a `hidden` toggle on the cards' `<li>`, not a
    >   re-render; when nothing is visible a "No matches." status line
    >   appears. The `canCommit` reason shows in the footer `<output>`,
    >   and the filter `<fieldset>`s sit outside the dismiss forms, after
    >   the `<search>` element.
    > - Without `renderPreview` the preview shows the entry's name.
    > - Region rules moved to `:scope > header | section | aside |
    >   footer`, so caller cards may use those elements freely.
    > - More global leaks neutralized inside the `@scope` block: the
    >   reset's `input { all: unset }` erases checkboxes
    >   (`input[type="checkbox"] { all: revert }`), the page's `output`
    >   and `h3` type, and the drop cap's accent colour
    >   (`p::first-letter { color: inherit }`). The search field still
    >   takes the global focus background — left for 2c.
    > - In Chrome, the first Escape in a non-empty search field clears
    >   it (native `type=search`, which fires `input`, so the list
    >   resets); the second Escape cancels the dialog.
  - **Step 2c — Dialog CSS pass.** Brings the dialog chrome and the
    styled card skeleton (all three catalogs) to the approved Figma
    `picker` frames now, instead of waiting for Chunk I step 5. Split
    out on 2026-11-15 into its own plan,
    [`catalog-picker-styling-plan.md`](./done/catalog-picker-styling-plan.md),
    which owns the scope, the behaviour the design adds and the gate.
    Its card skeletons are reusable presentation code exercised with
    fixtures, not throwaway gallery markup. Later integration supplies
    real formatted data, eligibility, prices and saving. Completing 2c
    does not close the live-update / freshness gap in review follow-up 2.
    **Done when:** that plan closes.

    > ✅ **Completed 2026-12-19.** Divergences from the text above:
    > none; the styling plan records its own. For steps 4–6, the dialog
    > API grew beyond the step-2 sketch: `header` may be a function of
    > the selection and commit verdict (counter projection),
    > `renderSelectionStatus` describes the footer status, `previewHint`
    > and `search.placeholder` tune the quiet texts. The reusable
    > presentation lives in `public/components/catalog-entry.mjs`
    > (`renderTraitEntry` / `renderTalentEntry` / `renderRitualEntry`
    > and their `render*Preview` siblings; talents take a caller-owned
    > `ownedLevel`). The JSDoc on `openCatalogDialog` is the current
    > contract. Review follow-up 2 (open-dialog freshness) stays open.
- **Step 2½ — Existing-character XP transition (decision gate).** Lock
  the policy with the user before implementing the XP model or enabling
  spending / refunds. Review current totals against potentially unpaid
  traits and uncredited sins; choose explicitly among normalization,
  grandfathering, an approved reset of disposable data, or another stated
  baseline. Define trait refund eligibility and treatment of legacy,
  free / DM-granted and manually corrected acquisitions without assuming
  that acquisition history exists. Honor decision 9: this is not a route
  to player talent refunds. Record any required migration / maintenance
  work, its owner and its completion gate; data changes need explicit
  approval. **Done when:** a durable XP-policy decision is recorded,
  including worked legacy and new-character cases, and any transition
  work is assigned before dependent implementation starts. Required data
  preparation must finish before spending / refunds are enabled. This is
  a decision gate, not permission to modify existing characters now.

  > ✅ **Completed 2026-12-19.** Divergences from the text above: none in
  > scope. `data/` was already empty (S1-2), so there was nothing to
  > review; the policy is recorded in "Step-2½ decisions" (S2½-1 –
  > S2½-5). Assigned transition work: (1) user — the pre-step-4 data gate
  > (S2½-1); (2) agent — the `unspent ≤ total` ceiling with tests, plus
  > `ES §xp-ledger` and the Experience / Out-of-engine updates in
  > `docs/rpg-engine-semantics.md`, in step 3a, same commit (S2½-2).
- **Step 3 — XP model + compact formatter (pure modules + tests).**
  Requires the step-2½ decision. Draft accounting and the open-dialog
  freshness policy are settled (S3-3, S3-1); use the step-0 formatter
  metadata decisions (follow-up 5) and the S3c decisions (S3-4's stacking
  is amended by S3c-1). Split on
  2026-12-19 into three sub-steps (S3-6), run in this order, each its own
  commit and confirmation stop. 3b cites what 3a records; 3c depends on
  neither. On 2026-12-22 3c split further into 3c-i – 3c-iv, with 3d
  for units (S3c-10) and 3e for weapon predicates before step 4 (NB-79).
  - **Step 3a — Server ceiling + ledger docs.** An `unspent ≤ total`
    validator on the `experience` schema field (S2½-2), fired through the
    cross-field pass at creation and on PATCHes touching `experience.*`
    (the `attributePointsValid` pattern), never in `validateRPGRules`.
    Cases in `test/validation.test.mts`: reject `unspent > total` at
    creation, a PATCH raising `unspent` alone, a PATCH lowering `total`
    below `unspent` and a wholesale `experience` PATCH breaking it;
    accept raising both fields, a refund that lands exactly on the
    ceiling, and a PATCH that does not touch `experience` on a character
    already above it. Same commit, `docs/rpg-engine-semantics.md`: new
    `ES §xp-ledger`, the Experience paragraph and the Out-of-engine XP
    row, and the ES §tier-stacking / `reference-authoring.md` §0.3
    reconciliation (drift table above). **Done when:** `npm run
    typecheck` and `npm test` are green and the digest names the ceiling's
    code location.

    > ✅ **Completed 2026-12-19.** Divergences from the text above:
    > - The validator is `rpgValidators.experienceCeilingValid` on the
    >   `experience` field (`src/models/character.mts`). It passes when a
    >   leaf is missing or non-numeric; the leaf schemas own type / `min` /
    >   `required`. At creation an unspent-only seed never reaches it:
    >   `experience.total` is `required`, so it fails as `REQUIRED` first
    >   (the 50 / 50 default lives in the client, `DEFAULT_CHARACTER`).
    > - Tests: seven update cases and two creation cases in
    >   `test/validation.test.mts` (including `increment` and the
    >   untouched-`experience` PATCH on an already-violating character); the
    >   `getFieldPathsByProperty` inventory in `test/traversal.test.mts` now
    >   counts four `validate` hooks.
    > - Docs: `ES §xp-ledger` lives in a new **Experience** section of
    >   `docs/rpg-engine-semantics.md` (between Talents and Out of engine).
    >   The Gameplay-loop Experience bullet and the Out-of-engine row point
    >   at it. ES §tier-stacking now states the real engine fact (no
    >   cancellation primitive; compensating `addFlat` / `remove`; action
    >   rewrite-by-id) and `reference-authoring.md` §0.3 points back. `ES
    >   §xp-ledger` names no client code yet — 3b adds `xp.mjs` to its
    >   **Where**.
    > - Browser check (Playwright MCP, dev server, a throwaway character removed
    >   afterwards with `scripts/hard-delete.mts`; `data/` is empty again):
    >   the creation form accepts 50 / 50 (201); an `Unspent XP` of 60
    >   returns 400 with the ceiling message; on the sheet, a `60` edit
    >   sends one PATCH, gets 422 with the same error and the field snaps
    >   back to 50. The creation form turned out to expose an **editable**
    >   `Unspent XP` input and to show a server rejection only as a generic
    >   line at the bottom of the form — filed as `NB-68`, folded into
    >   step 6.
  - **Step 3b — `public/utils/xp.mjs`.** `TRAIT_TIER_COST = { novice: 10,
    adept: 20, master: 30 }` (incremental), `traitCumulativeCost(tier)`,
    `traitDelta(fromTier | null, toTier | null)`, `talentDelta(source,
    fromLevel, toLevel)` for additions / increases only → `{ unspent,
    total }` deltas (boon: `−5 × Δlevel` unspent; sin: `+5 × Δlevel` to
    both), `canAfford(unspent, delta)`, `clampRefund(unspent, total,
    refund)` (the S2½-2 ceiling), `CREATION_BUDGET = 50`, and the derived
    draft balance over staged picks (S3-3). Creation tier eligibility is
    checked separately from affordability (decision 15). Cites
    `ES §xp-ledger`. Test `test/client-xp.test.mts` imports the `.mjs`
    directly, like `test/client-armor.test.mts`. **Done when:** tests
    cover trait refund round-trips including the ceiling cap (the S2½
    worked cases), boon charges / sin grants on additions and upgrades,
    forbidden player talent decreases, mixed-picker draft spending from
    one derived balance and the creation tier ceiling.

    > ✅ **Completed 2026-12-19.** Divergences from the text above:
    > - The API grew by the glue step 4 / step 6 need: `applyDelta(experience,
    >   delta)` (a PATCH-ready `{ total, unspent }` with the ceiling applied),
    >   `isCreationTierAllowed(tier)` and `creationTierViolations(traits)`
    >   (decision 15's pick-time and submit-time checks), plus the constants
    >   `TRAIT_TIERS`, `BOON_LEVEL_COST`, `SIN_LEVEL_GRANT` and
    >   `CREATION_TIER_CEILING`.
    > - The derived draft balance is `draftExperience(traits, talents)` →
    >   `{ total, unspent }` (it returns `total` too, because the creation
    >   POST needs it); `unspent` goes negative for an overspent draft and
    >   the caller gates on `unspent >= 0`.
    > - Misuse throws `RangeError` instead of returning a value: a talent
    >   decrease (`talentDelta` is how "talents never refund" is enforced),
    >   an unknown tier or source, a non-integer level, a negative refund
    >   to `clampRefund`. The picker must not offer those moves.
    > - `ES §xp-ledger`'s **Where** now names `public/utils/xp.mjs`, as
    >   promised in 3a. Tests: `test/client-xp.test.mts`, 37 cases, including
    >   every S2½ worked case.
  - **Step 3c — Compact trait formatter, in four sub-steps.** Decisions:
    S3c-1 – S3c-10 above (the pre-design outline of this step is
    superseded; see the drift table there). The formatter stays pure
    (`public/utils/`, no DOM, no fetching): callers pass the entry, the
    tier and a `names` resolver. Do not implement the unsupported
    leading-italic check-attribute parser — the Attributes line derives
    from `check` and `setBase` data (D15). Run in this order, each its own
    commit and confirmation stop, each ending on green `npm run typecheck`
    and `npm test`. Verify the client API and helpers in-browser; visual
    card checks wait until step 4 renders them.
    - **3c-i — Vocabulary and names.** `reference/vocabulary.{en,ru}.json`
      (S3c-5, S3c-6) with its loader, route and `api.getVocabulary()`;
      lint (drift allow-list for `abbr`, a todo listing missing Russian
      abbreviations, every primary / secondary / weapon type / trigger
      covered); the `names` resolver contract (attribute, secondary,
      weapon type, quality, weapon, armor, trigger); the compact-name helper
      (D22 prefix cut, plus the optional `shortName` of S3c-4, which joins
      the catalog contract in `docs/reference-authoring.md` and the locale
      drift allow-list); `docs/reference-authoring.md` names the vocabulary
      catalog. Tests:
      `test/client-trait-format.test.mts` starts here.

      > ✅ **Completed 2026-12-22.** Divergences from the text above:
      > - The English trigger wording landed here rather than in 3c-iii.
      >   `manual` supplies the SA mark's label, not an inline condition.
      >   Weapon types are standalone phrases. Both agreed English
      >   `shortName` overrides landed without waiting for layout.
      > - `createTraitNames({ vocabulary, qualities, weapons, armor })`
      >   returns attribute rows (`attribute`, `secondary`) and strings
      >   (`weaponType`, `quality`, `weapon`, `armor`, `trigger`); unknown
      >   references throw `RangeError`. `compactTraitName(entry)` is
      >   separate. Step 4 supplies the catalogs, including `getQualities()`.
      > - The server fills missing Russian abbreviations by id. Russian
      >   abbreviations and trigger translations remain author-owned
      >   (see the sweep list); mixed predicate alternatives are NB-79.

    - **3c-ii — Effect and rank lines.** `summarizeEffect(effect, names)`
      for the target kinds and modifier types, under S3c-2 (derive only
      what the data determines; otherwise the marker), S3c-3 (fallback
      chain, placeholder skipped) and S3c-7 (flag label from the effect's
      description). The 14 kind / modifier combinations in the catalog each
      yield a line or the marker. Settle here whether the six `secondary`
      effects with real weapon predicates, which the engine skips (NB-34),
      render as marker lines or are omitted. The formatter ignores a
      non-object `appliesTo` entry and treats `{ kind: "any" }` as no
      condition rather than throwing. Damage and armor lines are derived
      with their units (`+dN` / `−dN` for `baseDamage` and `secondary.armor`
      growth, signed numbers for flat `bonusDamage` and `secondary.bonusArmor`).

      > ✅ **Completed 2026-12-22.** Divergences from the text above:
      > - `summarizeEffect(effect, names)` returns `{ text, marker,
      >   descriptions }`; `summarizeRank(rank, names)` returns `{ text,
      >   parts, usedDescription }`. The parts keep tooltip text and marker
      >   names. A shared trailing `*` reads "see description" if anything
      >   was withheld, otherwise "conditional" (S3c-2 / S3c-3).
      > - Same-label quality variants collapse within a rank (Soldier:
      >   `−Hampering *`), retaining each description. Numeric grants stay
      >   separate. No prose parsing or engine changes; NB-80 records the
      >   unresolved play-time condition.
      > - The catalog gate covers both locales. Until 3c-iii adds actions
      >   to rank composition, ranks with prose and actions but no passive
      >   grants follow the prose fallback. Keep action-local effects out
      >   of the passive list.

    - **3c-iii — Action lines.** `summarizeAction(action, names)` as D16
      draws it (`Name (conditions): description`, SA / reaction mark),
      composing the catalog phrases (S3c-9), `isFree`, and weapon-type /
      quality / id predicate wording. Revisit NB-79 before mixed predicates.
      Mighty Blow's `effects[]` are per-use, not rank passives; its
      description already includes the extra growth.

      > ✅ **Completed 2026-12-22.** Divergences from the text above:
      > - `summarizeAction` returns the full line plus `kind`, `markLabel`,
      >   `name`, `conditions`, `description` for the D29 picker (description
      >   in the Term tooltip), and the same marker and tooltip fields as
      >   passive parts. `summarizeRank` adds this rank's attacks then
      >   reactions after passives, before prose. No cumulative rewrites.
      > - S3c-9 records the two marker cases. NB-79 is a separate step 3e,
      >   not a formatter workaround; NB-81 is non-blocking authoring.
      >   Step 4 must carry the marker through to the rendered entry.

    - **3c-iv — Meta lines and assembly.** The Attributes line (`check` ∪
      `setBase` swap targets, abbreviated; implied Resolute on spells), the
      Traditions line, the preview's Equipment line from
      `startingEquipment` through the weapon and armor catalogs (§0.8,
      S0-4), and `traitCardLines(entry, tier)` assembling the compact
      card's pieces.

      > ✅ **Completed 2026-12-22.** Divergences from the text above:
      > - `traitCardLines(entry, tier, names, { preview, traditions })`
      >   defaults to the sheet. `meta` is compact (Equipment only in
      >   previews); `entryMeta` keeps equipment and full attribute names.
      >   Both cover all ranks in first-seen order, implied Resolute first.
      >   Pass the character's tradition keys for the D34 badge.
      > - Give `createTraitNames` the full `traits` catalog before filtering.
      >   Labels use localized granting ability names without prefixes,
      >   not the gallery's “Runes” / “Circle” shorthand or `shortName`.
      > - `kind`, `name`, `meta` and `ranks` feed `renderTraitPreview`
      >   directly. All three rows keep `summary`, `parts` and
      >   `usedDescription`; only `learned` depends on the selected tier.
      >   Step 4 wires the real picker and sheet.

    **Done when** (all four): each sub-step's cases cover mixed prose and
    mechanics, the marker and fallback paths and a same-id action
    re-declared at a higher tier, not one case per kind; and a
    catalog-wide test (3c-ii onward) runs the
    formatter over every real entry and tier, asserting it never throws,
    every mechanized effect and action yields a line or the marker, and no
    rank renders empty — ranks that fall back to the description (S3c-3)
    are counted as a todo, not failed.

    > ✅ **Completed 2026-12-22.** Divergences from the text above:
    > the catalog gate exercises assembled cards at every tier in both
    > locales. Rank summaries remain independent in preview and on the
    > sheet; no cumulative totals helper is needed (S3c-1).

  - **Step 3d — Damage and armor units.** The catalog, test and docs
    change that NB-71 – NB-73 call for, per S3c-8 and
    `ES §dice-conventions`. Little engine work: `baseDamage` and
    `bonusDamage` already take `addFlat` independently. In order:
    1. Settled 2026-12-22: a flat armor amount gets a new secondary field,
       **`bonusArmor`** (mirrors `bonusDamage`; `fortified` moves onto it;
       the `armor` → `baseArmor` rename is a deferred tidy-up, NB-78), and
       the composite adept's die growth goes **prose-only** for now — its
       engine effect is converted to Tier C, and the proper route (quality
       reactions become real reactions that a trait rewrites by id) waits
       under NB-77. `bonusArmor` needs the usual secondary touchpoints
       (type, formula with base 0, `KNOWN_SECONDARY_STATS`, schema, client
       validation and `rpg.mjs`, fixtures, ES §secondaries, authoring and
       contract docs) plus both vocabulary files (`Bonus Armor`, `BAr`).
    2. Retarget the 17 remaining growth effects from `bonusDamage` to
       `baseDamage` in both locales (NB-72); `deep_wounds` and `blunt`
       stay; `fortified` moves to `bonusArmor`.
    3. Fix the tests whose fixtures use `bonusDamage` as growth
       (`test/rules/combat.test.mts`), add `recalculate` cases on the real
       registry (halberd, staff, natural; Beast Sense; Soldier; an armor
       flat case), and a catalog lint that rejects a `bonusDamage` effect
       whose prose carries a `dN`.
    4. Give the fields their units in `ES §dice-conventions`,
       `reference-authoring.md`, the `CombatSlotField` comment and
       `docs/data-contracts.md` (provisional), and check the sheet's
       "Base damage" / "Bonus damage" rows (`weapon-slots.mjs`) still read
       right, and that the armor display shows `bonusArmor` beside
       `armor`. The sheet change is user-visible, so verify it in the
       browser.
    5. Move NB-71 and NB-72 to `resolved.md`; re-triage NB-73 to
       ⏸️ Deferred (its remainder is NB-77).

    > ✅ **Completed 2026-12-22.** Divergences from the text above:
    > - Iron Body master clarified with the user: Mighty Blow grows the
    >   same melee die by another four faces on use (+d8 total). Replaced
    >   its ignored `bonusDamage: 8` with an action-local `baseDamage`
    >   effect in both locales, not a separate `damageBonus` die. The
    >   existing action loader carries it; siblings apply it at play time.
    > - Lint covers action-local and equipment/quality effects too. Fixed
    >   Russian `blunt` prose (`−2`, not `−d2`). Russian `bonusArmor`
    >   uses the English abbreviation fallback per S3c-5.
    > - The schema drives client validation and the secondary outputs;
    >   no dedicated validator or weapon-row change was needed. Scoped
    >   the secondary output layout so labels no longer overlap values.
    > - At launch reconcile the provisional sibling contracts with the
    >   extra derived secondary, die vs flat units and per-use effects.
    >   No migration or schema-version change pre-launch.

    **Run order (decided 2026-12-22):** 3c-i → 3d → 3c-ii → 3c-iii →
    3c-iv → 3e, so 3c-ii derives the damage and armor lines with units instead
    of describing them.
  - **Step 3e — Weapon predicate alternatives (NB-79; required before
    step 4, decided 2026-12-22).** Choose an explicit way to express OR
    across kinds **alongside** AND, including an OR group within an AND
    list. Preserve existing AND across entries, OR within `values[]` and
    `any` semantics. Do not infer OR from mixed kinds, prose or action ids.
    - Update `WeaponPredicate`, parsing, validation / reference lint,
      `matchesPredicates`, affected consumers and the formatter together.
      Keep actions declarative (ES §actions-declarative); update the digest
      (including ES §per-slot-fanout), ADR-015 and reference authoring
      §§10–11. Check sibling contract impact.
    - Author novice Off-Hand Strike in both locales as quality `short` OR
      type `light`. Do not change the separate Defense effect (NB-34).
      Replace the interim mixed-kind marker with faithful, unambiguous
      grouping in the action line. Keep the missing-name path (NB-81).
    - **Done when:** short-only, light-only and both qualify; a weapon
      with neither does not. Test unchanged AND lists, OR combined with AND,
      malformed groups, action pass-through and both locales. Verify the
      browser formatter reads `free; short or light weapons` for novice
      Off-Hand Strike. Run typecheck and the full suite; resolve NB-79.

    > ✅ **Completed 2026-12-22.** Divergences from the text above:
    > - Agreed wire shape: `{ kind: "anyOf", predicates: [...] }`, at least
    >   two `type` / `quality` / `id` leaves, no `any` or nesting. Reject
    >   the whole effect or action on a malformed group, never widen it.
    > - The action no longer needs a marker; the rank still has one for
    >   the skipped Defense grant (NB-34) and prose. Checked with live
    >   catalogs in the browser via the entry and preview renderers.
    > - At launch the addon and bot must evaluate `anyOf` against the
    >   live weapon (ADR-015 §weapon-predicates). Neither provisional
    >   sibling contract defines a predicate evaluator yet.

  > ✅ **Completed 2026-12-22.** Divergences from the text above:
  > the XP and formatter work also settled damage units and weapon
  > alternatives. Step 4 can consume the compact lines directly.

- **Step 4 — Traits picker (view mode).**
  `trait-list.mjs` becomes a real
  editor on `createCatalogCache(api.getTraits)`: vacant card opens
  `openCatalogDialog` with all traits minus learned ids (decision 13),
  filter groups `source` (ability / spell) and tradition (open item B) —
  no `category` group, it duplicates `source` (S2b-4) — search over
  `name` + `tags` + derived summary text; card = name,
  `startingEquipment`, derived enhanced-attribute line, description, three
  rank blocks with check attribute, **full** effect / specialAttack /
  reaction detail per rank, each rank block selecting that rank (S2-1)
  and labelled with its cumulative cost; `canCommit` reports unaffordable
  / ineligible selections (design D16 / D18: such ranks are
  `aria-disabled` and carry the reason in their head, so `canCommit` is
  the backstop; the footer status describes the selection); the preview
  slot shows `traitCardLines` for the selection. Commit → one PATCH
  `[{ field: "traits", value }, { field: "experience.unspent", value }]`;
  422 → inline error, no state change. Sheet card: compact lines from
  `traitCardLines`, the grade discs as the N/A/M control (design D22:
  a later disc raises, a lower learned disc lowers), a remove button with
  an inline confirmation (naming the refund after the S2½-2 cap), each a
  single atomic PATCH with symmetric
  refund; `experience.unspent`
  shown in the panel heading; `deps = ["traits", "experience"]`. Horizontal
  scroll of cards (interim CSS only). **Dialog freshness (S3-1 / S3-2):**
  add the refresh hook to `catalog-dialog.mjs` (rewriting the "frozen at
  open" line of its header comment in the same commit), have the sheet
  subscribe to `experience` / `traits` / `talents` while its dialog is
  open and release on settle, add a gallery scenario that changes the
  balance while open, and verify in-browser with a real state change from a
  second context (counter and projection, Blocked footer for a now
  unaffordable held selection, the live-region announcement, no refresh
  after close / `hashchange` / `signal`). Re-measure the list re-render
  cost with the real catalog (NB-66) and confirm or deny NB-65 before
  sheet spending is enabled. Reassess dialog lifecycle (review follow-up
  6); choose display locations and
  fixtures for resolved outputs under follow-up 7.
  - **Term markers — non-blocking.** A separate authoring task (design
    plan D17); step 4 does not wait for it.
    - Add the `{kind:id}` / `{kind:id|text}` rule to
      `docs/reference-authoring.md`.
    - Mark both locales: qualities first, plus the `check` attribute
      words.
    - Add a lint test: every marker resolves to a known id, and EN and
      RU carry the same marker set.
    - Teach the renderer to turn markers into Term tooltip triggers and
      highlighted attribute words.

    Until the task lands, the text renders plain and the attribute
    word is highlighted by exact match on the localized name. That
    matches all 45 English check effects; inflected Russian forms stay
    unhighlighted.
  - **Spell check attribute — implied Resolute** (decided 2026-10-31).
    Every spell is cast with Resolute, a system rule rather than
    per-spell data, so the spell data carries no `check` for it. The
    entry and card Attributes line for a spell is Resolute plus any
    `check` and `setBase` candidates on its effects, deduplicated. Use
    `traitCardLines` (one place for the entry, preview and sheet card).
    The rule is documented in `docs/reference-authoring.md` §0.8
    (`check`), so the sibling apps derive the same line.
  - The entry density (full / middle / A / B) is chosen in the design
    rounds.

  **Done when:** in-browser: add `polearm` (novice) → unspent −10 and
  +2 bonus damage on a carried long-quality weapon; upgrade to adept →
  −20 more and Reach Strike appears; downgrade → +20; remove → back to
  start for a policy-eligible purchase. Verify qualities / flags with
  separate appropriate fixtures and visible resolved output before closing
  the G.2-deferred verification. Add a tradition
  ability → `traditions` populated in the PATCH response; overspend →
  422 surfaced, nothing changes; one render per host per PATCH, none on
  the SSE echo; public role: zero controls.
- **Step 5 — Talents picker (view mode).** `talent-list.mjs` on
  `createCatalogCache(api.getTalents)`; same dialog with `source` filter
  (boon / sin), simpler card (name, description, effects summary if any,
  level pick `1..levels` with cost / gain), sheet card level-up (no downgrade).
  No player downgrade, remove or refund controls; exceptional correction
  remains DM / administrator maintenance (decision 9). Reassess freshness
  and failure handling under review follow-ups 2 / 6.
  Settle the talent card's summary line here (S0-3): the design
  (design plan D30) reserves one line for it and draws a placeholder.
  Either add an entry-level `summary` to boons / sins (the lint's
  140-code-point cap, both locales), or derive it from `effects`.
  Boon PATCH carries `talents` + `experience.unspent`; sin PATCH carries
  `talents` + `experience.unspent` + `experience.total`.
  **Integration obligation — picker level-up for owned talents** (raised in the
  styling plan's 5b review, 2026-12-12). The user asked that, when the
  character already owns level 1 or 2 of a multi-level talent before the
  picker opens, a card click selects the next unowned level, and the
  card-hover disc preview (DS §controls, Talent entries) shows that
  level. The reusable `TalentEntryView` now accepts `ownedLevel` (default
  0), separately from the pending `selectedLevel`, and uses the first
  unowned level for both whole-card hover and click. The label marked
  `data-card-click` owns that shared target; if no levels remain, neither
  action has a target. Gallery scenarios `owned-one`, `owned-two` and
  `owned-all` exercise this with fixed Cartographer inputs, not character
  state or upgrade pricing.

  Still to implement here: keep partially owned talents listed under the
  decision-13 exception; feed their actual current level into the view;
  render owned levels as learned and prevent choosing them; omit fully
  owned talents. Apply upgrades to the existing learned entry rather than
  appending a duplicate, with the correct XP delta / sin grant and the
  chosen freshness policy. Settle how the incremental price is displayed
  alongside the absolute target level. Preserve sheet-card level-up and
  reconcile the Figma `Organisms/Talent card` "Level up" presentation.
  Browser acceptance includes ownership 0 → level I, 1 → II and 2 → III,
  both for hover and card clicks, with native individual-level controls
  and the no-downgrade guard intact.
  **Done when:**
  in-browser: add a boon level 1 → −5; level up → −5; add a sin level 2 →
  `+10` on both `total` and `unspent`; player downgrade / removal is
  unavailable for both sources; overspend → 422 surfaced.
- **Step 6 — Creation mode (shared staged draft).** In `mode === "create"`
  traits and talents use one creation-owned draft and one experience
  balance starting at `CREATION_BUDGET` (sins raise it), never PATCH.
  Wire the one staged draft here (review follow-up 1; the balance is
  derived from the staged picks, S3-3), not independent experience objects
  merged at submit.
  Draft tradition membership follows staged traits. Hide `availability:
  "faction"` entries; enforce the adept tier ceiling independently of XP
  on selection and submission. Settle unsubmitted talent-choice semantics
  (open item D) without assuming a player refund exception. The creation
  view submits one coherent `traits` / `talents` / `experience` snapshot,
  replacing the hidden `experience.total` input. Fold in NB-68 (the form
  shows a server rejection only as a generic line at the bottom): surface
  `details[].error` beside the field, and decide whether the `Unspent XP`
  input stays editable at creation.
  **Done when:**
  in-browser: create with 2 novice + 1 adept → POST 201, sheet shows
  unspent 0 and the three traits; mixed trait / boon spending uses the same
  pool; sin grants update both pickers' available budget; master remains
  unavailable and cannot be submitted even with 60+ XP. Staged traditions
  update spell filtering; faction-only abilities are absent from the create
  dialog, present on the sheet dialog; draft revision follows the recorded
  item-D ruling.
- **Step 7 — Close-out.** Flip the Chunk I step-3 notch, refresh Chunk I
  decision 5's amendment note and Non-goals, and note in Chunk I step 5
  that the catalog dialog was styled in step 2c here; roadmap: mark the traits /
  talents part of creation parity done (the "remember / recall" and
  "multi-pick" items were added 2026-10-24), narrow the preview-endpoint item's wording; `docs/architecture.md`
  mentions `catalog-dialog.mjs`; reconcile the review follow-ups with their
  step decisions and the XP-transition gate, and each of `NB-60` – `NB-68`
  (fixed, denied, re-deferred in its tracker, or given a roadmap home —
  S3-5); sweep the References list
  below; update repo memory with the picker recipe.
  **Done when:** `npm run typecheck`
  + `npm test` green; grep gate: no `data-action="trait-add"` /
  `talent-add` / `update-talent-level` dead attributes remain; no
  `id="modal"`.

## Verification

- These are **future implementation gates**; no tests or runtime checks
  are part of this planning-only revision.
- `npm run typecheck` clean; `npm test` green at every implementation step.
  Step 2½ closes by an explicit policy decision and assigned transition
  work, not a test run.
- Per-step in-browser gates above (Playwright MCP per the
  **ui-browser-verify** rule); prepend the UTF-8 console line before node
  commands in PowerShell.
- Server behaviour changes in step 1 (defaults, derived traditions,
  validator removal), step 3a (the `unspent ≤ total` ceiling, S2½-2),
  3c-i (vocabulary endpoint), 3d (damage and armor units) and 3e (weapon
  predicate alternatives).
  Reassess that boundary if
  the concurrency or creation-guard decisions need more;
  data-contracts / schema-serializer tests confirm the learned-entry wire
  shapes remain unchanged.
- Contract bookkeeping for the changed `traditions` values and write
  ownership is deferred to launch (S1-4); no coordinated sibling release
  is required for these provisional contracts.
- Step gates must include the agreed shared-budget, stale-state, teardown,
  mixed-summary and resolved-output cases from the review follow-ups, plus
  the master-tier creation guard and absence of player talent refunds.

## References to sweep on completion

Every code-side `TODO(<scope>)` that cites this plan is listed here, so the
cleanup obligation is "follow this checklist", not "remember to grep". An
empty list is fine — state it explicitly.

- ~~`TODO(picker-metadata)` in `test/rules/reference-lint.test.mts`~~ —
  swept with step 0 (the completeness test is now a regular gate).
- ~~`TODO(catalog-dialog-selection)` × 3 in
  `public/components/catalog-dialog.mjs`~~ — swept with step 2b.
- `TODO(vocabulary-ru)` in `test/rules/reference-lint.test.mts` reports
  missing Russian abbreviations and untranslated trigger names (S3c-5);
  sweep when the user authors them in `reference/vocabulary.ru.json`.
- Expected candidates that will **not** belong here: `TODO(trait-recall)`
  at the dialog's spare column (cites the roadmap item, not this plan);
  `TODO(starting-equipment)` at the card line if it cites the acquisition
  roadmap item.

## Progress

- [x] Step 0 — Authoring sweep (user) + catalog contract (agent)
  _(2026-10-24; summaries are placeholders, authored iteratively)_
- [x] Step 1 — Server groundwork: NB-51 defaults + derived traditions
  _(2026-10-24)_
- [x] Step 2 — Dialog primitive + API plumbing _(2026-12-19)_
  - [x] Step 2a — Shell _(2026-10-25)_
  - [x] Step 2b — Contents _(2026-10-25)_
  - [x] Step 2c — Dialog CSS pass _(2026-12-19; ran in
    `done/catalog-picker-styling-plan.md`)_
- [x] Step 2½ — Existing-character XP transition (decision gate)
  _(2026-12-19)_
- [x] Step 3 — XP model + compact formatter _(2026-12-22)_
  - [x] Step 3a — Server ceiling + ledger docs _(2026-12-19)_
  - [x] Step 3b — `xp.mjs` _(2026-12-19)_
  - [x] Step 3c — Compact trait formatter _(2026-12-22)_
    - [x] Step 3c-i — Vocabulary and names _(2026-12-22)_
    - [x] Step 3c-ii — Effect and rank lines _(2026-12-22)_
    - [x] Step 3c-iii — Action lines _(2026-12-22)_
    - [x] Step 3c-iv — Meta lines and assembly _(2026-12-22)_
  - [x] Step 3d — Damage and armor units _(2026-12-22; after 3c-i, before 3c-ii)_
  - [x] Step 3e — Weapon predicate alternatives (NB-79) _(2026-12-22)_
- [ ] Step 4 — Traits picker (view mode)
- [ ] Step 5 — Talents picker (view mode)
- [ ] Step 6 — Creation mode (shared staged draft)
- [ ] Step 7 — Close-out
