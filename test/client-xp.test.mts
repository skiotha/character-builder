import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  applyDelta,
  canAfford,
  clampRefund,
  creationTierViolations,
  draftExperience,
  isCreationTierAllowed,
  talentDelta,
  traitCumulativeCost,
  traitDelta,
  CREATION_BUDGET,
} from "../public/utils/xp.mjs";

/** A trait move applied to an experience pair, the way a picker PATCH is built. */
function move(
  experience: { total: number; unspent: number },
  from: "novice" | "adept" | "master" | null,
  to: "novice" | "adept" | "master" | null,
) {
  return applyDelta(experience, traitDelta(from, to));
}

describe("traitCumulativeCost / traitDelta", () => {
  it("prices a held tier cumulatively: 10 / 30 / 60, nothing when not learned", () => {
    assert.equal(traitCumulativeCost(null), 0);
    assert.equal(traitCumulativeCost("novice"), 10);
    assert.equal(traitCumulativeCost("adept"), 30);
    assert.equal(traitCumulativeCost("master"), 60);
  });

  it("charges the tiers gained on a purchase or upgrade", () => {
    assert.deepEqual(traitDelta(null, "novice"), { unspent: -10, total: 0 });
    assert.deepEqual(traitDelta("novice", "adept"), { unspent: -20, total: 0 });
    assert.deepEqual(traitDelta("adept", "master"), { unspent: -30, total: 0 });
    assert.deepEqual(traitDelta("novice", "master"), { unspent: -50, total: 0 });
  });

  it("refunds the tiers dropped on a downgrade or removal", () => {
    assert.deepEqual(traitDelta("adept", "novice"), { unspent: 20, total: 0 });
    assert.deepEqual(traitDelta("master", "adept"), { unspent: 30, total: 0 });
    assert.deepEqual(traitDelta("master", "novice"), { unspent: 50, total: 0 });
    assert.deepEqual(traitDelta("novice", null), { unspent: 10, total: 0 });
    assert.deepEqual(traitDelta("adept", null), { unspent: 30, total: 0 });
    assert.deepEqual(traitDelta("master", null), { unspent: 60, total: 0 });
  });

  it("is a zero delta when the tier does not change", () => {
    assert.deepEqual(traitDelta("adept", "adept"), { unspent: 0, total: 0 });
    assert.deepEqual(traitDelta(null, null), { unspent: 0, total: 0 });
  });

  it("rejects an unknown tier instead of pricing it", () => {
    assert.throws(() => traitCumulativeCost("grandmaster" as never), RangeError);
    assert.throws(() => traitDelta("novice", "legendary" as never), RangeError);
  });
});

describe("clampRefund", () => {
  it("passes a refund that fits under the ceiling", () => {
    assert.equal(clampRefund(30, 50, 20), 20);
    assert.equal(clampRefund(30, 50, 0), 0);
  });

  it("caps a refund at total − unspent, landing exactly on the ceiling", () => {
    assert.equal(clampRefund(30, 50, 30), 20);
    assert.equal(clampRefund(50, 50, 30), 0);
  });

  it("never turns a refund into a spend when unspent already exceeds total", () => {
    assert.equal(clampRefund(60, 50, 10), 0);
  });

  it("rejects a negative refund (a spend is not a refund)", () => {
    assert.throws(() => clampRefund(30, 50, -10), RangeError);
  });
});

