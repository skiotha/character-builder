# Nagara Character Builder — Architecture

> Living document. Updated as the design evolves.

## 1. Overview

The Nagara Character Builder is a web application for creating and managing RPG characters in the Nagara tabletop system. It serves as the **canonical long-term store** for character data — the single source of truth consumed by two sibling projects:

- **addon** — World of Warcraft addon (Lua). Session-time consumer and editor.
- **malizia** — Discord bot (TypeScript). Rules lookup, dice rolling, character references.

```
┌──────────────────────────────────────────────────────────────────────┐
│                        Nagara Website (this project)                 │
│                                                                      │
│   ┌─────────────┐  ┌──────────┐  ┌──────────────────────────┐        │
│   │   Router    │  │ Handlers │  │  Schema (data + UI meta) │        │
│   │  (HTTP)     │──│(JSON API)│  │  → GET /api/v1/schema    │        │
│   └──────┬──────┘  └────┬─────┘  └──────────────────────────┘        │
│          │              │                                            │
│   ┌──────┴──────────────┴─────────────────────────────────────┐      │
│   │                    Middleware                             │      │
│   │            (auth · permissions · body parsing)            │      │
│   └──────────────────────┬────────────────────────────────────┘      │
│                          │                                           │
│   ┌──────────────────────┴────────────────────────────────────┐      │
│   │                    Core Services                          │      │
│   │                                                           │      │
│   │  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │      │
│   │  │  Schema  │  │  Rules   │  │ Storage  │  │   SSE    │   │      │
│   │  │ & Valid. │  │  Engine  │  │ (JSON fs)│  │ Broadcast│   │      │
│   │  └──────────┘  └──────────┘  └──────────┘  └──────────┘   │      │
│   └───────────────────────────────────────────────────────────┘      │
│                                                                      │
│   ┌───────────────────────────────────────────────────────────┐      │
│   │                    Data Layer (runtime, gitignored)       │      │
│   │   data/characters/*.json   data/index.json                │      │
│   │   data/uploads/portraits/  data/backups/                  │      │
│   └───────────────────────────────────────────────────────────┘      │
│                                                                      │
│   ┌───────────────────────────────────────────────────────────┐      │
│   │              Reference Catalog (authored, committed)      │      │
│   │   reference/abilities.{en,ru}.json                        │      │
│   │   reference/spells.{en,ru}.json                           │      │
│   │   reference/{boons,sins,rituals}.{en,ru}.json             │      │
│   │   reference/{weapons,armor,runes}.{en,ru}.json            │      │
│   │   reference/qualities.{en,ru}.json   (ADR-016)            │      │
│   │   reference/statuses.{en,ru}.json                          │      │
│   │   reference/vocabulary.{en,ru}.json                        │      │
│   └───────────────────────────────────────────────────────────┘      │
│                                                                      │
│   ┌───────────────────────────────────────────────────────────┐      │
│   │              RPG Rules Vault (authored, committed)        │      │
│   │   rpg/{locale}/01-core/     rpg/{locale}/03-reference/    │      │
│   │   rpg/{locale}/02-lore/     rpg/_meta/                    │      │
│   └───────────────────────────────────────────────────────────┘      │
└──────────────────────────────────────────────────────────────────────┘

         ▲ paste-import       sync script ▲       ▲ API calls
         │ string             (DM only)   │       │
┌────────┴──────────┐              ┌──────┴───────┴──────────┐
│   WoW Addon       │              │   Discord Bot (malizia) │
│  (session editor) │              │  (lookup, dice, refs)   │
└───────────────────┘              └─────────────────────────┘
```

## 2. Stack

| Layer     | Technology                         | Notes                                    |
| --------- | ---------------------------------- | ---------------------------------------- |
| Runtime   | Node.js 26+                        | Native TypeScript via strip-types        |
| Server    | Raw `node:http` / `node:https`     | Zero external dependencies (see ADR-001) |
| Client    | Vanilla JavaScript ES modules      | No build step, import maps               |
| Storage   | File-based JSON on disk            | In-memory index, file-per-character      |
| Real-time | Server-Sent Events (SSE)           | Per-character broadcast channels         |
| Types     | TypeScript (`.mts`, `noEmit`)      | Type-checked, not compiled               |
| Tests     | `node:test` + `node:assert/strict` | Mirrors malizia test conventions         |

