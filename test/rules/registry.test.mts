import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { loadRegistry } from "../../src/rules/registry.mts";
import { recalculate } from "../../src/rules/derived.mts";
import { matchesPredicates } from "../../src/rules/applicator.mts";
import {
  deserializeAction,
  deserializeEffect,
} from "../../src/rules/effects.mts";

import { makeTypedCharacter } from "../helpers/fixtures.mts";

import type { ArmorPiece, Character, LearnedTrait } from "../../src/rpg-types.mts";
import type { Registry } from "../../src/rules/registry-types.mts";

// ── loadRegistry over the real reference catalog ───────────────────
//
// Doubles as a fail-fast smoke test: if any authored ability / spell /
// boon / sin effect or action is malformed, `loadRegistry` throws here
// (naming the entry), so this suite going green means the production
// startup load (src/app.mts) is clean too.

describe("loadRegistry (real reference data)", () => {
  it("loads without throwing and exposes non-empty lookups", async () => {
    const registry = await loadRegistry();
    // Slot-2 anchor quality is registered (NB-39).
    assert.ok(registry.lookupQuality("own"));
    // A known trait and talent resolve.
    assert.ok(registry.lookupTrait("smoke-and-mirrors", "master"));
    assert.ok(registry.lookupTalent("cartographer", 1));
    // An unknown id resolves to null (warn-and-skip in collectAllEffects).
    assert.equal(registry.lookupTrait("does-not-exist", "novice"), null);
    assert.equal(registry.lookupTalent("does-not-exist", 1), null);
  });

  it("stacks tiers additively (novice ⊆ adept ⊆ master)", async () => {
    const registry = await loadRegistry();
    const novice = registry.lookupTrait("smoke-and-mirrors", "novice")!;
    const adept = registry.lookupTrait("smoke-and-mirrors", "adept")!;
    const master = registry.lookupTrait("smoke-and-mirrors", "master")!;

    assert.ok(novice.effects.length >= 1);
    // Adept introduces the Discreet-for-Defense effect on top of novice.
    assert.ok(adept.effects.length > novice.effects.length);
    assert.deepEqual(
      adept.effects.slice(0, novice.effects.length),
      novice.effects,
    );
    // Master's only own effect is Tier-C narrative (skipped), so its
    // effect set equals adept's — but it introduces the Feint special
    // attack.
    assert.equal(master.effects.length, adept.effects.length);
    assert.deepEqual(
      master.effects.slice(0, adept.effects.length),
      adept.effects,
    );
    assert.equal(novice.specialAttacks.length, 0);
    assert.ok(master.specialAttacks.length >= 1);
  });

  it("resolves secondary + setBase through the loader (NB-44)", async () => {
    const registry = await loadRegistry();
    const adept = registry.lookupTrait("smoke-and-mirrors", "adept")!;
    const hit = adept.effects.find(
      (e) =>
        e.target.kind === "secondary" &&
        e.target.stat === "defense" &&
        e.modifier.type === "setBase" &&
        e.modifier.value === "discreet",
    );
    assert.ok(
      hit,
      "smoke-and-mirrors adept should carry secondary.defense setBase discreet",
    );
  });

  it("carries special attacks verbatim in tier order", async () => {
    const registry = await loadRegistry();
    const master = registry.lookupTrait("smoke-and-mirrors", "master")!;
    const feint = master.specialAttacks.find(
      (a) => a.id === "smoke-and-mirrors-feint",
    );
    assert.ok(feint);
    assert.equal(feint.trigger, "manual");
    assert.equal(feint.isFree, true);
    assert.ok(feint.appliesTo && feint.appliesTo.length > 0);
  });

  it("exposes an ability's tradition key at every tier, never a spell's (ES §traditions)", async () => {
    const registry = await loadRegistry();
    for (const tier of ["novice", "adept", "master"] as const) {
      assert.equal(
        registry.lookupTrait("mystical-tradition-order", tier)?.tradition,
        "order",
      );
    }
    // Spells carry a plural `traditions` school tag, not membership.
    const spell = registry.lookupTrait("break-will", "novice");
    assert.ok(spell);
    assert.equal(spell.tradition, undefined);
    // Non-tradition abilities carry none either.
    assert.equal(
      registry.lookupTrait("smoke-and-mirrors", "novice")?.tradition,
      undefined,
    );
  });

  it("projects weapons to the engine shape (NB-45)", async () => {
    const registry = await loadRegistry();
    // The own-slot anchor resolves — loadRegistry fail-fasts without it.
    const natural = registry.lookupWeapon("natural_weapon")!;
    assert.ok(natural);
    // Engine projection: id/name/type/damage/qualities only —
    // presentation-only catalog fields (description, cost) are dropped,
    // and empty effects[] is omitted.
    assert.deepEqual(natural, {
      id: "natural_weapon",
      name: "Natural Weapon",
      type: "natural",
      damage: 4,
      qualities: ["own", "short"],
    });
    // Unknown ids resolve to null.
    assert.equal(registry.lookupWeapon("does-not-exist"), null);
  });
});

