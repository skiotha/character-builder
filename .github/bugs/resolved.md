# Bug Tracker — Resolved (archive)

> Closed bugs from both [`engine.md`](engine.md) and [`infra.md`](infra.md),
> kept so that `NB-<n>` citations in code still resolve after a fix ships.
> Ordered by id. See [`README.md`](README.md) for the scheme and the
> move-on-close procedure. Do **not** delete entries — they explain why the
> code looks the way it does.

### NB-1. Entire rules engine uses `Record<string, unknown>` instead of typed `Character`
- **Domain:** engine
- **Where:** `src/rules/derived.mts`, `src/rules/attributes.mts`, `src/rules/applicator.mts`
- **Impact:** All TypeScript interfaces from rpg-types.mts provided zero compile-time safety in the rules engine. Every property access was an unsafe cast chain. Schema changes broke silently at runtime.
- **Fix:** ADR-010 — pipeline operates on typed `Character` state. Functions receive typed sub-structures (`PrimaryAttributes`, `Combat`, etc.), not opaque records.
- **Status:** ✅ Resolved — Phase 6 Chunk C (2026-04-24). The engine rewrite landed the typed pipeline; every later chunk built on it.

### NB-2. No guaranteed effect ordering — numeric priority is insufficient
- **Domain:** engine
- **Where:** `src/rules/derived.mts` — `allEffects.sort((a, b) => (a.priority || 10) - (b.priority || 10))`
- **Impact:** Modifier math has strict ordering requirements: setBase MUST run before addFlat, addFlat before multiply, multiply before cap. The old system relied on data authors setting the right priority number; wrong priority = silent math errors.
- **Fix:** ADR-010 + ADR-015 — explicit phase ordering; `priority` field dropped entirely.
- **Status:** ✅ Resolved — Phase 6 Chunk C (2026-04-24). Phase-ordered pipeline shipped; the last vestige (`RawEffect.priority`) was deleted in Chunk H.1 (2026-08-07).

### NB-3. Dotted-path string targeting is fragile
- **Domain:** engine
- **Where:** `src/rules/applicator.mts` — `applyEffect(character, targetPath, modifier)`, effect data used `"attributes.secondary.defense"` strings
- **Impact:** Couldn't be validated at compile time; broke silently on field renames; required untyped `getNestedValue`/`setNestedValue` traversal.
- **Fix:** ADR-015 — typed discriminated-union targets (`{ kind: 'secondary', stat: 'defense' }`): exhaustive switch/case, refactor safety, autocomplete. Schema paths remain strings for UI data binding (ADR-009) — different concern, as planned.
- **Status:** ✅ Resolved — Phase 6 Chunk C (2026-04-24). Typed `EffectTarget` union shipped; the dotted-path reject special-case was trimmed in Chunk H.1.

### NB-4. Magic `"rules."` prefix convention for setBase detection
- **Domain:** engine
- **Where:** `src/rules/derived.mts` — `effect.target?.startsWith("rules.")` + `target.split(".")[1]`
- **Impact:** Undocumented convention baked into the implementation; only worked for secondary attribute overrides.
- **Fix:** ADR-010 + ADR-015 — setBase is an explicit phase on typed targets, not a prefix pattern.
- **Status:** ✅ Resolved — Phase 6 Chunk C (2026-04-24). No string prefix parsing remains in the engine.

### NB-5. Dual/triple effect sources with no unified collection
- **Domain:** engine
- **Where:** `src/rules/derived.mts` — three separate code paths: `character.effects[]` filtered inline, ability/spell effects unimplemented, equipment effects handled separately in `applyEquipmentBonuses()`
- **Impact:** Effects from different sources were processed at different pipeline points with different logic; no single place where "all effects on this character" was visible.
- **Fix:** ADR-010 — explicit `collectAllEffects()` step merging all sources into a single typed array before pipeline processing.
- **Status:** ✅ Resolved — Phase 6 Chunk C (2026-04-24) shipped `collectAllEffects()`; Chunk G.1 (2026-07-04) wired the trait/talent catalog data through the registry loader, completing the unified collection.

### NB-6. Applicator uses wrong modifier verb names
- **Domain:** engine
- **Where:** `src/rules/applicator.mts` — `case "add"` / `case "mul"` / `case "set"`
- **Impact:** Misaligned with the canonical spec (`setBase`/`addFlat`/`multiply`/`cap`); data using canonical names fell through to the `default` case (no-op).
- **Fix:** Renamed in the Chunk C applicator rework; reference data aligned in bulk in Chunk F.
- **Status:** ✅ Resolved — Phase 6 Chunks C (engine verbs, 2026-04-24) + F (data alignment). The legacy `add`/`mul`/`set` reject special-cases were trimmed in Chunk H.1 (2026-08-07); no legacy verb handling remains under `src/rules/`.

### NB-7. `deriveCombat()` buried inside `enforceConsistency()`
- **Domain:** engine
- **Where:** `src/rules/derived.mts` — enforceConsistency() does: clamp toughness, reset negative XP, filter expired effects, ensure equipment defaults, AND derive combat
- **Impact:** Conceptually distinct pipeline stages tangled in one function. Hard to test and debug individually.
- **Fix:** Separate into distinct pipeline stages per ADR-010.
- **Status:** ✅ Resolved — Phase 6 Chunks C + E. `recalculate()` now invokes `deriveCombatSlots(result, effects)` as its own pipeline stage (separate from `enforceConsistency`, which is reduced to XP + equipment defaults).

### NB-8. `deriveCombat()` only reads first weapon, no dual-wield
- **Domain:** engine
- **Where:** `src/rules/derived.mts` — `const primaryIndex = weaponSlots[0]`
- **Impact:** Characters with dual-wield weapons won't get correct bonusDamage.
- **Fix:** Subsumed by per-slot fanout in ADR-014 — `combat.carried` is `[Slot|null, Slot|null, Slot]` and each populated slot independently produces an attack profile, replacing the `weapons[]` index list.
- **Status:** ✅ Resolved — Phase 6 Chunk D. `combat.carried` is now `[Slot|null, Slot|null, Slot]` and `deriveCombat` synthesises a per-slot profile for every populated slot (ADR-014).

### NB-9. `bonusDamage` always empty / `attackAttribute` hardcoded to "accurate"
- **Domain:** engine
- **Where:** `src/rules/derived.mts` — `combat.bonusDamage = combat.bonusDamage || []`
- **Impact:** No ability-driven bonus damage or attack attribute override.
- **Fix:** Per-slot fanout (Chunk D) populates these from each slot's weapon and from `{ kind: "combat", field: "bonusDamage" / "attackAttribute" }` effects (Chunk E wires the ability data).
- **Status:** ✅ Resolved — Phase 6 Chunks D + E. Per-slot `attackAttribute`/`baseDamage`/`bonusDamage` are derived from the slot's weapon and from typed `combat`-targeted effects with `WeaponPredicate` routing. `attackAttribute` accepts `setBase` only; `baseDamage`/`bonusDamage` accept `addFlat`/`multiply`/`cap` (parser-enforced).

### NB-10. `effects.mts` and `registry.mts` are empty files
- **Domain:** engine
- **Where:** `src/rules/effects.mts`, `src/rules/registry.mts`
- **Impact:** Placeholder files with no implementation. Effect resolution and ability lookup didn't exist yet.
- **Fix:** Populated during the Phase 6 engine work.
- **Status:** ✅ Resolved — Phase 6 Chunks C + G.1. `effects.mts` carries the collection/normalization/deserialization layer (Chunk C, 2026-04-24); `registry.mts` carries the production `loadRegistry()` catalog loader (Chunk G.1, 2026-07-04). Both fully implemented.

