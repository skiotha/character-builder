import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";

import {
  collectAllEffects,
  deserializeAction,
  deserializeEffect,
  groupByPhase,
  normalizeRawEffect,
} from "../../src/rules/effects.mts";
import { createInMemoryRegistry } from "../helpers/registry.mts";

import type { LearnedTrait, RawEffect } from "../../src/rpg-types.mts";

// ── normalizeRawEffect ──────────────────────────────────────────

describe("normalizeRawEffect", () => {
  it("normalizes a typed RawEffect into a ResolvedEffect", () => {
    const raw: RawEffect = {
      target: { kind: "secondary", stat: "defense" },
      modifier: { type: "addFlat", value: 3 },
    };
    const resolved = normalizeRawEffect(raw, "test");
    assert.ok(resolved);
    assert.equal(resolved.modifier.type, "addFlat");
    assert.deepEqual(resolved.target, {
      kind: "secondary",
      stat: "defense",
    });
  });

  it("ignores `duration` (engine has no lifecycle)", () => {
    const raw: RawEffect = {
      target: { kind: "secondary", stat: "defense" },
      modifier: { type: "addFlat", value: 3 },
      duration: "2099-01-01T00:00:00.000Z",
    };
    const resolved = normalizeRawEffect(raw, "test");
    assert.ok(resolved);
    // No `duration` property on ResolvedEffect.
    assert.equal(
      (resolved as unknown as Record<string, unknown>).duration,
      undefined,
    );
  });

  it("ignores unknown wire keys (e.g. `priority`)", () => {
    const raw = {
      target: { kind: "secondary", stat: "defense" },
      modifier: { type: "addFlat", value: 3 },
      priority: 5,
    } as unknown as RawEffect;
    const resolved = normalizeRawEffect(raw, "test");
    assert.ok(resolved);
    // Junk keys never ride through onto the typed effect.
    assert.equal(
      (resolved as unknown as Record<string, unknown>).priority,
      undefined,
    );
  });

  it("rejects unknown modifier verbs with a warn (retired add/mul/set)", () => {
    const warnMock = mock.method(console, "warn", () => {});
    try {
      for (const verb of ["add", "mul", "set"] as const) {
        const raw = {
          target: { kind: "secondary", stat: "defense" },
          modifier: { type: verb, value: 1 },
        } as unknown as RawEffect;
        assert.equal(normalizeRawEffect(raw, "legacy"), null);
      }
      assert.ok(warnMock.mock.callCount() >= 3);
    } finally {
      warnMock.mock.restore();
    }
  });

  it("rejects string targets with a warn (typed EffectTarget required)", () => {
    const warnMock = mock.method(console, "warn", () => {});
    try {
      const raw = {
        target: "attributes.secondary.defense",
        modifier: { type: "addFlat", value: 1 },
      } as unknown as RawEffect;
      assert.equal(normalizeRawEffect(raw, "legacy"), null);
      assert.ok(warnMock.mock.callCount() >= 1);
    } finally {
      warnMock.mock.restore();
    }
  });

  it("rejects `rules.toughness` style targets with a warn", () => {
    const warnMock = mock.method(console, "warn", () => {});
    try {
      const raw = {
        target: "rules.toughness",
        modifier: { type: "setBase", value: "resolute" },
      } as unknown as RawEffect;
      assert.equal(normalizeRawEffect(raw, "legacy"), null);
      assert.ok(warnMock.mock.callCount() >= 1);
    } finally {
      warnMock.mock.restore();
    }
  });

  it("rejects appliesTo on non-accepting targets with a warn", () => {
    // Allow-list (ADR-015 §placement-table): combat / weaponQuality / flag /
    // secondary. `primary` is character-global and pre-pipeline; appliesTo
    // there is misplaced authoring.
    const warnMock = mock.method(console, "warn", () => {});
    try {
      const raw: RawEffect = {
        target: { kind: "primary", attribute: "quick" },
        modifier: { type: "addFlat", value: 1 },
        appliesTo: [{ kind: "any" }],
      };
      const resolved = normalizeRawEffect(raw, "test");
      assert.equal(resolved, null);
      assert.ok(warnMock.mock.callCount() >= 1);
    } finally {
      warnMock.mock.restore();
    }
  });

  it("accepts appliesTo on secondary targets as documentary metadata", () => {
    // secondary accepts appliesTo at the parser, but the engine has no
    // slot-aware secondary path yet — the predicate is a documentary
    // no-op at runtime (NB-34, deferred).
    const raw: RawEffect = {
      target: { kind: "secondary", stat: "defense" },
      modifier: { type: "addFlat", value: 1 },
      appliesTo: [{ kind: "type", values: ["staff"] }],
    };
    const resolved = normalizeRawEffect(raw, "test");
    assert.ok(resolved);
    assert.deepEqual(resolved.appliesTo, [{ kind: "type", values: ["staff"] }]);
  });

  it("preserves appliesTo on combat targets", () => {
    const raw: RawEffect = {
      target: { kind: "combat", field: "baseDamage" },
      modifier: { type: "addFlat", value: 2 },
      appliesTo: [{ kind: "type", values: ["sword"] }],
    };
    const resolved = normalizeRawEffect(raw, "test");
    assert.ok(resolved);
    assert.deepEqual(resolved.appliesTo, [{ kind: "type", values: ["sword"] }]);
  });

  it("rejects a malformed anyOf in full even beside a valid AND entry", (t) => {
    const warn = t.mock.method(console, "warn", () => {});
    const light = { kind: "type", values: ["light"] };
    const short = { kind: "quality", values: ["short"] };
    for (const predicates of [
      undefined, "short", [], [light], [light, null], [light, { kind: "any" }],
      [light, { kind: "anyOf", predicates: [light, short] }],
      [light, { kind: "subtype", values: ["short"] }],
      [light, { kind: "quality", values: [] }],
      [light, { kind: "quality", values: [" "] }],
      [light, short, { kind: "id", values: [1] }],
    ]) {
      const appliesTo = [short, { kind: "anyOf", predicates }];
      const raw = {
        target: { kind: "combat", field: "baseDamage" },
        modifier: { type: "addFlat", value: 2 },
        appliesTo,
      };
      assert.equal(normalizeRawEffect(raw, "manual"), null);
      assert.match(warn.mock.calls.at(-1)!.arguments[0], /anyOf.*manual/);
      assert.throws(() => deserializeEffect(raw, "catalog"), /Unparseable effect/);
      assert.throws(() => deserializeAction({
        id: "a", name: "A", trigger: "manual", appliesTo,
      }, "catalog", new Set()), /invalid 'appliesTo'/);
    }
  });

  it("preserves appliesTo on flag targets as documentary metadata", () => {
    // The engine adds the flag to the global set regardless of `appliesTo`;
    // siblings consume the predicate to scope roll-time modifiers (e.g. advantage
    // only when attacking with short weapons).
    const warnMock = mock.method(console, "warn", () => {});
    try {
      const raw: RawEffect = {
        target: { kind: "flag", name: "advantage" },
        modifier: { type: "addFlat", value: 1 },
        appliesTo: [{ kind: "type", values: ["short"] }],
      };
      const resolved = normalizeRawEffect(raw, "test");
      assert.ok(resolved);
      assert.deepEqual(resolved.appliesTo, [
        { kind: "type", values: ["short"] },
      ]);
      assert.equal(
        warnMock.mock.callCount(),
        0,
        "flag + appliesTo should not warn",
      );
    } finally {
      warnMock.mock.restore();
    }
  });
});