// ── Real catalog effects through recalculate ───────────────────────

describe("real catalog effects through recalculate", () => {
  function armed(registry: Registry, main: string, off?: string): Character {
    const weapons = ["natural_weapon", main];
    if (off) weapons.push(off);
    return makeTypedCharacter({
      equipment: { weapons: weapons.map((id) => registry.lookupWeapon(id)!) },
      combat: {
        carried: [{ weaponIndex: 1 }, off ? { weaponIndex: 2 } : null, { weaponIndex: 0 }],
      },
    });
  }

  it("passes novice Off-Hand Strike through for short or light weapons (NB-79)", async () => {
    const registry = await loadRegistry();
    const char = armed(registry, "halberd");
    char.traits = [{ id: "double-strike", tier: "novice", source: "ability" }];
    const action = recalculate(char, registry).specialAttacks.find(
      (a) => a.id === "double-strike-off-hand-strike",
    )!;
    assert.deepEqual(action.appliesTo, [{ kind: "anyOf", predicates: [
      { kind: "quality", values: ["short"] },
      { kind: "type", values: ["light"] },
    ] }]);
    const stiletto = registry.lookupWeapon("stiletto")!;
    for (const id of ["battle_fan", "heels", "war_claws", "natural_weapon"]) {
      assert.ok(matchesPredicates(registry.lookupWeapon(id)!, action.appliesTo), id);
    }
    assert.ok(matchesPredicates({ ...stiletto, qualities: [] }, action.appliesTo));
    assert.ok(matchesPredicates(stiletto, action.appliesTo));
    assert.equal(matchesPredicates(registry.lookupWeapon("halberd")!, action.appliesTo), false);
  });

  it("Beast Sense grows each die cumulatively without changing flat quality modifiers", async () => {
    const registry = await loadRegistry();
    const char = armed(registry, "halberd", "staff");

    for (const [tier, faces] of [
      [null, [8, 8, 4]],
      ["adept", [12, 12, 8]],
      ["master", [14, 14, 10]],
    ] as const) {
      char.traits = tier ? [{ id: "beast-sense", tier, source: "ability" }] : [];
      const { carried } = recalculate(char, registry).combat;
      assert.deepEqual(carried.map((slot) => slot?.baseDamage), faces);
      assert.deepEqual(carried.map((slot) => slot?.bonusDamage), [1, -2, 0]);
    }
  });

  it("Composite Mastery adept leaves the flail's own damage alone (NB-73)", async () => {
    const registry = await loadRegistry();
    const char = armed(registry, "flail");
    char.traits = [{ id: "composite-weapon-mastery", tier: "adept", source: "ability" }];
    const slot = recalculate(char, registry).combat.carried[0]!;
    assert.equal(slot.baseDamage, 8);
    assert.equal(slot.bonusDamage, 0);
  });

  it("Iron Body grows the die once passively and once only on Mighty Blow", async () => {
    const registry = await loadRegistry();
    const char = armed(registry, "halberd");
    char.traits = [{ id: "iron-body", tier: "master", source: "ability" }];
    const result = recalculate(char, registry);
    const slot = result.combat.carried[0]!;
    assert.equal(slot.baseDamage, 12);
    assert.equal(slot.bonusDamage, 1);
    const strike = result.specialAttacks.find((a) => a.id === "iron-body-mighty-blow")!;
    assert.equal(strike.damage, undefined);
    assert.equal(strike.damageBonus, undefined);
    assert.equal(strike.effects?.length, 1);
    const growth = strike.effects[0]!;
    assert.deepEqual(growth.target, { kind: "combat", field: "baseDamage" });
    assert.deepEqual(growth.modifier, { type: "addFlat", value: 4 });
  });

  const soldier: LearnedTrait[] = [
    { id: "soldier", tier: "novice", source: "ability" },
  ];

  function piece(id: string, armor: number): ArmorPiece {
    return { id, name: id, armor, qualities: [], qualitiesEffective: [] };
  }

  async function armorWith(
    traits: LearnedTrait[],
    body: ArmorPiece | null,
    plug: ArmorPiece | null,
  ): Promise<number> {
    const registry = await loadRegistry();
    const char = makeTypedCharacter({ traits });
    char.equipment.armor = { body, plug };
    return recalculate(char, registry).attributes.secondary.armor;
  }

  it("Soldier novice adds +d2 only while body armor is worn (NB-70)", async () => {
    const body = piece("light_armor", 4);
    assert.equal(await armorWith([], body, null), 4);
    assert.equal(await armorWith(soldier, body, null), 6);
    // Nothing worn, or a plug alone (a plug has no native mitigation): no bonus.
    assert.equal(await armorWith(soldier, null, null), 0);
    assert.equal(await armorWith(soldier, null, piece("plug", 0)), 0);
  });

  it("Fortified adds to the roll, not the die grown by Soldier", async () => {
    const registry = await loadRegistry();
    const char = makeTypedCharacter({ traits: soldier });
    char.equipment.armor.body = piece("light_armor", 4);
    char.equipment.armor.plug = { ...piece("plug_test_fortified", 0), qualities: ["fortified"] };
    const equipped = recalculate(char, registry);
    assert.equal(equipped.attributes.secondary.armor, 6);
    assert.equal(equipped.attributes.secondary.bonusArmor, 1);
    equipped.equipment.armor.plug = null;
    const { armor, bonusArmor } = recalculate(equipped, registry).attributes.secondary;
    assert.equal(armor, 6);
    assert.equal(bonusArmor, 0);
  });
});