### NB-11. `xp.mts` was a comment only + premature XP logic in validation
- **Domain:** engine
- **Where:** `src/rules/xp.mts` (deleted), `src/models/validation.mts` (cleaned)
- **Impact:** `xp.mts` contained only a 5-line comment. `validateCharacterUpdate` had two XP-related blocks: a fully commented-out `increment` block (dead code) and an active `push` XP check that was reachable but premature — it assumed `trait.cost` was `number[]`, blindly indexed `[0]`, and had no corresponding XP deduction after validation passed.
- **Fix:** Both blocks removed in Phase 5 Session 1. `xp.mts` deleted. XP validation will be rebuilt properly in Phase 6 with typed effects.
- **Status:** ✅ Resolved — Phase 5 Session 1 (2026-04-16)

### NB-12. No evaluation engine for conditional effects (Tier B)
- **Domain:** engine
- **Where:** Planned in deferred-tasks §1.3 (Tier B vocabulary definition)
- **Impact:** Many abilities have conditions ("when wielding heavy weapons", "when wearing no armor"). These remain text-only without a condition evaluator.
- **Status:** ✅ Resolved by decision (2026-09-01, Chunk H.4 sweep) — character-state condition evaluation is deliberately **out of engine**: the engine derives permanent character state; temporary/situational state is owned by sibling apps (`ES §out-of-engine`). Equipment-state conditions DID ship typed (`ArmorCondition` gating, `WeaponPredicate` routing — ADR-015). The one surviving conditional thread — weapon-conditional `secondary` bonuses — is tracked by NB-34.

### NB-13. Effect data in reference files is free-text, not normalized
- **Domain:** engine
- **Where:** `reference/abilities.en.json`, `reference/spells.en.json` — ~654 tier effects
- **Impact:** The engine couldn't process any ability effect until normalization was done.
- **Fix:** Chunk F bulk normalization — catalogs author canonical typed `effects[]` (tier A/B/C, typed `target`/`modifier`, `appliesTo`, promoted actions) consumed directly by the pipeline.
- **Status:** ✅ Resolved — Phase 6 Chunk F (bulk normalization; post-pass amendment items completed 2026-05-19). Shape enforced since by `test/rules/reference-lint.test.mts` (Chunk G.1).

### NB-15. XP check in validateCharacterUpdate is unreachable and architecturally wrong
- **Domain:** infra
- **Where:** `src/models/validation.mts` lines ~178-194
- **Impact:** Three stacked bugs: (a) `validateFieldValue` rejects the push value first (type mismatch: object vs "array"), so code never reaches XP check; (b) reads `trait.cost[0]` always — no tier awareness (novice=10, adept=20, master=30); (c) trait objects have no `cost` property — costs come from reference data. Additionally, XP validation belongs in the RPG rules layer, not generic validation.
- **Fix:** Removed both XP blocks from validation.mts. Will be rebuilt in Phase 6 with typed effects.
- **Status:** ✅ Resolved — Phase 5 Session 1 (2026-04-16). Removal complete. Phase 6 will implement properly.

### NB-16. `generateDefaultCharacter` leaks serverControlled defaults
- **Domain:** infra
- **Where:** `src/models/schema-utils.mts` — empty if-block without `continue`
- **Impact:** `schemaVersion` (serverControlled + has default) appeared in generated character.
- **Fix:** Added `continue` after the SERVER_CONTROLLED_FIELDS check. `schemaVersion` now stamped in `createCharacter()` service.
- **Status:** ✅ Resolved — Phase 5 Session 1 (2026-04-16).

### NB-17. `validateRPGRules` accepts under-budget attribute totals
- **Domain:** infra
- **Where:** `src/models/schema-utils.mts` — `validateRPGRules()`
- **Impact:** Characters could be created with unused attribute points.
- **Fix:** Split into two checks: over-budget (> 80) and under-budget (< 80) with distinct error messages.
- **Status:** ✅ Resolved — Phase 5 Session 1 (2026-04-16).

### NB-18. Crash on undefined effect target
- **Domain:** engine
- **Where:** `src/rules/derived.mts` line ~57 — `applyEffect(result, effect.target!, effect.modifier)`
- **Impact:** Guard `!effect.target?.startsWith("rules.")` evaluates `true` when `target` is `undefined`. The `!` non-null assertion then passes `undefined` to `applyEffect` → `getNestedValue(char, undefined)` → `undefined.split(".")` → runtime `TypeError` crash.
- **Fix:** `effect.target` guarded before `applyEffect`; non-null assertion removed. Residual `setBase` `split(".")[1]!` is safe today (only entered when `target.startsWith("rules.")`) and TODO-marked for removal alongside ADR-015 typed targets in Phase 6 Chunk C.
- **Status:** ✅ Resolved — Phase 5 Session 4 (2026-04-19). Regression tests in `test/rules/derived.test.mts`.

### NB-19. rpg-types `EffectModifier.value: number` is wrong for setBase
- **Domain:** engine
- **Where:** `src/rpg-types.mts` `EffectModifier` interface — `value: number`
- **Impact:** `setBase` effects carry attribute-name strings (e.g., `"discreet"`), not numbers. The type lied; code trusting it for setBase values got wrong results silently.
- **Fix:** ADR-010 / ADR-015 — per-phase modifier shapes; `setBase` carries a primary-attribute name by type.
- **Status:** ✅ Resolved — Phase 6 Chunk C (2026-04-24). Typed per-phase `EffectModifier` shipped with the pipeline rewrite.

### NB-20. Rules modules bypass rpg-types interfaces entirely
- **Domain:** engine
- **Where:** `src/rules/applicator.mts` defined a local `Modifier` with `value: unknown`; `src/rules/derived.mts` defined a local `RuleEffect`. Neither imported from `rpg-types.mts`.
- **Impact:** Two parallel type hierarchies that could diverge; the shared types provided zero compile-time safety in the engine.
- **Fix:** Chunk C rewrite — the engine consumes the canonical `rpg-types.mts` shapes.
- **Status:** ✅ Resolved — Phase 6 Chunk C (2026-04-24). The parallel local hierarchies are gone. Discovered in Phase 4 Session 4 testing.

### NB-21. Double toughness clamping (redundant logic)
- **Domain:** engine
- **Where:** `src/rules/derived.mts` — `clampValues()` clamped `toughness.current` to `[0, max]`, then `enforceConsistency()` did the exact same clamping again.
- **Impact:** Wasted cycles; confused readers about which stage "owns" clamping.
- **Fix:** ADR-010 pipeline separates the stages; clamping has a single home in `clampValues()`.
- **Status:** ✅ Resolved — Phase 6 Chunk C (2026-04-24) removed the duplicate; `enforceConsistency()` itself was deleted in Chunk H.1 (2026-08-07, NB-36). Discovered in Phase 4 Session 4 testing.

### NB-22. Nested effects on RuleEffect never unwound
- **Domain:** engine
- **Where:** `src/rules/derived.mts` — the old `RuleEffect` type had an `effects?` sub-array that `recalculateDerivedFields` never recursed into.
- **Impact:** Any effect carrying child effects was silently ignored.
- **Fix:** The Chunk C type redesign removed the possibility instead of adding recursion: `ResolvedEffect` has no nested `effects[]` sub-array, so `collectAllEffects()` is flat by construction.
- **Status:** ✅ Resolved — Phase 6 Chunk C (2026-04-24). Discovered in Phase 4 Session 4 testing.

### NB-23. `attackAttribute` `||` operator prevents effect overrides
- **Domain:** engine
- **Where:** `src/rules/derived.mts` — `deriveCombat()` — `combat.attackAttribute = combat.attackAttribute || "accurate"`
- **Impact:** If an effect sets `combat.attackAttribute` to `""` or `0` (falsy but intentional), the `||` operator overwrites it with `"accurate"`. More importantly, this runs AFTER the effect pipeline, so any effect that DID set the attribute gets overwritten if the field already has a truthy value from character data.
- **Fix:** Subsumed by per-slot fanout in ADR-014 — each populated slot contributes its own attack profile, with `attackAttribute` defaulting from the weapon and overridable via `{ kind: "combat", field: "attackAttribute" }` effects.
- **Status:** ✅ Resolved — Phase 6 Chunk D. `combat.attackAttribute` no longer exists at the top level; per-slot inner field is recalc-derived from the slot's weapon. The `||` fallback is gone.

