import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getMerged, getTopic } from "#models/reference";
import {
  compactTraitName,
  createTraitNames,
  summarizeEffect,
  summarizeRank,
} from "../public/utils/trait-format.mjs";

import { LOCALES } from "#config";

import type { Locale } from "#config";
import type { ReferenceEntry } from "#models/reference";
import type { AbilityTier } from "#rpg-types";

describe("compactTraitName", () => {
  it("cuts only the two family prefixes, independent of locale", () => {
    assert.equal(compactTraitName({
      id: "exceptional-attribute-quick", name: "Исключительный Атрибут: Скорость",
    }), "Скорость");
    assert.equal(compactTraitName({
      id: "mystical-tradition-witches-circle", name: "Mystical Tradition: Witches' Circle",
    }), "Witches' Circle");
    assert.equal(compactTraitName({ id: "other", name: "Part: One" }), "Part: One");
  });

  it("prefers an authored heading without changing the full name", () => {
    const entry = Object.freeze({
      id: "mystical-tradition-rune-magic",
      name: "Mystical Tradition: Rune Magic",
      shortName: "Runes",
    });
    assert.equal(compactTraitName(entry), "Runes");
    assert.equal(compactTraitName({ ...entry, shortName: undefined }), "Rune Magic");
  });
});

describe("createTraitNames", () => {
  const names = createTraitNames({
    vocabulary: [
      { id: "quick", kind: "primary", name: "Скорость", abbr: "Qck" },
      { id: "armor", kind: "secondary", name: "Броня", abbr: "Arm" },
      { id: "shield", kind: "weaponType", name: "shields" },
      { id: "onHit", kind: "trigger", name: "after your attack hits" },
    ],
    weapons: [{ id: "shield", name: "Shield" }],
    armor: [{ id: "light_armor", name: "Light Armor" }],
    qualities: [{ id: "short", name: "Short" }],
  });

  it("keeps full names and abbreviations together and checks vocabulary kinds", () => {
    assert.equal(names.attribute("quick").name, "Скорость");
    assert.equal(names.attribute("quick").abbr, "Qck");
    assert.equal(names.secondary("armor").abbr, "Arm");
    assert.equal(names.trigger("onHit"), "after your attack hits");
    assert.throws(() => names.attribute("armor"), /Unknown primary: armor/);
  });

  it("distinguishes weapon types from items even when their ids coincide", () => {
    assert.equal(names.weaponType("shield"), "shields");
    assert.equal(names.weapon("shield"), "Shield");
    assert.equal(names.quality("short"), "Short");
    assert.equal(names.armor("light_armor"), "Light Armor");
    assert.throws(() => names.armor("shield"), /Unknown armor: shield/);
  });
});

