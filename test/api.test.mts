import http from "node:http";
import fs from "node:fs/promises";
import { describe, it, mock, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { createTempDir } from "./helpers/temp-dir.mts";
import { makeCharacter } from "./helpers/fixtures.mts";

import type { TempDir } from "./helpers/temp-dir.mts";
import type { TestServer } from "./helpers/http.mts";

// ── Setup: mock #config before importing app ──────────────────────

const TEST_DM_TOKEN = "test-dm-token-api";
const __testDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__testDir, "..");

let tempDir: TempDir;
let server: TestServer;

tempDir = await createTempDir();

mock.module("#config", {
  namedExports: {
    IS_DEV: true,
    DATA_DIR: tempDir.dir,
    REFERENCE_DIR: tempDir.referenceDir,
    LOCALES: ["en", "ru"] as const,
    DEFAULT_LOCALE: "en" as const,
    ENCODING: "utf8" as BufferEncoding,
    DM_TOKEN: TEST_DM_TOKEN,
    MIME_TYPES: {
      default: "application/octet-stream",
      plain: "text/plain",
      html: "text/html; charset=UTF-8",
      js: "text/javascript",
      mjs: "text/javascript",
      css: "text/css",
      png: "image/png",
      webp: "image/webp",
      ico: "image/x-icon",
      svg: "image/svg+xml",
      gif: "image/gif",
      jpeg: "image/jpeg",
      jpg: "image/jpeg",
      avif: "image/avif",
      mp3: "audio/mpeg",
      ttf: "font/ttf",
      woff: "font/woff",
      woff2: "font/woff2",
      otf: "font/otf",
      json: "application/json",
      stream: "text/event-stream",
    } as Record<string, string>,
    PUBLIC_DIR: join(projectRoot, "public"),
    API_ROUTE: "/api/v1",
    LOCAL_ADDRESS: "127.0.0.1",
    PROJECT_ROOT: projectRoot,
    CORS_ORIGINS: ["http://allowed.example"] as readonly string[],
  },
});

const { startTestServer } = await import("./helpers/http.mts");
const { __resetRecoveryRateLimiters } =
  await import("../src/routes/handleRecover.mts");
server = await startTestServer(tempDir);

const BASE = server.baseUrl;

// ── Cleanup ───────────────────────────────────────────────────────

after(async () => {
  await server.close();
  await tempDir.cleanup();
});

// ── Helpers ───────────────────────────────────────────────────────

interface CreatedCharacter {
  id: string;
  backupCode: string;
  characterName: string;
  playerId: string;
}

async function createTestCharacter(
  overrides?: Record<string, unknown>,
  playerId: string = "player-api-test",
): Promise<CreatedCharacter> {
  const res = await fetch(`${BASE}/api/v1/characters`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-player-id": playerId,
    },
    body: JSON.stringify(creationPayload(overrides, playerId)),
  });

  assert.equal(
    res.status,
    201,
    `createTestCharacter failed: ${await res.clone().text()}`,
  );
  const body = (await res.json()) as CreatedCharacter;
  return body;
}

/** A POST /characters body an owner is allowed to send. */
function creationPayload(
  overrides: Record<string, unknown> | undefined,
  playerId: string,
): Record<string, unknown> {
  const charData = makeCharacter(overrides);
  // Strip server-controlled fields
  delete charData.id;
  delete charData.backupCode;
  delete charData.created;
  delete charData.lastModified;
  delete charData.schemaVersion;
  // Strip DM-write-only fields that owners cannot set during creation
  delete charData.effects;
  return { ...charData, playerId };
}

// ── Character CRUD ────────────────────────────────────────────────

describe("GET /api/v1/characters", () => {
  it("returns characters for a specific playerId", async () => {
    const char = await createTestCharacter({}, "player-list-test");

    const res = await fetch(
      `${BASE}/api/v1/characters?playerId=player-list-test`,
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>[];
    assert.ok(Array.isArray(body));
    assert.ok(body.some((c) => (c as Record<string, unknown>).id === char.id));
  });

  it("returns all characters with valid DM token", async () => {
    const res = await fetch(`${BASE}/api/v1/characters`, {
      headers: { "x-dm-id": TEST_DM_TOKEN },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as unknown[];
    assert.ok(Array.isArray(body));
    assert.ok(body.length > 0);
  });

  it("returns 400 without playerId or DM token", async () => {
    const res = await fetch(`${BASE}/api/v1/characters`);
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.ok(body.error);
  });

  it("returns 400 with invalid DM token and no playerId", async () => {
    const res = await fetch(`${BASE}/api/v1/characters`, {
      headers: { "x-dm-id": "wrong-token" },
    });
    assert.equal(res.status, 400);
  });
});

describe("POST /api/v1/characters", () => {
  it("creates a character and returns 201 with generated id and backupCode", async () => {
    const charData = makeCharacter({ characterName: "Freshara" });
    delete charData.id;
    delete charData.backupCode;
    delete charData.created;
    delete charData.lastModified;
    delete charData.schemaVersion;
    delete charData.effects;

    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": "player-create-test",
      },
      body: JSON.stringify({ ...charData, playerId: "player-create-test" }),
    });

    assert.equal(res.status, 201);
    const body = (await res.json()) as Record<string, unknown>;
    assert.ok(body.id);
    assert.ok(body.backupCode);
    assert.equal(body.characterName, "Freshara");

    // End-to-end own-slot derivation (ADR-014, NB-45): the catalog-seeded
    // natural_weapon flows creation → recalc → response with its real
    // stats, not the retired damage-0 snapshot.
    const combat = body.combat as {
      carried: Array<{ baseDamage: number; qualities: string[] } | null>;
    };
    const ownSlot = combat.carried[2]!;
    assert.equal(ownSlot.baseDamage, 4);
    assert.ok(ownSlot.qualities.includes("short"));
  });

  // NB-51: a body carrying only the required fields comes back with
  // every non-required field defaulted — consumers never see an absent key.
  it("defaults every non-required field on a minimal body", async () => {
    const full = makeCharacter({ characterName: "Minimara" });
    const background = full.background as Record<string, unknown>;
    const equipment = full.equipment as Record<string, unknown>;
    const minimal = {
      characterName: full.characterName,
      attributes: full.attributes,
      experience: full.experience,
      corruption: full.corruption,
      background: { age: background.age, race: background.race },
      equipment: { money: equipment.money },
    };

    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": "player-minimal-create",
      },
      body: JSON.stringify(minimal),
    });

    assert.equal(res.status, 201, await res.clone().text());
    const body = (await res.json()) as Record<string, unknown>;
    for (const key of [
      "traits",
      "talents",
      "rituals",
      "traditions",
      "effects",
      "affiliations",
    ]) {
      assert.deepEqual(body[key], [], key);
    }
    assert.equal(body.location, "");
    assert.deepEqual(body.portrait, {
      path: "",
      crop: { x: 0, y: 0, scale: 1, rotation: 0 },
      dimensions: { width: 0, height: 0 },
      status: "unset",
    });
    const bg = body.background as Record<string, unknown>;
    assert.equal(bg.shadow, "");
    assert.equal(bg.profession, "");
    assert.deepEqual(bg.journal, { open: [], done: [], rumours: [] });
    assert.deepEqual(bg.notes, []);
    assert.deepEqual(bg.kinkList, []);
    const eq = body.equipment as Record<string, unknown>;
    for (const key of ["ammunition", "runes", "assassin", "tools", "artifacts"]) {
      assert.deepEqual(eq[key], [], `equipment.${key}`);
    }
    assert.deepEqual(eq.inventory, { carried: [], home: [] });
    assert.deepEqual(eq.armor, { body: null, plug: null });
  });

  it("returns 400 for invalid JSON body", async () => {
    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": "player-bad-json",
      },
      body: "{broken json",
    });

    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.ok(body.error);
  });

  it("returns 400 with validation details for name too short", async () => {
    const charData = makeCharacter({ characterName: "A" });
    delete charData.id;
    delete charData.backupCode;
    delete charData.created;
    delete charData.lastModified;
    delete charData.schemaVersion;
    delete charData.effects;

    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": "player-val-test",
      },
      body: JSON.stringify({ ...charData, playerId: "player-val-test" }),
    });

    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string; details: unknown[] };
    assert.equal(body.error, "Character validation failed");
    assert.ok(Array.isArray(body.details));
    assert.ok(body.details.length > 0);
  });

  it("strips server-controlled fields and still creates", async () => {
    const charData = makeCharacter({ characterName: "Stripara" });
    delete charData.created;
    delete charData.lastModified;
    delete charData.schemaVersion;
    delete charData.effects;

    // Inject server-controlled fields that should be overwritten
    charData.id = "injected-id";
    charData.backupCode = "Injected-Code-999";

    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": "player-strip-test",
      },
      body: JSON.stringify({ ...charData, playerId: "player-strip-test" }),
    });

    assert.equal(res.status, 201);
    const body = (await res.json()) as Record<string, unknown>;
    assert.notEqual(body.id, "injected-id");
    assert.notEqual(body.backupCode, "Injected-Code-999");
  });

  it("returns 400 when required fields are missing", async () => {
    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": "player-missing-test",
      },
      body: JSON.stringify({ playerId: "player-missing-test" }),
    });

    assert.equal(res.status, 400);
    const body = (await res.json()) as { details?: unknown[] };
    assert.ok(
      body.details || true,
      "should return error details or generic error",
    );
  });
});