## 3. Layer Responsibilities

### 3.1 Router

Entry point for all HTTP requests. Responsibilities:

- Route API requests (`/api/v1/...`) to handlers
- Serve static client files from `public/`
- Serve uploaded portraits from `data/uploads/`
- Serve reference catalogues from `reference/`
- CORS headers (see ADR-007)
- SPA fallback (serve `index.html` for unmatched client routes)

Currently implemented as a single function with an if/else chain in `app.mts`.
Planned migration to a declarative router pattern (see the roadmap).

### 3.2 Handlers

One handler per API action. Each receives `(req, res, ...)` and is responsible for parsing the request body, calling services, and writing the response.

| Handler                 | Route                             | Method |
| ----------------------- | --------------------------------- | ------ |
| `handleGetCharacters`   | `/api/v1/characters`              | GET    |
| `handleGetCharacter`    | `/api/v1/characters/:id`          | GET    |
| `handleCreateCharacter` | `/api/v1/characters`              | POST   |
| `handleUpdateCharacter` | `/api/v1/characters/:id`          | PATCH  |
| `handleDeleteCharacter`  | `/api/v1/characters/:id`          | DELETE |
| `handleUploadPortrait`  | `/api/v1/characters/:id/portrait` | POST   |
| `handleCharacterStream` | `/api/v1/characters/:id/stream`   | GET    |
| `handleGetTraits`       | `/api/v1/traits`                  | GET    |
| `handleGetTalents`      | `/api/v1/talents`                 | GET    |
| `handleGetRituals`      | `/api/v1/rituals`                 | GET    |
| `handleGetWeapons`      | `/api/v1/weapons`                 | GET    |
| `handleGetArmor`        | `/api/v1/armor`                   | GET    |
| `handleGetQualities`    | `/api/v1/qualities`               | GET    |
| `handleGetStatuses`     | `/api/v1/statuses`                | GET    |
| `handleGetVocabulary`   | `/api/v1/vocabulary`              | GET    |
| `handleValidateDM`      | `/api/v1/validate-dm`             | POST   |
| `handleGetSchema`       | `/api/v1/schema`                  | GET    |

> Reference endpoints accept `?locale=` (`en`/`ru`); fall back to `Accept-Language`,
> then to `en`. `/traits` merges `abilities` + `spells` and `/talents` merges
> `boons` + `sins`, with each entry stamped `source: "ability" | "spell" | "boon" | "sin"`.
> `/qualities` is a single-source endpoint backed by `reference/qualities.{en,ru}.json`
> (the engine-canonical registry from [ADR-016](decisions/016-quality-registry.md)).
> `/statuses` is a single-source endpoint backed by `reference/statuses.{en,ru}.json`
> (user-facing status descriptions for sibling apps; the engine treats statuses as
> opaque `EffectFlag` tokens — see `src/rpg-types.mts`).
> `/vocabulary` serves card labels and trigger phrases; missing Russian
> attribute abbreviations come from the independently cached English catalog.
> Reference JSON files live in `reference/` (not `data/`) and are **not** served as
> static files — only via these API endpoints. A locale-drift lint test
> (`test/reference-locale-drift.test.mts`) keeps the `{en,ru}` pairs structurally
> aligned (same id set + ordering; localized fields per
> [reference-authoring §0.1](reference-authoring.md)).

> **Note:** View endpoints (`/api/v1/view/`) were removed.
> The server is now a pure JSON API. Client renders all views from data
> via schema-driven rendering (see [ADR-009](decisions/009-schema-driven-rendering.md)).

### 3.3 Middleware

- **Auth:** Extracts `x-player-id` and `x-dm-id` from headers. DM token validated against env var (see ADR-003).
- **Character permissions:** Loads character, determines role (`dm` / `owner` / `public`), attaches to `req`.
- **Route composition:** `createRoute(middlewares, handler)` composes a fixed list of middleware functions in sequence with a `next()` pattern, then invokes the terminal handler. Distinct types for the middleware list and the terminal handler keep the chain honest at the type level.

### 3.4 Schema & Validation

