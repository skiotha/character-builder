# Plan — Catalog picker: traits picker and sheet cards (parent step 4)

**Status:** active (2026-12-22). Split out of step 4 of
[`catalog-picker-dialog-plan.md`](./catalog-picker-dialog-plan.md) at the
step-4 readiness review; decisions S4-1 – S4-21 below, amended again
2026-12-27 after checking the write path and 2026-12-28 at the bug
triage. Sub-steps 4a-i-a – 4a-ii-b
are done; 4b-i is next.
**Owner:** user (design authority, reviews every sub-step in the browser,
commits) + agent (implementation, browser checks)
**Session note:** sessions start cold. This file is the hand-off for
step 4: it restates what the work inherits from the parent plan, so a
sub-step can start here without reading the parent end to end. The
parent stays the record of the decisions cited by id (decision 13,
S2-5, S3c-2, …); open it only to read a cited decision in full. Keep this
file current as sub-steps land (✅ divergence blockquotes under each
sub-step, no test counts).
**Trigger:** The step-4 readiness review (2026-12-22) found nothing
blocking: the S2½-1 data gate holds (`data/` is empty), the step-3
modules exist and the suite is green. But step 4 carries four separable
pieces of work (a write-path gate, the picker caller, the sheet card,
live freshness), and the parent plan is long. The user asked for the
sub-steps to live in their own plan so that each sub-task starts from
one short file. The parent's step 4 is now a pointer here.

## Where things live

- **Dialog:** `public/components/catalog-dialog.mjs` —
  `openCatalogDialog(options) → Promise<Selection[] | null>`; the JSDoc on
  it is the contract. Options: `title`, `header` (node or
  `(selection, verdict) => Element`), `entries` (array or promise),
  `reload`, `exclude`, `search: { fields, placeholder }`, `filters`,
  `renderCard(entry, select, selection)`, `renderPreview(selection)`,
  `previewHint`, `commitLabel`, `canCommit(selection) → true | string`,
  `renderSelectionStatus(selection, verdict)`, `signal`, `returnFocus`
  (element or function). Internally `updateCommit()` re-runs the header,
  the verdict and the status from the caller's functions — the 4d-ii hook
  exposes it.
- **Entry renderers:** `public/components/catalog-entry.mjs` —
  `renderTraitEntry(view, { selectedTier, onSelect })` (`TraitEntryView`:
  `id`, `kind`, `name`, `description`, `meta`, `ranks[]` of `{ tier,
  label, cost, unavailable?, effects, actions }`) and
  `renderTraitPreview(view, selectedTier)` (the inert compact card,
  `article.compact-card`).
- **Formatter:** `public/utils/trait-format.mjs` —
  `createTraitNames({ vocabulary, qualities, weapons, armor, traits })`
  (give it the **full** traits catalog, before exclusion: spells need
  their tradition abilities' names), `compactTraitName`,
  `summarizeAction`, `traitCardLines(entry, tier, names, { preview,
  traditions })` → `{ kind, name, meta, entryMeta, ranks[] }`, each rank
  `{ tier, label, learned, summary, parts, usedDescription }`.
- **XP:** `public/utils/xp.mjs` — `TRAIT_TIERS`, `traitCumulativeCost`,
  `traitDelta(fromTier | null, toTier | null)`, `canAfford(unspent,
  delta)`, `clampRefund`, `applyDelta(experience, delta)` (PATCH-ready,
  ceiling applied). `ES §xp-ledger` is the rule.
- **Catalog loading:** `public/utils/catalog-cache.mjs`
  `createCatalogCache(fetcher, label)`; `public/api.mjs` `getTraits`,
  `getVocabulary`, `getWeapons`, `getArmor`, `getQualities`, all pinned
  to `CATALOG_LOCALE`. Existing
  caches: weapons in `components/equipment-list.mjs`, armor in
  `components/armor-slot.mjs`.
- **Sheet host:** `public/components/trait-list.mjs`
  (`<nagara-trait-list>`, an ADR-017 element; rewritten here), registered
  in `renderers/component-registry.mjs`; schema field `traits`
  (`ui.component: "trait-list"`, `ui.section: "traits"`) in
  `src/models/character.mts`. Legacy sheet rules: `section#traits` in
  `public/common/styles.css`.
- **Writes and state:** `api.writeQueues` is the app instance of
  `createWriteQueues` (`public/utils/write-queue.mjs`; its JSDoc is the
  contract). `views/character-view.mjs` retains the id across the GET and
  the sheet's lifetime. GET, PATCH and `sse/characterStream.mjs` feed
  revisions to the queue; only the open id updates `public/state.mjs`.
  Both use `utils/revision.mjs` (ADR-017 §revision-order) before the
  state's structural diff (ADR-017 §structural-diff). It is the only
  PATCH path (ADR-017 §patch-helper): `behaviors/editable.mjs` and
  `components/{equipment-list, weapon-slots, armor-slot, portrait}.mjs`
  enqueue send-time builders (`planFieldSet`, `planAddWeapon`,
  `planRemoveWeapon`, `planCarrySlot`, `planArmorSlot`, `planPortraitCrop`)
  and pass the outcome to `reportWriteOutcome` in `utils/sheet-writes.mjs`, which
  fills the sheet's interim `p.write-notice` line.
- **Styles:** `public/common/picker.css` — `@layer picker`, every rule
  under `@scope (dialog.catalog-dialog)`, tokens on `:root`.
- **Gallery:** `/__dev/catalog-picker/` under `npm run start:dev`
  (`dev/catalog-picker/`; fixture-driven; one frame directly at
  `frame.html?catalog=traits&scenario=<name>`). The counter and footer
  status renderers live only there today (`frame.mjs`).
  `test/dev-catalog-picker-fixtures.test.mts` checks the fixture text
  against the catalogs.
- **Design:** Figma `Nagara` (**ui-figma-source** rule): the `picker`
  frame `1389:14`; `Organisms/Compact card` `1579:1762` (Kind × Context
  = Sheet / Preview × State = Default / Confirm remove),
  `Organisms/Compact rank` `1578:1559`, `Organisms/Vacant card`
  `1579:1978`, examples `1581:1750`. Reasoning: design D16 (rank block),
  D17 (tooltip), D18 (footer), D22 (compact card, two contexts), D24
  (counter), D28 (fixed head), D34 (outside-traditions badge) in
  [`done/catalog-picker-design-plan.md`](./done/catalog-picker-design-plan.md).
  Rules: DS §focus, §controls, §motion, §responsive, §assets.
- **Scoped rules for `public/` work:** **javascript**, **hypertext**,
  **styling**, **ui-browser-verify**, **ui-navigation-playbook**,
  **ui-figma-source**.

## Inherited (fixed here; changing one is a parent-plan decision)

- **Stored shape** `{ id, tier, source }` only; display strings come from
  the catalog; catalog fetches pin `CATALOG_LOCALE` (decision 14).
- **No duplicates:** learned ids go into `exclude` (decision 13).
- **XP** (decision 2, S2½-2, S2½-3, `ES §xp-ledger`): the client prices;
  one PATCH carries `traits` and `experience.unspent`. The server rejects
  `unspent < 0` and `unspent > total` with 422. A refund is the dropped
  tiers' cost (adept → novice 20, master → adept 30, master → novice 50;
  removal 10 / 30 / 60), capped at `total − unspent` — `applyDelta`
  applies the cap. View mode allows every tier, master included (the
  adept ceiling, decision 15, is creation-only).
- **Dialog behaviour:** cards select, the primary button commits, the
  dialog never PATCHes and closes before the caller saves (S2-1, S3-1).
  At save the caller re-checks against current state and reports
  instead of saving when the pick went stale (S2-5). Every dismissal
  resolves `null`; `hashchange` and `signal` close it; one dialog at a
  time; focus returns to the opener or `returnFocus` (S2-2, S2-3, S2-6,
  S2-7).