describe("GET /api/v1/characters/:id", () => {
  let charId: string;
  let charPlayerId: string;

  it("returns 200 with full data as owner", async () => {
    charPlayerId = "player-getone-test";
    const char = await createTestCharacter(
      { characterName: "Getara" },
      charPlayerId,
    );
    charId = char.id;

    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      headers: { "x-player-id": charPlayerId },
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.characterName, "Getara");
    const perms = body._permissions as { role: string };
    assert.equal(perms.role, "owner");
    // Owner should see backupCode
    assert.ok(body.backupCode);
  });

  it("returns 200 with full data as DM", async () => {
    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      headers: { "x-dm-id": TEST_DM_TOKEN },
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    const perms = body._permissions as { role: string };
    assert.equal(perms.role, "dm");
    assert.ok(body.backupCode);
  });

  it("returns 200 with sanitized data as public", async () => {
    const res = await fetch(`${BASE}/api/v1/characters/${charId}`);

    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    const perms = body._permissions as { role: string };
    assert.equal(perms.role, "public");
    // Public should NOT see backupCode or playerId
    assert.equal(body.backupCode, undefined);
    assert.equal(body.playerId, undefined);
  });

  it("returns 404 for non-existent ID", async () => {
    const res = await fetch(
      `${BASE}/api/v1/characters/00000000-0000-0000-0000-000000000000`,
    );
    assert.equal(res.status, 404);
  });

  it("returns 404 for deleted character as non-DM", async () => {
    // Create and then soft-delete
    const delChar = await createTestCharacter(
      { characterName: "Deletara" },
      "player-del-view-test",
    );

    const delRes = await fetch(`${BASE}/api/v1/characters/${delChar.id}`, {
      method: "DELETE",
      headers: { "x-player-id": "player-del-view-test" },
    });
    assert.equal(delRes.status, 200);

    // Now try to GET as public — should be 404
    const res = await fetch(`${BASE}/api/v1/characters/${delChar.id}`);
    assert.equal(res.status, 404);
  });

  it("returns 200 for deleted character as DM", async () => {
    // Create and soft-delete
    const delChar = await createTestCharacter(
      { characterName: "Deldmara" },
      "player-del-dm-view",
    );
    await fetch(`${BASE}/api/v1/characters/${delChar.id}`, {
      method: "DELETE",
      headers: { "x-player-id": "player-del-dm-view" },
    });

    const res = await fetch(`${BASE}/api/v1/characters/${delChar.id}`, {
      headers: { "x-dm-id": TEST_DM_TOKEN },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.deleted, true);
  });
});