### NB-24. CORS: `Access-Control-Allow-Origin: *` hardcoded
- **Domain:** infra
- **Where:** `src/app.mts` `handleApi()` line ~186
- **Impact:** ADR-007 requires strict origin whitelist. Current `*` allows any origin.
- **Status:** ✅ Resolved — Phase 5 Session 3 (2026-04-18). New `src/lib/cors.mts` with `applyCors(req,res)` and env-driven `CORS_ORIGINS`. Replaces `*` wildcard with origin reflection for whitelisted origins. Always sets `Vary: Origin`. No `Access-Control-Allow-Credentials`. Applied in `handleApi` and `handleStreamCharacter`. Production env file added (`config/nagara.production.env`).

### NB-25. Portrait upload has zero auth checks
- **Domain:** infra
- **Status:** ✅ Resolved — Phase 5 Session 2. Added `src/routes/portraitRoutes.mts` wrapping `handleUploadPortrait` with `withCharacterPermissions`; handler rejects role `"public"`. Also fixed `finally { return true }` swallow-bug in close-handler — now explicit per-path returns.

### NB-26. SSE stream auth commented out + unsanitized broadcast
- **Domain:** infra
- **Status:** ✅ Resolved — Phase 5 Session 2. (a) 401/403 blocks uncommented in `handleStreamCharacter.mts`; query-param auth (`?playerId` / `?dmId`) used since EventSource can't set headers. (b) `broadcast.mts` now sanitizes per subscriber via `sanitizeCharacterForRole`, and `sanitizeCharacterForRole` itself was fixed to clone-then-delete (previously mutated input).

### NB-27. Inconsistent sanitization — only GET single character sanitizes by role
- **Domain:** infra
- **Status:** ✅ Resolved — Phase 5 Session 2. Sanitization applied to:
  - `handleGetCharacters.mts`: DM list → `"dm"`, player list → `"owner"`, both additionally strip `backupCode` regardless of role (never needed in lists).
  - `handleUpdateCharacter.mts`: response sanitized for `userRole` before 200.
  - `app.mts` recover endpoint: sanitized for `"owner"` (client used backup code, retains `playerId` for session binding).
  - `broadcast.mts`: per-subscriber sanitization based on `client.isDM` / `client.playerId === characterData.playerId`.
  - POST create still returns `backupCode` (owner needs it on first creation).

### NB-28. `handleGetCharacters` TODO: "disable dm handling" — incomplete refactor
- **Domain:** infra
- **Status:** ✅ Resolved — Phase 5 Session 2. Removed stale `@TODO` comment, fixed "handing"→"handling" typo. DM path kept (auth-gated); sanitization from NB-27 fix addresses the data exposure concern.

### NB-29. Recovery endpoint: weak backup code keyspace + no rate limiting
- **Domain:** infra
- **Where:** `src/lib/utils.mts` `generateBackupCode()` — 6 adjectives × 6 nouns × 900 numbers = **32,400 combinations**. `src/app.mts` line 325 — `POST /api/v1/recover` has no rate limiting or lockout.
- **Impact:** Low given ADR-003 trusted userbase, but the keyspace is brute-forceable (~32K combinations, no throttle). A simple script could recover any character by name + enumeration.
- **Fix:** (a) Keyspace expanded to 22 × 22 × 10 000 ≈ 4.84M combinations. (b) `/recover` extracted to `src/routes/handleRecover.mts` and gated by an in-memory `createRateLimiter` (5/min) on **two** independent buckets — lowercased character name and `req.socket.remoteAddress` — with a 429 + `Retry-After` response on overflow. New `src/lib/rateLimit.mts` factory; `__resetRecoveryRateLimiters` test export. Old codes still resolve (forward-only format).
- **Status:** ✅ Resolved — Phase 5 Session 5 (2026-04-21). Tests in `test/rate-limit.test.mts` and `test/api.test.mts`.

### NB-30. Duplicate `updateCharacter` — service vs storage (ADR-013)
- **Domain:** infra
- **Where:** `src/models/index.mts` `updateCharacter` and `src/models/storage.mts` `updateCharacter`
- **Impact:** Two implementations with different semantics — storage uses `skipUndefined: true` and conditional index update; service version doesn't. `handleUploadPortrait` uses the service version, exposing a latent `undefined`-clobbers-fields bug. Also no place for cross-cutting invariants (recalc, broadcast, write lock). Handlers/middleware import ad-hoc from either `#models` or `#models/storage`.
- **Fix:** ADR-013 — domain layer is the mutation gate. Single `updateCharacter` (storage version), domain wraps it with recalc + broadcast via DI factory `createCharacterService({ recalc, broadcast })`. Per-character write lock at storage. Handlers/middleware migrate from `#models/storage` to `#models`. Carve-outs: `lib/backup.mts`, code inside `models/`.
- **Status:** ✅ Resolved — Phase 5 Session 4.5 (2026-04-20). `createCharacterService({ recalc, broadcast, broadcastDeleted })` wired in `app.mts`. All handlers/middleware import from `#models` only. Per-character write lock + recalc + broadcast invariants live in the domain layer. Test suite covers the carve-outs.

### NB-31. `applyFlag`/quality mutators never reset derived set membership
- **Domain:** engine
- **Where:** `src/rules/applicator.mts` — `applyFlagSet`, `applyArmorQuality`, `applyWeaponQuality`.
- **Impact:** Each recalc clones the incoming `Character` via `structuredClone`, so the **previous** run's `character.flags` (and armor/weapon `qualities` set membership written by the engine) is carried forward. `applyFlag` only adds names from currently-live effects and only removes names when an effect with `modifier.type === "remove"` is present. If a trait/spell/effect that used to add a flag is unlearned or removed between saves, the flag is **never cleaned up** — it sticks on the character forever until something explicitly issues a `remove`.
- **Repro:** Save a character with trait A that adds `flag: darkvision` → `flags: ["darkvision"]`. Remove trait A. Save again. Expected: `flags: []`. Actual: `flags: ["darkvision"]`.
- **Fix (planned):** `derived.mts#recalculate` should reset all engine-owned set members at the start of the pipeline — `result.flags = []`, and (once Chunk E lands) the equivalent for armor/weapon qualities that are engine-contributed vs. authored on the equipment record. Needs care: equipment `qualities` that are intrinsic to the weapon/armor must *not* be wiped — only the engine-added overlay. Options: (a) track engine-added qualities in a separate derived set, (b) rebuild equipment `qualities` from `catalog qualities ∪ engine-added`, or (c) snapshot-diff.
- **Status:** ✅ **Resolved** — Phase 6 Chunk E (2026-04-25) closed the top-level half (`flags`, `specialAttacks`, `reactions` reset at the top of `recalculate()`) and per-slot `combat.carried[*]` rebuild. The remaining armor-overlay caveat closed in the Chunk F post-pass (Item 3, 2026-05-04): `applyArmorQuality` now writes the engine overlay to `ArmorPiece.qualitiesEffective` (a separate optional field) instead of mutating authored `qualities`, and `recalculate()` resets `qualitiesEffective` from `qualities` at the top of every pass. Authored `qualities` is never touched. See `test/rules/armor-overlay-leak.test.mts` for regression coverage.