// ── collectAllEffects ───────────────────────────────────────────

describe("collectAllEffects", () => {
  it("merges trait effects (registry) and character.effects (translator)", () => {
    const registry = createInMemoryRegistry({
      traits: {
        "x:novice": {
          effects: [
            {
              source: "x",
              target: { kind: "secondary", stat: "armor" },
              modifier: { type: "addFlat", value: 1 },
            },
          ],
        },
      },
    });
    const traits: LearnedTrait[] = [
      { id: "x", tier: "novice", source: "ability" },
    ];
    const charEffects: RawEffect[] = [
      {
        target: { kind: "secondary", stat: "defense" },
        modifier: { type: "addFlat", value: 2 },
      },
    ];
    const collected = collectAllEffects(
      { traits, effects: charEffects },
      registry,
    );
    assert.equal(collected.length, 2);
  });

  it("unwinds nested effects[] inside a RawEffect", () => {
    const registry = createInMemoryRegistry();
    const charEffects: RawEffect[] = [
      {
        modifier: { type: "addFlat" },
        effects: [
          {
            target: { kind: "secondary", stat: "defense" },
            modifier: { type: "addFlat", value: 1 },
          },
          {
            target: { kind: "secondary", stat: "armor" },
            modifier: { type: "addFlat", value: 1 },
          },
        ],
      } as unknown as RawEffect,
    ];
    const collected = collectAllEffects({ effects: charEffects }, registry);
    assert.equal(collected.length, 2);
  });

  it("warns and skips unknown trait", () => {
    const warnMock = mock.method(console, "warn", () => {});
    try {
      const registry = createInMemoryRegistry();
      const traits: LearnedTrait[] = [
        { id: "missing", tier: "novice", source: "ability" },
      ];
      const collected = collectAllEffects({ traits }, registry);
      assert.equal(collected.length, 0);
      assert.ok(warnMock.mock.callCount() >= 1);
    } finally {
      warnMock.mock.restore();
    }
  });

  it("collects talents via registry.lookupTalent", () => {
    const registry = createInMemoryRegistry({
      talents: {
        "noctis:1": {
          effects: [
            {
              source: "noctis",
              target: { kind: "secondary", stat: "armor" },
              modifier: { type: "addFlat", value: 99 },
            },
          ],
        },
      },
    });
    const collected = collectAllEffects(
      {
        talents: [{ id: "noctis", level: 1, source: "boon" }],
      },
      registry,
    );
    assert.equal(collected.length, 1);
    assert.equal(collected[0]!.source, "noctis");
  });

  it("warns and skips unknown talents", () => {
    const registry = createInMemoryRegistry();
    const warnMock = mock.method(console, "warn", () => {});
    try {
      const collected = collectAllEffects(
        {
          talents: [{ id: "missing", level: 1, source: "boon" }],
        },
        registry,
      );
      assert.equal(collected.length, 0);
      assert.ok(warnMock.mock.callCount() >= 1);
    } finally {
      warnMock.mock.restore();
    }
  });

  it("does NOT collect equipment effects (equipment fans out per-slot)", () => {
    const registry = createInMemoryRegistry();
    // Equipment effects on weapons are *not* gathered by collectAllEffects.
    const collected = collectAllEffects(
      {
        // No `effects` property at all — equipment is not even touched.
      },
      registry,
    );
    assert.equal(collected.length, 0);
  });
});

