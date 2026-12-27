# Bug Tracker — API & Infrastructure (open)

> Open API / HTTP / security / storage / validation-infrastructure bugs.
> Resolved infra bugs are archived in [`resolved.md`](resolved.md); RPG-engine
> bugs live in [`engine.md`](engine.md).
>
> See [`README.md`](README.md) for the `NB-N` id scheme, the severity rubric,
> and the filing / closing procedure. Cite a bug from code as `NB-<n>`.

## MEDIUM — Address during current work

### NB-60. PATCH has no concurrency control — a stale client write silently wins
- **Where:** `src/routes/handleUpdateCharacter.mts` (the request carries no precondition), `src/models/storage.mts` `updateCharacter` (merges under the write lock, compares no version), `public/api.mjs` `patchCharacter` (sends none). ADR-013's non-goals defer lost-update prevention as "tracked separately"; this entry is that tracker.
- **Impact:** A `set` PATCH overwrites its field whatever the field holds now. The catalog picker sends an absolute `experience.unspent` computed from the client's copy, so a DM or other-tab change between that copy and the save (e.g. the bot's `/dm-xp`) is silently erased; the same goes for whole-array writes (`traits`, `talents`, `equipment.weapons`). The write lock prevents file corruption only (ADR-013).
- **Fix when scoped:** choose a policy together with NB-61 / NB-62 / NB-65: (a) accept under ADR-003 (small trusted userbase) with client-side save-time re-checks; (b) relative updates for numeric fields (needs NB-62); (c) an optimistic precondition (`lastModified` in the body or `If-Match`, 409 on mismatch, client reload-and-retry UX).
- **Status:** ⚠️ Open — confirmed by reading 2026-12-19 (no version check anywhere on the PATCH path). Policy not chosen; the picker plan's review follow-up 2 carries the decision.