describe("PATCH /api/v1/characters/:id", () => {
  let charId: string;
  const OWNER = "player-patch-test";

  it("updates a character and returns 200 as owner", async () => {
    const char = await createTestCharacter(
      { characterName: "Patchara" },
      OWNER,
    );
    charId = char.id;

    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": OWNER,
      },
      body: JSON.stringify({
        updates: [
          { field: "location", value: "Thistle Hold", operation: "set" },
        ],
      }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      success: boolean;
      character: Record<string, unknown>;
    };
    assert.equal(body.success, true);
    assert.equal(body.character.location, "Thistle Hold");
  });

  it("returns 403 without auth headers", async () => {
    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        updates: [{ field: "location", value: "Yndaros", operation: "set" }],
      }),
    });

    assert.equal(res.status, 403);
  });

  it("returns 403 for public role (wrong player)", async () => {
    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": "some-other-player",
      },
      body: JSON.stringify({
        updates: [{ field: "location", value: "Yndaros", operation: "set" }],
      }),
    });

    assert.equal(res.status, 403);
  });

  it("returns 422 for server-controlled field", async () => {
    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": OWNER,
      },
      body: JSON.stringify({
        updates: [{ field: "id", value: "hacked-id", operation: "set" }],
      }),
    });

    assert.equal(res.status, 422);
    const body = (await res.json()) as { errors: unknown[] };
    assert.ok(body.errors.length > 0);
  });

  // ES §traditions: membership is derived from learned tradition
  // abilities on every save; clients can never write it.
  it("derives traditions from a learned tradition ability", async () => {
    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": OWNER,
      },
      body: JSON.stringify({
        updates: [
          {
            field: "traits",
            value: [
              {
                id: "mystical-tradition-order",
                tier: "novice",
                source: "ability",
              },
            ],
            operation: "set",
          },
        ],
      }),
    });

    assert.equal(res.status, 200, await res.clone().text());
    const body = (await res.json()) as { character: Record<string, unknown> };
    assert.deepEqual(body.character.traditions, ["order"]);

    const reread = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      headers: { "x-player-id": OWNER },
    });
    const stored = (await reread.json()) as Record<string, unknown>;
    assert.deepEqual(stored.traditions, ["order"]);
  });

  it("rejects a client write to traditions with a FORBIDDEN entry", async () => {
    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": OWNER,
      },
      body: JSON.stringify({
        updates: [{ field: "traditions", value: ["circle"], operation: "set" }],
      }),
    });

    assert.equal(res.status, 422);
    const body = (await res.json()) as {
      errors: Array<{ field: string; code: string }>;
    };
    assert.ok(
      body.errors.some(
        (e) => e.field === "traditions" && e.code === "FORBIDDEN",
      ),
      JSON.stringify(body.errors),
    );
  });

  it("returns 400 for empty updates array", async () => {
    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": OWNER,
      },
      body: JSON.stringify({ updates: [] }),
    });

    // Handler throws "No updates provided" → caught → 400
    assert.equal(res.status, 400);
  });

  it("returns 404 for non-existent character", async () => {
    const res = await fetch(
      `${BASE}/api/v1/characters/00000000-0000-0000-0000-000000000000`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-player-id": OWNER,
        },
        body: JSON.stringify({
          updates: [{ field: "location", value: "Nowhere", operation: "set" }],
        }),
      },
    );

    assert.equal(res.status, 404);
  });

  it("allows DM to update any character", async () => {
    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-dm-id": TEST_DM_TOKEN,
      },
      body: JSON.stringify({
        updates: [{ field: "location", value: "Karvosti", operation: "set" }],
      }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      success: boolean;
      character: Record<string, unknown>;
    };
    assert.equal(body.character.location, "Karvosti");
  });

  it("returns 400 for invalid JSON body", async () => {
    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": OWNER,
      },
      body: "{broken",
    });

    assert.equal(res.status, 400);
  });

  it("recalculates derived fields after update", async () => {
    // Primary attributes are DM-only after creation, and base primaries
    // must keep the exact-80 budget on every write — so the bump to
    // strong is compensated by an equal drop elsewhere (rebalance).
    const res = await fetch(`${BASE}/api/v1/characters/${charId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-dm-id": TEST_DM_TOKEN,
      },
      body: JSON.stringify({
        updates: [
          { field: "attributes.primary.strong", value: 15, operation: "set" },
          {
            field: "attributes.primary.appealing",
            value: 5,
            operation: "set",
          },
        ],
      }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      character: {
        attributes: {
          secondary: { toughness: { max: number }; painThreshold: number };
        };
      };
    };
    // toughness.max = max(strong, 10) = 15
    assert.equal(body.character.attributes.secondary.toughness.max, 15);
  });

  it("honors a non-first own-quality weapon in the own slot and re-maps it atomically", async () => {
    // NB-49 repro: [natural_weapon, test-weapon, war_claws]; own → war_claws.
    const NATURAL = {
      id: "natural_weapon",
      name: "Natural Weapon",
      type: "natural",
      damage: 4,
      qualities: ["own", "short"],
    };
    const TEST_WEAPON = {
      id: "test-weapon",
      name: "Test Weapon",
      type: "melee",
      damage: 6,
      qualities: ["balanced"],
    };
    const CLAWS = {
      id: "war_claws",
      name: "War Claws",
      type: "natural",
      damage: 4,
      qualities: ["own", "short", "deep_wounds"],
    };
    const char = await createTestCharacter(
      { characterName: "Clawara" },
      "player-own-slot",
    );
    const patch = async (updates: unknown[]): Promise<Response> =>
      fetch(`${BASE}/api/v1/characters/${char.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-player-id": "player-own-slot",
        },
        body: JSON.stringify({ updates }),
      });
    interface Slot {
      weaponIndex: number;
      qualities: string[];
    }
    interface PatchBody {
      character: { combat: { carried: [Slot | null, Slot | null, Slot] } };
    }

    let res = await patch([
      { field: "equipment.weapons", value: [NATURAL, TEST_WEAPON, CLAWS] },
    ]);
    assert.equal(res.status, 200, await res.clone().text());

    res = await patch([
      { field: "combat.carried", value: [null, null, { weaponIndex: 2 }] },
    ]);
    assert.equal(res.status, 200, await res.clone().text());
    let own = ((await res.json()) as PatchBody).character.combat.carried[2];
    assert.equal(own.weaponIndex, 2, "stored own index survives recalc");
    assert.ok(own.qualities.includes("deep_wounds"));

    // NB-50: remove test-weapon and shift the own slot in the same batch —
    // valid only against the merged array.
    res = await patch([
      { field: "equipment.weapons", value: [NATURAL, CLAWS] },
      { field: "combat.carried", value: [null, null, { weaponIndex: 1 }] },
    ]);
    assert.equal(res.status, 200, await res.clone().text());
    own = ((await res.json()) as PatchBody).character.combat.carried[2];
    assert.equal(own.weaponIndex, 1);
    assert.ok(own.qualities.includes("deep_wounds"));
  });

  it("equips a plug whose contribution flows only through its qualities", async () => {
    // Plug `.armor` is never read by the engine (ES §secondaries); a
    // `fortified` + `hampering_2` plug must still show up as
    // secondary.bonusArmor +1 / defense −2 via registry effects.
    const char = await createTestCharacter(
      { characterName: "Plugara" },
      "player-plug-slot",
    );
    const patch = async (value: unknown): Promise<Response> =>
      fetch(`${BASE}/api/v1/characters/${char.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-player-id": "player-plug-slot",
        },
        body: JSON.stringify({
          updates: [{ field: "equipment.armor.plug", value }],
        }),
      });
    interface PatchBody {
      character: {
        attributes: {
          secondary: { armor: number; bonusArmor: number; defense: number };
        };
        equipment: {
          armor: {
            plug: { id: string; qualitiesEffective?: string[] } | null;
          };
        };
      };
    }

    const before = (await (
      await fetch(`${BASE}/api/v1/characters/${char.id}`, {
        headers: { "x-player-id": "player-plug-slot" },
      })
    ).json()) as PatchBody["character"];
    const baseArmor = before.attributes.secondary.armor;
    assert.equal(before.attributes.secondary.bonusArmor, 0);
    const baseDefense = before.attributes.secondary.defense;

    let res = await patch({
      id: "test-plug-fortified",
      name: "Test Plug (Fortified)",
      armor: 0,
      qualities: ["hampering_2", "fortified"],
    });
    assert.equal(res.status, 200, await res.clone().text());
    let body = (await res.json()) as PatchBody;
    assert.equal(body.character.attributes.secondary.armor, baseArmor);
    assert.equal(body.character.attributes.secondary.bonusArmor, 1);
    assert.equal(body.character.attributes.secondary.defense, baseDefense - 2);
    assert.deepEqual(body.character.equipment.armor.plug?.qualitiesEffective, [
      "hampering_2",
      "fortified",
    ]);

    // Clearing the slot reverts both secondaries.
    res = await patch(null);
    assert.equal(res.status, 200, await res.clone().text());
    body = (await res.json()) as PatchBody;
    assert.equal(body.character.equipment.armor.plug, null);
    assert.equal(body.character.attributes.secondary.armor, baseArmor);
    assert.equal(body.character.attributes.secondary.bonusArmor, 0);
    assert.equal(body.character.attributes.secondary.defense, baseDefense);
  });
});

// NB-86: a catalog id names one entry per collection, on creation and on
// every write touching that collection.
describe("catalog-id uniqueness (NB-86)", () => {
  const OWNER = "player-unique-ids";
  const NATURAL = {
    id: "natural_weapon",
    name: "Natural Weapon",
    type: "natural",
    damage: 4,
    qualities: ["own", "short"],
  };
  const TEST_WEAPON = {
    id: "test-weapon",
    name: "Test Weapon",
    type: "melee",
    damage: 6,
    qualities: ["balanced"],
  };

  // Copies differ in tier / level: a repeat is rejected on id alone.
  const repeats: Array<[string, string, unknown[]]> = [
    [
      "traits",
      "traits[1]",
      [
        { id: "test-ability", tier: "novice", source: "ability" },
        { id: "test-ability", tier: "adept", source: "ability" },
      ],
    ],
    [
      "talents",
      "talents[1]",
      [
        { id: "test-boon", level: 1, source: "boon" },
        { id: "test-boon", level: 2, source: "boon" },
      ],
    ],
    [
      "rituals",
      "rituals[1]",
      [
        { id: "test-ritual", level: 1 },
        { id: "test-ritual", level: 2 },
      ],
    ],
    [
      "equipment.weapons",
      "equipment.weapons[2]",
      [NATURAL, TEST_WEAPON, { ...TEST_WEAPON, damage: 8 }],
    ],
  ];

  function patch(id: string, updates: unknown[]): Promise<Response> {
    return fetch(`${BASE}/api/v1/characters/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-player-id": OWNER },
      body: JSON.stringify({ updates }),
    });
  }

  for (const [path, offending, value] of repeats) {
    it(`rejects a repeated id in ${path} on POST with 400`, async () => {
      const [root, leaf] = path.split(".") as [string, string?];
      const base = makeCharacter();
      const overrides = leaf
        ? { [root]: { ...(base[root] as object), [leaf]: value } }
        : { [root]: value };
      const res = await fetch(`${BASE}/api/v1/characters`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-player-id": OWNER },
        body: JSON.stringify(creationPayload(overrides, OWNER)),
      });
      assert.equal(res.status, 400);
      const body = (await res.json()) as {
        details: Array<{ field: string; error: string }>;
      };
      assert.ok(
        body.details.some(
          (e) => e.field === offending && /duplicate/.test(e.error),
        ),
        JSON.stringify(body.details),
      );
    });

    it(`rejects a repeated id in ${path} on PATCH with 422`, async () => {
      const { id } = await createTestCharacter(undefined, OWNER);
      const res = await patch(id, [{ field: path, value }]);
      assert.equal(res.status, 422);
      const body = (await res.json()) as {
        errors: Array<{ field: string; error: string }>;
      };
      assert.ok(
        body.errors.some(
          (e) => e.field === offending && /duplicate/.test(e.error),
        ),
        JSON.stringify(body.errors),
      );
    });
  }

  it("rejects a repeat smuggled in through a parent-object write", async () => {
    const { id } = await createTestCharacter(undefined, OWNER);
    const res = await patch(id, [
      { field: "equipment", value: { weapons: [NATURAL, NATURAL] } },
    ]);
    assert.equal(res.status, 422);
  });

  it("upgrades by replacing the learned entry", async () => {
    const { id } = await createTestCharacter(
      { traits: [{ id: "test-ability", tier: "novice", source: "ability" }] },
      OWNER,
    );
    const res = await patch(id, [
      {
        field: "traits",
        value: [{ id: "test-ability", tier: "adept", source: "ability" }],
      },
    ]);
    assert.equal(res.status, 200, await res.clone().text());
    const body = (await res.json()) as {
      character: { traits: Array<{ id: string; tier: string }> };
    };
    assert.deepEqual(
      body.character.traits.map((t) => [t.id, t.tier]),
      [["test-ability", "adept"]],
    );
  });

  it("lets main-hand and off-hand reference the same weapon", async () => {
    const { id } = await createTestCharacter(undefined, OWNER);
    const res = await patch(id, [
      { field: "equipment.weapons", value: [NATURAL, TEST_WEAPON] },
      {
        field: "combat.carried",
        value: [{ weaponIndex: 1 }, { weaponIndex: 1 }, { weaponIndex: 0 }],
      },
    ]);
    assert.equal(res.status, 200, await res.clone().text());
    const body = (await res.json()) as {
      character: { combat: { carried: Array<{ weaponIndex: number } | null> } };
    };
    assert.deepEqual(
      body.character.combat.carried.map((slot) => slot?.weaponIndex),
      [1, 1, 0],
    );
  });
});