### NB-32. Armor-side `appliesTo` / character-level effect gating ignored
- **Domain:** engine
- **Where:** `src/rules/applicator.mts` — `applyArmorQuality`, `apply{AddFlat,Multiply,Cap}` for `secondary` targets; reference data using `appliesTo: type=plug` etc.
- **Impact:** `appliesTo` (`WeaponPredicate[]`) only narrows per-slot **weapon** effects (ADR-015 §2). Armor-side `armorQuality` add/remove and character-level `secondary` effects had **no** gating mechanism: an `armorQuality` effect would fire on both `body` and `plug` regardless of intent, and an authored `appliesTo: type=plug` predicate (e.g. on Demiurge Hands) was a silent no-op (`plug` isn't a `WeaponPredicate.kind: "type"` value). Combat Oils Novice (`secondary.armor +4` only when an oiled piece is equipped) was likewise unauthorable.
- **Fix:** ADR-015 §3f — new `condition?: ArmorCondition[]` field on `ResolvedEffect`. AND-composed entries of kind `armorQuality | armorId | armorSlot | noArmor`. Accepted on `secondary` (character-level read) and `armorQuality` (per-piece read); parser strips with a warn elsewhere. Registry-synthesized `armorQuality` effects (per-piece quality registry expansion) are auto-stamped with `condition: [{ kind: "armorSlot", values: [<piece>] }]` so a body piece's quality can never bleed onto the plug. Audit lint requires `condition` on every non-registry `armorQuality` effect.
- **Status:** ✅ **Resolved** — Phase 6 Chunk F post-pass Item 3 (2026-05-04). 19 new tests in `test/rules/armor-condition.test.mts` + `test/rules/armor-overlay-leak.test.mts`. Authoring sweep applied to Soldier Adept, Demiurge Hands Novice/Master across `abilities.{en,ru}.json`.

### NB-36. `enforceConsistency()` may be fully redundant with schema/storage defaulting
- **Domain:** engine
- **Where:** `src/rules/derived.mts` — `enforceConsistency()` (now deleted). In-code anchor was `TODO(enforce-consistency-redundancy)`.
- **Impact:** Post-engine-rewrite the function was reduced to an XP non-negativity guard and equipment defaulting, both duplicating schema/storage-boundary responsibilities. Dead weight in the recalc pipeline, and it kept `recalculate` from being a pure derivation over its input (it silently "fixed" out-of-range XP instead of surfacing the bad write).
- **Fix:** Audited both responsibilities, closed the one real gap, deleted the function and its call site. (a) *Equipment defaulting:* `equipment.weapons` was already schema-defaulted at creation and `storage.updateCharacter`'s `deepMerge` preserves existing objects on partial updates; the audit's one real finding was that `equipment.armor.body` / `.plug` carried **no** schema default — the on-disk `armor: { body: null, plug: null }` creation shape was actually produced by `enforceConsistency`. Both fields gained `default: null` in `src/models/character.mts`, so the schema boundary now owns that shape. (b) *XP:* unreachable from the typed pipeline (no `EffectTarget` kind addresses `experience`; applicator write surface verified) and rejected at the API boundary (`min: 0` on `experience.unspent`; `increment` deltas are validated against the same bound; creation additionally runs the `validateRPGRules` negative-XP business rule). Residual caveat: an explicit `null` PATCH on object-typed parents (`equipment`, `attributes`, …) still passes the `typeof` type check — a systemic boundary gap that `enforceConsistency` neither prevented nor meaningfully repaired (it left a dangling own-slot `weaponIndex` behind); boundary null-rejection is scheduled into the Phase 6 Chunk H.2 validator work. Regression pin: `test/rules/derived.test.mts` now asserts recalc passes out-of-range XP through untouched.
- **Status:** ✅ Resolved — Phase 6 Chunk H.1 (2026-08-07). Surfaced 2026-05-23 during the docs-cleanup orphan-TODO sweep.

### NB-37. `src/rules/registry.mts` re-export shim may have outlived its purpose
- **Domain:** engine
- **Where:** `src/rules/registry.mts`, `src/rules/index.mts` (barrel), `src/app.mts`.
- **Impact:** The file was a 13-line re-export shim (types only). The `#rules` barrel already surfaced the registry types directly from `registry-types.mts`, so the shim was dead indirection with no functional role.
- **Fix:** Chunk G.1 landed the real trait/talent/quality loader (`loadRegistry`) inside `registry.mts`, so the file now earns its keep. The barrel exports `loadRegistry`; the vestigial type re-export was dropped from the shim.
- **Status:** ✅ Resolved — Phase 6 Chunk G.1 (2026-07-04). `registry.mts` holds `loadRegistry()` (fail-fast pre-deserialization at `DEFAULT_LOCALE`), wired into `src/app.mts` in place of the inline `emptyRegistry` stub.

### NB-38. Spell-tier `attackAttribute`: authoring spec and audit lint disagree
- **Domain:** engine
- **Where:** `docs/reference-authoring.md` §"Spell-tier extra fields (when the spell deals damage)" vs `scripts/audit-reference.mts` tier-root `attackAttribute` check. Root concept: the `character.magicAttribute` feature (per-character spell attack attribute, default `"resolute"`).
- **Impact:** Two canonical sources contradicted on whether a spell **tier** may carry its own `attackAttribute`. The authoring spec documented it as valid; the audit lint flagged it; the engine only ever read `character.magicAttribute`. Latent (zero tier-root `attackAttribute` in live `reference/spells.*`), so the risk was future drift, not a live bug.
- **Fix:** Chunk G.2 took path (a) — `character.magicAttribute` is authoritative. ADR-014 §5 retired the tier-level spell→action *promotion* entirely (spells declare explicit id'd `specialAttacks[]` / `reactions[]` arrays with numeric `damage`, per `docs/reference-authoring.md` §2 / §11), and the authoring spec's "Spell-tier extra fields" section was rewritten to drop tier-root `attackAttribute` and point at the explicit-array shape. The contradicting `scripts/audit-reference.mts` was retired in the same chunk (its checks now live in `test/rules/reference-lint.test.mts`), so the two sources can no longer disagree.
- **Status:** ✅ Resolved — Phase 6 Chunk G.2 (2026-07-10).

### NB-39. Slot-2 `own` quality has no registry-side check
- **Domain:** engine
- **Where:** `src/rules/registry.mts` `loadRegistry`, `test/rules/reference-lint.test.mts`.
- **Impact:** Schema validation asserted `combat.carried[2]`'s weapon carries `"own"`, but nothing asserted `"own"` is a registered quality id in `reference/qualities.<locale>.json`. Dropping it from the catalog would surface as a late per-recalc throw that looks like a recalc bug instead of a catalog bug.
- **Fix:** `loadRegistry` throws at startup if the quality registry lacks an `own` entry (NB-39 message); `reference-lint.test.mts` asserts the same at build time.
- **Status:** ✅ Resolved — Phase 6 Chunk G.1 (2026-07-04).

### NB-44. `secondary` + `setBase` has no primary-substitution mechanism
- **Domain:** engine
- **Where:** `src/rules/effects.mts` (`parseModifier`), `src/rules/applicator.mts` (`applySetBase`), `src/rules/derived.mts` (formula phase), `src/rules/setbase.mts` (`resolveSetBase`).
- **Impact:** The tracker claimed `parseModifier` rejects `setBase` on `secondary`, leaving "compute Defense from Discreet instead of Quick" unexpressible. This was **stale**: the mechanism already shipped with post-Chunk-F Item 5 (`resolveSetBase`, 2026-05-08). `parseModifier` accepts `secondary` + `setBase` (rejecting only `primary` and non-`attackAttribute` `combat`); `applySetBase` buckets secondary `setBase` candidates per stat; the formula phase resolves each via `resolveSetBase` (default-inclusive max-by-primary). The 4 cited entries (`smoke-and-mirrors.adept[0]`, `tactics.adept[0]`, `sixth-sense.adept[0]`, `dancing-weapon.master[1]`) resolve end-to-end once the trait registry feeds them (Chunk G.1).
- **Fix:** Corrected the record and removed the stale `scripts/audit-reference.mts` "setBase on secondary (rejected by parser)" finding; `test/rules/reference-lint.test.mts` accepts the pattern. Regression coverage: `test/rules/derived.test.mts` ("setBase override (typed)") and `test/rules/registry.test.mts` (real `smoke-and-mirrors.adept` Discreet-for-Defense).
- **Status:** ✅ Resolved — Phase 6 Chunk G.1 (2026-07-04). Was stale/misfiled; the feature shipped with Item 5.

### NB-45. `natural_weapon` schema default duplicates the catalog record (drift risk)
- **Domain:** infra
- **Where:** the hardcoded seed default for the own-slot anchor weapon (index 0 of `equipment.weapons`; the original filing's "weapons[2]" was an index slip) in `src/models/character.mts` / `generateDefaultCharacter`, plus a second copy in the `NATURAL_WEAPON` constant in `src/rules/derived.mts`, vs the canonical `natural_weapon` entry in `reference/weapons.<locale>.json`.
- **Impact:** Both copies were **hardcoded snapshots** of the `natural_weapon` catalog record — and had in fact already drifted (snapshots: damage 0, `["own"]`, name `natural_weapon`; catalog: damage 4, `["own", "short"]`, name `Natural Weapon`). Every catalog edit had to be mirrored by hand; a snapshot guard test caught drift at CI time but the single-source-of-truth violation remained.
- **Fix:** unified all copies onto the catalog. `loadRegistry` indexes `reference/weapons` into engine `Weapon` projections behind `Registry.lookupWeapon(id)` and fail-fasts at startup if `natural_weapon` is absent (mirroring the NB-39 `own`-quality check); the own-slot synthesis in `deriveCombatSlots` clones the registry record (the `NATURAL_WEAPON` constant is deleted); the inline schema default is removed and `generateDefaultCharacter` seeds `equipment.weapons` through a startup-injected lookup (`initDefaultSeeds({ lookupWeapon })`, wired in `src/app.mts` — models must not import `#rules` per ADR-013). The old snapshot guard test was replaced by a drift guard deep-equaling the creation seed against the projection of the real catalog record, plus a reference-lint anchor check (`weapons.<locale>` must define `natural_weapon`) and an API E2E assertion (created character's own slot derives `baseDamage: 4` with `short`).
- **Status:** ✅ Resolved — Phase 6 Chunk H.3 (2026-09-01). Surfaced 2026-06-20 during docs-cleanup D4b.

### NB-46. No request body size limits on any endpoint
- **Domain:** infra
- **Status:** ✅ Resolved — Phase 5 Session 3 (2026-04-18). New `src/lib/body.mts` with `readBody`/`readBodyBuffer` + `BodyTooLargeError`. Applied to all 6 body-reading sites (handleCreate, handleUpdate, multipart/parseImage, recover, backup-create, backup-restore). JSON limit: 1 MB, upload limit: ~21 MB. `BodyTooLargeError` → 413 response.

### NB-49. Own combat slot ignores the stored `weaponIndex` — only the first own-quality weapon is reachable
- **Domain:** engine
- **Where:** `src/rules/derived.mts` `deriveCombatSlots` — `ownIndex = weapons.findIndex(w => w.qualities.includes("own"))`, then `buildSlot(weapons, ownIndex, …)`. The stored `character.combat.carried[2].weaponIndex` was never read (the hand slots did read `existing[0|1].weaponIndex`).
- **Impact:** A validated own-slot write was silently discarded. `validateCombatCarried` accepts any own-quality weapon for the own slot (ADR-014; `ES §carried-slots`), the PATCH returned 200, and recalc then overwrote the slot with the first own-quality weapon in `equipment.weapons[]`. Since `natural_weapon` is permanently index 0, War Claws / Battle Heels could never occupy the own slot. Blocked the Chunk I weapons picker (own-slot select would visibly snap back). Hand slots were unaffected.
- **Repro (verified 2026-09-02):** weapons `[natural_weapon, two_handed_sword, war_claws]`; `PATCH combat.carried = [null, null, { weaponIndex: 2 }]` → 200; response `carried[2].weaponIndex === 0`.
- **Fix:** `deriveCombatSlots` resolves the own anchor in order: the stored `existing[2].weaponIndex` when it indexes an own-quality weapon → the first own-quality weapon (`findIndex`) → `natural_weapon` synthesis (unchanged). `ES §carried-slots` Engine bullet states the order. Tests: honored / not-own / out-of-range / missing stored index in `test/rules/combat.test.mts`; the repro as an API E2E in `test/api.test.mts` (test server now seeds `war_claws`). Fixed together with NB-50.
- **Status:** ✅ Resolved — Phase 6 Chunk I step ½ (2026-09-16). Filed 2026-09-02 during the Chunk I step-1 readiness review.

### NB-50. Per-field PATCH validators see the stored character, not the merged batch
- **Domain:** infra
- **Where:** `src/models/validation.mts` `validateCharacterUpdate` — the per-field loop called `validateFieldValue(field, value, character)` with the **stored** character as `allData`; the merged clone was only built afterwards for the cross-field / catalog pass.
- **Impact:** Any schema `validate:` hook that reads sibling fields evaluated against pre-PATCH state. Concrete case: `validateCombatCarried` checks `weaponIndex` range and the own-slot `own` quality against the stored `equipment.weapons[]`. A single atomic PATCH that removes a weapon and re-maps `combat.carried` in the same batch (the Chunk I picker contract) was validated as *new indices against the old array*. With the own slot at `natural_weapon` (index 0) this was coincidentally safe; once NB-49 let the own slot point at a later own-quality weapon, removing any lower-index weapon yielded a spurious 422 for a batch that is valid once merged.
- **Fix:** the merged clone is built **before** per-field validation — every permitted (non-FORBIDDEN) update is applied to `structuredClone(character)` and that clone is passed as `allData` to `validateFieldValue`; the same clone feeds the existing merged-state pass. An update whose apply throws (an earlier update in the batch replaced its parent with a primitive) is reported as a `VALIDATION` error rather than propagating. Tests in `test/validation.test.mts`: weapons shrink + carried re-map with a non-zero own index passes; the same carried tuple alone against the stored array fails; the primitive-parent batch is reported, not thrown.
- **Status:** ✅ Resolved — Phase 6 Chunk I step ½ (2026-09-16), same commit as NB-49. Filed 2026-09-02 during the Chunk I step-1 readiness review.

### NB-51. Fresh characters omit every schema field without a `default` — contract says `[]`
- **Domain:** infra
- **Where:** `src/models/schema-utils.mts` `generateDefaultCharacter`. The traversal only seeded `field.default` and recursed into `type: "object"`, so array / string fields with no `default` were skipped. On a fresh character that meant `traits`, `talents`, `rituals`, `traditions`, `effects`, `affiliations`, `location`, `portrait`, `background.notes`, `background.journal.*` and `background.kinkList` were all absent.
- **Impact:** Consumers had to guard every array and string read on a fresh character (a Lua `ipairs` or a bot-side `.length` hit `nil` / `undefined`). Client-side, an absent key never appeared in the state diff until the first PATCH created it.
- **Fix:** `generateDefaultCharacter` now:
  - seeds a fresh `[]` for every non-server-controlled `type: "array"` field without a `default`;
  - deep-clones authored defaults, so `combat.carried` is no longer shared by reference;
  - explicitly seeds the server-controlled portrait leaves, `portrait.path = ""` and `portrait.status = "unset"`.

  In the schema, `location` / `background.shadow` / `background.profession` gained `default: ""`. `portrait.crop` gained `type: "object"` so the traversal descends into it, and the crop and dimensions leaves gained numeric defaults. `traditions` is engine-derived now (`rpg-engine-semantics.md` ES §traditions), so `recalculate` writes it on every save.
  
  Existing development characters were wiped instead of migrated (pre-launch, no production data). Tests: the `generateDefaultCharacter` shape tests in `test/validation.test.mts`, and the minimal-body POST test in `test/api.test.mts`.
- **Status:** ✅ Resolved — catalog-picker step 1 (2026-10-24). Filed 2026-09-02 during the Chunk I step-1 readiness review.

### NB-69. Six catalog effects authored a bare-string `appliesTo: ["any"]` — skipped by the parser, and the obvious shape fix would have switched two armor bonuses off
- **Domain:** engine
- **Where:** `reference/abilities.{en,ru}.json` — `intrigues.novice[0]`, `beast-sense.adept[0]`, `beast-sense.master[0]`, `medic.adept[0]` (`combat` targets) and `berserk.adept[0]`, `soldier.novice[0]` (`secondary` `armor` targets). `parseAppliesTo` in `src/rules/effects.mts` skips a non-object entry; the catalog lint only inspected `quality` values, so nothing rejected the shape. Origin: commit `1cc962a` ("docs(rpg): update abilities reference data", 2026-05-14) bulk-rewrote exactly these six `"appliesTo": []` lines into `"appliesTo": ["any"]`; the four `combat` effects were then re-spelled `[{ "kind": "any" }]` as an interim step. A seventh redundant `"appliesTo": []` sat on `spirit-path.adept.effects[0]` (`secondary` `defense`) and an eighth `[{ "kind": "any" }]` on `dancing-weapon.master.effects[0]` (`combat` `attackAttribute`, harmless) — both in `spells.{en,ru}.json`, both from the same batch.
- **Impact:** (1) The registry logged six `[effects] Skipping non-object appliesTo entry` warnings at every start — its only startup warnings, which the playbook filed under "expected authoring noise" where a real one would have hidden. (2) An all-skipped predicate list is dropped, so the effects applied unconditionally — what the author meant, so derived numbers were right. (3) **Trap, observed 2026-12-19 by running the six through `collectAllEffects` in three shapes:** `{ kind: "any" }` parses cleanly and still applies on a `combat` effect, but on a `secondary` effect the NB-34 filter drops anything with a non-empty `appliesTo`, so `berserk.adept` (+4 armor) and `soldier.novice` (+2 armor) would have silently stopped applying. The parser was not at fault; the filter cannot tell an always-true predicate from a weapon-conditional one (ES §conditional-secondary). (4) Sibling apps received `["any"]` strings where their contract promises predicate objects.
- **Fix:** `appliesTo` deleted from all six effects, from the `spirit-path` leftover and from `dancing-weapon.master.effects[0]`, in both locales — the original `[]` was valid and only redundant, so omission is the right form (`matchesPredicates` treats an absent list as match-all, and an `appliesTo`-less `secondary` effect survives NB-34). The lint (`checkAppliesTo` in `test/rules/reference-lint.test.mts`, wired into `checkEffect` and `checkAction`) now rejects a non-object entry anywhere, and an always-true list (`[]` or only `{ kind: "any" }`) on a `secondary` effect. **Not** rejected: a real weapon predicate on a `secondary` effect — six effects (`oils`, `cloak-dance`, `staff-mastery` ×2, `double-strike`, `shields`) carry them on purpose as documentary data for sibling apps (NB-34). `docs/reference-authoring.md` §10 corrected (it claimed the parser strips `appliesTo` on the wrong targets with a warning; the effect is rejected and catalog load throws), and the playbook's "expected authoring noise" line dropped from both mirrors: a clean start logs no `[effects]` warning, so one means a catalog defect. Verified 2026-12-19: registry load 0 warnings; `berserk.adept` armor 4, `soldier.novice` armor 2, `intrigues.novice` still sets `attackAttribute`.
- **Status:** ✅ Resolved — catalog-picker step 3 (2026-12-19). Filed 2026-12-19 while preparing the step-3c formatter spec. The Soldier armor follow-up from the same survey is NB-70, resolved below.

### NB-70. Soldier novice's +2 armor applied to a character who wears no armor
- **Domain:** engine
- **Where:** `reference/abilities.{en,ru}.json` `soldier.novice.effects[0]` — `target: secondary.armor`, `addFlat 2`, no `condition`. The rank text says "Enhances any worn armor by one protection step" and the effect text "Any armor protects +d2 better".
- **Impact:** observed 2026-12-19 with `recalculate` on the real registry, no armor equipped: no trait → `armor` 0; `soldier` novice → `armor` 2. The rank describes an improvement to worn armor, so a character with nothing on should not gain armor from it. (`berserk.adept`'s "takes d4 less damage from all attacks" is unconditional by its text, so it is not affected.)
- **Fix:** the effect now carries `"condition": [{ "kind": "armorSlot", "values": ["body"] }]` in both locales. The engine evaluates it at character level (`matchesArmorConditions`, ES §armor-conditions): body slot filled → +2; nothing worn, or a plug alone → no bonus. Body-only was chosen over "any worn armor" (`["body", "plug"]`) on 2026-12-19: the base `armor` value comes from the body piece only (ES §secondaries), and the "+d2 per weight class" text (light 4 → 6, medium 6 → 8, heavy 8 → 10) describes body armor. Observed with the real registry across five equipment states under each gate before choosing. Test: `test/rules/registry.test.mts` "real catalog effects through recalculate" (no armor / plug alone → no bonus, body piece → +2). No `appliesTo` on it: an always-true list switches a `secondary` effect off (NB-34, NB-69).
- **Known edges, left as designed:** a body piece worth 0 armor (`battle_oils`) still counts as worn and gets +2; if the plug catalog later gains pieces with native mitigation, revisit whether `["body", "plug"]` is wanted.
- **Status:** ✅ Resolved — catalog-picker step 3 (2026-12-19). Filed 2026-12-19 while preparing the step-3c formatter spec.

### NB-71. Damage and armor fields have no stated unit, and armor has no flat field
- **Domain:** engine
- **Where:** `src/rpg-types.mts` (`CombatSlotField` comment, `CombatSlot.baseDamage` / `bonusDamage`, `secondary.armor`), `src/rules/derived.mts` (`buildSlot`, `applySlotPhases`, `applyNumericSlotField`), `reference/qualities.{en,ru}.json`, `docs/rpg-engine-semantics.md` §dice-conventions, `docs/reference-authoring.md`.
- **Impact:** Weapon damage and armor are **dice**, and the rules change them in four ways: a flat amount on the result (5 → 6), growth of the die (d8 → d10), an extra die rolled and added, and a swapped die. The user's convention (2026-12-22): `+dN` in passive prose is die growth, a bare `+N` is flat, extra dice are special attacks (`damageBonus`), and swapped dice are special attacks' own `damage`. The fields were never given matching units in any doc or type comment. Armor had no flat field, so `fortified` ("+1 modifier to all Armor checks") was added to the armor die as a face. Observed through `recalculate` on the real registry (halberd main-hand, staff off-hand, natural own): `bonusDamage` 1 / −2 / 0 with no trait (`deep_wounds`, `blunt`, none), Beast Sense adept 5 / 2 / 4, master 7 / 4 / 6; armor 4 → 5 with a `fortified` plug → 6 with Soldier novice → 7 with both.
- **Related drift (patched in ADR-016):** ADR-016's context and `done/phase6-chunkF-prereqs-plan.md` said `deep_wounds` adds `+1` to `baseDamage`; the registry authors `combat.bonusDamage`, which is the right field for a flat amount. The ADR carries an amendment note.
- **Fix:** `baseDamage` and `armor` count faces after growth, `bonusDamage` and the new derived `bonusArmor` modify the roll result. `fortified` targets `bonusArmor`, so Soldier novice with light armor and a fortified plug now gives d6 + 1. The `baseArmor` rename and roll procedures remain separate (NB-78, NB-76).
- **Status:** ✅ Resolved — 2026-12-22.

### NB-72. Die-growth effects are authored on `bonusDamage`, not `baseDamage`
- **Domain:** engine
- **Where:** `reference/abilities.{en,ru}.json`.
- **Impact:** All 18 trait effects on `combat.bonusDamage` were die growth by the user's classification. The sheet's "Bonus damage" mixed growth with flat qualities (Beast Sense adept on a `deep_wounds` halberd read 5 = 4 + 1) while the weapon's die stayed unchanged. The 18: `beast-sense.adept` (+4: d6 → d10) and `.master` (+2: d12), `hunter-instinct.adept` (+4: d8 → d12), `at-the-top.novice` (+2: d4 → d6), `medic.adept` (+2: d6 → d8), `iron-body.adept` (+4: d10 → d14), `berserk.novice` (+6: d8 → d14), `marksmanship.novice`, `steel-throw.novice`, `blessed-swordsman.novice` and `.master`, `composite-weapon-mastery.adept` (see NB-73), `polearm.novice` (the rule is +d2 for long weapons; "becomes d10" was an example), `double-strike.master`, `behemoth.novice`, `shields.novice`, `unarmed-combat.novice` (all +2), and `axe-patterns.adept` (−2: d8 → d6). Four armor effects already targeted `secondary.armor`: `soldier.novice` +2, `oils.novice` +4, `berserk.adept` +4, `armored-mystic.master` +4. The last two work with any armor; no gate added.
- **Fix:** retargeted 17 effects to `baseDamage` in both locales; `deep_wounds` and `blunt` stay on `bonusDamage`, `composite-weapon-mastery.adept` is prose-only (NB-73). Updated combat fixtures and added real-registry regression cases and lint rejecting `dN` prose on `bonusDamage`.
- **Status:** ✅ Resolved — 2026-12-22.

### NB-79. Off-Hand Strike needs OR across weapon predicate kinds
- **Domain:** engine
- **Where:** `reference/abilities.{en,ru}.json`, `double-strike.novice.specialAttacks` (`double-strike-off-hand-strike`); `WeaponPredicate` and `Action.appliesTo` in `src/rpg-types.mts`, `matchesPredicates` in `src/rules/applicator.mts`. See ES §per-slot-fanout and ES §actions-declarative.
- **Decision (2026-12-22):** the novice attack accepts a weapon with the `short` quality **or** a weapon of type `light`. Both descriptions say OR. Two predicate entries mean AND; `values[]` can express alternatives only within one kind. The action passes through to consumers verbatim; the builder does not execute it.
- **Evidence:** the old list accepted Stiletto (both) but rejected Battle Fan, Battle Heels, War Claws and Natural Weapon (short only). All current light weapons are also short, so the light-only case uses a fixture.
- **Fix:** both locales now use a flat `anyOf` group (ADR-015 §weapon-predicates). The matcher accepts short-only, light-only and both, and rejects weapons with neither. The parser rejects malformed groups, lint checks grouped qualities and the formatter shows `free; short or light weapons`. The separate Defense effect remains unchanged (NB-34).
- **Status:** ✅ Resolved — 2026-12-22.

### NB-61. Whole-snapshot write after an unlocked read clobbers concurrent edits to other fields
- **Domain:** infra
- **Where:** `src/routes/handleUpdateCharacter.mts` read the character before asynchronous validation, applied the updates to a clone and passed the **whole clone** to `updateCharacter`; `src/models/storage.mts` then merged that snapshot over the freshly read file under the lock. `src/routes/handleUploadPortrait.mts` did the same with the character its middleware read before the upload started.
- **Impact:** two overlapping PATCHes to *different* fields could start from the same pre-image and the second to reach the lock would write its stale copy of the first one's field back. NB-60 is the separate same-field conflict. For a portrait upload the window was the whole upload: a trait bought meanwhile disappeared and its XP came back.
- **Reproduction:** 2026-12-22, `startTestServer` with a temporary `DATA_DIR` and no artificial delay: an owner PATCH of `location` fired together with a DM PATCH of `experience.unspent`, 100 pairs, all answered 200, and all 100 lost one of the two values. Portrait: a PATCH adding a trait and charging 10 XP, sent while the upload body was held open, answered 200; after the upload finished `traits` was `[]` and `unspent` was back at 50.
- **Fix:** `mutateCharacter` runs role selection, application and validation on a single fresh read under the storage lock. A queued write sees the preceding commit before checking merged rules. The upload writes only `portrait.path` and `portrait.status`. `test/character-mutations.test.mts` covers delayed validation, concurrent pairs, competing XP edits, index metadata and a purchase, crop and dimensions saved during an upload.
- **Status:** ✅ Resolved — 2026-12-28.

### NB-84. A partial `experience` PATCH can save more unspent XP than total XP
- **Domain:** infra
- **Where:** `src/models/validation.mts` `validateCharacterUpdate` used `applyFieldUpdate` (`src/models/schema-utils.mts`) to replace an object on `set`. `experienceCeilingValid` (`src/models/character.mts`) leaves missing operands to the leaf validators. `src/models/storage.mts` `updateCharacter` then deep-merged the snapshot, restoring the omitted sibling **after** validation.
- **Impact:** the stored pair could violate ES §xp-ledger even with one writer. Locking alone (NB-61) does not make the validated and persisted values agree. This is a ceiling check, not server-side pricing (NB-63).
- **Reproduction:** 2026-12-27, isolated `startTestServer`, owner starting at `{ total: 50, unspent: 50 }`. Setting `experience.unspent` to 60 returned 422 and left the pair unchanged. Setting `experience` to `{ unspent: 60 }` returned 200; GET then showed `{ total: 50, unspent: 60 }`. On 2026-12-28, `{ unspent: "60" }`, `{ total: null }`, `{ total: 30, unspent: 30 }` and `[]` also persisted via the parent.
- **Fix:** partial object writes retain siblings before merged validation. The ceiling and both XP leaf schemas check the same candidate passed to recalc without a replay or second merge. A rejected batch does not stamp, recalculate, publish or broadcast. Tests cover both omitted siblings, malformed operands, mixed batches and a valid queued follow-up. Other parent fields are tracked in NB-88.
- **Status:** ✅ Resolved — 2026-12-28.

### NB-85. GET can report a missing character during a write
- **Domain:** infra
- **Where:** `src/models/storage.mts` `writeCharacterFile` and `_saveCharacterUnlocked` wrote directly to the live JSON file. Readers do not take the write lock. `getCharacter` mapped every read or parse failure to `null`; `src/middleware/characterPermissions.mts` turned that into a 404.
- **Impact:** a reader could receive a false 404 for a character that was never deleted. The planned SSE catch-up (NB-64) would treat it as final and stop retrying.
- **Reproduction:** 2026-12-27, isolated `startTestServer`. GET returned 200 before and after 100 successive storage updates to `location` interleaved with 100 HTTP GETs on the same id. During the writes, 94 returned 200 and 6 returned 404. A separate run of 300 GETs grouped with HTTP PATCHes saw no failures; timing is not a deterministic test.
- **Fix:** storage now publishes each character file and `index.json` whole. It writes a unique sibling temporary file and renames it over the destination, removing the staged file on failure. Windows refuses to replace a file a reader holds open, so the rename retries briefly there. Creation publishes the character before touching the index. `getCharacter` returns `null` only for `ENOENT` and throws `StorageError` otherwise. PATCH, creation and recover answer that error with 500. The stream route is now awaited, so its failure reaches the API catch instead of leaving the request unanswered. `lastModified` is stamped past the stored stamp when the clock reads earlier. Tests pause publication before the rename and check that GET returns the whole old character, then the whole new one. They also cover failed replacement and creation, malformed and unreadable files on GET, PATCH, stream and recover, a held-open file, a clock that steps back, and repeated reads during updates. Backup restore still writes directly; that is NB-87.
- **Status:** ✅ Resolved — 2026-12-27.

### NB-86. Duplicate catalog ids can stack learned effects or make weapon selection ambiguous
- **Domain:** infra
- **Where:** `src/models/reference-validation.mts` `checkTraits`, `checkTalents` and `checkWeapons` validated each entry independently. The equipment picker excludes owned ids, but that was a client convention only.
- **Impact:** repeated learned entries could stack grants. A queued removal or slot assignment by weapon id could not distinguish two copies. The planned queue must not use a shifting array index as identity either.
- **Reproduction:** two novice `exceptional-attribute-quick` entries gave Quick +2 in the 2026-12-22 traits review. On 2026-12-27 an owner PATCH adding two copies of `test-weapon` beside `natural_weapon` returned 200; both persisted. The analogous talent path was identified by inspection.
- **Fix:** the catalog-reference pass rejects a repeated id within each of `traits`, `talents`, `rituals` (widened with the user) and `equipment.weapons`, whatever the copies' tier or level. Every later copy gets a `VALIDATION` error on its own index naming the first. Creation answers 400; a PATCH touching the collection, directly or through a parent object, answers 422. Upgrades replace the learned entry, and several `combat.carried` slots may still reference one weapon. Owning two differing copies of one weapon is a roadmap design item, not part of this fix.
- **Status:** ✅ Resolved — 2026-12-31.

### NB-94. The dev watcher restarts the server when no file changed
- **Domain:** tooling
- **Where:** `scripts/watcher.mts` — every recursive `fs.watch` event scheduled a restart.
- **Impact:** on Windows, Node's recursive `fs.watch` also reports attribute, security and last-access changes, including a bare event for a directory whose own metadata changed. The dev server restarted with no file changed and dropped every open SSE stream, which can quietly invalidate a browser check (the missed-update gap is NB-64).
- **Reproduction:** 2026-12-31, during the NB-65 browser check: `Change detected (src/sse); restarting...` while git was clean and `src/sse/broadcast.mts` was last written in April. A raw `fs.watch('src', { recursive: true })` probe printed `change sse` twice for a change of the directory's LastWriteTime and `change sse\broadcast.mts` for an access-time-only touch.
- **Fix:** `scripts/watch-filter.mts` records each watched file's mtime and size at startup. It reports a changed signature, a recorded file disappearing, or a new directory bringing files; a directory's own `change` event never counts. The watcher still schedules a restart if the path is missing from the event or cannot be inspected. `test/watch-filter.test.mts` covers the filter. A live run ignored the directory and access-time touches and still restarted on a new file and on its removal.
- **Status:** ✅ Resolved — 2026-12-31.

### NB-52. Router drops a hash change that arrives while a view is still loading
- **Domain:** client
- **Where:** `public/router.mjs` `handleRoute`. Its `isNavigating` re-entrancy guard returned early while `await route.view(...)` was pending, and nothing ran routing again once the load settled.
- **Impact:** a hash change that landed mid-load (back pressed while the sheet was fetching, two quick `#home` / card clicks, a scripted `goto` racing the first render) left the address bar on the new route while the old view finished rendering and stayed.
- **Fix:** `handleRoute` now loops: it records the hash it renders, awaits `renderRoute(path)` and runs again while the current hash differs. The new view replaces the one that just finished and calls its cleanup like any other. The guard, renamed `routing`, still drops the nested `hashchange` calls; the loop picks up the latest hash once. The `setTimeout(0)` release was a leftover from when `navigate` also called `handleRoute` directly (commit `7efc30e`) and is gone.
- **Startup:** `public/app.mjs` also preloads a direct character link outside the router. A late preload used to switch both the URL and the sheet back to A. Startup now checks the hash before applying its results or redirecting on error.
- **Verified:** 2027-01-01, dev server, Playwright with the character GET for sheet A held and the hash switched to sheet B's during the fetch. From the dashboard the new router rendered B once and released A once. With a direct link, both a late success and a late 404 left B on screen under B's hash.
- **Status:** ✅ Resolved — traits-picker step 4a-ii-b (2027-01-01). Surfaced 2026-09-16 while making the router hash-driven.

### NB-55. SPA fallback keeps an invalid pathname when navigating to a hash route
- **Domain:** client
- **Where:** `src/app.mts` `serveClient` serves the SPA for any unknown pathname; `public/router.mjs` `navigate` changes only `window.location.hash`, so the pathname stayed.
- **Impact:** a mistyped address such as `/randomstring` became `/randomstring#dashboard`; the address bar, copied links and later hash navigation kept the invalid path.
- **Fix:** `init(root)` rewrites any pathname other than `/` and `/index.html` to the root on load, keeping the query and hash, with `history.replaceState` (no extra history entry). The server fallback stays permissive. Static files, the API and the dev gallery never load the app, so they are not rewritten.
- **Verified:** 2027-01-01, dev server, Playwright. `/randomstring` → `/#dashboard`; refresh, back and forward keep it. `/random/deeper?x=1#character/<id>` → `/?x=1#character/<id>` and the sheet loads. `/index.html#dashboard`, `/__dev/catalog-picker/`, `/common/styles.css` and `/api/v1/schema` are left as they are.
- **Status:** ✅ Resolved — traits-picker step 4a-ii-b (2027-01-01). Reported by the user and reproduced 2026-11-17.

### NB-65. Sheet components PATCH independently, with no per-sheet serialization
- **Domain:** client
- **Where:** `public/components/equipment-list.mjs`, `weapon-slots.mjs`, `armor-slot.mjs`, `portrait.mjs` and `public/behaviors/editable.mjs`. Each called `api.patchCharacter` directly with values computed from the component's character, which changed only when the response (or the SSE echo) landed.
- **Impact:** two actions fired before the first response was applied computed from the same pre-image, and the second absolute `set` overwrote the first (two quick weapon removals brought the first weapon back). An older PATCH response that landed after a newer SSE revision rolled the sheet back, and an edit made in that window was built from the rolled-back copy. The picker's XP spends would have inherited both.
- **Reproduction:** 2026-12-31, dev server, Playwright `page.route`, Remove clicked on Two-Handed Sword and then Staff 35–120 ms apart. With requests held 1 s, the second PATCH carried `natural_weapon,two_handed_sword,stiletto` and storage got the sword back. With responses held, Staff reappeared on screen for about 110 ms; widened, an Add Halberd in that window kept Staff in storage while the screen showed two weapons.
- **Fix:** the ordering half shipped first (ADR-017 §revision-order, 2026-12-31): the sheet and `api.writeQueues` adopt only a newer `lastModified`. This entry's fix moves every writer onto that queue with send-time builders, each run on the newest revision just before its PATCH leaves: `planAddWeapon`, `planRemoveWeapon` (by weapon id, never natural_weapon), `planCarrySlot` (option values are weapon ids, so a pick made after a removal lands on the weapon shown), `planArmorSlot`, `planFieldSet` for editable fields and a six-leaf crop write for the portrait. A builder answers *nothing to do* when the revision already holds the value, and a slot pick goes *stale* when its weapon is gone, so neither sends. `api.patchCharacter` is removed; the queue is the only PATCH path (ADR-017 §patch-helper). A write the server rejects, a stale one, or one whose response was lost reverts the control to the saved state and shows a short sheet-level `role="alert"` line (`public/utils/sheet-writes.mjs`). That line is interim, until the roadmap's player announcements component. Tests: the builder cases in `test/client-weapons.test.mts` (two removals built in turn, a slot pick after a removal) and `test/client-armor.test.mts`, `test/client-sheet-writes.test.mts`, and the existing queue tests in `test/client-write-queue.test.mts`.
- **Verified:** 2027-01-01, dev server, Playwright, requests held 1 s. Two quick removals: the second PATCH was built from the first's result and storage kept `natural_weapon,stiletto`. A main-hand pick right after removing Staff stored Stiletto's index. An Unspent XP edit and an Add Halberd both persisted. An older response landing after a newer SSE revision rendered nothing, and the next write kept Halberd. A lost response caused one GET refetch and the notice; the next edit built on the refetch. An edit followed at once by the home link still sent and stored. A crop set while the upload was pending was still sent after leaving the sheet.
- **Portrait recovery:** `planPortraitCrop` compares all six leaves at send time. In Playwright a rejected crop (422) and a lost response both restored the preview and the next gesture's starting crop to the newest known state. A lost response after a successful write kept the applied crop. An older rejection did not undo a newer gesture, either before or after it settled.
- **Status:** ✅ Resolved — traits-picker step 4a-ii-b (2027-01-01). Confirmed 2026-12-31.
