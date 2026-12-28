// Exercise the HTTP write paths with isolated storage. The gates hold a
// real PATCH in catalog validation or an upload after its permission read;
// no sleeps or production test hooks are needed to overlap requests.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, beforeEach, describe, it, mock } from "node:test";

import { makeCharacter } from "./helpers/fixtures.mts";
import { startTestServer } from "./helpers/http.mts";
import { createTempDir } from "./helpers/temp-dir.mts";

import type {
  Character,
  CharacterIndex,
  FieldUpdate,
  UpdateValidationResult,
} from "#types";
import type { TestServer } from "./helpers/http.mts";

const temp = await createTempDir();
const owner = { "x-player-id": "player-1" };
const dm = { "x-dm-id": "test-dm-mutations" };
const id = "locked-character";
const file = join(temp.dir, "characters", `${id}.json`);
const recalc = mock.fn((character: Character) => character);
const broadcast = mock.fn();
let server: TestServer;
let url: string;

mock.module("#config", {
  namedExports: {
    ...(await import("#config")),
    DATA_DIR: temp.dir,
    REFERENCE_DIR: temp.referenceDir,
    DM_TOKEN: dm["x-dm-id"],
  },
});

const refs = await import("#models/reference-validation");
const body = await import("../src/lib/body.mts");
const validate = mock.fn(refs.validateCatalogRefs);
const readBody = mock.fn(body.readBody);
const readUpload = mock.fn(body.readBodyBuffer);
mock.module("#models/reference-validation", {
  namedExports: { validateCatalogRefs: validate },
});
mock.module("../src/lib/body.mts", {
  namedExports: { ...body, readBody, readBodyBuffer: readUpload },
});

before(async () => {
  server = await startTestServer(temp);
  url = `${server.baseUrl}/api/v1/characters/${id}`;
  const { initCharacterService } = await import("#models");
  initCharacterService({ recalc, broadcast, broadcastDeleted: mock.fn() });
});

after(async () => {
  await server?.close();
  await temp.cleanup();
});

beforeEach(async () => {
  const { saveCharacter } = await import("#models/storage");
  await saveCharacter(
    makeCharacter({ id, experience: { total: 80, unspent: 60 } }),
  );
  recalc.mock.resetCalls();
  broadcast.mock.resetCalls();
});

function patch(
  updates: FieldUpdate[],
  headers: Record<string, string> = owner,
): Promise<Response> {
  return fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ updates }),
  });
}

async function stored(): Promise<Character> {
  const response = await fetch(url, { headers: owner });
  assert.equal(response.status, 200);
  return (await response.json()) as Character;
}

/** Fail promptly if a handler returns before reaching its gate. */
async function waitForGate(
  gate: Promise<void>,
  request: Promise<Response>,
): Promise<void> {
  const early = await Promise.race([gate, request]);
  if (early) assert.fail(`Unexpected ${early.status}: ${await early.text()}`);
}

/** Release the first PATCH only after the second request body has arrived. */
async function overlap(
  first: FieldUpdate[],
  second: FieldUpdate[],
): Promise<number[]> {
  const paused = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const received = Promise.withResolvers<void>();
  validate.mock.mockImplementationOnce(async (...args) => {
    paused.resolve();
    await resume.promise;
    return refs.validateCatalogRefs(...args);
  });
  const a = patch(first, dm);
  await waitForGate(paused.promise, a);
  readBody.mock.mockImplementationOnce(async (...args) => {
    const data = await body.readBody(...args);
    received.resolve();
    return data;
  });
  const b = patch(second);
  try {
    await waitForGate(received.promise, b);
  } finally {
    resume.resolve();
  }
  return Promise.all([a, b].map(async (request) => {
    const response = await request;
    await response.arrayBuffer();
    return response.status;
  }));
}

