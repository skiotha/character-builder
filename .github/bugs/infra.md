# Bug Tracker — API & Infrastructure (open)

> Open API / HTTP / security / storage / validation-infrastructure bugs.
> Resolved infra bugs are archived in [`resolved.md`](resolved.md); RPG-engine
> bugs live in [`engine.md`](engine.md).
>
> See [`README.md`](README.md) for the `NB-N` id scheme, the severity rubric,
> and the filing / closing procedure. Cite a bug from code as `NB-<n>`.

## MEDIUM — Address during current work

### NB-60. PATCH has no concurrency control — a stale client write silently wins
- **Where:** `src/routes/handleUpdateCharacter.mts` (the request carries no precondition), `src/models/storage.mts` `mutateCharacter` (compares no version), `public/api.mjs` `patchCharacter` (sends none).
- **Impact:** A `set` PATCH overwrites its field whatever the field holds now. The catalog picker sends an absolute `experience.unspent` computed from the client's copy, so a DM or other-tab change between that copy and the save (e.g. the bot's `/dm-xp`) is silently erased; the same goes for whole-array writes (`traits`, `talents`, `equipment.weapons`). Locked validation preserves disjoint edits (NB-61), not conflicting writes to the same field.
- **Fix when scoped:** relative updates for numeric fields (needs NB-62) or an optimistic precondition (`lastModified` in the body or `If-Match`, 409 on mismatch, client reload-and-retry UX).
- **Status:** ⚠️ Open — confirmed by reading 2026-12-19. Accepted for the picker under ADR-003 with client-side save-time re-checks (NB-65). Policy for the finished app: decided in the architecture review (Phase 6 Chunk J.0) and built before Phase 7, where the bot becomes a second writer (2026-12-28).

### NB-82. A signed-in player gets a 403 on another character's live stream
- **Where:** `src/routes/handleStreamCharacter.mts` — a `playerId` that is not the owner's is refused; `public/sse/characterStream.mjs` always sends the stored player token.
- **Impact:** Anyone may open another player's sheet (`GET` answers 200 with the public role), and a visitor without a token gets the live stream too, but a player who has a token gets none: the browser treats the 403 as fatal and the sheet silently stays stale. Reproduced 2026-12-22: stream status 200 for the owner, 403 for another player, 200 with no `playerId`. The check protects nothing, since leaving the parameter out bypasses it; the protection is the per-subscriber sanitization in `broadcast.mts` (NB-26). An explicit reconnect (NB-64) would retry this 403 forever.
- **Fix when scoped:** subscribe a non-owner as public instead of refusing, which `broadcast.mts` already handles, and replace the test that asserts the 403 (`test/api.test.mts`).
- **Status:** ⚠️ Open — reproduced 2026-12-22. Scheduled in the traits-picker plan's step 4d-i, after NB-83.

### NB-83. Fields hidden from public viewers are still sent to them
- **Where:** `src/models/sanitization.mts` `sanitizeCharacterForRole` removes five fixed fields for the public role (`backupCode`, `playerId` and the deletion fields). It never reads the schema's `permissions`, so the fields marked `perm_private` (`public: NO`) in `src/models/character.mts` stay in: `player`, `talents`, `background.journal` (`open`, `done`, `rumours`), `background.notes`, `background.kinkList`, `equipment.assassin` and `equipment.inventory.home`. The bookkeeping fields `id`, `schemaVersion`, `created` and `lastModified` are marked `public: NO` as well and are also sent. `flags`, `specialAttacks` and `reactions` have no schema entry, so the schema says nothing about who may read them.
- **Impact:** Anyone who opens another player's sheet receives these fields in the `GET` response and in every live update, readable in the browser's network tab. `talents` are also drawn on the sheet: `public/components/talent-list.mjs` has no read check. The rest are not displayed, because they have no UI yet or because `equipment-list.mjs` checks `read` itself; its comment wrongly says the server strips them.
- **Fix when scoped:** strip every path the role may not read, derived from the schema rather than a second list, wherever `sanitizeCharacterForRole` is used. First make `id` and `lastModified` public-readable: the client matches characters by id, and the traits-picker plan orders revisions by the stamp (S4-16), so stripping either would stop live updates on public sheets. Give the three derived collections schema entries (S4-19). Then check that the public sheet still renders with those fields missing.
- **Status:** ⚠️ Open — confirmed 2026-12-22 by running the sanitizer for the public role and reading the components; not checked in the browser. Scheduled in the traits-picker plan's step 4d-i before opening the stream to signed-in non-owners (NB-82).