- **Freshness** (S3-1, S3-2): while the dialog is open, the counter and
  projection, the footer status and the commit verdict follow current
  state. A selection learned elsewhere is blocked with a reason, not
  cleared. The subscription is the caller's and ends when the dialog
  settles. Reuse D24's cross-fade, D18's Blocked footer and a live-region
  "XP balance changed to N"; no new visual component. S3-1 also kept the
  card list, `exclude` and each rank's availability mark frozen (option
  B); S4-12 replaces that part with a live refresh if 4b-ii's measurement
  allows it.
- **Compact lines** (S3c-1 – S3c-3): a rank row shows that rank's own
  grants; a line is derived only when the data determines it, otherwise
  the `*` marker ("conditional" / "see description") with the effect's
  own description in the tooltip; prose falls back to the authored
  `summary`, then the rank `description`; `[placeholder]` counts as
  absent. Implied Resolute and the D34 badge are already inside
  `traitCardLines`.
- **Full entry rank text:** every catalog effect's `description` in
  catalog order, the `check` attribute word marked (exact match on the
  localized attribute name until Term markers land), then special attacks,
  then reactions (`name`, `conditions` from `summarizeAction`,
  `description`). This is the rule the gallery fixture test enforces.
- **Filters:** Source chips only, Ability / Spell, unchecked at open
  (S2b-4, DS §controls). No tradition chips (design D31; tradition tags
  are searched).

## Step-4 decisions (2026-12-22, with the user)

- **S4-1. Own plan, eleven sub-steps:** 4a-i-a → 4a-i-b → 4a-i-c →
  4a-ii-a → 4a-ii-b → 4b-i → 4b-ii → 4c-i → 4c-ii → 4d-i → 4d-ii, in
  that order, each its own commit and confirmation stop, each ending on
  green `npm run typecheck` and `npm test` and, except the server-only
  4a-i-a – 4a-i-c, a browser check. 4a was split at the second review
  (2026-12-22); the pre-implementation review (2026-12-27) split the
  grown steps again. The parent's step 4 closes when this plan does.
- **S4-2. Resolved output (review follow-up 7): use what the sheet shows
  today.** In the browser: slot damage, attack attribute and qualities
  on the weapon slots, armor qualities, primary and secondary values, and
  the outside-traditions badge. Through the PATCH response and current
  state: `flags`, `specialAttacks`, `reactions` and `traditions`. No new
  display surface; the sheet redesign is a future task. The G.2-deferred
  verification closes ⏳ Partial, and 4d-ii widens the roadmap item
  "Traditions display surface" to the other derived collections (flags,
  special attacks, reactions) as the home of the remainder. Fixtures:
  see "Fixtures" below.
- **S4-3. The compact card is a stand-alone component.** It sat inside
  the dialog scope only because it was born in the design explorations.
  Its rules move out of `@scope (dialog.catalog-dialog)` into the card's
  own scope, shared by the dialog preview and the sheet. On the sheet it
  meets the old global rules that the dialog's `reset` sublayer shields
  the dialog from (step 2a's list: the fixed `header`, the 12rem × 5rem
  `button`, `input { all: unset }`, the `p:first-of-type::first-letter`
  drop cap), so the card shields itself. The sheet context is built to
  design D22 in full; the Traits panel around it stays interim
  (horizontal scroll, unspent XP in the heading) until the sheet
  redesign.
- **S4-4. Confirmations.** Raising: none with a mouse or keyboard (the
  disc tooltip names action and cost); on touch, the inline confirmation
  (S4-11). A raise can always be undone at full price, because it widens
  `total − unspent` by exactly what it cost. Lowering: instant when the
  refund is full; the inline confirmation (D22's pattern) when the refund
  is capped, naming the capped amount, because raising back would then
  cost more than it returned. Removing: always the inline confirmation, naming the refund
  ("Remove Acrobatics? You get 30 XP back."; the capped amount when
  capped).
- **S4-5. Write path; both halves come before any picker write.**
  - **Server (4a-i-a – 4a-i-c).** NB-61 is confirmed: 100 of 100 overlapping PATCH
    pairs on different fields lost one of the two, with no artificial
    delay, and a trait bought during a portrait upload was rolled back
    when the upload finished. The read, the validation and the apply
    move inside the per-character lock. Replaying already-validated
    updates on a fresh copy is not enough: two changes that are each
    valid alone can combine into a state that breaks a merged rule (a
    DM's lower `total` with an owner's refund; two attribute edits
    against the exact-80 budget).
  - **Client (4a-ii-a – 4a-ii-b).** NB-65 is confirmed or denied in the browser
    first. If confirmed, every sheet writer uses one per-character write
    queue with these rules:
    - A write is a function of the newest adopted character, run when the
      write is sent, not when the user clicked. It returns the updates,
      "nothing to do" (nothing is sent; the server rejects an empty
      batch) or "stale" with a reason. The S2-5 re-check lives there.
    - It names its target by id, never by array index: an earlier queued
      write can shift the indices.
    - The queue keeps the last adopted character per id itself, because
      leaving the sheet clears `currentCharacter`. A write whose host is
      gone is still sent; only its rendering is skipped, so an edit
      followed by a quick exit is not lost.
    - Reconcile the response with any newer snapshot before the next
      write builds (S4-16). A failed write does not stall the queue.
    - A write in flight is never aborted. A newer write may replace one
      that is still waiting (portrait crop, a field edited again).
    - No answer (a network error or a timeout) means the outcome is
      unknown: refetch the character before the next write builds. If
      the refetch fails too, the waiting writes fail visibly instead of
      building from a stale copy.
- **S4-6. Refresh-hook shape** (S3-1 left it to the first caller): an
  `openCatalogDialog` option along the lines of `live: (refresh) =>
  unsubscribe`. The dialog calls it at open with a function that
  re-evaluates the header, status, verdict and commit button and
  announces a caller-supplied message, and calls the returned
  unsubscribe when it settles. The promise return is unchanged and the
  subscription stays the caller's. The name and the announcement argument
  are settled in 4d-ii.
- **S4-7. A failed save** shows as an interim `role="alert"` line in the
  Traits panel. A stale pick sends nothing; show the builder's reason.
  For a rejection show the 422 body's `errors[].error` (its top-level
  `error` only says "Some updates failed"), or `error` on other statuses.
  A lost response is **not** a rejection: say the save is unconfirmed,
  reconcile via S4-5 and never promise nothing changed or retry the
  purchase blindly. The line clears on the panel's next successful write. No
  design round: the dialog has already closed, and the
  app-wide pattern is the roadmap's "Client error handling" item.
- **S4-8. Search** covers `name`, `description`, `tags` and each rank's
  derived line (the `traitCardLines` summaries, via an S2b-3 accessor),
  so a query such as "Defense" finds the grants. Source chips only.
- **S4-9. Folded in:** NB-85 (4a-i-a), NB-61 and NB-84 (4a-i-b),
  NB-86 (4a-i-c), NB-65 (the client gate, 4a-ii-a – 4a-ii-b), NB-66
  (re-measure with the real list, 4b-ii), NB-64 (confirm / deny and
  fix, 4d-i), NB-83 before NB-82 (S4-13, S4-18, 4d-i), and NB-67 if
  4b-ii's numbers allow it (S4-12, 4d-ii). _Added 2026-12-28:_ NB-52
  and NB-55 (router, 4a-ii-b, S4-21) and NB-89 (4d-i, S4-20). **Not
  folded:** NB-60 / NB-62 / NB-63 (the lost-update policy stays accepted
  risk under ADR-003), NB-56, NB-57 and NB-68 (creation; the parent's
  step 6). Every other open bug has its home in the
  [Chunk I plan](./phase6-chunkI-plan.md) (steps 3½ and 5) or in
  [`phase6-plan.md`](./phase6-plan.md) Chunk J.0.
