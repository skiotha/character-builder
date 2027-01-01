/**
 * Pure helpers behind the weapons picker (`<nagara-equipment-list>`).
 *
 * DOM-free on purpose so the one non-trivial piece of the picker — keeping
 * `combat.carried` consistent with `equipment.weapons[]` when an entry is
 * removed (ADR-014 slots reference weapons by index) — is covered directly
 * by `node:test` (`test/client-weapons.test.mts`).
 *
 * Invariants:
 * - `projectCatalogWeapon` mirrors the server's engine projection: the
 *   stored entry is exactly what the H.2 catalog validator accepts.
 * - `natural_weapon` is permanent in `equipment.weapons[]`; it is never
 *   offered for adding and is the fallback target of the own slot.
 * - The `plan*` builders are the weapon writers' send-time builders for
 *   `api.writeQueues` (NB-65): they take the newest character when the write
 *   is sent and name weapons by id, which is unique within
 *   `equipment.weapons` (NB-86). An earlier queued write may have shifted
 *   the indices that `combat.carried` stores.
 */

export const NATURAL_WEAPON_ID = "natural_weapon";
const WEAPONS_PATH = "equipment.weapons";
const CARRIED_PATH = "combat.carried";
const OWN_SLOT = 2;

/**
 * Project a raw catalog entry (`GET /api/v1/weapons`) to the stored
 * `Weapon` shape: `id`, `name`, `type`, `damage`, `qualities`, plus
 * `effects` only when authored non-empty. Presentation-only fields
 * (`description`, `cost`) are dropped.
 * @param {object} entry - Catalog entry as served by the reference API
 * @returns {{ id: string, name: string, type: string, damage: number, qualities: string[], effects?: object[] }}
 */
export function projectCatalogWeapon(entry) {
  const weapon = {
    id: entry.id,
    name: typeof entry.name === "string" ? entry.name : entry.id,
    type: typeof entry.type === "string" ? entry.type : "",
    damage: typeof entry.damage === "number" ? entry.damage : 0,
    qualities: Array.isArray(entry.qualities) ? [...entry.qualities] : [],
  };
  if (Array.isArray(entry.effects) && entry.effects.length > 0) {
    weapon.effects = structuredClone(entry.effects);
  }
  return weapon;
}

/**
 * Reduce a stored `combat.carried` tuple (which carries derived per-slot
 * fields after recalc) to the writable `{ weaponIndex }` entries the
 * server accepts.
 * @param {(object|null)[]|undefined} carried
 * @returns {({ weaponIndex: number }|null)[]} Three entries
 */
export function stripCarried(carried) {
  const out = [null, null, null];
  for (let i = 0; i < 3; i++) {
    const slot = Array.isArray(carried) ? carried[i] : null;
    if (slot && Number.isInteger(slot.weaponIndex)) {
      out[i] = { weaponIndex: slot.weaponIndex };
    }
  }
  return out;
}

/**
 * Re-map `combat.carried` after `equipment.weapons[removedIndex]` was
 * spliced out. Hand slots pointing at the removed weapon become `null`;
 * the own slot falls back to `natural_weapon` in `remainingWeapons`;
 * every index above the removed one shifts down by one.
 * @param {(object|null)[]|undefined} carried - Tuple as stored before the removal
 * @param {number} removedIndex - Index removed from `equipment.weapons`
 * @param {object[]} remainingWeapons - `equipment.weapons` after the splice
 * @returns {({ weaponIndex: number }|null)[]} Stripped tuple for the PATCH
 */
export function remapCarriedAfterRemove(
  carried,
  removedIndex,
  remainingWeapons,
) {
  const stripped = stripCarried(carried);
  const naturalIndex = remainingWeapons.findIndex(
    (weapon) => weapon?.id === NATURAL_WEAPON_ID,
  );

  return stripped.map((slot, i) => {
    if (slot === null) return null;
    if (slot.weaponIndex === removedIndex) {
      // Own slot must never be empty (decision: falls back to the natural
      // weapon); the server would 422 a null own slot.
      return i === OWN_SLOT && naturalIndex >= 0
        ? { weaponIndex: naturalIndex }
        : null;
    }
    if (slot.weaponIndex > removedIndex) {
      return { weaponIndex: slot.weaponIndex - 1 };
    }
    return slot;
  });
}