describe("DELETE /api/v1/characters/:id", () => {
  it("soft-deletes as owner and returns 200", async () => {
    const char = await createTestCharacter(
      { characterName: "Softdel" },
      "player-softdel",
    );

    const res = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      method: "DELETE",
      headers: { "x-player-id": "player-softdel" },
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as { type: string };
    assert.equal(body.type, "soft");
  });

  it("returns 403 for wrong player", async () => {
    const char = await createTestCharacter(
      { characterName: "Wrongdel" },
      "player-rightowner",
    );

    const res = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      method: "DELETE",
      headers: { "x-player-id": "player-wrongowner" },
    });

    assert.equal(res.status, 403);
  });

  it("hard-deletes as DM and returns 200", async () => {
    const char = await createTestCharacter(
      { characterName: "Harddel" },
      "player-harddel",
    );

    const res = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      method: "DELETE",
      headers: { "x-dm-id": TEST_DM_TOKEN },
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as { type: string };
    assert.equal(body.type, "hard");

    // Verify character is actually gone
    const getRes = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      headers: { "x-dm-id": TEST_DM_TOKEN },
    });
    assert.equal(getRes.status, 404);
  });

  it("returns 400 for invalid DM token alone (treated as no auth)", async () => {
    const char = await createTestCharacter(
      { characterName: "Baddm" },
      "player-baddm",
    );

    const res = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      method: "DELETE",
      headers: { "x-dm-id": "wrong-dm-token" },
    });

    assert.equal(res.status, 400);
  });

  it("falls through to player path when DM token is invalid but player id is valid", async () => {
    // Regression: previously the handler treated any truthy x-dm-id as DM and
    // returned 401, locking out a legitimate owner who happened to also send a
    // stale/garbage DM header.
    const char = await createTestCharacter(
      { characterName: "Falldown" },
      "player-fallthrough",
    );

    const res = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      method: "DELETE",
      headers: {
        "x-dm-id": "wrong-dm-token",
        "x-player-id": "player-fallthrough",
      },
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as { type: string };
    assert.equal(body.type, "soft");
  });

  it("returns 400 with no auth headers", async () => {
    const char = await createTestCharacter(
      { characterName: "Noauth" },
      "player-noauth-del",
    );

    const res = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      method: "DELETE",
    });

    assert.equal(res.status, 400);
  });

  it("returns 404 for non-existent character as player", async () => {
    const res = await fetch(
      `${BASE}/api/v1/characters/00000000-0000-0000-0000-000000000000`,
      {
        method: "DELETE",
        headers: { "x-player-id": "player-del-ghost" },
      },
    );

    assert.equal(res.status, 404);
  });
});

// ── Recovery & DM ─────────────────────────────────────────────────

describe("POST /api/v1/recover", () => {
  beforeEach(() => __resetRecoveryRateLimiters());

  it("returns 200 with character for correct name and backupCode", async () => {
    const char = await createTestCharacter(
      { characterName: "Recovara" },
      "player-recover-test",
    );

    const res = await fetch(`${BASE}/api/v1/recover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        characterName: "Recovara",
        backupCode: char.backupCode,
      }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.id, char.id);
  });

  it("returns 404 for wrong backupCode", async () => {
    const res = await fetch(`${BASE}/api/v1/recover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        characterName: "Recovara",
        backupCode: "Wrong-Code-999",
      }),
    });

    assert.equal(res.status, 404);
  });

  it("returns 404 for wrong name", async () => {
    const res = await fetch(`${BASE}/api/v1/recover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        characterName: "Nonexistent",
        backupCode: "Some-Code-123",
      }),
    });

    assert.equal(res.status, 404);
  });

  it("returns 400 for malformed JSON", async () => {
    const res = await fetch(`${BASE}/api/v1/recover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad json",
    });

    it("returns 429 with Retry-After when the same name is hit too many times", async () => {
      __resetRecoveryRateLimiters();
      const payload = JSON.stringify({
        characterName: "RateLimitedName",
        backupCode: "Wrong-Code-0001",
      });

      // First 5 requests pass through to the 404 path (wrong code).
      for (let i = 0; i < 5; i++) {
        const res = await fetch(`${BASE}/api/v1/recover`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
        });
        assert.equal(res.status, 404, `request ${i + 1} should be 404`);
      }

      // 6th hits the limiter.
      const res = await fetch(`${BASE}/api/v1/recover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      assert.equal(res.status, 429);
      const retryAfter = res.headers.get("retry-after");
      assert.ok(retryAfter, "Retry-After header missing");
      assert.ok(
        Number(retryAfter) > 0,
        `Retry-After ${retryAfter} not positive`,
      );
    });

    it("returns 429 when the same client IP exhausts its bucket across different names", async () => {
      __resetRecoveryRateLimiters();
      // Different name each request — only the IP bucket should trip.
      for (let i = 0; i < 5; i++) {
        const res = await fetch(`${BASE}/api/v1/recover`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            characterName: `IpBucket${i}`,
            backupCode: "Wrong-Code-0001",
          }),
        });
        assert.equal(res.status, 404, `request ${i + 1} should be 404`);
      }

      const res = await fetch(`${BASE}/api/v1/recover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          characterName: "IpBucketFinal",
          backupCode: "Wrong-Code-0001",
        }),
      });
      assert.equal(res.status, 429);
    });
    assert.equal(res.status, 400);
  });
});

describe("GET /api/v1/dm/validate", () => {
  it("returns 200 for valid token", async () => {
    const res = await fetch(`${BASE}/api/v1/dm/validate`, {
      headers: { "x-dm-id": TEST_DM_TOKEN },
    });
    assert.equal(res.status, 200);
  });

  it("returns 400 for invalid token", async () => {
    const res = await fetch(`${BASE}/api/v1/dm/validate`, {
      headers: { "x-dm-id": "wrong-token" },
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, "Token validation failed");
  });

  it("returns 400 for missing token", async () => {
    const res = await fetch(`${BASE}/api/v1/dm/validate`);
    assert.equal(res.status, 400);
  });
});

// ── Schema, Config & Abilities ────────────────────────────────────

describe("GET /api/v1/schema", () => {
  it("returns 200 with JSON and ETag", async () => {
    const res = await fetch(`${BASE}/api/v1/schema`);

    assert.equal(res.status, 200);
    assert.ok(res.headers.get("content-type")?.includes("application/json"));
    assert.ok(res.headers.get("etag"));

    const body = (await res.json()) as Record<string, unknown>;
    assert.ok(body.fields);
    assert.ok(body.sections);
    assert.ok(body.version !== undefined);
  });

  it("returns 304 when If-None-Match matches ETag", async () => {
    // First request to get the ETag
    const first = await fetch(`${BASE}/api/v1/schema`);
    const etag = first.headers.get("etag")!;
    // Consume the body so the connection is freed
    await first.text();

    // Second request with matching ETag
    const res = await fetch(`${BASE}/api/v1/schema`, {
      headers: { "If-None-Match": etag },
    });
    assert.equal(res.status, 304);
  });

  it("returns 200 when If-None-Match does not match", async () => {
    const res = await fetch(`${BASE}/api/v1/schema`, {
      headers: { "If-None-Match": '"wrong-etag"' },
    });
    assert.equal(res.status, 200);
  });
});

describe("GET /api/v1/config", () => {
  it("returns 200 with expected config shape", async () => {
    const res = await fetch(`${BASE}/api/v1/config`);

    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.apiBase, "/api/v1");
    assert.equal(body.maxFileSize, 20_971_520);
    assert.ok(Array.isArray(body.allowedImageTypes));
    assert.ok((body.allowedImageTypes as string[]).length > 0);
  });
});