The character schema (`CHARACTER_SCHEMA`) is a single object literal that defines every field's type, constraints, permissions, defaults, and UI metadata. Used for:

- Default character generation
- Field-level validation (type, range, pattern)
- Permission checks (who can read/write which fields)
- Cross-field rule validation (attribute budget, derived stat consistency)
- Identifying server-controlled vs user-editable fields
- **Client-side form rendering** — UI metadata (section, label, order, editability per role) drives a generic form renderer on the client (see [ADR-009](decisions/009-schema-driven-rendering.md))

The schema is served to the client via `GET /api/v1/schema` (cached, ETag-friendly) and used by both server validation and client rendering — single source of truth.

### 3.5 Rules Engine

Calculates derived character stats from primary attributes and active effects.

- **Attribute formulas** (`attributes.mts`): secondary stats derived from primaries (toughness from strong, defense from quick, etc.)
- **Effect applicator** (`applicator.mts`): applies modifier pipeline to character fields
- **Derived recalculation** (`derived.mts`): orchestrates the full recalculation pass, called on every character update before saving

### 3.6 Domain Layer

The domain layer (`src/models/index.mts`) is the single entry point for character mutations and the canonical place to read characters. It owns cross-cutting invariants — merge semantics, derived recalculation and SSE broadcast — that handlers used to do ad-hoc; the per-character write lock sits one layer down in storage (§3.7). See [ADR-013](decisions/013-domain-layer-mutation-gate.md).

- Handlers translate HTTP into domain calls and back; they never reach past the domain layer.
- `mutateCharacter(id, prepare)` hands `prepare` the character freshly read under the storage lock. `prepare` returns the complete candidate to persist, or `character: null` with its diagnostics to write nothing. The PATCH handler derives the role and validates there, so a queued request sees the commit before it. `updateCharacter(id, partial)` is the trusted shortcut (the portrait upload writes only `portrait.path` and `portrait.status`). Only committed mutations are recalculated and broadcast.
- Storage (below) is internal — outside `src/models/` and the explicit `src/lib/backup.mts` carve-out, no module imports from `#models/storage`.
- Transport-adjacent dependencies (`#sse`, `#rules`) are wired into the domain layer via a `createCharacterService({ recalc, broadcast, broadcastDeleted })` factory at app startup, keeping `models/` free of transport knowledge.

### 3.7 Storage

File-based JSON persistence with an in-memory index. Internal CRUD module called by the domain layer.

- Each character is a separate `.json` file in `data/characters/`
- An `index.json` maintains lookup maps: `byId`, `byBackupCode`, `byPlayer`, `all`
- Index is loaded into memory at startup, kept in sync on writes
- Every file storage writes (a character file or `index.json`) is published whole: staged as a unique sibling `.tmp` file, then renamed over the destination (retried briefly on Windows, which refuses to replace a file a reader holds open). Readers take no lock and see the old or the new file, never a partial one. A failed publication removes the staged file and keeps the old one. Each file is published on its own; no transaction spans a character file and the index. Backup restore still writes live files directly (NB-87)
- `getCharacter` returns `null` only when no file exists. Any other read or parse failure throws `StorageError`; handlers answer it with 500, never 404 or 400 (NB-85)
- `mutateCharacter` stamps `lastModified` with the later of now and the stored stamp + 1 ms, so it strictly increases per character even if the server clock steps back
- Per-character write lock serializes concurrent writers to the same file, from the fresh read through validation, publication and index maintenance; the candidate is persisted as validated, never merged again. It does not prevent same-field lost updates (NB-60)
- Backup system: snapshot-based, stored in `data/backups/`

### 3.8 SSE (Server-Sent Events)

Per-character broadcast channels for real-time updates during gameplay.

- Clients connect to `/api/v1/characters/:id/stream`
- On character update (PATCH), the saved character data is broadcast to all connected clients for that character
- Designed for DM + player pairs working on the same character during a session
- Keep-alive pings to maintain connections

### 3.9 Client SPA

Vanilla JavaScript SPA served as static files.