- **S4-10. Opportunistic improvements are welcome** (the user,
  2026-12-22): when a sub-step touches code that can be improved cheaply,
  improve it even if that widens the sub-step a little, and record each
  in the sub-step's ✅ blockquote. Anything bigger than the sub-step it
  rides on is filed as an NB entry or raised with the user first.
  Candidates seen at readiness:
  - one shared module for the catalog caches (weapons and armor are
    cached inside their components today; traits, vocabulary and
    qualities join them);
  - the legacy `section#traits` / `li.trait` rules in
    `public/common/styles.css`;
  - the commented-out heartbeat in `characterStream.mjs` (with NB-64);
  - the commented-out XP and prerequisite validators in
    `public/validation/engine.mjs`, which `ES §xp-ledger` supersedes.

Added at the second review (2026-12-22, with the user), which checked the
plan against the code, the engine and a throwaway server:

- **S4-11. Touch on the sheet card.** The approved touch rule says a tap
  on a hint trigger only opens the hint (design step 3, "Touch hints"),
  while design D22 makes the discs controls whose price is in their
  tooltip. A phone player would spend XP without ever seeing the price.
  So the disc is an action, not a tap-to-open hint:
  - **Raising by touch** asks first, in D22's inline-confirmation layout:
    "Raise to Master? 30 XP." · Raise / Keep. Mouse and keyboard raise
    at once, since hover and focus already showed the price.
  - **The rank text opens the full line** (it is clamped to two lines)
    on tap. This also gives read-only sheets, whose discs are inert, a
    way to read it.
  - This amends D22 for touch only. No design round: it reuses the
    Confirm-remove state.
- **S4-12. Live cards if they are cheap.** When the DM grants XP while the
  picker is open, option B raises the counter but leaves the "N short"
  ranks locked until the picker is reopened, and that is probably the
  most common live case. NB-66's synthetic numbers suggest a full
  re-render costs 40–65 ms with containment. So 4b-ii also measures a full
  re-render of the real list; at about 100 ms or less, 4d-ii's refresh covers
  the cards too (NB-67, option C). Otherwise 4d-ii stops at option B and
  NB-67 stays deferred.
- **S4-13. Everyone who may read a sheet gets its live stream.** A player
  with a token gets a 403 on someone else's stream, though a visitor with
  no token gets 200 and `GET` serves both the public data (NB-82). The
  403 dates from NB-26, but that fix's protection is the per-subscriber
  sanitization, which stays; the 403 is bypassed by leaving out the
  parameter. A `playerId` that isn't the owner's subscribes as public
  once S4-18 holds.
- **S4-14. One pure module builds the learned-entry updates.** Learn,
  raise, lower and remove for traits live in one DOM-free module over
  `xp.mjs`, tested directly. It holds the pricing, the refund cap and the
  stale checks, returns what S4-5's queue expects, and is used by 4b-ii's
  save, 4c-ii's card and later the talents picker (parent step 5).

Added at the pre-implementation review (2026-12-27, with the user):

- **S4-15. Validate what will be saved; publish complete files.** The
  locked mutation validates the same merged input it hands to recalc
  (NB-84, ES §xp-ledger). Readers must see the old or new complete
  character, never a false deletion (NB-85). A catalog id identifies one
  entry within each of `traits`, `talents` and `equipment.weapons`
  (NB-86). This amends the equipment picker's client-only uniqueness
  decision, not the rules for carrying a weapon or future inventory.
- **S4-16. One freshness rule for queue and sheet.** Compare character
  `lastModified`, not arrival time or the SSE envelope timestamp, across
  GET, PATCH and SSE for the same id. A late response for A may finish
  A's queue but never replace B on screen. Reconcile a returning sheet
  with pending work before rendering; release idle queues and snapshots.
- **S4-17. Confirm the transaction shown.** Recompute the affected ids,
  held and target tiers, and actual cost or capped refund at send time.
  If any changed, send nothing and show the revised terms for fresh
  confirmation (or report stale if no longer possible). This includes
  touch raises, a previously instant downgrade now capped, and removing
  all unknown entries. Unrelated changes preserve the confirmation.
- **S4-18. Public payloads before wider stream access.** Fix NB-83 before
  NB-82. GET and each SSE subscriber must receive only data readable by
  that role, including nested fields. Use schema permissions, not a
  second list of private paths. Keep transport-only exclusions and
  preserve the full character for authorized readers.

Added at the bug triage (2026-12-28, with the user):

- **S4-19. Public viewers keep `id` and `lastModified`.** The schema marks
  both `public: NO`, so stripping by schema (S4-18) would remove them. The
  client matches characters by id, and S4-16 does not adopt a snapshot
  without a stamp: public sheets would stop updating. Make both
  public-readable before anything is stripped. `created` and
  `schemaVersion` stay private; no client code reads them. `flags`,
  `specialAttacks` and `reactions` have no schema entry at all. Declare
  them like `traditions` (derived, server-controlled, hidden, readable by
  everyone), so the public payload can drop undeclared fields instead of
  letting them through.
- **S4-20. A soft-deleted character is gone for everyone but the DM**
  (NB-89, reopened). GET already answers 404; PATCH, checked on the locked
  read, and the stream do the same. One shared function decides the
  caller's access from the character, the player id and the DM token, and
  GET, PATCH and the stream all use it. Whether recovery by backup code
  may still return such a character is settled with the user when 4d-i
  starts.
- **S4-21. The router bugs belong to 4a-ii-b** (NB-52, NB-55). Its checks
  leave and reopen sheets while requests are pending, and NB-52 drops
  exactly such a navigation. NB-55 sits in the same function family and
  costs one more check.

## Drifts acknowledged (the parent's step-4 text vs. now)

| Parent step 4 said | What is true now | Where it lands |
| --- | --- | --- |
| `polearm` novice: "+2 bonus damage on a carried long-quality weapon" | Step 3d made it die growth: `combat.baseDamage` `addFlat 2` on `long` weapons (+d2) | Fixture F1 |
| "Reach Strike appears" at adept | It is a reaction (`polearm-reach-strike`, `onContact`); nothing on the sheet shows resolved reactions | S4-2, F2 |
| Filter groups `source` and tradition (open item B) | Tradition chips dropped (design D31; DS §controls) | S4-8 |
| Card = … "derived enhanced-attribute line", rank blocks "with check attribute" | The entry carries `entryMeta` (Equipment, Attributes, Traditions); +N attribute grants are rank lines | 4b-i adapter |
| "Search over name + tags + derived summary text" | The gallery searches name, description and tags | S4-8 |
| "Spell check attribute — implied Resolute" (to do) | Done inside `traitCardLines` (step 3c-iv) | — |
| "The entry density … is chosen in the design rounds" | Chosen (design D29) | — |
| Sheet host `deps = ["traits", "experience"]` | The card's badge also reads `traditions` | 4c-i |
| Primary button caption (unstated) | Design D18 says **Learn**; the gallery uses "Choose" for traits | 4b-ii: check the approved `picker` frame, align the gallery |
| Talent and ritual callers reuse the counter (implied) | The counter and status renderers are gallery code | 4b-i moves them into `public/` |

## Fixtures (resolved-output checks)

Engine output checked 2026-12-22 against the real English catalog: all
nine match (the badge half of F8 is still a browser check). Learn each
from the picker on a disposable development character; equip first where
a column names an item.