describe("locked PATCH (NB-61, NB-84)", { timeout: 60000 }, () => {
  it("preserves both edits across a slow catalog check and updates the index", async () => {
    const results = await overlap(
      [{ field: "experience.total", value: 90 }],
      [{ field: "characterName", value: "New Name" }],
    );
    assert.deepEqual(results, [200, 200]);
    const saved = await stored();
    assert.equal(saved.experience.total, 90);
    assert.equal(saved.characterName, "New Name");
    const index = JSON.parse(
      await readFile(join(temp.dir, "index.json"), "utf8"),
    ) as CharacterIndex;
    assert.equal(index.byId[id]!.name, saved.characterName);
    assert.equal(recalc.mock.callCount(), 2);
    assert.equal(broadcast.mock.callCount(), 2);
  });

  it("keeps both fields in 100 concurrent pairs without a validation delay", async () => {
    let lost = 0;
    for (let i = 0; i < 100; i++) {
      const location = `Gate ${i}`;
      const unspent = i % 51;
      const results = await Promise.all([
        patch([{ field: "location", value: location }]),
        patch([{ field: "experience.unspent", value: unspent }], dm),
      ]);
      for (const r of results) {
        assert.equal(r.status, 200);
        await r.arrayBuffer();
      }
      const saved = await stored();
      if (saved.location !== location || saved.experience.unspent !== unspent) {
        lost++;
      }
    }
    assert.equal(lost, 0, `${lost} of 100 pairs lost a change`);
  });

  it("checks a queued refund against the DM's newly lowered ceiling", async () => {
    const results = await overlap(
      [{ field: "experience.total", value: 65 }],
      [{ field: "experience.unspent", value: 70 }],
    );
    assert.deepEqual(results, [200, 422]);
    assert.deepEqual((await stored()).experience, { total: 65, unspent: 60 });
    assert.equal(recalc.mock.callCount(), 1);
    assert.equal(broadcast.mock.callCount(), 1);
  });

  for (const value of [{ unspent: 81 }, { total: 55 }]) {
    it(`rejects partial XP ${JSON.stringify(value)} without committing any field`, async () => {
      const before = await readFile(file, "utf8");
      const updates = [
        { field: "location", value: "Not saved" },
        { field: "experience", value },
      ];
      const response = await patch(updates);
      assert.equal(response.status, 422);
      const result = (await response.json()) as Omit<
        UpdateValidationResult, "character"
      > & { error: string };
      assert.equal(result.error, "Some updates failed");
      assert.deepEqual(result.validUpdates, updates);
      assert.equal(result.errors[0]!.field, "experience");
      assert.match(result.errors[0]!.error, /cannot exceed total XP/);
      assert.ok(!("character" in result));
      assert.equal(await readFile(file, "utf8"), before);
      assert.equal(recalc.mock.callCount(), 0);
      assert.equal(broadcast.mock.callCount(), 0);
    });
  }

  it("lets a queued valid partial write through after rejecting a mixed batch", async () => {
    const results = await overlap(
      [
        { field: "location", value: "Not saved" },
        { field: "experience", value: { unspent: 90 } },
      ],
      [{ field: "experience", value: { total: 100 } }],
    );
    assert.deepEqual(results, [422, 200]);
    const saved = await stored();
    assert.equal(saved.location, "");
    assert.deepEqual(saved.experience, { total: 100, unspent: 60 });
    assert.equal(recalc.mock.callCount(), 1);
    assert.equal(broadcast.mock.callCount(), 1);
  });

  it("preserves a trait purchase and the latest crop during a portrait upload", async () => {
    const paused = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    readUpload.mock.mockImplementationOnce(async (...args) => {
      paused.resolve();
      await resume.promise;
      return body.readBodyBuffer(...args);
    });
    const form = new FormData();
    form.append(
      "portrait",
      new Blob(["image"], { type: "image/png" }),
      "test.png",
    );
    const upload = fetch(`${url}/portrait`, {
      method: "POST",
      headers: owner,
      body: form,
    });
    await waitForGate(paused.promise, upload);
    const traits = [
      { id: "mystical-tradition-order", tier: "novice", source: "ability" },
    ];
    const crop = { x: 12, y: 17, scale: 1.5, rotation: 30 };
    const dimensions = { width: 320, height: 400 };
    try {
      const response = await patch([
        { field: "traits", value: traits },
        { field: "experience.unspent", value: 50 },
        { field: "portrait.crop", value: crop },
        { field: "portrait.dimensions", value: dimensions },
      ]);
      assert.equal(response.status, 200, await response.text());
    } finally {
      resume.resolve();
    }
    const response = await upload;
    assert.equal(response.status, 200);
    const { portraitPath } = (await response.json()) as { portraitPath: string };
    assert.ok(portraitPath);
    const saved = await stored();
    assert.deepEqual(saved.traits, traits);
    assert.deepEqual(saved.experience, { total: 80, unspent: 50 });
    assert.deepEqual(saved.portrait, {
      path: portraitPath,
      status: "uploaded",
      crop,
      dimensions,
    });
  });
});