// ── groupByPhase ────────────────────────────────────────────────

describe("groupByPhase", () => {
  it("buckets effects by modifier type", () => {
    const groups = groupByPhase([
      {
        source: "a",
        target: { kind: "secondary", stat: "defense" },
        modifier: { type: "setBase", value: "quick" },
      },
      {
        source: "b",
        target: { kind: "secondary", stat: "defense" },
        modifier: { type: "addFlat", value: 1 },
      },
      {
        source: "c",
        target: { kind: "secondary", stat: "defense" },
        modifier: { type: "multiply", value: 2 },
      },
      {
        source: "d",
        target: { kind: "secondary", stat: "defense" },
        modifier: { type: "cap", value: 50 },
      },
    ]);
    assert.equal(groups.get("setBase")?.length, 1);
    assert.equal(groups.get("addFlat")?.length, 1);
    assert.equal(groups.get("multiply")?.length, 1);
    assert.equal(groups.get("cap")?.length, 1);
  });

  it("buckets all flag/quality targets into the flag phase", () => {
    const groups = groupByPhase([
      {
        source: "a",
        target: { kind: "flag", name: "darkvision" },
        modifier: { type: "addFlat", value: 1 },
      },
      {
        source: "b",
        target: { kind: "armorQuality", quality: "reinforced" },
        modifier: { type: "remove" },
      },
      {
        source: "c",
        target: { kind: "weaponQuality", quality: "sharp" },
        modifier: { type: "addFlat", value: 1 },
      },
    ]);
    assert.equal(groups.get("flag")?.length, 3);
    assert.equal(groups.get("addFlat") ?? undefined, undefined);
  });
});