### NB-61. Whole-snapshot write after an unlocked read clobbers concurrent edits to other fields
- **Where:** `src/routes/handleUpdateCharacter.mts` reads the character (`getCharacter`), validates asynchronously (catalog-reference checks await cached loads), applies the updates to a clone and passes the **whole clone** to `updateCharacter`; `src/models/storage.mts` `updateCharacter` then `deepMerge`s that snapshot over the freshly read file inside the per-character lock. `src/routes/handleUploadPortrait.mts` does the same with the character its middleware read before the upload started.
- **Impact:** the lock serializes the final read-merge-write, not the handler's earlier read. Two overlapping PATCHes to *different* fields (a DM `experience.total` and an owner `location`) can start from the same pre-image, and the second to reach the lock writes its stale copy of the first one's field back. NB-60 is the same-field conflict; this one bites even when the clients touch disjoint fields. It is not rare: whenever two PATCHes overlap, one change is lost. For a portrait upload the window is the whole upload: a trait bought meanwhile disappears and its XP comes back. The docs that credit the domain layer with "the write lock" (AGENTS.md, architecture.md, ADR-013's layer table) were amended 2026-12-19 to say what the lock covers.
- **Reproduction:** 2026-12-22, `startTestServer` with a temporary `DATA_DIR` and no artificial delay: an owner PATCH of `location` fired together with a DM PATCH of `experience.unspent`, 100 pairs, all answered 200, and all 100 lost one of the two values. Portrait: a PATCH adding a trait and charging 10 XP, sent while the upload body was held open, answered 200; after the upload finished `traits` was `[]` and `unspent` was back at 50.
- **Fix when scoped:** read, validate and apply inside the write lock. Replaying the already-validated `updates` onto a fresh copy is not enough: two changes that are each valid alone can break a merged rule together (the XP ceiling, the exact-80 attribute budget). The portrait handler writes only `portrait.path` and `portrait.status`.
- **Status:** ⚠️ Open — reproduced 2026-12-22. Fix scheduled in the traits-picker plan's step 4a-i-b.

### NB-82. A signed-in player gets a 403 on another character's live stream
- **Where:** `src/routes/handleStreamCharacter.mts` — a `playerId` that is not the owner's is refused; `public/sse/characterStream.mjs` always sends the stored player token.
- **Impact:** Anyone may open another player's sheet (`GET` answers 200 with the public role), and a visitor without a token gets the live stream too, but a player who has a token gets none: the browser treats the 403 as fatal and the sheet silently stays stale. Reproduced 2026-12-22: stream status 200 for the owner, 403 for another player, 200 with no `playerId`. The check protects nothing, since leaving the parameter out bypasses it; the protection is the per-subscriber sanitization in `broadcast.mts` (NB-26). An explicit reconnect (NB-64) would retry this 403 forever.
- **Fix when scoped:** subscribe a non-owner as public instead of refusing, which `broadcast.mts` already handles, and replace the test that asserts the 403 (`test/api.test.mts`).
- **Status:** ⚠️ Open — reproduced 2026-12-22. Scheduled in the traits-picker plan's step 4d-i, after NB-83.

### NB-83. Fields hidden from public viewers are still sent to them
- **Where:** `src/models/sanitization.mts` `sanitizeCharacterForRole` removes five fixed fields for the public role (`backupCode`, `playerId` and the deletion fields). It never reads the schema's `permissions`, so the fields marked `perm_private` (`public: NO`) in `src/models/character.mts` stay in: `player`, `talents`, `background.journal` (`open`, `done`, `rumours`), `background.notes`, `background.kinkList`, `equipment.assassin` and `equipment.inventory.home`.
- **Impact:** Anyone who opens another player's sheet receives these fields in the `GET` response and in every live update, readable in the browser's network tab. `talents` are also drawn on the sheet: `public/components/talent-list.mjs` has no read check. The rest are not displayed, because they have no UI yet or because `equipment-list.mjs` checks `read` itself; its comment wrongly says the server strips them.
- **Fix when scoped:** strip every path the role may not read, derived from the schema rather than a second list, wherever `sanitizeCharacterForRole` is used. Then check that the public sheet still renders with those fields missing.
- **Status:** ⚠️ Open — confirmed 2026-12-22 by running the sanitizer for the public role and reading the components; not checked in the browser. Scheduled in the traits-picker plan's step 4d-i before opening the stream to signed-in non-owners (NB-82).

### NB-84. A partial `experience` PATCH can save more unspent XP than total XP
- **Where:** `src/models/validation.mts` `validateCharacterUpdate` uses `applyFieldUpdate` (`src/models/schema-utils.mts`) to replace an object on `set`. `experienceCeilingValid` (`src/models/character.mts`) leaves missing operands to the leaf validators. `src/models/storage.mts` `updateCharacter` then deep-merges the snapshot, restoring the omitted sibling **after** validation.
- **Impact:** the stored pair can violate ES §xp-ledger even with one writer. Locking alone (NB-61) does not make the validated and persisted values agree. This is a ceiling check, not server-side pricing (NB-63).
- **Reproduction:** 2026-12-27, isolated `startTestServer`, owner starting at `{ total: 50, unspent: 50 }`. Setting `experience.unspent` to 60 returned 422 and left the pair unchanged. Setting `experience` to `{ unspent: 60 }` returned 200; GET then showed `{ total: 50, unspent: 60 }`.
- **Fix when scoped:** construct the candidate with the stored siblings before merged validation. Persist that same candidate after stamping and recalc, without another merge. Cover both omitted siblings, valid partial updates and a mixed batch.
- **Status:** ⚠️ Open — reproduced 2026-12-27. Scheduled alongside NB-61 in the traits-picker plan's step 4a-i-b.

### NB-85. GET can report a missing character during a write
- **Where:** `src/models/storage.mts` `writeCharacterFile` and `_saveCharacterUnlocked` write directly to the live JSON file. Readers do not take the write lock. `getCharacter` maps every read or parse failure to `null`; `src/middleware/characterPermissions.mts` turns that into a 404.
- **Impact:** a reader can receive a false 404 for a character that was never deleted. The planned SSE catch-up (NB-64) would treat it as final and stop retrying.
- **Reproduction:** 2026-12-27, isolated `startTestServer`. GET returned 200 before and after 100 successive storage updates to `location` interleaved with 100 HTTP GETs on the same id. During the writes, 94 returned 200 and 6 returned 404. A separate run of 300 GETs grouped with HTTP PATCHes saw no failures; timing is not a deterministic test.
- **Fix when scoped:** publish complete character files by same-directory temporary write and atomic rename, cleaning up on failure. Map only a missing file (`ENOENT`) to `null`; surface other read and parse errors. Test reads across a controlled publication boundary and a failed replacement.
- **Status:** ⚠️ Open — reproduced 2026-12-27. Scheduled in the traits-picker plan's step 4a-i-a.

### NB-86. Duplicate catalog ids can stack learned effects or make weapon selection ambiguous
- **Where:** `src/models/reference-validation.mts` `checkTraits`, `checkTalents` and `checkWeapons` validate each entry independently. The equipment picker excludes owned ids, but that is a client convention only.
- **Impact:** repeated learned entries can stack grants. A queued removal or slot assignment by weapon id cannot distinguish two copies. The planned queue must not use a shifting array index as identity either.
- **Reproduction:** two novice `exceptional-attribute-quick` entries gave Quick +2 in the 2026-12-22 traits review. On 2026-12-27 an owner PATCH adding two copies of `test-weapon` beside `natural_weapon` returned 200; both persisted. The analogous talent path was identified by inspection.
- **Fix when scoped:** reject repeated ids within each of `traits`, `talents` and `equipment.weapons` on creation and on writes touching that collection. Upgrades replace an existing learned entry. This does not restrict multiple slots referencing one weapon or introduce inventory instance ids.
- **Status:** ⚠️ Open — reproduced for traits and weapons. Scheduled in the traits-picker plan's step 4a-i-c, before the client queue.

## DEFERRED — Track for later, not currently scoped

### NB-40. `x-forwarded-for` parsing for rate limiter (and any future client-IP logic)
- **Where:** `src/routes/handleRecover.mts` IP bucket key uses `req.socket.remoteAddress`.
- **Impact:** Once a reverse proxy (nginx, Caddy, Cloudflare, etc.) sits in front of the Node server, every request appears to come from the proxy's IP — the IP rate-limit bucket collapses into a single global counter and is effectively bypassed. There is no proxy in front of the Node server today, so this is latent.
- **Fix when introduced:** Trust-list the proxy IPs (env-driven), parse the right-most untrusted hop from `x-forwarded-for`, fall back to `req.socket.remoteAddress`. Apply anywhere client IP is used.
- **Status:** ⏸️ Deferred — revisit when/if a reverse proxy is added.

### NB-41. Persistent rate-limit state across restarts
- **Where:** `src/lib/rateLimit.mts` — in-memory `Map`.
- **Impact:** A process restart wipes all rate-limit counters. Acceptable today (single-process file-based deployment per ADR-002/ADR-003), but a brute-forcer could exploit it by pacing attempts around restarts. Higher concern if multi-process or load-balanced.
- **Fix when needed:** Either (a) persist counters to a small JSON file with periodic flush + load-on-boot, or (b) move to a real store (SQLite, Redis) if the deployment topology grows. Acceptable to skip this entirely if the trusted-userbase assumption from ADR-003 still holds.
- **Status:** ⏸️ Deferred — revisit if multi-process or if abuse is observed.

### NB-42. Generalize the in-memory rate limiter to other endpoints
- **Where:** `src/lib/rateLimit.mts` is generic, but only `handleRecover` uses it.
- **Impact:** No additional credential-guessing or write-amplification surfaces today, but future endpoints (DM token validation, future login flows, write-heavy admin endpoints) would benefit from drop-in throttling.
- **Fix when needed:** Apply `createRateLimiter({ limit, windowMs })` to the relevant handler with a sensible bucket key. The factory pattern is already in place — no infra changes needed.
- **Status:** ⏸️ Deferred — add per endpoint as the need arises.

### NB-43. No runtime structural validation of reference catalog entries against typed shapes
- **Where:** `src/models/reference.mts` — catalog loaders for `weapons`, `armor`, `abilities`, `spells`, `rituals`, `boons`, `sins`, `statuses`, `qualities`.
- **Impact:** The loader validates the **quality registry** at load time (single-namespace dup check, ADR-016) and the reference-lint (`test/rules/reference-lint.test.mts`) covers locale-drift, action-id uniqueness, and quality-id membership. Nothing structurally validates entries against the `Weapon` / `ArmorPiece` / `Action` / `ResolvedEffect` TypeScript shapes at load time. A typo in an authored catalog file (`damge: 3` instead of `damage: 3`, missing required field, wrong-shape `effects[]` entry) loads silently and surfaces downstream — usually as a recalc failure, `undefined` in derived stats, or a sibling-app render bug — far from the actual cause. Catalogs are author-controlled (not user input), so this is not a security concern, but it is a correctness / authoring-DX concern.
- **Fix when introduced:** Hand-rolled structural validators per top-level shape (no schema-validation dependency per ADR-001). Run at load time in `loadReferenceCatalog`/equivalent and at lint time in `test/rules/reference-lint.test.mts`. Throw with `(file, entry id, path-to-field, expected-shape)` on first violation. Engine catalog load already happens once at startup, so the perf cost is paid once. See [ADR-016 §7a](../../docs/decisions/016-quality-registry.md) for the design stance.
- **Status:** ⏸️ Deferred — currently relies on author discipline + downstream symptoms. Promote to MEDIUM if authoring bugs start reaching production.

### NB-48. Wholesale parent-object PATCH bypasses leaf-level write permissions
- **Where:** `src/models/validation.mts` `validateCharacterUpdate` / `src/models/schema-utils.mts` `isFieldWritable`.
- **Impact:** Writability is checked only for the PATCHed field path itself. A parent object field whose own permissions allow writing (e.g. `attributes`, `perm_default` owner-RW) accepts a wholesale object `set`, even though the leaves inside it are stricter (`attributes.primary.*` is `perm_attr` owner-RO; `primaryEffective` is server-controlled). An owner can thus rewrite base primaries by PATCHing `attributes` wholesale. The blast radius today is small: the exact-80 budget hook applies to the merged result regardless of which path was PATCHed, server-controlled / derived values are recomputed by recalc on save, and the userbase is trusted (ADR-003) — but it remains a permission-model hole: leaf-level read-only is advisory whenever a writable ancestor exists.
- **Fix when scoped:** enforce write permissions recursively for object-valued updates — either flatten object `set`s into leaf updates before validation, or walk the value's paths and check `isFieldWritable` per leaf (rejecting or stripping the read-only ones). Decide strip-vs-reject against how the client PATCHes composite objects (e.g. `portrait.crop`).
- **Status:** ⏸️ Deferred — surfaced 2026-08-08 while designing the merged-update validation pass (Phase 6 Chunk H.2). Not currently exploitable into invalid persisted state (budget hook + recalc cover the aggregates); sibling apps should not rely on leaf-level read-only until fixed.

### NB-62. PATCH `increment` and `push` operations are only half-usable
- **Where:** `src/types.mts` `UpdateOperation` (`"set" | "increment" | "push"`); `src/models/validation.mts` `validateCharacterUpdate`, whose per-field `validateFieldValue(field, value, merged)` validates the **operand**; `src/models/schema-utils.mts` `applyFieldUpdate`; `public/api.mjs` `patchCharacter` documents updates as `{ field, value }` only.
- **Impact:** Probe 2026-12-19 against a character with `experience: { total: 50, unspent: 50 }`: `increment` of `experience.unspent` by −10 and by −60 → `experience.unspent:VALIDATION: Minimum value is 0`; by +10 → accepted. `push` of one trait object → `traits:VALIDATION: Expected array, got object`. Relative updates can therefore only grow a number and cannot append a single element, which rules out merge-safe XP deltas (NB-60 option b) and per-entry trait add / remove. The operand check was recorded as a deliberate XP guard in the resolved NB-36 audit, so a fix has to keep that guard's purpose (no negative balance) by checking the merged value instead.
- **Fix when scoped:** validate the merged result for `increment` (the merged-state pass already catches a negative balance), validate a `push` operand against the array's element shape, and document `operation` in the client helper — only if option b of NB-60 is chosen.
- **Status:** ⏸️ Deferred — confirmed by probe 2026-12-19; revisit with the NB-60 policy.

### NB-63. The server does no XP pricing or creation-budget enforcement
- **Where:** `src/models/character.mts` `experience.*` (range checks only); `src/models/validation.mts` `skipOnCreation` (the owner may seed `experience.total` / `experience.unspent`); `traits` / `talents` are owner-writable.
- **Impact:** Probe 2026-12-19: creation accepts `{ total: 9999, unspent: 9999 }`, `{ total: 50, unspent: 9999 }` and three master traits with `unspent: 0`; an owner PATCH sets `unspent` above `total` and writes `traits` without any charge. The ledger is client arithmetic under the ADR-003 posture, by design. The `unspent ≤ total` ceiling planned for step 3 of the picker plan narrows the hole only: the owner can still raise `total`, and the creation tier ceiling is enforced by the client alone.
- **Fix when needed:** catalog-aware server-side pricing and budget validation, if the userbase stops being trusted — the rewrite the picker plan deliberately avoids.
- **Status:** ⏸️ Deferred — accepted risk (ADR-003); revisit with NB-60 if that assumption changes.