### NB-86. Duplicate catalog ids can stack learned effects or make weapon selection ambiguous
- **Where:** `src/models/reference-validation.mts` `checkTraits`, `checkTalents` and `checkWeapons` validate each entry independently. The equipment picker excludes owned ids, but that is a client convention only.
- **Impact:** repeated learned entries can stack grants. A queued removal or slot assignment by weapon id cannot distinguish two copies. The planned queue must not use a shifting array index as identity either.
- **Reproduction:** two novice `exceptional-attribute-quick` entries gave Quick +2 in the 2026-12-22 traits review. On 2026-12-27 an owner PATCH adding two copies of `test-weapon` beside `natural_weapon` returned 200; both persisted. The analogous talent path was identified by inspection.
- **Fix when scoped:** reject repeated ids within each of `traits`, `talents` and `equipment.weapons` on creation and on writes touching that collection. Upgrades replace an existing learned entry. This does not restrict multiple slots referencing one weapon or introduce inventory instance ids.
- **Status:** ⚠️ Open — reproduced for traits and weapons. Scheduled in the traits-picker plan's step 4a-i-c, before the client queue.

### NB-88. Parent-object PATCH skips nested field constraints
- **Where:** `src/models/validation.mts` `validateCharacterUpdate` checks the submitted field and affected cross-field hooks, not each supplied descendant's schema. This is distinct from write permissions (NB-48).
- **Impact:** the same input can be rejected as a leaf and persisted through its parent. On an isolated server, `background.age = -1` returned 422; `background = { age: -1 }` returned 200 and stored −1. An array also satisfies `typeof value === "object"`. XP now checks both merged leaves separately (NB-84).
- **Fix when scoped:** validate supplied descendants of object writes against their schemas, distinguishing arrays from objects and preserving nullable slots. Do not revalidate untouched recalc output. Coordinate with NB-48. NB-62 has the same root for `increment` and `push`: checking each touched leaf's merged value would fix both.
- **Status:** ⚠️ Open — reproduced 2026-12-28; only XP addressed with NB-84. Reopened 2026-12-28 with the user: scheduled in the Chunk I plan's step 3½.

### NB-48. Wholesale parent-object PATCH bypasses leaf-level write permissions
- **Where:** `src/models/validation.mts` `validateCharacterUpdate` / `src/models/schema-utils.mts` `isFieldWritable`.
- **Impact:** Writability is checked only for the PATCHed field path itself. A parent object field whose own permissions allow writing (e.g. `attributes`, `perm_default` owner-RW) accepts a wholesale object `set`, even though the leaves inside it are stricter (`attributes.primary.*` is `perm_attr` owner-RO; `primaryEffective` is server-controlled). An owner can thus rewrite base primaries by PATCHing `attributes` wholesale. The blast radius today is small: the exact-80 budget hook applies to the merged result regardless of which path was PATCHed, server-controlled / derived values are recomputed by recalc on save, and the userbase is trusted (ADR-003) — but it remains a permission-model hole: leaf-level read-only is advisory whenever a writable ancestor exists.
- **Fix when scoped:** enforce write permissions recursively for object-valued updates — either flatten object `set`s into leaf updates before validation, or walk the value's paths and check `isFieldWritable` per leaf (rejecting or stripping the read-only ones). Decide strip-vs-reject against how the client PATCHes composite objects (e.g. `portrait.crop`).
- **Status:** ⚠️ Open — surfaced 2026-08-08 while designing the merged-update validation pass (Phase 6 Chunk H.2). Not currently exploitable into invalid persisted state (budget hook + recalc cover the aggregates); sibling apps should not rely on leaf-level read-only until fixed. Reopened 2026-12-28 with the user: scheduled in the Chunk I plan's step 3½.