- **State management:** In-memory state object with subscriber pattern for reactive field-level updates
- **Schema-driven rendering:** Character and creation views are rendered client-side from `(schema, data, role)` — the schema (fetched once, cached) defines field layout, sections, labels, and editability. Dashboard and landing views use dedicated render functions (see [ADR-009](decisions/009-schema-driven-rendering.md))
- **Behaviors:** Declarative behavior system (editable, selectable, copyable, etc.) attached to elements via data attributes
- **SSE client:** Connects to character stream, updates local state on events — same rendering pipeline as initial load
- **Import maps:** Module aliases (`@state`, `@api`, `@router`) in the HTML

### 3.10 RPG Rules Vault

Canonical RPG rules authored as Markdown in an Obsidian vault (`rpg/`). This
is the **prose** form of the rules — full free-form rule text, lore, and
reference galleries — meant for human reading and as the source of truth
when authoring or revising mechanics.

- **Structure:** `rpg/{locale}/{section}/{topic}.md` — locale-first, numbered sections for reading order
- **Sections:** `01-core/` (mechanics), `02-lore/` (world lore), `03-reference/` (exhaustive galleries)
- **Metadata:** `rpg/_meta/` holds the changelog; `rpg/.obsidian/` is gitignored
- **Localizations:** `rpg/en/` and `rpg/ru/` are both first-class and must end up with the same content and structure. `ru/` is currently populated; `en/` carries only an `index.md` stub pending the pre-release translation pass.
- **Conventions:** see [`../rpg/README.md`](../rpg/README.md) for frontmatter, wikilink rules, the locale-parity policy, and the authoring workflow.

### 3.11 Reference Catalog

Machine-readable JSON catalogues of rules content and display vocabulary
(`reference/`). This is the **structured** companion to the prose vault:
abilities, spells, talents (boons/sins), rituals, weapons, armor, qualities,
statuses and vocabulary —
each per locale.

- **Structure:** `reference/{topic}.{locale}.json` — flat, locale-as-suffix
- **Audience:** the rules engine, the schema-driven client, and the sibling
  projects (addon export, Discord bot lookup) — see
  [`docs/data-contracts.md`](data-contracts.md),
  [`docs/addon-integration.md`](addon-integration.md),
  [`docs/bot-integration.md`](bot-integration.md).
- **Lifecycle:** authored canon. Committed to the repo, immutable at runtime,
  identical across deployments. Reference catalogs are read through
  `src/models/reference.mts` (mtime-cached, locale-aware); the quality
  registry (ADR-016) is loaded once at startup via `loadQualityIndex()`
  in `src/app.mts`.
- **Distinct from `data/`:** `data/` is runtime, mutable, gitignored,
  per-deployment state (characters, index, backups, uploads). `reference/` is
  authored content that ships with the codebase.
- **Distinct from `rpg/`:** `rpg/` is the human-readable prose form;
  `reference/` is the engine-readable encoded form. Both are committed and
  authoritative; they describe the same rules at different fidelities for
  different audiences.
- **Authoring:** the wire shape of every catalog entry — effect targets,
  modifiers, predicates, conditions, status registry, special-attack /
  reaction shape — is specified in
  [`docs/reference-authoring.md`](reference-authoring.md).

## 4. Data Flow

### 4.1 Character Creation

```
Client (browser)
  │ POST /api/v1/characters  { characterName, attributes, ... }
  ▼
handleCreateCharacter
  │ parse body → filter server-controlled fields → validate
  ▼
createCharacter (service)
  │ generate UUID + backup code → merge with defaults
  ▼
storage.saveCharacter
  │ write character.json → update index.json
  ▼
Response: 201 { character }
```

### 4.2 Character Update (with SSE broadcast)

```
Client (browser)
  │ PATCH /api/v1/characters/:id  { updates: [...] }
  ▼
handleUpdateCharacter
  │ parse body (outside the lock)
  ▼
mutateCharacter  ── per-character write lock ──
  │ fresh read → role from that read (404 / 403)
  │ apply updates to a clone → validate the merged candidate (422 writes nothing)
  │ stamp → recalculate derived fields → write file → update index if metadata changed
  ▼
sse.broadcastToCharacter
  │ push updated character to all connected SSE clients
  ▼
Response: 200 { character }
```