| # | Learn | With | Expect | Visible in |
| --- | --- | --- | --- | --- |
| F1 | `polearm` novice (10 XP) | `staff` or `halberd` carried (long, d8) | slot `baseDamage` +2 | weapon slot, Base damage |
| F2 | `polearm` adept (+20) | same | `reactions` gains `polearm-reach-strike` | PATCH response |
| F3 | `knife-mastery` novice | `stiletto` carried (short), and Quick **above** Accurate: a tie keeps `accurate` (ES §setbase) | slot `attackAttribute` → `quick` | weapon slot |
| F4 | `composite-weapon-mastery` novice | `composite_staff` carried | slot qualities gain `entangling` | weapon slot, qualities |
| F5 | `exceptional-attribute-quick` novice | — | effective Quick +1; Defense follows | attributes |
| F6 | `acrobatics` novice | — | `flags` gains `evasion` | PATCH response |
| F7 | `street-fighting` novice | — | `specialAttacks` gains Cheap Shot | PATCH response |
| F8 | `mystical-tradition-order` | then open the picker | `traditions` = `["order"]`; spells outside the Order show the D34 badge | PATCH response; picker and sheet cards |
| F9 | `demiurge-hands` novice | `plug_test_fortified` in the plug slot | `qualitiesEffective` gains `flexible` | armor slot, Qualities |

## Sub-steps

- **4a-i-a — Character files and stamps.** Decisions S4-5, S4-9,
  S4-15, S4-16. Tests only; no browser check.
  1. **NB-85, publication:** route creation and update writes through one
     writer that stages a unique sibling file, then renames it over the
     destination. Clean up on failure. This is not a transaction across
     the character file and index.
  2. **Read failures:** `getCharacter` returns `null` only on `ENOENT`.
     Other I/O and parse errors reach callers as server failures, not
     missing characters or invalid client requests.
  3. **`lastModified` always increases:** `updateCharacter` in
     `src/models/storage.mts` stamps the later of "now" and "the stored
     stamp + 1 ms". The client orders characters by it (4a-ii-a), so a
     server clock that steps back would otherwise freeze every open sheet
     until it caught up.
  4. **Docs, same commit:** ADR-013 and `docs/architecture.md` describe
     how storage publishes character files and reports read failures.

  **Done when:**
  - Pause publication before rename: GET sees the entire old character,
    then the entire new one. A failed replacement leaves the original
    readable and no temp file.
  - Missing file → 404; malformed JSON or another read failure → 5xx on
    the character GET and PATCH paths.
  - With a mocked clock that steps back, `lastModified` still increases.
  - Repeated concurrent reads stay 200 as a smoke check.
  - NB-85 moves to `resolved.md`. Typecheck and tests green.

  > ✅ **Completed 2026-12-27.** Divergences from the text above:
  > - **`index.json` uses the same writer.** One publisher serves both
  >   file kinds, and creation now publishes the character before
  >   touching the index, so a failed creation leaves no index entry.
  > - **Windows rename retry.** The read smoke test exposed `EPERM`:
  >   Windows refuses to replace a file a reader holds open. The rename
  >   retries briefly on `EPERM` / `EACCES` / `EBUSY` on Windows only.
  >   Linux (production) renames once.
  > - **One error type for read and write failures.** `StorageError`
  >   is exported through `#models`. Besides GET and PATCH, creation
  >   and recover also answer it with 500 and a generic body. The
  >   stream route in `app.mts` is now awaited: before, a read failure
  >   there escaped the API catch and left the request unanswered.
  > - **Backup restore is not covered.** It still copies snapshots
  >   over live files, unlocked and with the old stamp; recorded as
  >   NB-87 (deferred) at the user's choice, not fixed here.
  > - **Only `ENOENT` reads as missing.** On Linux an id too long to be
  >   a file name (`ENAMETOOLONG`) therefore answers 500, not 404.
  >   Real ids are UUIDs; Windows reports such ids as `ENOENT`.

- **4a-i-b — Locked character mutations.** Decisions S4-5, S4-9,
  S4-15. Tests only; no browser check.
  1. **NB-61 and NB-84, the PATCH handler:** read, validate and apply
     inside the per-character lock, on the fresh character. The lock
     stays in storage (ADR-013); the domain layer gains a mutation that
     runs a callback on the locked, freshly read character and writes
     nothing when the callback reports errors. Build the candidate once:
     a partial object retains stored siblings **before** merged
     validation, arrays replace, and no second merge or replay follows
     validation. Keep touched-root checks and compare index metadata
     against the untouched original. Parse the request outside the lock;
     derive the role from the locked read. Keep 403, 404 and the 422
     `validUpdates` / `errors` contract.
  2. **NB-61, the portrait upload:** `handleUploadPortrait` passes the
     character its middleware read before the upload started, so the
     window is the whole upload. Write only `{ portrait: { path, status }
     }`.
  3. **Docs, same commit:** the "Domain Layer" bullet in `AGENTS.md`,
     `docs/architecture.md` §3.6 – §3.7 and ADR-013 (layer table, change
     3, non-goals) describe the old lock scope. Update ES §xp-ledger if
     its "Where" changes. Tick the roadmap's "Tighten
     `handleUploadPortrait`" item.

  **Done when:** cover each regression before and after the fix:
  - Two overlapping PATCHes on different fields both persist: once with
    the first held in a slow mocked `validateCatalogRefs`, and as 100
    concurrent pairs without the hook.
  - Two changes that are each valid alone but break the XP ceiling
    together: one gets a 422, and the stored state keeps the ceiling.
  - Partial `experience` writes raising `unspent` above the stored total
    or lowering `total` below the stored balance get 422. A valid partial
    write preserves its sibling. Reject the whole batch even when another
    field was valid: no write, timestamp change, recalc or broadcast.
    A subsequent queued valid write succeeds and broadcasts once.
  - A trait bought while a portrait upload is held open survives it, with
    its XP charge, as do the latest portrait crop and dimensions.
  - NB-61 and NB-84 move to `resolved.md`. Typecheck and tests green.

  > ✅ **Completed 2026-12-28.** Divergences from the text above:
  > - **One locked primitive for every write.** Storage's
  >   `mutateCharacter(id, prepare)` (exposed through `#models` with
  >   recalc and broadcast bound) runs `prepare` on the fresh locked
  >   read. `updateCharacter(id, partial)` (portrait upload, recover) is
  >   now a thin wrapper over it, so there is one stamp, recalc and index
  >   path. `validateCharacterUpdate` returns the candidate as
  >   `character`, or `null` when any update failed.
  > - **Partial objects merge in `applyFieldUpdate`.** A `set` of a plain
  >   object onto a plain object deep-merges (arrays replace), via a
  >   `mergeFieldValue` helper shared with `deepMerge`. This is the merge
  >   the old post-validation `deepMerge` used to do, moved before the
  >   validation.
  > - **XP leaf rules on parent writes (widened with the user).** On the
  >   unmodified API, `experience = { unspent: "60" }`, `{ total: null }`,
  >   `{ total: 30, unspent: 30 }` and `[]` all returned 200 and were
  >   stored. The merged pass now re-runs both XP leaf schemas whenever
  >   the batch touches `experience`. The same gap for other parent
  >   objects (`background = { age: -1 }` stored −1) is filed as NB-88,
  >   deferred.
  > - **Two pre-existing bugs filed, deferred at the user's choice:**
  >   NB-89 (an owner PATCH still edits a soft-deleted character that GET
  >   answers 404 for) and NB-90 (concurrent writes to *different*
  >   characters can publish an older `index.json` last).
  > - **NB-60 re-described.** Its "Where" pointed at the old storage merge.
  >   Its status now records S4-9's acceptance under ADR-003.
  > - **Docs:** architecture §4.2's PATCH flow showed a permission
  >   middleware the route never had; removed while redrawing it.
  > - **Follow-up after the commit (2026-12-28).** No merge after
  >   validation drops `undefined` any more, so `validation.test.mts` now
  >   checks that an update without a `value` is rejected on every
  >   writable path. Checking that turned up NB-62's integrity side:
  >   `increment` and `push` validate only the operand, so they can store
  >   what a `set` is refused (a primary of 20, a 22-character name, an
  >   array in `location`). NB-62 records it; still deferred.