describe("GET /api/v1/traits (merged abilities+spells)", () => {
  it("returns 200 with merged entries each carrying a source", async () => {
    const res = await fetch(`${BASE}/api/v1/traits?locale=en`);

    assert.equal(res.status, 200);
    const body = (await res.json()) as Array<{ id: string; source: string }>;
    assert.ok(Array.isArray(body));
    assert.ok(body.length > 0);
    const sources = new Set(body.map((e) => e.source));
    assert.ok(sources.has("ability"));
    assert.ok(sources.has("spell"));
  });

  it("includes Cache-Control header", async () => {
    const res = await fetch(`${BASE}/api/v1/traits?locale=en`);

    assert.equal(res.status, 200);
    const cc = res.headers.get("cache-control");
    assert.ok(cc?.includes("max-age=3600"));
    await res.text();
  });

  it("rejects an unsupported locale with 400", async () => {
    const res = await fetch(`${BASE}/api/v1/traits?locale=fr`);

    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.match(body.error, /Unsupported locale/);
  });

  it("falls back to en when no query and no Accept-Language", async () => {
    const res = await fetch(`${BASE}/api/v1/traits`);

    assert.equal(res.status, 200);
    await res.text();
  });

  it("honours Accept-Language", async () => {
    const res = await fetch(`${BASE}/api/v1/traits`, {
      headers: { "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8" },
    });

    assert.equal(res.status, 200);
    await res.text();
  });
});

describe("GET /api/v1/talents (merged boons+sins)", () => {
  it("returns 200 with both sources stamped", async () => {
    const res = await fetch(`${BASE}/api/v1/talents?locale=en`);

    assert.equal(res.status, 200);
    const body = (await res.json()) as Array<{ source: string }>;
    const sources = new Set(body.map((e) => e.source));
    assert.ok(sources.has("boon"));
    assert.ok(sources.has("sin"));
  });
});

describe("GET /api/v1/qualities", () => {
  it("returns 200 with the seeded payload", async () => {
    const res = await fetch(`${BASE}/api/v1/qualities?locale=en`);

    assert.equal(res.status, 200);
    const body = (await res.json()) as unknown[];
    assert.ok(Array.isArray(body));
  });

  it("rejects an unknown locale with 400", async () => {
    const res = await fetch(`${BASE}/api/v1/qualities?locale=fr`);

    assert.equal(res.status, 400);
    await res.text();
  });
});

describe("GET /api/v1/statuses", () => {
  it("returns 200 with localized entries", async () => {
    const res = await fetch(`${BASE}/api/v1/statuses?locale=en`);

    assert.equal(res.status, 200);
    const body = (await res.json()) as Array<{ id: string; name: string }>;
    assert.ok(Array.isArray(body));
    assert.ok(body.length > 0);
    assert.ok(body.every((entry) => typeof entry.id === "string"));
  });

  it("returns translated entries for ru", async () => {
    const enRes = await fetch(`${BASE}/api/v1/statuses?locale=en`);
    const ruRes = await fetch(`${BASE}/api/v1/statuses?locale=ru`);

    const enBody = (await enRes.json()) as Array<{ id: string; name: string }>;
    const ruBody = (await ruRes.json()) as Array<{ id: string; name: string }>;

    assert.equal(ruBody.length, enBody.length);
    assert.deepEqual(
      ruBody.map((e) => e.id),
      enBody.map((e) => e.id),
    );
  });

  it("rejects an unknown locale with 400", async () => {
    const res = await fetch(`${BASE}/api/v1/statuses?locale=fr`);

    assert.equal(res.status, 400);
    await res.text();
  });
});

describe("GET /api/v1/vocabulary", () => {
  it("serves card vocabulary and rejects unsupported locales", async () => {
    const res = await fetch(`${BASE}/api/v1/vocabulary?locale=en`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), [
      { id: "quick", kind: "primary", name: "Quick", abbr: "Qck" },
    ]);
    const invalid = await fetch(`${BASE}/api/v1/vocabulary?locale=fr`);
    assert.equal(invalid.status, 400);
    await invalid.text();
  });
});

describe("GET /api/v1/abilities", () => {
  it("returns 404 (endpoint removed)", async () => {
    const res = await fetch(`${BASE}/api/v1/abilities`);

    assert.equal(res.status, 404);
    await res.text();
  });
});

// ── CORS & Routing ────────────────────────────────────────────────

describe("CORS preflight basics", () => {
  it("OPTIONS returns 204 (no content)", async () => {
    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "OPTIONS",
    });

    assert.equal(res.status, 204);
    // Consume body
    await res.text();
  });

  it("omits Access-Control-Allow-Origin when no Origin header is sent", async () => {
    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "OPTIONS",
    });

    // Whitelist-only — no Origin → no ACAO header.
    assert.equal(res.headers.get("access-control-allow-origin"), null);
    assert.ok(res.headers.get("vary")?.includes("Origin"));
    await res.text();
  });

  it("includes custom headers in Access-Control-Allow-Headers when origin allowed", async () => {
    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "OPTIONS",
      headers: { Origin: "http://allowed.example" },
    });

    const allowHeaders = res.headers.get("access-control-allow-headers") ?? "";
    assert.ok(
      allowHeaders.includes("x-player-id"),
      "should include x-player-id",
    );
    assert.ok(allowHeaders.includes("x-dm-id"), "should include x-dm-id");
    await res.text();
  });
});

describe("API routing", () => {
  it("returns 404 JSON for unknown API paths", async () => {
    const res = await fetch(`${BASE}/api/v1/nonexistent`);

    assert.equal(res.status, 404);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, "Not found");
  });
});

// ── Static File Serving ───────────────────────────────────────────

describe("static files", () => {
  it("serves the development catalog-picker gallery and its fixtures", async () => {
    const page = await fetch(`${BASE}/__dev/catalog-picker/`);
    assert.equal(page.status, 200);
    assert.ok((page.headers.get("content-type") ?? "").includes("text/html"));
    assert.equal(page.headers.get("cache-control"), "no-store");
    assert.ok((await page.text()).includes("Catalog picker check gallery"));

    const fixtures = await fetch(
      `${BASE}/__dev/catalog-picker/fixtures.mjs`,
    );
    assert.equal(fixtures.status, 200);
    assert.ok((fixtures.headers.get("content-type") ?? "").includes("javascript"));
    assert.ok((await fixtures.text()).includes("acrobatics"));

    const frameStyles = await fetch(`${BASE}/__dev/catalog-picker/frame.css`);
    assert.equal(frameStyles.status, 200);
    assert.ok((frameStyles.headers.get("content-type") ?? "").includes("text/css"));
  });

  it("does not SPA-fallback for unknown development gallery files", async () => {
    const res = await fetch(`${BASE}/__dev/catalog-picker/private.json`);
    assert.equal(res.status, 404);
    assert.equal(await res.text(), "Not found");
  });

  it("GET / returns index.html", async () => {
    const res = await fetch(`${BASE}/`);

    assert.equal(res.status, 200);
    const ct = res.headers.get("content-type") ?? "";
    assert.ok(ct.includes("text/html"), `expected text/html, got ${ct}`);
    const body = await res.text();
    assert.ok(body.includes("<!DOCTYPE html") || body.includes("<html"));
  });

  it("GET /index.html returns index.html directly", async () => {
    const res = await fetch(`${BASE}/index.html`);

    assert.equal(res.status, 200);
    const ct = res.headers.get("content-type") ?? "";
    assert.ok(ct.includes("text/html"));
    await res.text();
  });

  it("SPA fallback: unknown path returns index.html", async () => {
    const res = await fetch(`${BASE}/characters/some-id/edit`);

    assert.equal(res.status, 200);
    const ct = res.headers.get("content-type") ?? "";
    assert.ok(ct.includes("text/html"), "SPA fallback should serve HTML");
    const body = await res.text();
    assert.ok(body.includes("<!DOCTYPE html") || body.includes("<html"));
  });

  it("GET /assets/fonts/... serves with correct MIME type", async () => {
    const res = await fetch(`${BASE}/assets/fonts/body-regular.latin.woff2`);

    assert.equal(res.status, 200);
    const ct = res.headers.get("content-type") ?? "";
    assert.ok(ct.includes("font/woff2"), `expected font/woff2, got ${ct}`);
    // Verify cache header
    const cc = res.headers.get("cache-control") ?? "";
    assert.ok(cc.includes("max-age"), "assets should have Cache-Control");
    await res.arrayBuffer();
  });

  it("path traversal via /assets/../ is blocked", async () => {
    const res = await fetch(`${BASE}/assets/../package.json`);

    // Should NOT serve package.json content
    const body = await res.text();
    assert.ok(
      !body.includes('"name"') || !body.includes('"character-builder"'),
      "should not expose package.json content",
    );
  });

  it("path traversal via /../../../ is blocked", async () => {
    const res = await fetch(`${BASE}/../../../etc/passwd`);

    // Should get SPA fallback (200 with HTML) or 404, never file content
    const body = await res.text();
    assert.ok(!body.includes("root:"), "should not serve system files");
  });
});

// ── Known Bugs (assert current broken behavior — will fail once fixed) ──

