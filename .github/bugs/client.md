# Bug Tracker — Browser client (open)

> Open bugs in the SPA under `public/`: router, views, component elements,
> client state. Resolved client bugs are archived in
> [`resolved.md`](resolved.md); engine bugs live in [`engine.md`](engine.md),
> API / infra bugs in [`infra.md`](infra.md).
>
> See [`README.md`](README.md) for the `NB-N` id scheme, the severity rubric,
> and the filing / closing procedure. Cite a bug from code as `NB-<n>`.

## MEDIUM — Address during current work

### NB-56. Client `DEFAULT_CHARACTER` still has the pre-Chunk-D shape and schema 1
- **Where:** `public/utils/rpg.mjs` `DEFAULT_CHARACTER` — `combat.weapons` with a scalar `attackAttribute`, empty `equipment.weapons`, `schemaVersion: 1`. The server's `generateDefaultCharacter` already seeds `natural_weapon` and schema 2.
- **Impact:** The creation view sources its form from this object, so a new character starts from a shape the server no longer produces. It blocks the weapon-slots renderer in creation mode and will surface as the catalog pickers (Chunk I) reach the creation flow.
- **Fix when scoped:** align with the Chunk-D shape (`combat: { carried }`, seed `equipment.weapons[0]` with `natural_weapon` from the catalog, `schemaVersion: 2`); ideally derive it from the server's default or schema so the two cannot drift again. Already described under the Chunk-D weapon-slots follow-up in `docs/roadmap.md`; this entry gives it a citable id.
- **Status:** ⚠️ Open — noticed 2026-11-19 during a read-only project review. Folded into the catalog-picker plan's step 6, creation mode (2026-12-22).

### NB-64. The SSE client may stay dead after a fatal stream error, and never catches up after a drop
- **Where:** `public/sse/characterStream.mjs` — `eventSource.onerror`, `MAX_RECONNECT_ATTEMPTS`; no `Last-Event-ID` support (roadmap Phase 8 "SSE reconnection improvements").
- **Impact (suspected):** the retry branch counts errors only while `readyState === EventSource.CLOSED`, the state in which the browser does **not** retry, and nothing in the module calls `connectCharacterStream` again. A fatal response (non-200, or not `text/event-stream`) would therefore leave the sheet without live updates and without any signal (the `showToast` call is commented out and so is the heartbeat). Drops that leave the state at CONNECTING are retried by the browser, but events missed in the gap are not replayed, so the sheet stays stale until the next update. This matters for the catalog picker: the live balance in an open dialog (picker plan S3-1) rides on SSE, and the save-time re-check is the only backstop.
- **Confirm / deny by:** Playwright against a dev server with the stream route intercepted to answer 503 once and then pass through — does a second request ever happen, and does the sheet recover? A drop-and-resume case: abort the stream, PATCH from a second browser context, let it resume — does the missed update appear without a reload?
- **Fix if confirmed:** reconnect explicitly with backoff when the stream closes, refetch the character on every (re)open to close the gap (cheaper than `Last-Event-ID`), and show a "live updates off" state.
- **Status:** 🔍 Suspected — from reading 2026-12-19 plus EventSource semantics. The drop-and-resume half was reproduced by accident on 2026-12-31: a spurious dev-watcher restart (NB-94) dropped the server, the open sheet's stream failed with `net::ERR_CONNECTION_RESET`, a PATCH sent outside the sheet (a raw API call) landed in the 3 s before the browser reconnected, and the reconnected sheet never showed it. The fatal-response half is still unreproduced. Confirm / deny and fix scheduled in the traits-picker plan's step 4d-i (2026-12-22).

### NB-65. Sheet components PATCH independently, with no per-sheet serialization
- **Where:** `public/components/equipment-list.mjs` `#patch`, `weapon-slots.mjs`, `armor-slot.mjs`, `portrait.mjs`, `public/behaviors/editable.mjs` — each calls `api.patchCharacter` directly with values computed from the component's character, which changes only when the response (or the SSE echo) lands.
- **Impact:** two actions fired before the first response is applied compute from the same pre-image; with absolute `set` writes the second PATCH overwrites the first (e.g. two quick weapon removals restoring the first removed one). Worse, an older PATCH response that lands after a newer SSE revision used to roll the sheet back, and an edit made in that window was built from the rolled-back copy. The picker's XP spends (picker plan steps 4–5) would inherit this unless a queue exists.
- **Reproduction:** 2026-12-31, dev server, Playwright `page.route`, a character carrying Natural Weapon, Two-Handed Sword, Staff and Stiletto; Remove clicked on Two-Handed Sword, then Staff, about 35–120 ms apart.
  - *Requests held 1 s* (slow uplink): the second PATCH carried `natural_weapon,two_handed_sword,stiletto`, built from the pre-image; storage ended with the Two-Handed Sword back.
  - *Responses held 1 s:* the server applied each removal at once and its SSE echo re-rendered the list before the second click, so storage was right; but the first response (stamp `…14.640Z`) landed after the second echo (`…14.751Z`) and Staff reappeared on screen for about 110 ms.
  - *That window, widened* (first response held 1 s, second 4 s): an Add Halberd clicked after the rollback sent `natural_weapon,staff,stiletto,halberd`, so storage kept Staff; the second response then rolled the screen to `Natural Weapon,Stiletto` while storage held four weapons.
  - *Two hosts, different fields* (requests held 1 s): an Unspent XP edit and a weapon add both persisted (the locked mutation of NB-61 merges disjoint fields).