### NB-62. PATCH `increment` and `push` validate the operand, not the result
- **Where:** `src/types.mts` `UpdateOperation` (`"set" | "increment" | "push"`); `src/models/validation.mts` `validateCharacterUpdate`, whose per-field `validateFieldValue(field, value, merged)` validates the **operand**; `src/models/schema-utils.mts` `applyFieldUpdate`, which computes `increment` as `(current || 0) + value` (so a string field concatenates) and replaces a non-array field with `[]` before a `push`; `public/api.mjs` `patchCharacter` documents updates as `{ field, value }` only.
- **Impact:** Probe 2026-12-19 against a character with `experience: { total: 50, unspent: 50 }`: `increment` of `experience.unspent` by −10 and by −60 → `experience.unspent:VALIDATION: Minimum value is 0`; by +10 → accepted. `push` of one trait object → `traits:VALIDATION: Expected array, got object`. Relative updates can therefore only grow a number and cannot append a single element, which rules out merge-safe XP deltas (NB-60 option b) and per-entry trait add / remove. The operand check was recorded as a deliberate XP guard in the resolved NB-36 audit, so a fix has to keep that guard's purpose (no negative balance) by checking the merged value instead. The result is never checked against the field's schema either, so both operations can store what a `set` is refused: a primary above 15, a name over 16 characters, an array in a string field. XP is the exception: the merged pass re-checks both XP leaves and the ceiling (NB-84). The SPA never sends `operation`, so only direct API calls reach this.
- **Reproduction:** 2026-12-28, isolated server. A DM `increment` of `attributes.primary.strong` by 10, with `cunning` and `discreet` set to 5 to keep the 80 budget, returned 200 and stored 20; the same batch with a `set` to 20 returned 422 (`Maximum value is 15`). An owner `increment` of `characterName` by `"Abcdefghijklmno"` stored the 22-character `TestaraAbcdefghijklmno`. An owner `push` of `"Harbor"` onto `location` stored `["Harbor"]`. A `push` onto `experience.unspent` returned 422.
- **Fix when scoped:** check each touched leaf's merged value against its schema instead of the operand (the merged-state pass already catches a negative balance; NB-88 needs the same check for parent writes), accept `increment` only on number fields and `push` only on array fields, and validate a `push` operand against the array's element shape. If option b of NB-60 is not chosen, dropping both operations from the PATCH API is simpler; if it is, document `operation` in the client helper.
- **Status:** ⚠️ Open — usability confirmed by probe 2026-12-19, integrity gap reproduced 2026-12-28. Revisit with the NB-60 policy, or sooner if a sibling app starts sending `operation`. Reopened 2026-12-28 with the user: the integrity half is scheduled in the Chunk I plan's step 3½. Whether the two operations stay in the API is decided with NB-60 in the architecture review (Phase 6 Chunk J.0).

### NB-89. A soft-deleted character is hidden from GET but not from PATCH, the live stream or recovery
- **Where:** `src/routes/handleUpdateCharacter.mts` checks ownership without the deletion check used by `src/middleware/characterPermissions.mts` for GET and portrait access. `src/routes/handleStreamCharacter.mts` and `src/routes/handleRecover.mts` do not check it either (widened 2026-12-28).
- **Impact:** after owner DELETE returned 200, the owner's GET returned 404 but PATCH returned 200 and persisted a new `location`. A stale sheet can thus edit a character no longer visible to the player. On an isolated server the same day, an anonymous request for the deleted character's stream returned 200, and `POST /recover` returned the character with `deleted: true` (recovery may be intended). By reading: soft deletion sends open streams an ordinary update, and the public payload drops the `deleted` flag, so a public viewer is never told.
- **Fix when scoped:** treat a soft-deleted character as missing for everyone but the DM, decided by one shared access function for GET, PATCH and the stream. PATCH applies it to the locked read, including a write queued behind deletion. Decide separately whether recovery may still return it. Check in-flight portrait uploads separately.
- **Status:** ⚠️ Open — reproduced 2026-12-28. Reopened 2026-12-28 with the user: scheduled in the traits-picker plan's step 4d-i (S4-20).

### NB-93. Array fields have no rules for their elements
- **Where:** array fields in `src/models/character.mts`; `src/models/schema-utils.mts` `validateFieldValue` checks only that the value is an array and applies `max` to numbers alone. `src/models/reference-validation.mts` covers `traits`, `talents`, `rituals` and `equipment.weapons`; `effects` has its own boundary (NB-35). Every other list is unchecked.
- **Impact:** any element is stored. On an isolated server, owner PATCHes of `background.notes = [1, { "x": 1 }, null]` and `affiliations = [42, "x"]` returned 200 and persisted, and five `equipment.runes` were accepted although the schema says `max: 3`. The coming notes and affiliations editors would have to render whatever is there.
- **Fix when scoped:** let an array field declare a rule for its elements, and read `max` on an array as its length limit. Apply both on creation and update, in the same walk that fixes NB-88 and NB-62.
- **Status:** ⚠️ Open — reproduced 2026-12-28. Scheduled in the Chunk I plan's step 3½, before the editors in its step 4.

## DEFERRED — Track for later, not currently scoped

### NB-90. Concurrent writers to different characters can publish an older index last
- **Where:** `src/models/storage.mts` `saveIndex` publishes one shared `index.json` under independent per-character locks.
- **Impact:** a later rename of an earlier snapshot can roll back another character's index changes on disk. The in-memory index stays current until restart. In isolated storage, pausing A's index rename, renaming B to `Second` and then releasing A left `Second` in B's file but `Testara` in its index entry.
- **Fix when scoped:** serialize index snapshot and publication across ids without serializing independent character files. Exercise reverse completion order, failed publication and restart.
- **Status:** ⏸️ Deferred — reproduced 2026-12-28 with a gated `fs.rename`. Whole-file publication (NB-85) alone does not order snapshots. Decision scheduled for the architecture review (Phase 6 Chunk J.0); fix before Phase 7, where the bot reads `index.json` directly (2026-12-28).