- **4a-i-c — Catalog-id uniqueness.** Decisions S4-9, S4-15. Tests
  only; no browser check.
  1. **NB-86, duplicate ids:** `checkTraits`, `checkTalents` and
     `checkWeapons` reject a repeated id within the collection, pointing
     to the offending entry. Creation checks every collection; updates
     keep the existing touched-root scope.
  2. **Docs, same commit:** update the catalog-reference validator's
     contract and every current document that describes those checks.

  **Done when:**
  - Repeated trait, talent or weapon id → POST 400 and PATCH 422, even
    with different tiers or levels.
  - Replacing an entry to upgrade it works; multiple carried slots may
    still reference one weapon.
  - NB-86 moves to `resolved.md`. Typecheck and tests green.

  > ✅ **Completed 2026-12-31.** Divergences from the text above:
  > - **Rituals too (widened with the user).** `checkRituals` rejects a
  >   repeated id like the other three; a duplicate learned ritual makes
  >   no more sense than a duplicate trait.
  > - **Error shape.** Every later copy gets a `VALIDATION` error on its
  >   own index (`traits[2]`), naming the first copy's index and telling
  >   the caller to replace that entry. No new error code: S4-7 shows
  >   `errors[].error` and nothing branches on the code. The check runs
  >   on any string id, before catalog membership.
  > - **Weapon copies logged as a design item.** Unique weapon ids mean a
  >   plain and an enchanted copy of one weapon cannot be owned together.
  >   This was accepted in S4-15; at the user's request it is recorded in
  >   `docs/roadmap.md` ("Distinct copies of one catalog weapon") for a
  >   look after this plan.
  > - **`startingEquipment` note.** `docs/reference-authoring.md` now says
  >   a future creation grant adds one entry for any `count` (Twin
  >   Attack's two short weapons are one `short_weapon` in both hands).
  > - **Docs:** the validator's header and JSDoc, `docs/data-contracts.md`,
  >   `docs/bot-integration.md` and the **ui-navigation-playbook** mirrors.

- **4a-ii-a — Client freshness and queue core (the gate).** Decisions
  S4-5, S4-9, S4-16.
  1. **NB-65, confirm / deny:** Playwright on the dev server with
     `page.route` delaying PATCH responses by about a second. Fire two
     quick edits to one array field (two weapon removals in the
     equipment list), then two quick edits from different hosts (the
     sheet's editable `Unspent XP` and an equipment add), and compare
     the persisted state with the intent.
  2. **Monotonic adoption** (S4-16): both the queue and
     `setCurrentCharacter` ignore an older `lastModified` for the same id;
     an equal one is a duplicate. GET, PATCH and SSE share this rule, so
     an older response cannot replace newer state or base the next write.
     Responses for a hidden character update only its queue. Returning to
     a sheet reconciles the GET with that queue's newest snapshot. A
     malformed or missing stamp is not adopted silently. Release idle
     queues.
  3. **If confirmed, the queue core** (S4-5's rules), a DOM-free module
     with its transport passed in, so `node:test` covers it. This
     sub-step does not move writers onto it yet.
  4. **`api.getQualities()`:** pinned to `CATALOG_LOCALE`, throws on a
     non-2xx response like `getWeapons()`.

  **Done when:**
  - NB-65 is confirmed with evidence, or denied with the evidence
    (`✅ Denied`, moved to `resolved.md`). If denied, revisit 4a-ii-b
    with the user before continuing.
  - Unit tests cover the stamp rule, response reconciliation, waiting
    write replacement, failure isolation, unknown-outcome refetch and idle
    release.
  - Browser: an older GET, PATCH or SSE snapshot cannot roll the open
    sheet back; existing writers still give one render per host per PATCH
    and none on the SSE echo.
  - Typecheck and tests green.

  > ✅ **Completed 2026-12-31.** Divergences from the text above:
  > - **NB-65 confirmed, and wider than filed.** With the PATCH requests
  >   held 1 s, two quick removals stored the first removed weapon
  >   again. With the responses held instead, the SSE echo re-rendered
  >   the list between the clicks, so storage was right, but an older
  >   response landing after a newer echo rolled the sheet back, and an
  >   Add made in that window stored the removed Staff again. Edits to
  >   two different fields from two hosts both persisted. The evidence
  >   is in the NB-65 entry, which stays open until 4a-ii-b moves the
  >   writers.
  > - **Queue core shape.** `createWriteQueues({ send, load, onRevision,
  >   timeoutMs })` returns `offer`, `snapshot`, `enqueue(id, build,
  >   { key })`, `retain` and `release`. `build` runs synchronously on a
  >   copy of the newest revision and returns `{ type: "send", updates }`;
  >   any other `type` (nothing to do, stale, 4b-i's changed terms)
  >   resolves `skipped` with the builder's value, so new verdicts need no
  >   queue change. Outcomes: `saved`, `rejected` (4xx), `unknown`,
  >   `skipped`, `replaced`, `failed`. A replacement keeps the replaced
  >   write's place in the line.
  > - **What counts as no answer.** A network error, an unreadable or
  >   malformed success, a 5xx (a storage failure can follow a published
  >   write) or 15 s without an answer. Recovery GETs have the same
  >   deadline. A failed, unstamped or wrong-id refetch leaves the outcome
  >   `unknown` with no character, fails waiting writes before they build
  >   and requires a fresh GET before a later write.
  > - **Sheet lifecycle.** `api.writeQueues` shares `sendPatch` with
  >   `patchCharacter`; the queue sees `{ status, body }`, direct writers
  >   still get the body. The sheet holds its id **before** the GET and
  >   releases it on teardown or load failure. Direct PATCHes hold it
  >   independently until settled. The sheet renders the newest of its
  >   preload, GET and queue snapshot, with the GET's `_permissions` even
  >   on equal stamps after creation. Browser-checked with A's first
  >   queued response arriving on B and the second beating A's older GET
  >   on return. A malformed sheet GET shows the load error.
  > - **Opportunistic (S4-10): portrait crop.** In addition to aborting
  >   on disconnect, it now checks `isConnected` like the other writers.
  >   Holding the crop response across navigation left the new sheet
  >   untouched.
  > - **NB-64, partly reproduced by accident:** a dev-server restart
  >   dropped the stream and a PATCH landed before the reconnect; the
  >   sheet never caught up. Recorded in the NB-64 entry.
  > - **NB-94, filed and fixed (widened with the user).** That restart
  >   had no file change behind it: on Windows, recursive `fs.watch`
  >   reports directory metadata and access-time events, and the watcher
  >   restarted on every event. `scripts/watch-filter.mts` now lets only
  >   real file changes through (mtime and size recorded at startup),
  >   tested in `test/watch-filter.test.mts` and checked on a live
  >   watcher. Dev tooling only; it guards later browser checks against
  >   silent stream drops.
  > - **Docs:** ADR-017 §4 (`§revision-order`) and §6 (`§patch-helper`),
  >   its summary in `AGENTS.md`, and `docs/architecture.md` §4.3.

- **4a-ii-b — Sheet writers on the queue.** Decisions S4-5, S4-16,
  S4-21.
  1. **Move every sheet writer onto the queue:**
     - `equipment-list`: remove by weapon id (`#removeWeapon` takes an
       index today); the `combat.carried` re-map is computed when sent.
       NB-86 makes an id unique within `equipment.weapons`.
     - `weapon-slots`: "this slot holds this weapon id" (or nothing), not
       the whole index tuple read from the selects.
     - `armor-slot`: unchanged intent (a slot and a catalog id).
     - `editable.mjs` and the portrait crop: they abort the previous
       request today; they replace a waiting write instead.
     - The portrait upload stays outside the queue. After 4a-i-b it
       writes only its own fields, and a long upload would block every
       other edit. The crop PATCH after it is queued.
  2. If writers stop calling `api.patchCharacter` directly, amend
     ADR-017 §patch-helper in place (anchor unchanged) and its summary
     line in `AGENTS.md`.
  3. **Router** (S4-21), `public/router.mjs`:
     - NB-52: after a view finishes loading, compare the hash with the one
       it was loaded for and route once more if it changed. The replaced
       view's cleanup still runs.
     - NB-55: navigating away from an invalid pathname returns to the
       application root (`/#dashboard`, not `/randomstring#dashboard`).
       Static-file, API and dev-gallery URLs are not rewritten.

  **Done when:**
  - Browser, with delayed responses: two quick weapon removals remove
    exactly those two weapons; a slot change right after a removal lands
    on the chosen weapon; edits from two hosts both persist; an edit
    followed at once by leaving the sheet persists.
  - Unit and browser: a newer SSE update arriving before an older PATCH
    response remains visible and is the next write's base. With A's
    response delayed after leaving A, B stays visible, and returning to
    A shows the pending result before another edit.
  - Browser: a PATCH the server applied but whose response is lost is
    followed by a refetch, and the next edit builds on the refetched
    state.
  - The existing sheet writers still work (editable field, equipment add
    / remove, weapon slot, armor slot, portrait upload and crop), each
    with one render per host per PATCH and none on the SSE echo.
  - Browser: with a slow character GET, a hash change made during the load
    ends on the new route, and the view it replaced is cleaned up once.
    From `/randomstring`, going to the dashboard gives `/#dashboard`;
    refresh, back and forward still work.
  - NB-65 is resolved with regression tests; NB-52 and NB-55 move to
    `resolved.md`. Typecheck and tests green.

  > ✅ **Completed 2027-01-01.** Divergences from the text above:
  > - **Builders.** Pure and unit-tested: `planAddWeapon`,
  >   `planRemoveWeapon` and `planCarrySlot` in `utils/weapons.mjs`,
  >   `planArmorSlot` in `utils/armor.mjs`, `planPortraitCrop` in
  >   `utils/portrait.mjs` and `planFieldSet` in the new
  >   `utils/sheet-writes.mjs`. Each answers `send`, `nothing` when the
  >   newest revision already holds the value, or `stale` when its target
  >   is gone: a slot pick whose weapon was removed while it waited, or a
  >   natural-weapon removal. Keys: `field:<path>`,
  >   `combat.carried.<slot>`, the armor slot's path and `portrait.crop`.
  >   Weapon add and remove carry no key, so every one is sent. The slot
  >   selects' option values are now weapon ids.
  > - **What a writer shows when a write does not land (chosen with the
  >   user; the text above said nothing).** A rejected, stale or
  >   unconfirmed write reverts its control to the saved state and shows
  >   one line in a sheet-level `p.write-notice` (`role="alert"`, fixed
  >   at the bottom of the viewport); the next saved write clears it. The
  >   line is interim. At the user's request the roadmap gained Phase 8
  >   "Player announcements component", cited by
  >   `TODO(player-announcements)` in `sheet-writes.mjs`. The line had to
  >   shield itself from the legacy global drop cap
  >   (`p:first-of-type::first-letter`).
  > - **`api.patchCharacter` removed (chosen with the user).** The queue
  >   is the only PATCH path. ADR-017 §6 and `§patch-helper` are amended in
  >   place, together with the §4 sentence on snapshot lifetime, the
  >   `AGENTS.md` summary and `docs/architecture.md` §4.3. NB-60's and
  >   NB-62's **Where:** lines now name `sendPatch`.
  > - **Editable fields** no longer lock while saving. A field can be
  >   edited again while its save is pending (`aria-busy` meanwhile), and
  >   a newer edit replaces a save that is still waiting. Only the newest
  >   save of a field reverts it.
  > - **Portrait crop.** Gestures during upload are staged until the POST
  >   succeeds. Leaving the sheet flushes a pending gesture. A rejected
  >   or unconfirmed crop restores the latest saved or refetched crop in
  >   both the preview and the pan/zoom handler, unless a newer gesture
  >   has taken over.
  > - **NB-55 (approach chosen with the user):** `router.init` rewrites
  >   any pathname other than `/` and `/index.html` with
  >   `history.replaceState` when the app loads, instead of on the next
  >   navigation. A typo URL is corrected before anything renders, and
  >   history gets no extra entry.
  > - **NB-52** is fixed by a loop in `handleRoute`: render, then route
  >   again while the hash differs. The `setTimeout(0)` guard release was
  >   a leftover from an older router and is gone. The initial deep-link
  >   GET in `app.mjs` runs outside that loop; startup now checks the
  >   hash before applying its results or redirecting on error.
  > - **Opportunistic (S4-10):** the `availableCatalogEntries` doc no
  >   longer claims duplicate ids are accepted (NB-86);
  >   `equipment-list`'s private `getNestedValue` gave way to the shared
  >   `getPathValue`; `initEditable` and `editable.mjs` gained doc
  >   comments. The playbook mirrors describe the queue, the notice, the
  >   slot option values and the router fixes.
  > - **For 4b-ii:** S4-7's alert line in the Traits panel can reuse
  >   `describeWriteOutcome` for the 422's `errors[].error`, the stale
  >   reason and the unconfirmed-save wording.

- **4b-i — Picker model and learned-entry updates.** Decisions S4-8,
  S4-14, S4-17; inherited rules above.
  1. **Entry adapter** (pure, in `public/utils/`, tested in
     `test/client-*.test.mts` by importing the `.mjs`): catalog entry +
     names + `unspent` + the character's `traditions` →
     `TraitEntryView`. `name` is the full name; `meta` is `entryMeta`;
     per rank, `cost` is the cumulative price ("30 XP"), `unavailable`
     is "N short" when `!canAfford(unspent, traitDelta(null, tier))`,
     `effects` and `actions` follow the inherited rule. Expose S4-8's
     derived-line search text through the S2b-3 accessor. Until 4d-ii
     the caller passes the `unspent` captured at open: a selection click
     rebuilds two cards, and those two must not disagree with the rest.
     Carry an action's `*` marker through to the rendered entry (step
     3c-iii); `ActionLine` has no marker field yet.
  2. **Counter and status:** move `renderCounter` /
     `renderSelectionStatus` from `dev/catalog-picker/frame.mjs` into a
     public module; the gallery imports them with its fixture values.
     The trait caller feeds the current `unspent` and the projection
     (`applyDelta`). Blocked reasons cover affordability and "already
     learned" (S3-1).
  3. **Update builders** (S4-14), pure, in `public/utils/` (working name
     `learned-updates.mjs`), tested in `test/client-*.test.mts`. Each
     takes the current character and returns the updates plus what they
     cost or give back, "nothing to do", or "stale" with a reason. A
     confirmed transaction carries the terms the player approved; changed
     ids, tiers, cost or refund return "terms changed" with fresh terms
     instead of updates (S4-17):
     - learn (id, tier, source): stale when already learned or no longer
       affordable;
     - raise and lower (id, tier), as two functions: a raise never lowers
       and a lower never raises, whatever the tier has become since the
       click; reaching a tier already held is "nothing to do";
     - remove (id): "nothing to do" when it is already gone.

     Array order and the other entries stay untouched, and the refund cap
     comes from `applyDelta`. 4c-ii uses the reported refund for its
     confirmations. Shape the module so step 5 can add talents to it.

  **Done when:** the adapter's and builders' unit tests pass, including
  changed terms and zero refunds; the gallery's scenarios and fixture test
  pass; the gallery renders the moved counter and status unchanged in the
  browser; typecheck and tests green.

- **4b-ii — Picker dialog and learning.** Decisions S4-7, S4-8, S4-10,
  S4-12, S4-17.
  1. **Catalog loading:** one cache per catalog (traits, vocabulary,
     qualities, weapons, armor), warmed when the host renders, so the
     loader is normally never seen (S2-4); `createTraitNames` built once
     per load. Replace `trait-list`'s module-scope `ensureLibrary()`
     (it fetches at `navigator.language`, against decision 14).
  2. **Dialog call:** title per the `picker` frame; `exclude` = learned
     ids; search (S4-8); Source chips; `renderCard` → `renderTraitEntry`;
     `renderPreview` → `renderTraitPreview` over `traitCardLines(…,
     { preview: true, traditions })`; commit label per the D18 check;
     `canCommit`; `signal` aborted when the host disconnects;
     `returnFocus` → the current "+" button (hosts `rebuild()` their
     children, so the opener is often gone).
  3. **Save:** queue the learn builder's PATCH, `[{ field: "traits", value
     }, { field: "experience.unspent", value }]`. It runs when the write
     is sent, which is the S2-5 re-check; a stale pick is reported in the
     S4-7 line instead of saved. Failures per S4-7: a rejection says why
     and confirms nothing changed only from the server's rejection; a
     lost response says the purchase is unconfirmed until reconciliation.
  4. **Focus after a save:** the dialog hands focus back to "+", then the
     response rebuilds the panel and focus falls to `<body>`. Restore it
     after a rebuild by a stable key on the control, not by position.
     Build it into `NagaraElement.rebuild()` so 4c-ii's discs use it and
     the equipment and armor hosts can (S4-10).
  5. **Creation form:** it renders the same element, and `isWritable()`
     is true for every client-owned field there. "+" stays inert in
     `create` mode, with no handler and no PATCH, until the parent's
     step 6.
  6. **NB-66 and opening time:** on the full real list (124 entries) in
     Chromium, measure:
     - a selection click, as the tracker describes;
     - a full re-render of every card, which decides S4-12;
     - opening, from the click on "+" to the painted dialog with warm
       caches. With an array, every card is built before `showModal()`
       runs. Aim for 200 ms or less.

     If NB-66 is confirmed, add `content-visibility: auto` with a
     measured `contain-intrinsic-size` to the list items and
     browser-check find-in-page, scroll anchoring, focus / Tab into
     skipped cards and the `entryPaint` colour transitions. Resolve or
     deny it, and record all three numbers in this sub-step's ✅
     blockquote.
  7. The sheet keeps its current card markup until 4c-i; only the "+"
     button gains its handler.

  **Done when** (browser): from the sheet's "+", the dialog lists every
  trait minus the learned ones; search and the chips work; ranks above
  the balance show "N short" and cannot be selected; the preview shows
  the selection's compact lines. F1 commits one PATCH carrying `traits`
  and `unspent − 10`, and the slot's base damage grows by 2; keyboard
  focus is on the new "+" afterwards. A stale pick (unspent lowered from
  a second context before committing) is reported, not saved. A forced
  422 (route intercept) shows the field's own reason in the alert line
  and changes nothing. A response lost after the server applied the
  learn is reconciled once and never purchased twice. ✕, Escape,
  `hashchange` and sheet teardown close the dialog with focus back on
  "+". The public role sees no "+"; the creation form's "+" does
  nothing. NB-66 is resolved or denied and S4-12 is decided.

- **4c-i — Sheet card display (design D22).** Decisions S4-3, S4-11.
  1. **CSS:** the compact card and compact rank rules leave the dialog
     scope for the card's own (S4-3), together with the rules they share
     with the full entries: `.entry-meta`, the outside-traditions mark,
     the `button[interestfor]` triggers and the `[role="tooltip"]`
     popover, including their parts in the `responsive` (tap zones) and
     `motion` layers. The dialog preview must look the same at every
     layout (gallery regression).
  2. **Sheet context renderer** beside `renderTraitPreview` in
     `catalog-entry.mjs`, without editing actions yet:
     - The discs show the held rank. Settle what the held rank's own
       disc is against the Figma component.
     - The rank text opens the full line on tap. It is a real control
       (design D17) and stays in the tab order until 4c-ii gives the
       disc tooltip the same line.
     - The vacant card is `<button aria-label="Add trait">` with the Plus
       Trait glyph and opens 4b-ii's picker.
     - On read-only sheets: no ✕, no vacant card, inert discs.
  3. **Cards without a catalog entry.** All of them show the title-cased
     id as the name and the stored rank on the discs:
     - *Loading:* no meta or rank lines yet; they fill in when the
       catalogs arrive.
     - *Failed load:* the same, plus one "Trait catalog unavailable" line
       and a Retry in the panel.
     - *Unknown id* (renamed or removed in the catalog): "No longer in
       the catalog" and inert discs. Its removal action lands in 4c-ii.
  4. **Host:** one card per learned trait plus the vacant card;
     `deps = ["traits", "experience", "traditions"]`; unspent XP in the
     panel heading; horizontal scroll; the legacy `section#traits` rules
     retired.

  **Done when** (browser): the dialog preview is unchanged in the
  gallery, and screenshots match the Figma Sheet variants of
  `Organisms/Compact card` and `Organisms/Vacant card`. A slow, a failed
  and a retried catalog load each show their state. A character file
  edited to hold two unknown trait ids shows both cards. The vacant card
  opens the picker. The public role sees no editing controls and can
  still open a clamped rank line. One render per host per PATCH, none on
  the SSE echo. Typecheck and tests green.

- **4c-ii — Sheet card actions.** Decisions S4-4, S4-7, S4-11, S4-14,
  S4-17.
  1. **Discs:** they are `<button>`s: a later disc raises to its rank, a
     lower learned disc lowers to it. An unaffordable raise disc is
     `aria-disabled` with its reason.
  2. **Disc tooltip:** it names the action and cost ("Raise to Master ·
     30 XP", "Lower to Novice · 20 XP back") and carries the full rank
     line. It opens on hover and focus and closes on Escape, but never on
     a tap or click: there the disc acts. `hintFor` sets
     `popoverTargetElement`, which toggles on click, so the discs need a
     variant without it. Once a writable disc carries the line, remove its
     rank text from the tab order; keep it there on read-only sheets.
  3. **Touch** (S4-11): a tap on a raise disc opens the inline
     confirmation with the price.
  4. **Removal:** ✕ (`Icon/Muted`, placeholder Close glyph) switches the
     card to its Confirm-remove state (Remove / Keep, plain buttons). An
     unknown id gets a working ✕ that refunds the held tier. The server
     rejects any `traits` write that still contains an unknown id, so one
     ✕ removes **every** unknown entry in one PATCH and its confirmation
     names them all. Until then, learning, raising and lowering fail with
     the S4-7 line naming the id.
  5. **Confirmations:** an open confirmation is kept by its transaction
     key, so a rebuild for an unrelated change doesn't close it; changed
     terms reopen it with the revised price or refund.
  6. **Actions:** raise, lower and remove are one queued PATCH each,
     from 4b-i's builders, with S4-4's confirmations and S4-7's errors.
     Focus returns to the same disc after a raise or lower, and to the
     next card (or "+") after a removal (4b-ii's restore).

  **Done when** (browser):
  - On F1's character, raise novice → adept (−20; F2's reaction appears
    in the response), lower adept → novice (+20, no confirmation), then
    remove with confirmation (+10, back to the start). The same run by
    keyboard alone never loses focus.
  - With touch emulation, a tap on a raise disc shows the price and
    spends nothing until confirmed.
  - A trait added by a raw API PATCH without charging (the S2½ legacy
    case) asks before lowering or removing and names the capped refund.
  - With `unspent = total`, a lower or remove asks first and names a
    zero refund.
  - A balance, tier or unknown-id set changed after a confirmation opens
    sends nothing on confirm and shows the revised terms. A previously
    instant lower that becomes capped also asks first.
  - An unaffordable raise disc is `aria-disabled` and gives its reason.
  - Two unknown trait ids are cleared by one confirmed ✕.
  - F3 – F9 hold per the fixtures table.
  - The public role sees no editing controls.
  - One render per host per PATCH, none on the SSE echo.
  - Typecheck and tests green.

- **4d-i — Public payloads, access and stream recovery.** Decisions
  S4-13, S4-18 – S4-20. Items 1 – 3 run in this order.
  1. **NB-83** (S4-18, S4-19): first make `id` and `lastModified`
     public-readable and declare `flags`, `specialAttacks` and
     `reactions`. Then derive the public GET and SSE payload from the
     schema: drop what the role may not read and what is undeclared; a
     declared field without declared children passes whole. `_permissions`
     is added after this and stays. Rewrite the comment in
     `src/models/character.mts` that calls the three collections
     unregistered. Creation rejects a posted `flags` as unknown today;
     declared, it is ignored with a warning like any server-controlled
     field. Browser-check the public sheet with private fields absent.
  2. **NB-89** (S4-20): the shared access function, used by GET, PATCH and
     the stream. A soft delete also tells open non-DM streams that the
     character is gone, with the `character-deleted` event item 4 handles;
     today it sends an ordinary update. Check a portrait upload in flight
     during the deletion.
  3. **NB-82** (S4-13): subscribe a mismatched `playerId` as public
     instead of refusing it. Replace the 403 test (`test/api.test.mts`)
     with payload assertions for the public role.
  4. **NB-64, confirm / deny** per the tracker: the stream intercepted
     with one 503, then passed through; and a dropped stream with a PATCH
     from a second context before it resumes. If confirmed: reconnect
     explicitly with backoff, refetch the character on every (re)open
     (adopted through 4a-ii-a's monotonic path), and show an interim
     "live updates off" line. `EventSource` hides the status code, so
     that refetch also decides whether to go on: a 404, like the
     `character-deleted` event the client ignores today, is final, and
     the sheet says the character is gone instead of retrying. Narrow
     the roadmap's "SSE reconnection improvements" item to what remains
     (`Last-Event-ID`).

  **Done when:** tests and a browser check show public GET and SSE
  payloads without private fields but with `id` and `lastModified`; owner
  and DM payloads are unchanged. A second player and a visitor without a
  token watching the sheet both see each change live, through 4a-ii-a's
  freshness rule. A 503 and a dropped stream recover and catch up, and
  hard-deleting the character stops the retries. After a soft delete,
  GET, PATCH and the stream answer 404 for the owner and the public, a
  PATCH queued behind the deletion writes nothing, an open sheet says the
  character is gone, and the DM keeps full access. NB-64 is resolved or
  denied; NB-82, NB-83 and NB-89 move to `resolved.md`. Typecheck and
  tests green.

- **4d-ii — Live picker and close-out.** Decisions S4-2, S4-6, S4-12.
  1. **Refresh hook** (S4-6) in `catalog-dialog.mjs`; rewrite the "The
     rendered data is frozen at open" line of its header comment in the
     same commit.
  2. **The trait caller** subscribes to `experience` / `traits` /
     `talents` / `traditions` while its dialog is open. `canCommit`, the
     header and the preview's outside-traditions badge read current
     state; a selection learned elsewhere is blocked, not cleared. It
     unsubscribes when the dialog settles.
  3. **Live cards (NB-67), if S4-12 says so:** the refresh also rebuilds
     every card whose availability marks changed, from current `unspent`,
     and drops entries learned elsewhere from the list. The selected
     entry stays visible and Blocked in that case. Scroll position,
     search, chips and focus survive the refresh. Otherwise the marks
     stay as captured at open and NB-67 stays deferred, with 4b-ii's
     numbers added to its entry.
  4. **A gallery scenario** that changes the balance, up and down, while
     the dialog is open.
  5. **The step gate** (the parent's done-when, amended by the drift
     table): F1 and F8; an overspend surfaced as a 422 with nothing
     changed; renders as in 4c-ii; no editing controls for the public
     role. From a second context while the dialog is open: the counter
     and projection update, a now-unaffordable held selection shows the
     Blocked footer, the live region announces the new balance, and
     nothing refreshes after close, `hashchange` or `signal`. With
     NB-67 in: a DM grant unlocks a rank marked "N short", and it can be
     learned without reopening. A tradition change updates the open
     preview badge.
  6. **Close-out:**
     - Follow-up 7 ⏳ Partial in the parent, its remainder pointing at the
       widened roadmap item (S4-2).
     - The parent's step 4 ✅ with its divergences, plus its Progress
       line.
     - NB entries closed or re-triaged.
     - Roadmap: "Concurrency and freshness hardening" loses what landed;
       "Client error handling" notes the interim panel alert.
     - The sweep list below.
     - This plan archived to `done/`.

  **Done when:** all of the above in the browser; typecheck and tests
  green.

## In parallel (non-blocking)

- **Rank `summary` authoring:** 173 of the 372 rank lines per locale
  still fall back to the full rank description (the todo count in
  `test/client-trait-format.test.mts`), so sheet cards read wordy until
  the user authors them (S0-3 style rules, `docs/reference-authoring.md`
  §0.8).
- **Term markers** (design D17; moved here from the parent's step 4):
  - Add the `{kind:id}` / `{kind:id|text}` rule to
    `docs/reference-authoring.md`.
  - Mark both locales: qualities first, then the `check` attribute
    words.
  - A lint test: every marker resolves to a known id, and EN and RU carry
    the same marker set.
  - The renderer turns markers into Term tooltip triggers and highlighted
    attribute words.

  Until then, text renders plain and the attribute word is highlighted by
  exact match on the localized name (it matches all 45 English check
  effects; inflected Russian forms stay plain). If still open at
  close-out, it returns to the parent plan or gets a roadmap item.
- **Russian vocabulary** (`TODO(vocabulary-ru)`, swept by the parent): 15
  attribute abbreviations and 15 trigger names.
- **Assets** (DS §assets, placeholders): the `*` marker glyph (the S3c-2
  Figma follow-up) and the card-remove ✕.
- **NB-81:** author the one-handed axe in both locales.

## Verification

- `npm run typecheck` clean and `npm test` green at every sub-step.
- Browser checks per sub-step with Playwright MCP in Chrome Canary
  (**ui-browser-verify**, **ui-navigation-playbook**). Prepend the UTF-8
  console line before node commands in PowerShell.
- Development characters made for a check are disposable (pre-launch):
  remove them afterwards with `scripts/hard-delete.mts`.
- Server-side changes: 4a-i-a – 4a-i-c (the write path) and NB-83 /
  NB-89 / NB-82 in 4d-i; everything else is client code, CSS, docs and
  trackers.

## References to sweep on completion

None yet. Every code-side `TODO(<scope>)` this plan adds is listed here.
Expected not to belong here: `TODO(trait-recall)` at the dialog's spare
column and `TODO(player-announcements)` in `public/utils/sheet-writes.mjs`
(both cite roadmap items).

## Progress

- [x] 4a-i-a — Character files and stamps: NB-85
- [x] 4a-i-b — Locked character mutations: NB-61, NB-84, portrait upload
- [x] 4a-i-c — Catalog-id uniqueness: NB-86
- [x] 4a-ii-a — Client freshness and queue core: NB-65 gate,
  `getQualities()`
- [x] 4a-ii-b — Sheet writers on the queue; router: NB-52, NB-55
- [ ] 4b-i — Picker model and learned-entry updates
- [ ] 4b-ii — Picker dialog and learning, NB-66
- [ ] 4c-i — Sheet card display (design D22)
- [ ] 4c-ii — Sheet card actions
- [ ] 4d-i — Public payloads, access and stream recovery: NB-83, NB-89,
  NB-82, NB-64
- [ ] 4d-ii — Live picker (NB-67 per S4-12), step gate and close-out