- **Status:** ⚠️ Open — confirmed 2026-12-31. The sheet now shares revision ordering with `api.writeQueues` (ADR-017 §revision-order). With responses delayed, Staff no longer reappears. With **requests** delayed, both removals still build from the same copy and the sword returns to storage. The traits-picker plan's step 4a-ii-b moves the writers to send-time builders on that queue and repeats both checks before closing this entry.

### NB-68. The creation form reports server validation failures as one generic line at the end of the form
- **Where:** `public/views/creation-view.mjs` (`handleFormSubmit` catch block, `showErrorMessage`) and `public/api.mjs` `createCharacter`, which attaches `body.details` to the thrown error while the view prints only `error.message`.
- **Impact:** Any server-side rejection at creation — the primary-attribute budget, an unknown field, the XP ceiling (`unspent ≤ total`, ES §xp-ledger) — renders as `Error: Character validation failed`, appended after the last field (about 1 700 px down the page in the test browser, below the fold), without naming the field or the reason; the reasons reach only the console. The form exposes an editable `experience.unspent` input (the hidden `experience.total` stays 50), so a player reaches the XP rejection by ordinary typing. Reproduced 2026-12-19: unspent 60 with total 50 → `POST /api/v1/characters` 400 with `details[0].error` `Unspent XP (60) cannot exceed total XP (50)`; the page showed only the generic line.
- **Fix when scoped:** show each `details[].error` next to its control (or in an alert region at the top of the form) and scroll / focus to it. Picker creation mode (picker plan step 6) rewrites the creation view's XP handling and adds more server rejections, so it is the natural moment; step 6 also decides whether the `Unspent XP` input stays editable at creation (see NB-63).
- **Status:** ⚠️ Open — reproduced 2026-12-19 during the step-3a browser check. Folded into the catalog-picker plan's step 6, creation mode.

## LOW — Fix opportunistically

