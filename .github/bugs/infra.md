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

### NB-61. Whole-snapshot write after an unlocked read may clobber concurrent edits to other fields
- **Where:** `src/routes/handleUpdateCharacter.mts` reads the character (`getCharacter`), validates asynchronously (catalog-reference checks await cached loads), applies the updates to a clone and passes the **whole clone** to `updateCharacter`; `src/models/storage.mts` `updateCharacter` then `deepMerge`s that snapshot over the freshly read file inside the per-character lock.
- **Impact (suspected):** the lock serializes the final read-merge-write, not the handler's earlier read. Two overlapping PATCHes to *different* fields (a DM `experience.total` and an owner `location`) can start from the same pre-image, and the second to reach the lock writes its stale copy of the first one's field back. NB-60 is the same-field conflict; this one bites even when the clients touch disjoint fields. The window is the async gap between read and write, so it may be rare. The docs that credit the domain layer with "the write lock" (AGENTS.md, architecture.md, ADR-013's layer table) were amended 2026-12-19 to say what the lock covers.
- **Confirm / deny by:** an integration test over the real handler (`startTestServer`) that holds the first PATCH between its read and its write (a mocked slow `validateCatalogRefs`), fires a second PATCH on a different field, then asserts both fields persisted; plus the same pair fired concurrently without the hook, N times, to see whether it reproduces unaided.
- **Fix if confirmed:** read, validate and apply inside the write lock, or re-read inside the lock and replay only the validated `updates` onto the fresh copy instead of merging a whole snapshot.
- **Status:** 🔍 Suspected — from reading 2026-12-19; not reproduced.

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