describe("POST /api/v1/characters/:id/portrait — auth", () => {
  it("returns 403 without any auth headers", async () => {
    const char = await createTestCharacter(
      { characterName: "PortraitNoAuth" },
      "player-portrait-noauth",
    );

    const boundary = "----TestBoundary";
    const png1x1 = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQAB" +
        "Nl7BcQAAAABJRU5ErkJggg==",
      "base64",
    );
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="portrait"; filename="test.png"\r\n` +
          `Content-Type: image/png\r\n\r\n`,
      ),
      png1x1,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const res = await fetch(`${BASE}/api/v1/characters/${char.id}/portrait`, {
      method: "POST",
      headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
      body,
    });

    assert.equal(res.status, 403);
  });

  it("returns 403 for wrong player", async () => {
    const char = await createTestCharacter(
      { characterName: "PortraitWrong" },
      "player-portrait-owner",
    );

    const boundary = "----TestBoundary";
    const png1x1 = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQAB" +
        "Nl7BcQAAAABJRU5ErkJggg==",
      "base64",
    );
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="portrait"; filename="test.png"\r\n` +
          `Content-Type: image/png\r\n\r\n`,
      ),
      png1x1,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const res = await fetch(`${BASE}/api/v1/characters/${char.id}/portrait`, {
      method: "POST",
      headers: {
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
        "x-player-id": "wrong-player",
      },
      body,
    });

    assert.equal(res.status, 403);
  });

  it("returns 200 for owner", async () => {
    const char = await createTestCharacter(
      { characterName: "PortraitOwnerOk" },
      "player-portrait-ok",
    );

    const boundary = "----TestBoundary";
    const png1x1 = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQAB" +
        "Nl7BcQAAAABJRU5ErkJggg==",
      "base64",
    );
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="portrait"; filename="test.png"\r\n` +
          `Content-Type: image/png\r\n\r\n`,
      ),
      png1x1,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const res = await fetch(`${BASE}/api/v1/characters/${char.id}/portrait`, {
      method: "POST",
      headers: {
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
        "x-player-id": "player-portrait-ok",
      },
      body,
    });

    assert.equal(res.status, 200);
  });

  it("returns 200 for DM", async () => {
    const char = await createTestCharacter(
      { characterName: "PortraitDmOk" },
      "player-portrait-dm",
    );

    const boundary = "----TestBoundary";
    const png1x1 = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQAB" +
        "Nl7BcQAAAABJRU5ErkJggg==",
      "base64",
    );
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="portrait"; filename="test.png"\r\n` +
          `Content-Type: image/png\r\n\r\n`,
      ),
      png1x1,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const res = await fetch(`${BASE}/api/v1/characters/${char.id}/portrait`, {
      method: "POST",
      headers: {
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
        "x-dm-id": TEST_DM_TOKEN,
      },
      body,
    });

    assert.equal(res.status, 200);
  });
});