### NB-52. Router drops a hash change that arrives while a view is still loading
- **Where:** `public/router.mjs` `handleRoute` — the `isNavigating` re-entrancy guard returns early while `await route.view(...)` is pending, and nothing re-runs routing once the load settles.
- **Impact:** If the hash changes mid-load (back button pressed while the sheet is fetching, two quick `#home` / card clicks, a scripted `goto` racing the first render) the URL and the rendered view desync: the address bar shows the new route, the old one finishes rendering and stays. Reproduces only inside the fetch window, so it is rare in practice.
- **Fix when scoped:** replace the boolean guard with a navigation token — record the target hash on entry, and after `await route.view(...)` compare it with `location.hash`; if they differ, route again for the current hash (one trailing re-run is enough, the in-flight view's cleanup is returned and called like any other). Alternatively abort the in-flight load via `AbortSignal` passed to the view.
- **Status:** ⚠️ Open — surfaced 2026-09-16 while making the router hash-driven (ADR-017 teardown work); guard kept as-is there because the leak gate does not exercise the race. Scheduled in the traits-picker plan's step 4a-ii-b (2026-12-28).
### NB-53. Dashboard cards without a portrait show a broken image
- **Where:** `public/components/character-card.mjs` `renderPortrait` — the no-portrait branch creates an `<img>` with `alt="Default portrait"` and size attributes but no `src`.
- **Impact:** Every character without an uploaded portrait renders as a broken image with its alt text showing on the dashboard card. Cosmetic; screen readers announce a "Default portrait" that is not there.
- **Fix when scoped:** render a real placeholder (a decor asset per DS §assets, or a CSS-drawn frame with an empty `alt`), or omit the `<img>` and let the `<picture>` style the empty state.
- **Status:** ⚠️ Open — noticed 2026-11 during the catalog-picker browser checks; outside that work, left as-is. Scheduled in the Chunk I plan's step 5 (2026-12-28).

### NB-54. Home link is announced as "Ahani home icon"
- **Where:** `public/index.html` header — `<svg role="img" aria-label="Ahani home icon">` inside `a#home`, a leftover from the Ahani site.
- **Impact:** The link's accessible name names another project and describes the icon rather than the destination.
- **Fix when scoped:** name the link by its purpose (e.g. `aria-label="Dashboard"` on the `<a>`, the SVG `aria-hidden="true"`), with the copy following the l10n pass.
- **Status:** ⚠️ Open — noticed 2026-11-17 while separating the Nagara and Ahani Figma files. Scheduled in the Chunk I plan's step 5 (2026-12-28).

### NB-55. SPA fallback keeps an invalid pathname when navigating to a hash route
- **Where:** `src/app.mts` `serveClient` serves the SPA for an unknown pathname; `public/router.mjs` `navigate` changes only `window.location.hash`, leaving that pathname intact.
- **Reproduction:** open a mistyped address such as `http://127.0.0.1:3000/randomstring`, then navigate to the dashboard. The resulting URL is `/randomstring#dashboard` rather than `/#dashboard`.
- **Impact:** The app may recover to a valid view, but the address bar, copied links and subsequent hash navigation retain the invalid path.
- **Expected / fix when scoped:** keep the permissive initial-page / dashboard fallback, but normalize the pathname to the application's root when recovering. Verify direct typo URLs, subsequent navigation, refresh and browser back/forward; do not rewrite legitimate static-file, API or dev-gallery URLs.
- **Status:** ⚠️ Open — reported by the user and reproduced 2026-11-17; recorded only, not fixed as part of the gallery work. Scheduled in the traits-picker plan's step 4a-ii-b (2026-12-28).

### NB-57. `public/validation/` is dead code, including a no-op `sanitizeTextFields` stub
- **Where:** `public/validation/sanitatization.mjs` — `sanitizeTextFields` returns a shallow copy and changes nothing; no module imports it. Widened 2026-12-28 to the whole folder: `ui.mjs` (`FormValidator`) has no importer and `engine.mjs` is imported only by `ui.mjs`. `public/utils/merge.mjs` and `MAX_EXP` in `public/utils/rpg.mjs` serve only those two files.
- **Impact:** Dead code that suggests client-side validation and text sanitization exist when they do not. `engine.mjs` also carries a second, outdated copy of server rules (e.g. a primary budget of *at most* 80, where the server requires exactly 80). The filename typo ("sanitatization") also hides it from searches for "sanitization".
- **Fix when scoped:** delete the folder, `public/utils/merge.mjs` and `MAX_EXP`. Server-side validation stays authoritative; the creation form shows its errors (NB-68).
- **Status:** ⚠️ Open — noticed 2026-11-19 during a read-only project review. Scheduled in the catalog-picker plan's step 6, creation mode (2026-12-28).

### NB-66. Picker list re-render cost scales with the whole list
- **Where:** `public/components/catalog-dialog.mjs` `rerender` / `select` (two cards per selection click); the list items carry no containment (`content-visibility: visible`, `contain: none`).
- **Impact (suspected):** measured 2026-12-19 in the dev gallery on 125 synthetic cards (the five fixtures ×25, Chromium at 1536 × 674, forced style + layout after the swap): re-rendering 1 card took about 90–140 ms, 2 cards about 100–120 ms, all 125 about 350–650 ms, because layout covers the whole list. With `content-visibility: auto; contain-intrinsic-size: auto 520px` injected: 1 card about 10 ms, 125 cards about 40–65 ms. At the real catalog size a selection click may feel sluggish, and a full live refresh (NB-67) would be costly without the change.
- **Confirm / deny by:** repeat with the real catalog and real card views during picker plan step 4. If confirmed, apply the containment in the dialog CSS and browser-check find-in-page, scroll anchoring, focus / tab order into skipped cards and the `entryPaint` colour transitions.
- **Status:** 🔍 Suspected — synthetic measurement only. Re-measured with the real list in the traits-picker plan's step 4b-ii (2026-12-22).

## DEFERRED — Track for later, not currently scoped

### NB-67. An open picker dialog refreshes only its counter, footer and commit state
- **Where:** `public/components/catalog-dialog.mjs` — the rendered data is frozen at open (S2-5); `select` re-renders the previous and new card only.
- **Impact:** under the picker plan's step-3 policy (S3-1, option B) the counter, projection, footer status and commit button follow the live balance, but each rank's "N short" mark, entry ownership and the `exclude` list stay as captured at open. A held selection is guarded by `canCommit`; other cards may look affordable or not against an outdated balance until the dialog is reopened.
- **Fix when scoped:** option C of the picker plan's review follow-up 2 — a refresh that re-renders cards from current state, with live `exclude` / `ownedLevel`, selection invalidation when its entry is learned elsewhere and subscription cleanup. Do the NB-66 containment check first.
- **Status:** ⏸️ Deferred — decided 2026-12-22: the traits-picker plan's step 4d-ii builds option C directly if step 4b-ii measures a full re-render of the real list at about 100 ms or less; otherwise it stays deferred with those numbers.
