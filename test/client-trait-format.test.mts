import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compactTraitName, createTraitNames } from "../public/utils/trait-format.mjs";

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