describe("applyDelta — trait round-trips and the ceiling (worked cases)", () => {
  it("new character, 2 novice + 1 adept: removing the adept refunds 30", () => {
    assert.deepEqual(move({ total: 50, unspent: 0 }, "adept", null), {
      total: 50,
      unspent: 30,
    });
  });

  it("new character with sin 2 and a boon: the same removal leaves boon and sin alone", () => {
    assert.deepEqual(move({ total: 60, unspent: 5 }, "adept", null), {
      total: 60,
      unspent: 35,
    });
  });

  it("pre-picker character with nothing learned: buying a novice spends 10", () => {
    assert.deepEqual(move({ total: 50, unspent: 50 }, null, "novice"), {
      total: 50,
      unspent: 40,
    });
  });

  it("free adept, nothing spent: the refund is capped to 0", () => {
    assert.deepEqual(move({ total: 50, unspent: 50 }, "adept", null), {
      total: 50,
      unspent: 50,
    });
  });

  it("free adept with 20 spent on two novices: the refund is capped to 20", () => {
    assert.deepEqual(move({ total: 50, unspent: 30 }, "adept", null), {
      total: 50,
      unspent: 50,
    });
  });

  it("DM gift by convention (total raised with the trait): the whole price comes back", () => {
    assert.deepEqual(move({ total: 80, unspent: 50 }, "adept", null), {
      total: 80,
      unspent: 80,
    });
  });

  it("DM raised total only: the surplus becomes spendable only through the cap", () => {
    assert.deepEqual(move({ total: 70, unspent: 50 }, "adept", null), {
      total: 70,
      unspent: 70,
    });
  });

  it("buy → upgrade → downgrade → remove returns to the start", () => {
    let xp = { total: 100, unspent: 100 };
    xp = move(xp, null, "novice");
    xp = move(xp, "novice", "master");
    assert.equal(xp.unspent, 40, "master held: 60 spent");
    xp = move(xp, "master", "adept");
    xp = move(xp, "adept", null);
    assert.deepEqual(xp, { total: 100, unspent: 100 });
  });

  it("does not mutate the experience it is given", () => {
    const before = { total: 50, unspent: 30 };
    applyDelta(before, traitDelta("adept", null));
    assert.deepEqual(before, { total: 50, unspent: 30 });
  });
});

describe("talentDelta", () => {
  it("charges a boon 5 per level gained, to unspent only", () => {
    assert.deepEqual(talentDelta("boon", 0, 1), { unspent: -5, total: 0 });
    assert.deepEqual(talentDelta("boon", 1, 2), { unspent: -5, total: 0 });
    assert.deepEqual(talentDelta("boon", 0, 3), { unspent: -15, total: 0 });
  });

  it("grants a sin 5 per level gained, to total and unspent alike", () => {
    assert.deepEqual(talentDelta("sin", 0, 2), { unspent: 10, total: 10 });
    assert.deepEqual(talentDelta("sin", 2, 3), { unspent: 5, total: 5 });
  });

  it("is a zero delta when the level does not change", () => {
    assert.deepEqual(talentDelta("boon", 2, 2), { unspent: 0, total: 0 });
    assert.deepEqual(talentDelta("sin", 0, 0), { unspent: 0, total: 0 });
  });

  it("forbids a decrease for both sources — talents never refund", () => {
    assert.throws(() => talentDelta("boon", 2, 1), RangeError);
    assert.throws(() => talentDelta("boon", 1, 0), RangeError);
    assert.throws(() => talentDelta("sin", 3, 2), RangeError);
  });

  it("rejects an unknown source and a non-integer or negative level", () => {
    assert.throws(() => talentDelta("curse" as never, 0, 1), RangeError);
    assert.throws(() => talentDelta("boon", 0.5, 1), RangeError);
    assert.throws(() => talentDelta("boon", -1, 1), RangeError);
    assert.throws(() => talentDelta("boon", 0, Number.NaN), RangeError);
  });
});

describe("canAfford / applyDelta on additions", () => {
  it("affords a price that lands exactly on zero, not one XP more", () => {
    assert.equal(canAfford(10, traitDelta(null, "novice")), true);
    assert.equal(canAfford(9, traitDelta(null, "novice")), false);
  });

  it("always affords a refund and a sin grant", () => {
    assert.equal(canAfford(0, traitDelta("adept", null)), true);
    assert.equal(canAfford(0, talentDelta("sin", 0, 1)), true);
  });

  it("a boon spends unspent only; a sin raises both fields and keeps the gap", () => {
    const start = { total: 50, unspent: 20 };
    assert.deepEqual(applyDelta(start, talentDelta("boon", 0, 2)), {
      total: 50,
      unspent: 10,
    });
    assert.deepEqual(applyDelta(start, talentDelta("sin", 0, 2)), {
      total: 60,
      unspent: 30,
    });
  });
});

