import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  availableCatalogEntries,
  planAddWeapon,
  planCarrySlot,
  planRemoveWeapon,
  projectCatalogWeapon,
  remapCarriedAfterRemove,
  stripCarried,
} from "../public/utils/weapons.mjs";

const natural = {
  id: "natural_weapon",
  name: "Natural Weapon",
  type: "natural",
  damage: 4,
  qualities: ["own", "short"],
};
const sword = {
  id: "two_handed_sword",
  name: "Two-Handed Sword",
  type: "heavy",
  damage: 10,
  qualities: ["precise", "versatile"],
};
const claws = {
  id: "war_claws",
  name: "War Claws",
  type: "natural",
  damage: 4,
  qualities: ["own", "short", "deep_wounds"],
};

// ── projectCatalogWeapon ─────────────────────────────────────────

describe("projectCatalogWeapon", () => {
  it("keeps the engine keys and drops presentation fields", () => {
    const projected = projectCatalogWeapon({
      ...sword,
      description: "long text",
      cost: 50,
      effects: [],
    });
    assert.deepEqual(projected, sword);
    assert.equal("description" in projected, false);
    assert.equal("cost" in projected, false);
    assert.equal("effects" in projected, false);
  });

  it("carries effects only when authored non-empty, as a copy", () => {
    const effects = [{ id: "x", target: { kind: "flag", flag: "f" } }];
    const projected = projectCatalogWeapon({ ...sword, effects });
    assert.deepEqual(projected.effects, effects);
    assert.notEqual(projected.effects, effects);
  });

  it("copies qualities rather than aliasing the catalog array", () => {
    const projected = projectCatalogWeapon(sword);
    assert.notEqual(projected.qualities, sword.qualities);
  });

  it("falls back to id / empty type / zero damage on malformed entries", () => {
    assert.deepEqual(projectCatalogWeapon({ id: "odd" }), {
      id: "odd",
      name: "odd",
      type: "",
      damage: 0,
      qualities: [],
    });
  });
});

// ── stripCarried ─────────────────────────────────────────────────

describe("stripCarried", () => {
  it("keeps only weaponIndex and pads to three entries", () => {
    const carried = [
      { weaponIndex: 1, attackAttribute: "strength", baseDamage: 10 },
      null,
      { weaponIndex: 0, qualities: ["own"] },
    ];
    assert.deepEqual(stripCarried(carried), [
      { weaponIndex: 1 },
      null,
      { weaponIndex: 0 },
    ]);
    assert.deepEqual(stripCarried(undefined), [null, null, null]);
    assert.deepEqual(stripCarried([{ weaponIndex: 0 }]), [
      { weaponIndex: 0 },
      null,
      null,
    ]);
  });

  it("treats a slot without an integer weaponIndex as empty", () => {
    assert.deepEqual(stripCarried([{ weaponIndex: "1" }, {}, null]), [
      null,
      null,
      null,
    ]);
  });
});

// ── remapCarriedAfterRemove ──────────────────────────────────────

describe("remapCarriedAfterRemove", () => {
  it("nulls a hand slot that pointed at the removed weapon", () => {
    const carried = [{ weaponIndex: 1 }, null, { weaponIndex: 0 }];
    assert.deepEqual(remapCarriedAfterRemove(carried, 1, [natural]), [
      null,
      null,
      { weaponIndex: 0 },
    ]);
  });

  it("shifts indices above the removed one down", () => {
    // weapons: [natural, sword, claws]; remove sword; own = claws (2 → 1)
    const carried = [null, { weaponIndex: 2 }, { weaponIndex: 2 }];
    assert.deepEqual(remapCarriedAfterRemove(carried, 1, [natural, claws]), [
      null,
      { weaponIndex: 1 },
      { weaponIndex: 1 },
    ]);
  });

  it("re-points the own slot at natural_weapon when its weapon is removed", () => {
    // weapons: [natural, sword, claws]; own = claws; remove claws
    const carried = [{ weaponIndex: 1 }, null, { weaponIndex: 2 }];
    assert.deepEqual(remapCarriedAfterRemove(carried, 2, [natural, sword]), [
      { weaponIndex: 1 },
      null,
      { weaponIndex: 0 },
    ]);
  });

  it("finds natural_weapon at a non-zero index", () => {
    // weapons: [claws, natural]; own = claws; remove claws
    const carried = [null, null, { weaponIndex: 0 }];
    assert.deepEqual(remapCarriedAfterRemove(carried, 0, [natural]), [
      null,
      null,
      { weaponIndex: 0 },
    ]);
    const carried2 = [null, null, { weaponIndex: 0 }];
    assert.deepEqual(remapCarriedAfterRemove(carried2, 0, [sword, natural]), [
      null,
      null,
      { weaponIndex: 1 },
    ]);
  });

  it("leaves indices below the removed one untouched", () => {
    const carried = [
      { weaponIndex: 0 },
      { weaponIndex: 1 },
      { weaponIndex: 0 },
    ];
    assert.deepEqual(remapCarriedAfterRemove(carried, 2, [natural, sword]), [
      { weaponIndex: 0 },
      { weaponIndex: 1 },
      { weaponIndex: 0 },
    ]);
  });

  it("strips derived per-slot fields from the result", () => {
    const carried = [
      { weaponIndex: 1, baseDamage: 10, attackAttribute: "strength" },
      null,
      { weaponIndex: 0, qualities: ["own"] },
    ];
    const result = remapCarriedAfterRemove(carried, 2, [natural, sword]);
    assert.deepEqual(result, [{ weaponIndex: 1 }, null, { weaponIndex: 0 }]);
  });
});