### NB-91. One damaged character file breaks both character lists
- **Where:** `src/models/storage.mts` `getCharactersByPlayer` and `getAllCharacters` call `getCharacter` in a loop; it throws `StorageError` for a file it cannot read or parse.
- **Impact:** one bad file takes the whole dashboard down for its owner and for the DM. On an isolated server, malformed JSON in one of the owner's files made the owner list and the DM list return 500, while another character's sheet still answered 200. This is a regression from the NB-85 fix: `getCharacter` used to return `null` for any failure and the lists skipped it. The strict single-character read is right; the lists should not inherit it.
- **Fix when scoped:** skip the damaged file in both lists and log its id, ideally telling the caller that something was left out. `scripts/hard-delete.mts --orphan-portraits` uses `getAllCharacters` as its list of live ids, so it must not treat a skipped character as gone and delete its portrait.
- **Status:** ⏸️ Deferred — reproduced 2026-12-28. Decision scheduled for the architecture review (Phase 6 Chunk J.0); fix before Phase 7 (2026-12-28).

### NB-92. A damaged or missing `index.json` is replaced with an empty one at startup
- **Where:** `src/models/storage.mts`, the index load at module level: its `catch` treats every failure as "no index yet" and saves an empty index over the file.
- **Impact:** every character disappears from the lists and can no longer be recovered by backup code, although the character files are intact and still open by direct link. Reproduced in isolated storage: with one character file and a truncated `index.json`, both lists came back empty after startup, a direct read still worked, and the file on disk was now an empty index. By reading: running `scripts/hard-delete.mts --orphan-portraits` in that state would delete every portrait.
- **Fix when scoped:** the index holds nothing the character files do not, so rebuild it from them when it is missing or damaged, or on every start. The second option would also remove the stale index NB-90 leaves after a restart.
- **Status:** ⏸️ Deferred — reproduced 2026-12-28. Decision scheduled for the architecture review (Phase 6 Chunk J.0); fix before Phase 7, where the bot reads `index.json` directly (2026-12-28).

### NB-87. Backup restore bypasses the storage write path
- **Where:** `src/lib/backup.mts` `restoreCharacterBackup` (DM endpoint `POST /api/v1/backups/restore` in `src/app.mts`) copies the snapshot over the live character file with `fs.writeFile`.
- **Impact:** the write is not published whole, so a concurrent reader can get a 500 for a partial file (NB-85 fixed this for creation and updates only). It takes no write lock, so it can interleave with an update to the same character. It keeps the snapshot's older `lastModified`, so once clients order revisions by that stamp (traits-picker decision S4-16) an open sheet would ignore the restored character. It leaves the index unchanged when the snapshot's name, owner, backup code or deletion state differ, and it notifies no SSE subscriber. Nothing tests it.
- **Fix when scoped:** restore through the domain layer as a locked whole-character replacement: publish through storage, restamp `lastModified` past the stored stamp, refresh index metadata and broadcast. Reject a snapshot that does not parse instead of writing it live.
- **Status:** ⏸️ Deferred — confirmed by reading 2026-12-27. Restore is DM-only and unused before launch; fix before backups are relied on. Decision scheduled for the architecture review (Phase 6 Chunk J.0); fix before Phase 7 (2026-12-28).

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
- **Status:** ⏸️ Deferred — currently relies on author discipline + downstream symptoms. Promote to MEDIUM if authoring bugs start reaching production. Decision scheduled for the architecture review (Phase 6 Chunk J.0) (2026-12-28).

### NB-63. The server does no XP pricing or creation-budget enforcement
- **Where:** `src/models/character.mts` `experience.*` (range checks only); `src/models/validation.mts` `skipOnCreation` (the owner may seed `experience.total` / `experience.unspent`); `traits` / `talents` are owner-writable.
- **Impact:** Probe 2026-12-19: creation accepts `{ total: 9999, unspent: 9999 }`, `{ total: 50, unspent: 9999 }` and three master traits with `unspent: 0`; an owner PATCH sets `unspent` above `total` and writes `traits` without any charge. The ledger is client arithmetic under the ADR-003 posture, by design. The `unspent ≤ total` ceiling planned for step 3 of the picker plan narrows the hole only: the owner can still raise `total`, and the creation tier ceiling is enforced by the client alone.
- **Fix when needed:** catalog-aware server-side pricing and budget validation, if the userbase stops being trusted — the rewrite the picker plan deliberately avoids.
- **Status:** ⏸️ Deferred — accepted risk (ADR-003); revisit with NB-60 if that assumption changes.