### 4.3 Schema-Driven Rendering ([ADR-009](decisions/009-schema-driven-rendering.md), [ADR-017](decisions/017-client-component-lifecycle.md))

```
Client (browser)
  │ api.writeQueues.retain(id)  (before starting the GET)
  │ GET /api/v1/schema          (once, cached)
  │ GET /api/v1/characters/:id  (JSON data, + _permissions)
  │ → offer preload and GET; take newest queue snapshot + GET permissions
  ▼
setCurrentCharacter(data)       (before the form is built from the adopted
  │                               revision — hosts see no diff)
  │ → form renderer(schema, data, role)
  ▼
DOM: native leaf controls            component hosts <nagara-*>
     [data-path] input/select/        (light DOM, display: contents,
      textarea/output                  extend NagaraElement)
  │ → enhanceElement() attaches        │ connectedCallback():
  │   data-behavior hooks              │   subscribeField(dep) ∀ static deps
  │ → view: subscribeField(path)       │   render(character)   ← data as argument
  ▼                                    ▼
Incoming character (PATCH response, SSE character-updated or recovery GET)
  │ → api.writeQueues: adopt only a newer lastModified for that id
  │   (equal = duplicate, older ignored; wrong id / invalid stamp refused)
  │ → open id only: setCurrentCharacter(newData) applies the same rule
  │   (ADR-017 §revision-order)
  │ → changedPaths(old, new): structural diff, arrays are leaves,
  │   changed leaves + every ancestor + root "", `_`-keys excluded,
  │   nothing notified when nothing changed (SSE echo = no-op)
  ├──▶ leaf subscribers → updateFieldValue()   (skips data-editing)
  └──▶ host dep subscribers → update() → one render(character) per microtask
  ▼
Navigating away: view cleanup releases leaf subscriptions, cleanupBehaviors(),
container.replaceChildren() → every host's disconnectedCallback() unsubscribes;
SSE stream closed; release(id); currentCharacter reset to null
```

The two update paths never cross: `updateFieldValue()` targets only native
controls carrying `data-path` (ADR-017 §leaf-binding), and component hosts
re-render solely through their declared `deps` (ADR-017 §deps). A host with
`deps = []` (`<nagara-character-name>`) owns no state subscription — its
inner `<input data-path>` is a native leaf the view binds like any other.
Every sheet writer enqueues a send-time builder on `api.writeQueues`, the only
PATCH path (ADR-017 §patch-helper); the portrait upload stays outside it.
A late response can advance its own queue but not repopulate cleared state
or replace another sheet. Disconnected hosts skip their own UI work. The
snapshot is released once neither the view nor outstanding work needs it.

> **Legacy flow (being removed):** Server-rendered HTML fragments via
> `GET /api/v1/view/*` endpoints, injected into the DOM by the client.
> See [ADR-004](decisions/004-hybrid-spa-server-views.md) (superseded).

## 5. Cross-Project Data Exchange

See [data-contracts.md](data-contracts.md) for the full schema specification.

| Direction             | Mechanism                      | Format                        |
| --------------------- | ------------------------------ | ----------------------------- |
| Website → Addon       | Paste-import string            | Base64(JSON) or Base64(Lua)   |
| Addon → Website       | DM sync script (POST)          | JSON over HTTPS               |
| Addon → Website       | Paste-export (fallback)        | Base64 string → paste into UI |
| Website → Discord Bot | Filesystem reads (same VPS)    | JSON (index + character files)|
| Discord Bot → Website | `PATCH` REST API               | JSON                          |

## 6. Deployment

- **Domain:** `nagara.team` / `www.nagara.team`
- **Development:** `node src/server.mts` on localhost:3000 (HTTP)
- **Production:** HTTPS on a VPS, bound to 0.0.0.0:443. HTTP (port 80) redirects to HTTPS
- **SSL:** Certs stored in `../secrets/ssl/` (outside all repos, never committed)
  - `nagara.team.key` — private key
  - `nagara.team.crt` — certificate
  - Referenced via `SSL_KEY` / `SSL_CERT` env vars
- **Data persistence:** `data/` directory on the VPS filesystem (outside source tree, backed up)
- **Process management:** `watcher.mts` for file-change restart / capped crash restart / orphan exit in development; systemd or similar in production