// ── availableCatalogEntries ──────────────────────────────────────

describe("availableCatalogEntries", () => {
  const catalog = [natural, sword, claws];

  it("omits entries already stored on the character", () => {
    assert.deepEqual(availableCatalogEntries(catalog, [natural, claws]), [
      sword,
    ]);
  });

  it("never offers natural_weapon (always stored) and preserves catalog order", () => {
    assert.deepEqual(availableCatalogEntries(catalog, [natural]), [
      sword,
      claws,
    ]);
  });

  it("tolerates a missing weapons array", () => {
    assert.deepEqual(availableCatalogEntries(catalog, undefined), catalog);
  });
});

// ── Send-time builders (NB-65) ───────────────────────────────────

const staff = {
  id: "staff",
  name: "Staff",
  type: "long",
  damage: 8,
  qualities: ["long", "blunt"],
};

interface Plan {
  type: string;
  updates?: { field: string; value: unknown }[];
  reason?: string;
}

/** Apply a plan's updates the way the server stores them (arrays replace). */
function applyPlan<T extends object>(character: T, plan: Plan): T {
  const next = structuredClone(character);
  for (const { field, value } of plan.updates ?? []) {
    const keys = field.split(".");
    const last = keys.pop()!;
    const parent = keys.reduce(
      (node, key) => node[key] as Record<string, unknown>,
      next as Record<string, unknown>,
    );
    parent[last] = value;
  }
  return next;
}

interface WeaponSheet {
  equipment: { weapons: object[] };
  combat: { carried: unknown[] };
}

function sheet(weapons: object[], carried: unknown[]): WeaponSheet {
  return { equipment: { weapons }, combat: { carried } };
}

describe("planAddWeapon", () => {
  it("appends the projected entry", () => {
    const plan = planAddWeapon(sheet([natural], [null, null, { weaponIndex: 0 }]), {
      ...sword,
      cost: 50,
    });
    assert.deepEqual(plan, {
      type: "send",
      updates: [{ field: "equipment.weapons", value: [natural, sword] }],
    });
  });

  it("has nothing to do when the weapon is already owned", () => {
    const owned = sheet([natural, sword], [null, null, { weaponIndex: 0 }]);
    assert.deepEqual(planAddWeapon(owned, sword), { type: "nothing" });
  });
});

describe("planRemoveWeapon", () => {
  it("builds two quick removals from the revision each is sent on (NB-65)", () => {
    const start = sheet([natural, sword, staff, claws], [
      { weaponIndex: 1 },
      { weaponIndex: 3 },
      { weaponIndex: 0 },
    ]);
    const first = planRemoveWeapon(start, "two_handed_sword");
    const afterFirst = applyPlan(start, first);
    const second = planRemoveWeapon(afterFirst, "staff");

    assert.deepEqual(applyPlan(afterFirst, second), {
      equipment: { weapons: [natural, claws] },
      combat: { carried: [null, { weaponIndex: 1 }, { weaponIndex: 0 }] },
    });
  });

  it("has nothing to do when the weapon is already gone", () => {
    const gone = sheet([natural], [null, null, { weaponIndex: 0 }]);
    assert.deepEqual(planRemoveWeapon(gone, "staff"), { type: "nothing" });
  });

  it("never removes the natural weapon", () => {
    const plan = planRemoveWeapon(sheet([natural], [null, null, { weaponIndex: 0 }]), "natural_weapon");
    assert.equal(plan.type, "stale");
  });
});

describe("planCarrySlot", () => {
  it("lands a slot pick made right after a removal on the chosen weapon (NB-65)", () => {
    const start = sheet([natural, sword, staff, claws], [null, null, { weaponIndex: 0 }]);
    // Both clicks happen on `start`; the pick is built after the removal saved.
    const afterRemoval = applyPlan(start, planRemoveWeapon(start, "staff"));
    const pick = planCarrySlot(afterRemoval, 0, "war_claws");

    assert.deepEqual(pick, {
      type: "send",
      updates: [{ field: "combat.carried", value: [{ weaponIndex: 2 }, null, { weaponIndex: 0 }] }],
    });
  });

  it("keeps the other slots as the newest revision holds them, stripped", () => {
    const character = sheet([natural, sword, claws], [
      null,
      { weaponIndex: 1, baseDamage: 10 },
      { weaponIndex: 2, qualities: ["own"] },
    ]);
    assert.deepEqual(planCarrySlot(character, 0, "two_handed_sword"), {
      type: "send",
      updates: [
        { field: "combat.carried", value: [{ weaponIndex: 1 }, { weaponIndex: 1 }, { weaponIndex: 2 }] },
      ],
    });
    assert.deepEqual(planCarrySlot(character, 1, null), {
      type: "send",
      updates: [{ field: "combat.carried", value: [null, null, { weaponIndex: 2 }] }],
    });
  });

  it("is stale for a weapon no longer owned, and nothing to do for the held one", () => {
    const character = sheet([natural, sword], [{ weaponIndex: 1 }, null, { weaponIndex: 0 }]);
    assert.equal(planCarrySlot(character, 1, "staff").type, "stale");
    assert.deepEqual(planCarrySlot(character, 0, "two_handed_sword"), { type: "nothing" });
    assert.deepEqual(planCarrySlot(character, 1, null), { type: "nothing" });
    assert.equal(planCarrySlot(character, 2, null).type, "stale");
  });
});