describe("compact rank grants", () => {
  type Rank = Parameters<typeof summarizeRank>[0];
  type Catalogs = Parameters<typeof createTraitNames>[0];
  type Trait = ReferenceEntry & { tiers: Record<AbilityTier, Rank> };

  async function catalog(locale: Locale): Promise<{
    names: ReturnType<typeof createTraitNames>;
    traits: Trait[];
  }> {
    const [traits, vocabulary, qualities, weapons, armor] = await Promise.all([
      getMerged("traits", locale),
      getTopic("vocabulary", locale),
      getTopic("qualities", locale),
      getTopic("weapons", locale),
      getTopic("armor", locale),
    ]);
    const names = createTraitNames({ vocabulary, qualities, weapons, armor } as Catalogs);
    return { names, traits: traits as Trait[] };
  }

  describe("effect and prose composition", () => {
    const names = createTraitNames({
      vocabulary: [
        { id: "quick", kind: "primary", name: "Quick" },
        { id: "armor", kind: "secondary", name: "Armor" },
        { id: "bonusArmor", kind: "secondary", name: "Bonus Armor" },
        { id: "defense", kind: "secondary", name: "Defense" },
      ],
      weapons: [], armor: [], qualities: [],
    });
    const modifier = { type: "addFlat", value: 2 };
    const damage = { target: { kind: "combat", field: "baseDamage" }, modifier };
    const defense = { target: { kind: "secondary", stat: "defense" }, modifier };
    const prose = { description: "Share this knowledge with allies." };

    it("distinguishes die growth and penalties from flat changes to rolls", () => {
      const penalty = { type: "addFlat", value: -2 };
      const rank = summarizeRank({ effects: [
        { ...damage, modifier: penalty },
        { target: { kind: "combat", field: "bonusDamage" }, modifier: penalty },
        { target: { kind: "secondary", stat: "armor" }, modifier },
        { target: { kind: "secondary", stat: "bonusArmor" }, modifier },
      ] }, names);
      assert.equal(rank.text, "−d2 Damage; −2 Damage; +d2 Armor; +2 Bonus Armor");
    });

    it("ignores non-predicates and any, but distinguishes conditional from skipped grants", () => {
      const ignored = [null, "any", 1, { kind: "any" }];
      const appliesTo = [...ignored, { kind: "type", values: ["shield"] }];
      assert.equal(summarizeEffect({ ...defense, appliesTo: ignored }, names).text, "+2 Defense");
      assert.deepEqual(summarizeEffect({ ...damage, appliesTo, description: "With shields." }, names), {
        text: "+d2 Damage *", marker: "conditional", descriptions: ["With shields."],
      });
      assert.deepEqual(summarizeEffect({ ...defense, appliesTo, description: "Behind a shield." }, names), {
        text: "*", marker: "see description", descriptions: ["Behind a shield."],
      });
      assert.equal(summarizeEffect({ ...defense, condition: [{ kind: "noArmor" }] }, names).text, "+2 Defense *");
      assert.equal(summarizeRank({ effects: [{ ...defense, appliesTo }], description: "Not applied." }, names).text, "*");
    });

    it("keeps prose beside mechanics and never substitutes the whole rank for missing mixed prose", () => {
      const rank = {
        effects: [damage, prose], summary: "[placeholder]", description: "Choose a favored prey.",
      };
      const mixed = summarizeRank(rank, names);
      assert.equal(mixed.text, "+d2 Damage *");
      assert.equal(mixed.parts[0]!.marker, "see description");
      assert.deepEqual(mixed.parts[0]!.descriptions, [prose.description]);
      const authored = { ...rank, summary: "Share with allies" };
      assert.equal(summarizeRank(authored, names).text, "+d2 Damage; Share with allies");
      assert.equal(summarizeRank({ ...authored, effects: [prose] }, names).text, authored.summary);
      assert.equal(summarizeRank({ ...rank, effects: [prose] }, names).text, rank.description);
    });

    it("uses the flag's own sentence, not its id, alongside an attribute candidate", () => {
      const flag = { target: { kind: "flag", name: "darkvision" }, modifier, description: "See in darkness." };
      const swap = { ...defense, modifier: { type: "setBase", value: "quick" } };
      assert.equal(summarizeRank({ effects: [flag, swap] }, names).text, "See in darkness. Quick for Defense");
      assert.equal(summarizeEffect({ ...flag, description: "[placeholder]" }, names).text, "*");
    });
  });

  describe("real catalogs", () => {
    it("shows only this rank's increment and groups identical quality labels without losing details", async () => {
      const { names, traits } = await catalog("en");
      const quick = traits.find(({ id }) => id === "exceptional-attribute-quick")!;
      assert.equal(summarizeRank(quick.tiers.master, names).text, "+1 Quick");
      const soldier = traits.find(({ id }) => id === "soldier")!.tiers.adept;
      const result = summarizeRank(soldier, names);
      assert.equal(result.text, "−Hampering *");
      assert.deepEqual(result.parts[0]!.descriptions, soldier.effects!.map((e) => e.description));
      const staff = traits.find(({ id }) => id === "staff-mastery")!.tiers.novice;
      const skipped = summarizeRank(staff, names);
      assert.equal(skipped.text, "*");
      assert.deepEqual(skipped.parts[0]!.descriptions, staff.effects!.map((e) => e.description));
    });

    it("keeps damage conditional while withholding a weapon-gated secondary on the same rank", async () => {
      const { names, traits } = await catalog("en");
      const shields = traits.find(({ id }) => id === "shields")!.tiers.novice;
      const result = summarizeRank(shields, names);
      assert.equal(result.text, "+d2 Damage *");
      assert.equal(result.parts[0]!.marker, "see description");
      assert.deepEqual(result.parts[0]!.descriptions, shields.effects!.map((e) => e.description));
    });

    for (const locale of LOCALES) {
      it(`formats every catalog rank and passive grant (${locale})`, async (t) => {
        const { names, traits } = await catalog(locale);
        let fallbacks = 0;
        for (const { id, tiers } of traits) {
          for (const [tier, rank] of Object.entries(tiers)) {
            const where = `${id}.${tier}`;
            const result = summarizeRank(rank, names);
            assert.ok(result.text.trim(), where);
            assert.doesNotMatch(result.text, /\[placeholder\]|undefined|NaN/, where);
            if (result.usedDescription) fallbacks++;
            for (const effect of rank.effects ?? []) {
              if (!effect.target) continue;
              const line = summarizeEffect(effect, names);
              assert.ok(line.text.trim(), where);
              assert.ok(result.text.includes(line.text), `${where}: missing ${line.text}`);
            }
          }
        }
        if (fallbacks) t.todo(`${fallbacks} ranks use their description (${locale})`);
      });
    }
  });
});