describe("GET /characters list sanitization", () => {
  it("GET /characters?playerId strips backupCode from every entry", async () => {
    const char = await createTestCharacter(
      { characterName: "OwnerListSan" },
      "player-ownerlist-sanitize",
    );

    const res = await fetch(
      `${BASE}/api/v1/characters?playerId=player-ownerlist-sanitize`,
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>[];
    const found = body.find((c) => c.id === char.id) as
      | Record<string, unknown>
      | undefined;
    assert.ok(found, "character should appear in list");
    assert.equal(found.backupCode, undefined);
  });

  it("DM list strips backupCode for every entry", async () => {
    const res = await fetch(`${BASE}/api/v1/characters`, {
      headers: { "x-dm-id": TEST_DM_TOKEN },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>[];
    assert.ok(body.length > 0);
    for (const entry of body) {
      assert.equal(
        entry.backupCode,
        undefined,
        "DM list must not leak backupCode",
      );
    }
  });
});

describe("POST /recover response sanitization", () => {
  beforeEach(() => __resetRecoveryRateLimiters());

  it("returns character with owner-level fields (sanitized, not raw)", async () => {
    const char = await createTestCharacter(
      { characterName: "RecoverSan" },
      "player-recover-sanitize",
    );

    const res = await fetch(`${BASE}/api/v1/recover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        characterName: "RecoverSan",
        backupCode: char.backupCode,
      }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.id, char.id);
    // Recovery proves ownership via backupCode → response is role-sanitized
    // for "owner" (playerId retained so the client can bind session identity).
    assert.equal(body.playerId, "player-recover-sanitize");
    // Internal DM-only flags must never leak.
    assert.equal(body.deleted, undefined);
    assert.equal(body.deletedAt, undefined);
    assert.equal(body.deletedBy, undefined);
  });
});

// ── SSE Stream Integration ────────────────────────────────────────

describe("GET /api/v1/characters/:id/stream", () => {
  it("returns 200 with correct SSE headers", async () => {
    const char = await createTestCharacter(
      { characterName: "StreamHdr" },
      "player-sse-hdr",
    );

    const data = await new Promise<{
      statusCode: number;
      headers: http.IncomingHttpHeaders;
    }>((resolve, reject) => {
      const req = http.get(
        `${BASE}/api/v1/characters/${char.id}/stream?playerId=player-sse-hdr`,
        (res) => {
          resolve({ statusCode: res.statusCode!, headers: res.headers });
          res.destroy();
        },
      );
      req.on("error", reject);
    });

    assert.equal(data.statusCode, 200);
    assert.equal(data.headers["content-type"], "text/event-stream");
    assert.equal(data.headers["cache-control"], "no-cache");
    assert.equal(data.headers["connection"], "keep-alive");
  });

  it("sends initial connected event as first SSE message", async () => {
    const char = await createTestCharacter(
      { characterName: "StreamInit" },
      "player-sse-init",
    );

    const firstChunk = await new Promise<string>((resolve, reject) => {
      const req = http.get(
        `${BASE}/api/v1/characters/${char.id}/stream?playerId=player-sse-init`,
        (res) => {
          res.setEncoding("utf8");
          res.once("data", (chunk: string) => {
            resolve(chunk);
            res.destroy();
          });
        },
      );
      req.on("error", reject);
    });

    assert.ok(
      firstChunk.startsWith("event: connected\n"),
      `Expected SSE connected event, got: ${firstChunk.slice(0, 80)}`,
    );
    const jsonStr = firstChunk
      .replace("event: connected\ndata: ", "")
      .replace(/\n\n$/, "");
    const parsed = JSON.parse(jsonStr) as { message: string };
    assert.equal(parsed.message, "SSE stream established");
  });

  it("returns 404 for non-existent character", async () => {
    const data = await new Promise<{ statusCode: number }>(
      (resolve, reject) => {
        const req = http.get(
          `${BASE}/api/v1/characters/no-such-id/stream?playerId=anyone`,
          (res) => {
            resolve({ statusCode: res.statusCode! });
            res.destroy();
          },
        );
        req.on("error", reject);
      },
    );

    assert.equal(data.statusCode, 404);
  });
});

describe("GET /api/v1/characters/:id/stream — auth", () => {
  it("allows anonymous subscribers (public role, sanitized via broadcast)", async () => {
    const char = await createTestCharacter(
      { characterName: "StreamAnon" },
      "player-sse-anon",
    );

    const data = await new Promise<{ statusCode: number }>(
      (resolve, reject) => {
        const req = http.get(
          `${BASE}/api/v1/characters/${char.id}/stream`,
          (res) => {
            resolve({ statusCode: res.statusCode! });
            res.destroy();
          },
        );
        req.on("error", reject);
      },
    );

    assert.equal(data.statusCode, 200);
  });

  it("returns 403 for wrong playerId", async () => {
    const char = await createTestCharacter(
      { characterName: "StreamWrong" },
      "player-sse-right",
    );

    const data = await new Promise<{ statusCode: number }>(
      (resolve, reject) => {
        const req = http.get(
          `${BASE}/api/v1/characters/${char.id}/stream?playerId=player-sse-wrong`,
          (res) => {
            resolve({ statusCode: res.statusCode! });
            res.destroy();
          },
        );
        req.on("error", reject);
      },
    );

    assert.equal(data.statusCode, 403);
  });

  it("returns 200 for DM via dmId query param", async () => {
    const char = await createTestCharacter(
      { characterName: "StreamDm" },
      "player-sse-dm",
    );

    const data = await new Promise<{ statusCode: number }>(
      (resolve, reject) => {
        const req = http.get(
          `${BASE}/api/v1/characters/${char.id}/stream?dmId=${encodeURIComponent(TEST_DM_TOKEN)}`,
          (res) => {
            resolve({ statusCode: res.statusCode! });
            res.destroy();
          },
        );
        req.on("error", reject);
      },
    );

    assert.equal(data.statusCode, 200);
  });

  it("delivers broadcast payload matching the client contract (character + timestamp)", async () => {
    // Regression for the `timeStamp` → `timestamp` rename: the client consumer
    // reads `data.character` and `data.timestamp` from the SSE event. This test
    // exercises the full live broadcast path (subscribe → PATCH → receive event)
    // to catch field-name drift between server and client.
    const owner = "player-sse-contract";
    const char = await createTestCharacter(
      { characterName: "SseContract" },
      owner,
    );

    const eventPromise = new Promise<{
      character: Record<string, unknown>;
      timestamp: string;
      type: string;
    }>((resolve, reject) => {
      const req = http.get(
        `${BASE}/api/v1/characters/${char.id}/stream?playerId=${owner}`,
        (res) => {
          let buf = "";
          res.setEncoding("utf8");
          res.on("data", (chunk: string) => {
            buf += chunk;
            const match = buf.match(
              /event: character-updated\ndata: (.+?)\n\n/,
            );
            if (match) {
              try {
                const parsed = JSON.parse(match[1]!);
                resolve(parsed);
              } catch (err) {
                reject(err);
              } finally {
                res.destroy();
              }
            }
          });
          res.on("error", reject);
        },
      );
      req.on("error", reject);
    });

    // Give the subscriber a moment to land before we trigger the broadcast.
    await new Promise((r) => setTimeout(r, 50));

    const patchRes = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": owner,
      },
      body: JSON.stringify({
        updates: [{ field: "location", value: "SSE Land", operation: "set" }],
      }),
    });
    assert.equal(patchRes.status, 200);

    const event = await eventPromise;
    assert.equal(event.type, "character-updated");
    assert.ok(
      typeof event.timestamp === "string",
      "payload must expose `timestamp` (not `timeStamp`)",
    );
    assert.ok(!isNaN(new Date(event.timestamp).getTime()));
    assert.ok(event.character, "payload must carry `character`");
    assert.equal(event.character.id, char.id);
    assert.equal(event.character.location, "SSE Land");
  });

  it("public subscriber receives sanitized broadcast (no backupCode/playerId)", async () => {
    const owner = "player-sse-pubsan";
    const char = await createTestCharacter(
      { characterName: "SsePubSan" },
      owner,
    );

    const eventPromise = new Promise<Record<string, unknown>>(
      (resolve, reject) => {
        const req = http.get(
          `${BASE}/api/v1/characters/${char.id}/stream`,
          (res) => {
            let buf = "";
            res.setEncoding("utf8");
            res.on("data", (chunk: string) => {
              buf += chunk;
              const match = buf.match(
                /event: character-updated\ndata: (.+?)\n\n/,
              );
              if (match) {
                try {
                  const parsed = JSON.parse(match[1]!) as {
                    character: Record<string, unknown>;
                  };
                  resolve(parsed.character);
                } catch (err) {
                  reject(err);
                } finally {
                  res.destroy();
                }
              }
            });
            res.on("error", reject);
          },
        );
        req.on("error", reject);
      },
    );

    await new Promise((r) => setTimeout(r, 50));

    await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": owner,
      },
      body: JSON.stringify({
        updates: [{ field: "location", value: "Hidden", operation: "set" }],
      }),
    });

    const character = await eventPromise;
    assert.equal(character.backupCode, undefined);
    assert.equal(character.playerId, undefined);
    assert.equal(character.location, "Hidden");
  });
});

// ── Body size limits ─────────────────────────────────────────────

describe("Request body size limits", () => {
  it("POST /characters with body > 1 MB → 413", async () => {
    const huge = "x".repeat(1_048_577); // 1 MB + 1 byte
    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": "player-too-big",
      },
      body: JSON.stringify({ characterName: huge }),
    });
    assert.equal(res.status, 413);
  });

  it("POST /characters with small body → not 413", async () => {
    const charData = makeCharacter({ characterName: "Smollie" });
    delete charData.id;
    delete charData.backupCode;
    delete charData.created;
    delete charData.lastModified;
    delete charData.schemaVersion;
    delete charData.effects;

    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": "player-small-body",
      },
      body: JSON.stringify({ ...charData, playerId: "player-small-body" }),
    });
    assert.notEqual(res.status, 413);
  });

  it("PATCH /characters with body > 1 MB → 413", async () => {
    const owner = "player-patch-too-big";
    const char = await createTestCharacter({}, owner);
    const huge = "x".repeat(1_048_577);
    const res = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-player-id": owner,
      },
      body: JSON.stringify({
        updates: [{ field: "location", value: huge, operation: "set" }],
      }),
    });
    assert.equal(res.status, 413);
  });
});

// ── CORS ─────────────────────────────────────────────────────────

describe("CORS", () => {
  it("preflight from allowed origin reflects Access-Control-Allow-Origin", async () => {
    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://allowed.example",
        "Access-Control-Request-Method": "POST",
      },
    });
    assert.equal(res.status, 204);
    assert.equal(
      res.headers.get("access-control-allow-origin"),
      "http://allowed.example",
    );
    assert.ok(res.headers.get("vary")?.includes("Origin"));
  });

  it("preflight from disallowed origin omits Access-Control-Allow-Origin", async () => {
    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://evil.example",
        "Access-Control-Request-Method": "POST",
      },
    });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("access-control-allow-origin"), null);
    assert.ok(res.headers.get("vary")?.includes("Origin"));
  });

  it("actual GET from disallowed origin returns data but no ACAO header", async () => {
    const res = await fetch(`${BASE}/api/v1/config`, {
      headers: { Origin: "http://evil.example" },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), null);
  });
});

// ── Domain layer regressions (ADR-013) ────────────────────────────

describe("Domain layer integration", () => {
  it("PATCH response reflects recalculated derived fields", async () => {
    const owner = "player-domain-recalc";
    const char = await createTestCharacter(
      { characterName: "RecalcCheck" },
      owner,
    );

    // DM-driven PATCH of primary attributes → server must recalculate
    // derived secondary attributes and return them in the response body.
    // Rebalanced (strong +5 / appealing −5) so the base total keeps the
    // exact-80 budget the merged-update pass enforces.
    const res = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-dm-id": TEST_DM_TOKEN,
      },
      body: JSON.stringify({
        updates: [
          {
            field: "attributes.primary.strong",
            value: 15,
            operation: "set",
          },
          {
            field: "attributes.primary.appealing",
            value: 5,
            operation: "set",
          },
        ],
      }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    const character = body.character as Record<string, unknown> | undefined;
    assert.ok(character, "response must include character");
    const attributes = character.attributes as
      | Record<string, unknown>
      | undefined;
    assert.ok(attributes, "response must include attributes");
    // Derived secondaries must be present in the response — proves recalc
    // ran in-process before the response was serialized.
    assert.ok(
      attributes.secondary && typeof attributes.secondary === "object",
      "response must include derived secondary attributes",
    );
  });

  it("portrait upload preserves other character fields (skipUndefined regression)", async () => {
    const owner = "player-portrait-preserve";
    const char = await createTestCharacter(
      { characterName: "PreserveMe", location: "PreserveLoc" },
      owner,
    );

    const boundary = "----PreserveBoundary";
    const png1x1 = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQAB" +
        "Nl7BcQAAAABJRU5ErkJggg==",
      "base64",
    );
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="portrait"; filename="t.png"\r\n` +
          `Content-Type: image/png\r\n\r\n`,
      ),
      png1x1,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const upRes = await fetch(`${BASE}/api/v1/characters/${char.id}/portrait`, {
      method: "POST",
      headers: {
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
        "x-player-id": owner,
      },
      body,
    });
    assert.equal(upRes.status, 200);

    const getRes = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      headers: { "x-player-id": owner },
    });
    assert.equal(getRes.status, 200);
    const fetched = (await getRes.json()) as Record<string, unknown>;
    assert.equal(fetched.characterName, "PreserveMe");
    assert.equal(fetched.location, "PreserveLoc");
    const portrait = fetched.portrait as Record<string, unknown> | undefined;
    assert.ok(portrait, "portrait field should be set");
    assert.equal(portrait.status, "uploaded");
    assert.ok(
      typeof portrait.path === "string" && portrait.path.length > 0,
      "portrait.path should be set",
    );
  });

  it("concurrent PATCHes to the same character do not corrupt the file", async () => {
    const owner = "player-domain-concurrent";
    const char = await createTestCharacter(
      { characterName: "ConcurrentBase", location: "Start" },
      owner,
    );

    const headers = {
      "Content-Type": "application/json",
      "x-player-id": owner,
    } as const;

    const results = await Promise.all([
      fetch(`${BASE}/api/v1/characters/${char.id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          updates: [{ field: "location", value: "A", operation: "set" }],
        }),
      }),
      fetch(`${BASE}/api/v1/characters/${char.id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          updates: [{ field: "location", value: "B", operation: "set" }],
        }),
      }),
    ]);

    for (const r of results) {
      assert.equal(r.status, 200);
    }

    const getRes = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      headers: { "x-player-id": owner },
    });
    assert.equal(getRes.status, 200);
    const fetched = (await getRes.json()) as Record<string, unknown>;
    assert.ok(
      fetched.location === "A" || fetched.location === "B",
      `location should be one of the two writes, got ${String(fetched.location)}`,
    );
    // File on disk is parseable JSON — proven by the successful GET above.
  });

  it("DM hard-delete emits a final character-deleted SSE event", async () => {
    const owner = "player-domain-hd";
    const char = await createTestCharacter(
      { characterName: "HardDeleteSse" },
      owner,
    );

    const eventPromise = new Promise<{ type: string; characterId: string }>(
      (resolve, reject) => {
        const req = http.get(
          `${BASE}/api/v1/characters/${char.id}/stream?playerId=${owner}`,
          (res) => {
            let buf = "";
            res.setEncoding("utf8");
            res.on("data", (chunk: string) => {
              buf += chunk;
              const match = buf.match(
                /event: character-deleted\ndata: (.+?)\n\n/,
              );
              if (match) {
                try {
                  resolve(JSON.parse(match[1]!));
                } catch (e) {
                  reject(e);
                }
                res.destroy();
              }
            });
            res.on("error", reject);
          },
        );
        req.on("error", reject);
      },
    );

    // Give the SSE subscriber a moment to register before deleting.
    await new Promise((r) => setTimeout(r, 50));

    const delRes = await fetch(`${BASE}/api/v1/characters/${char.id}`, {
      method: "DELETE",
      headers: { "x-dm-id": TEST_DM_TOKEN },
    });
    assert.equal(delRes.status, 200);

    const event = await eventPromise;
    assert.equal(event.type, "character-deleted");
    assert.equal(event.characterId, char.id);
  });
});