// ── deserializeEffect (fail-fast catalog boundary) ─────────────────

describe("deserializeEffect", () => {
  it("skips a narrative entry (neither target nor modifier)", () => {
    assert.equal(deserializeEffect({ description: "flavor" }, "x"), null);
  });

  it("throws on target without modifier", () => {
    assert.throws(
      () =>
        deserializeEffect(
          { target: { kind: "secondary", stat: "defense" } },
          "x",
        ),
      /target without modifier/,
    );
  });

  it("throws on modifier without target", () => {
    assert.throws(
      () => deserializeEffect({ modifier: { type: "addFlat", value: 1 } }, "x"),
      /modifier without target/,
    );
  });

  it("accepts secondary + setBase (NB-44 is not a rejection)", () => {
    const eff = deserializeEffect(
      {
        target: { kind: "secondary", stat: "defense" },
        modifier: { type: "setBase", value: "discreet" },
      },
      "x",
    );
    assert.ok(eff);
    assert.equal(eff.target.kind, "secondary");
    assert.equal(eff.modifier.type, "setBase");
  });

  it("throws on an unparseable target", () => {
    assert.throws(
      () =>
        deserializeEffect(
          {
            target: { kind: "bogus" },
            modifier: { type: "addFlat", value: 1 },
          },
          "x",
        ),
      /Unparseable effect/,
    );
  });
});

// ── deserializeAction (verbatim carry + fail-fast) ────────────────

describe("deserializeAction", () => {
  const statuses = new Set(["bleeding"]);

  it("round-trips declarative fields verbatim", () => {
    const action = deserializeAction(
      {
        id: "a",
        name: "A",
        trigger: "manual",
        damage: 3,
        ignoresArmor: true,
        appliesTo: [{ kind: "type", values: ["short"] }],
        damageBonus: 2,
        isFree: true,
        inflicts: ["bleeding"],
      },
      "x",
      statuses,
    );
    assert.equal(action.damage, 3);
    assert.equal(action.ignoresArmor, true);
    assert.equal(action.damageBonus, 2);
    assert.equal(action.isFree, true);
    assert.deepEqual(action.inflicts, ["bleeding"]);
    assert.ok(action.appliesTo && action.appliesTo.length === 1);
  });

  it("throws on a missing id", () => {
    assert.throws(
      () => deserializeAction({ name: "A", trigger: "manual" }, "x", statuses),
      /missing a required string 'id'/,
    );
  });

  it("throws on an unknown trigger", () => {
    assert.throws(
      () =>
        deserializeAction(
          { id: "a", name: "A", trigger: "whenever" },
          "x",
          statuses,
        ),
      /unknown trigger/,
    );
  });

  it("throws when isFree is set on a non-manual trigger", () => {
    assert.throws(
      () =>
        deserializeAction(
          { id: "a", name: "A", trigger: "onAttacked", isFree: true },
          "x",
          statuses,
        ),
      /'isFree' is only valid on/,
    );
  });

  it("throws when damageBonus has no appliesTo", () => {
    assert.throws(
      () =>
        deserializeAction(
          { id: "a", name: "A", trigger: "manual", damageBonus: 2 },
          "x",
          statuses,
        ),
      /'damageBonus' requires a/,
    );
  });

  it("throws when inflicts references an unknown status", () => {
    assert.throws(
      () =>
        deserializeAction(
          { id: "a", name: "A", trigger: "manual", inflicts: ["nope"] },
          "x",
          statuses,
        ),
      /unknown status/,
    );
  });
});
