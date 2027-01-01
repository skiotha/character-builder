/**
 * Pure helpers behind the armor-slot picker (`<nagara-armor-slot>`).
 *
 * DOM-free so the projection and slot filtering are covered directly by
 * `node:test` (`test/client-armor.test.mts`).
 *
 * Invariants:
 * - `projectCatalogArmor` mirrors the server's engine projection: the
 *   stored piece is exactly what the catalog validator accepts
 *   (`id`, `name`, `armor`, `qualities`, optional `effects`).
 * - Plug pieces carry `armor: 0` by convention — the engine reads
 *   mitigation only from the body piece (ES §secondaries); a plug
 *   contributes solely through its qualities.
 * - `planArmorSlot` is the slot writer's send-time builder for
 *   `api.writeQueues` (NB-65).
 */

/**
 * Project a raw catalog entry (`GET /api/v1/armor`) to the stored
 * `ArmorPiece` shape. Presentation-only fields (`description`, `cost`,
 * `slot`) are dropped; `effects` is kept only when authored non-empty.
 * @param {object} entry - Catalog entry as served by the reference API
 * @returns {{ id: string, name: string, armor: number, qualities: string[], effects?: object[] }}
 */
export function projectCatalogArmor(entry) {
  const piece = {
    id: entry.id,
    name: typeof entry.name === "string" ? entry.name : entry.id,
    armor: typeof entry.armor === "number" ? entry.armor : 0,
    qualities: Array.isArray(entry.qualities) ? [...entry.qualities] : [],
  };
  if (Array.isArray(entry.effects) && entry.effects.length > 0) {
    piece.effects = structuredClone(entry.effects);
  }
  return piece;
}

/**
 * Derive the armor slot (`body` | `plug`) from a schema path such as
 * `equipment.armor.body` — the last dotted segment.
 * @param {string|undefined} path
 * @returns {string}
 */
export function armorSlotFromPath(path) {
  const segments = String(path ?? "").split(".");
  return segments[segments.length - 1] ?? "";
}

/**
 * Catalog entries authored for the given slot, in catalog order.
 * @template T
 * @param {T[]|null|undefined} catalog
 * @param {string} slot
 * @returns {T[]}
 */
export function catalogEntriesForSlot(catalog, slot) {
  if (!Array.isArray(catalog)) return [];
  return catalog.filter(
    (entry) => /** @type {{ slot?: string }|null} */ (entry)?.slot === slot,
  );
}

/**
 * Build the write that equips a projected piece in a slot, or empties it.
 * The slot already holding that catalog id (or already empty) is nothing
 * to do.
 * @param {object} character - Newest revision when the write is sent
 * @param {string} path - Slot path, e.g. `equipment.armor.body`
 * @param {{ id: string } | null} piece - From `projectCatalogArmor`, or `null`
 * @returns {{ type: "send", updates: { field: string, value: * }[] } | { type: "nothing" }}
 */
export function planArmorSlot(character, path, piece) {
  const held = character?.equipment?.armor?.[armorSlotFromPath(path)];
  const heldId = typeof held?.id === "string" ? held.id : null;
  if (heldId === (piece?.id ?? null)) return { type: "nothing" };
  return { type: "send", updates: [{ field: path, value: piece }] };
}