describe("creation tier ceiling (decision 15)", () => {
  it("allows novice and adept, never master", () => {
    assert.equal(isCreationTierAllowed("novice"), true);
    assert.equal(isCreationTierAllowed("adept"), true);
    assert.equal(isCreationTierAllowed("master"), false);
    assert.throws(() => isCreationTierAllowed("grandmaster" as never), RangeError);
  });

  it("reports the staged traits above the ceiling, in order", () => {
    const traits = [
      { id: "polearm", tier: "master" },
      { id: "axe-patterns", tier: "adept" },
      { id: "arcane-bolt", tier: "master" },
    ];
    assert.deepEqual(
      creationTierViolations(traits).map((t) => t.id),
      ["polearm", "arcane-bolt"],
    );
    assert.deepEqual(creationTierViolations([]), []);
  });

  it("is independent of affordability: sins can fund a master the ceiling still forbids", () => {
    const draft = draftExperience(
      [],
      [{ source: "sin", level: 3 }, { source: "sin", level: 3 }],
    );
    assert.ok(canAfford(draft.unspent, traitDelta(null, "master")));
    assert.equal(isCreationTierAllowed("master"), false);
  });
});

describe("draftExperience — one derived creation balance", () => {
  it("starts at the creation budget", () => {
    assert.deepEqual(draftExperience([], []), {
      total: CREATION_BUDGET,
      unspent: CREATION_BUDGET,
    });
  });

  it("2 novice + 1 adept spends the whole budget", () => {
    const traits = [{ tier: "novice" }, { tier: "novice" }, { tier: "adept" }];
    assert.deepEqual(draftExperience(traits, []), { total: 50, unspent: 0 });
  });

  it("sin 2 + 1 boon + the same picks gives 60 / 5 (the worked case)", () => {
    const traits = [{ tier: "novice" }, { tier: "novice" }, { tier: "adept" }];
    const talents = [
      { source: "sin", level: 2 },
      { source: "boon", level: 1 },
    ];
    assert.deepEqual(draftExperience(traits, talents), { total: 60, unspent: 5 });
  });

  it("keeps the ledger: total − unspent is the trait and boon cost", () => {
    const traits = [{ tier: "master" }, { tier: "novice" }];
    const talents = [
      { source: "boon", level: 3 },
      { source: "sin", level: 1 },
    ];
    const { total, unspent } = draftExperience(traits, talents);
    assert.equal(total - unspent, 60 + 10 + 15);
  });

  it("serves both pickers from one balance: a boon is blocked until a sin funds it", () => {
    const traits = [{ tier: "novice" }, { tier: "novice" }, { tier: "adept" }];
    const boon = talentDelta("boon", 0, 1);
    const spent = draftExperience(traits, []);
    assert.equal(canAfford(spent.unspent, boon), false);
    const funded = draftExperience(traits, [{ source: "sin", level: 1 }]);
    assert.equal(canAfford(funded.unspent, boon), true);
  });

  it("treats removing a staged pick as editing — it simply drops out of the sums", () => {
    const withAdept = draftExperience([{ tier: "novice" }, { tier: "adept" }], []);
    const without = draftExperience([{ tier: "novice" }], []);
    assert.equal(without.unspent - withAdept.unspent, 30);
  });

  it("goes negative for an overspent draft so the caller can gate on it", () => {
    const traits = [{ tier: "adept" }, { tier: "adept" }];
    assert.equal(draftExperience(traits, []).unspent, -10);
  });

  it("rejects an unknown tier or source in the staged picks", () => {
    assert.throws(() => draftExperience([{ tier: "grandmaster" }], []), RangeError);
    assert.throws(
      () => draftExperience([], [{ source: "curse", level: 1 }]),
      RangeError,
    );
  });
});