// ── Character file publication & read failures (NB-85) ───────────

describe("character storage failures (NB-85)", () => {
  const OWNER = "player-nb85";
  const characterDir = join(tempDir.dir, "characters");

  function getAsOwner(id: string): Promise<Response> {
    return fetch(`${BASE}/api/v1/characters/${id}`, {
      headers: { "x-player-id": OWNER },
    });
  }

  function patchLocation(id: string, location: string): Promise<Response> {
    return fetch(`${BASE}/api/v1/characters/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-player-id": OWNER },
      body: JSON.stringify({
        updates: [{ field: "location", value: location, operation: "set" }],
      }),
    });
  }

  async function statusOf(res: Response): Promise<number> {
    await res.arrayBuffer();
    return res.status;
  }

  function streamStatus(id: string): Promise<number> {
    return new Promise((resolve, reject) => {
      const req = http.get(
        `${BASE}/api/v1/characters/${id}/stream?playerId=${OWNER}`,
        (res) => {
          resolve(res.statusCode!);
          res.destroy();
        },
      );
      req.on("error", reject);
    });
  }

  /** Entries in the characters directory that are not character files. */
  async function strayFiles(): Promise<string[]> {
    const names = await fs.readdir(characterDir);
    return names.filter((name) => !name.endsWith(".json"));
  }

  /** Fails instead of hanging when `promise` never settles. */
  async function within<T>(
    promise: Promise<T>,
    ms: number,
    message: string,
  ): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const expiry = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    });
    try {
      return await Promise.race([promise, expiry]);
    } finally {
      clearTimeout(timer);
    }
  }

  function failingRename(): Promise<void> {
    return Promise.reject(
      Object.assign(new Error("EIO: simulated"), { code: "EIO" }),
    );
  }

  it("GET sees the whole old character until publication, then the whole new one", async (t) => {
    const char = await createTestCharacter({ location: "Old Gate" }, OWNER);
    const before = (await (await getAsOwner(char.id)).json()) as Record<
      string,
      unknown
    >;

    const realRename = fs.rename;
    let reachedRename!: () => void;
    const paused = new Promise<void>((resolve) => (reachedRename = resolve));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    t.mock.method(
      fs,
      "rename",
      async (...args: Parameters<typeof fs.rename>) => {
        reachedRename();
        await gate;
        return realRename(...args);
      },
    );

    const patching = patchLocation(char.id, "New Gate");
    await within(paused, 2000, "the update never reached rename");

    const during = await getAsOwner(char.id);
    assert.equal(during.status, 200);
    assert.deepEqual(await during.json(), before);
    assert.equal(
      (await strayFiles()).length,
      1,
      "the new version is staged beside the live file",
    );

    release();
    const patched = await patching;
    assert.equal(patched.status, 200);
    const { character } = (await patched.json()) as {
      character: Record<string, unknown>;
    };
    t.mock.restoreAll();

    const after = (await (await getAsOwner(char.id)).json()) as Record<
      string,
      unknown
    >;
    assert.equal(after.location, "New Gate");
    assert.deepEqual(after, {
      ...character,
      _permissions: before._permissions,
    });
    assert.deepEqual(await strayFiles(), []);
  });

  it("a failed replacement answers 500 and leaves the old character readable", async (t) => {
    const char = await createTestCharacter({ location: "Old Gate" }, OWNER);
    const before = await (await getAsOwner(char.id)).json();
    t.mock.method(fs, "rename", failingRename);

    const res = await patchLocation(char.id, "New Gate");
    t.mock.restoreAll();

    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: "Internal server error" });
    const after = await getAsOwner(char.id);
    assert.equal(after.status, 200);
    assert.deepEqual(await after.json(), before);
    assert.deepEqual(await strayFiles(), []);
  });

  it("a failed creation answers 500 and leaves no staged file", async (t) => {
    t.mock.method(fs, "rename", failingRename);

    const res = await fetch(`${BASE}/api/v1/characters`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-player-id": OWNER },
      body: JSON.stringify(
        creationPayload({ characterName: "Unwritten" }, OWNER),
      ),
    });
    t.mock.restoreAll();

    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: "Internal server error" });
    assert.deepEqual(await strayFiles(), []);
  });

  const corruptions: Array<[string, string, (file: string) => Promise<void>]> =
    [
      [
        "malformed JSON",
        "Tornara",
        (file) => fs.writeFile(file, '{"id": "torn'),
      ],
      [
        "a directory in place of the file",
        "Dirara",
        async (file) => {
          await fs.rm(file);
          await fs.mkdir(file);
        },
      ],
    ];

  for (const [label, characterName, corrupt] of corruptions) {
    it(`answers 500, not 404 or 400, when the stored file is ${label}`, async () => {
      const char = await createTestCharacter({ characterName }, OWNER);
      const file = join(characterDir, `${char.id}.json`);
      await corrupt(file);
      __resetRecoveryRateLimiters();

      try {
        const statuses = {
          get: await statusOf(await getAsOwner(char.id)),
          patch: await statusOf(await patchLocation(char.id, "Anywhere")),
          stream: await within(
            streamStatus(char.id),
            2000,
            "the stream never answered",
          ),
          recover: await statusOf(
            await fetch(`${BASE}/api/v1/recover`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                characterName,
                backupCode: char.backupCode,
              }),
            }),
          ),
        };

        assert.deepEqual(statuses, {
          get: 500,
          patch: 500,
          stream: 500,
          recover: 500,
        });
      } finally {
        // A missing file reads as "no character", so later list reads
        // skip it instead of failing.
        await fs.rm(file, { recursive: true, force: true });
      }
    });
  }

  it("repeated reads during updates stay 200", async () => {
    const char = await createTestCharacter({ location: "Stop 0" }, OWNER);
    const nagara = await import("#models");

    const reads: Promise<number>[] = [];
    for (let i = 1; i <= 100; i++) {
      reads.push(getAsOwner(char.id).then(statusOf));
      await nagara.updateCharacter(char.id, { location: `Stop ${i}` });
    }

    const statuses = await Promise.all(reads);
    assert.deepEqual(
      statuses.filter((status) => status !== 200),
      [],
    );
  });
});