/**
 * Build the write that adds a catalog weapon. Adding one the character
 * already owns is nothing to do (a double click, or another client added it).
 * @param {object} character - Newest revision when the write is sent
 * @param {object} entry - Raw catalog entry
 * @returns {{ type: "send", updates: { field: string, value: * }[] } | { type: "nothing" }}
 */
export function planAddWeapon(character, entry) {
  const weapons = weaponsOf(character);
  if (weapons.some((weapon) => weapon?.id === entry.id)) {
    return { type: "nothing" };
  }
  return {
    type: "send",
    updates: [{ field: WEAPONS_PATH, value: [...weapons, projectCatalogWeapon(entry)] }],
  };
}

/**
 * Build the write that removes a weapon by id, re-mapping `combat.carried`
 * in the same PATCH so no slot dangles (ADR-014). A weapon that is already
 * gone is nothing to do; the natural weapon is never removed.
 * @param {object} character - Newest revision when the write is sent
 * @param {string} weaponId
 * @returns {{ type: "send", updates: { field: string, value: * }[] } | { type: "nothing" } | { type: "stale", reason: string }}
 */
export function planRemoveWeapon(character, weaponId) {
  if (weaponId === NATURAL_WEAPON_ID) {
    return { type: "stale", reason: "the natural weapon cannot be removed" };
  }
  const weapons = weaponsOf(character);
  const index = weapons.findIndex((weapon) => weapon?.id === weaponId);
  if (index < 0) return { type: "nothing" };

  const remaining = weapons.filter((_, i) => i !== index);
  return {
    type: "send",
    updates: [
      { field: WEAPONS_PATH, value: remaining },
      {
        field: CARRIED_PATH,
        value: remapCarriedAfterRemove(character?.combat?.carried, index, remaining),
      },
    ],
  };
}

/**
 * Build the write that puts a weapon (by id) in one slot, or empties a hand
 * slot. The other two slots keep what the newest revision holds. A weapon
 * no longer owned makes the write stale; the slot already holding it is
 * nothing to do.
 * @param {object} character - Newest revision when the write is sent
 * @param {number} slot - 0 main-hand, 1 off-hand, 2 own
 * @param {string | null} weaponId - `null` empties a hand slot
 * @returns {{ type: "send", updates: { field: string, value: * }[] } | { type: "nothing" } | { type: "stale", reason: string }}
 */
export function planCarrySlot(character, slot, weaponId) {
  const carried = stripCarried(character?.combat?.carried);
  let next = null;

  if (weaponId === null) {
    if (slot === OWN_SLOT) {
      return { type: "stale", reason: "the own slot cannot be empty" };
    }
  } else {
    const index = weaponsOf(character).findIndex(
      (weapon) => weapon?.id === weaponId,
    );
    if (index < 0) {
      return { type: "stale", reason: "that weapon is no longer in the weapons list" };
    }
    next = { weaponIndex: index };
  }

  if ((carried[slot]?.weaponIndex ?? null) === (next?.weaponIndex ?? null)) {
    return { type: "nothing" };
  }
  carried[slot] = next;
  return { type: "send", updates: [{ field: CARRIED_PATH, value: carried }] };
}

function weaponsOf(character) {
  return Array.isArray(character?.equipment?.weapons)
    ? character.equipment.weapons
    : [];
}

/**
 * Catalog entries the picker may offer: everything not already present in
 * `equipment.weapons[]` by `id`. The server rejects a repeated id (NB-86),
 * so owned entries are filtered here.
 * @param {object[]} catalog - Raw catalog entries
 * @param {object[]|undefined} weapons - Stored `equipment.weapons`
 * @returns {object[]} Entries available to add, catalog order preserved
 */
export function availableCatalogEntries(catalog, weapons) {
  const owned = new Set(
    (Array.isArray(weapons) ? weapons : []).map((weapon) => weapon?.id),
  );
  return catalog.filter((entry) => !owned.has(entry.id));
}
