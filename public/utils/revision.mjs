/**
 * Revision order for character snapshots (ADR-017 §revision-order).
 *
 * The server stamps `lastModified` on every write and never lets it go
 * backwards for one character (ADR-013), so the stamp orders the
 * revisions of a character; arrival order does not. A GET, a PATCH
 * response and an SSE event for the same id can land in any order, and an
 * older one adopted last would roll the sheet back and become the base of
 * the next write (NB-65). `state.mjs` and the write queue
 * (`write-queue.mjs`) both decide adoption with `judgeRevision`.
 *
 * DOM-free; covered by `test/client-write-queue.test.mts`.
 */

/**
 * The revision stamp of a character in milliseconds since the epoch.
 * @param {object | null | undefined} character
 * @returns {number | null} `null` unless `lastModified` is a server ISO stamp
 */
export function revisionOf(character) {
  const stamp = character?.lastModified;
  if (typeof stamp !== "string") return null;
  const ms = Date.parse(stamp);
  // Date.parse alone also accepts bare numbers and normalizes invalid days.
  return Number.isFinite(ms) && new Date(ms).toISOString() === stamp ? ms : null;
}

/**
 * A response must be usable on its own, even if a newer copy is held.
 * @param {string} id - Requested character
 * @param {object} character - Response snapshot
 * @returns {object} The snapshot, or throws on a mismatched id or invalid stamp
 */
export function requireRevision(id, character) {
  if (typeof id !== "string" || !id || character?.id !== id) {
    throw new Error("Character response does not match the requested id");
  }
  if (revisionOf(character) === null) {
    throw new Error("Character response has no valid lastModified");
  }
  return character;
}

/**
 * Decide whether `incoming` may replace `held`. Stamps are compared only
 * between revisions of the same character; a different character is always
 * adoptable, an unstamped one never.
 * @param {object | null | undefined} held - The revision held now, if any
 * @param {object} incoming - The candidate revision
 * @returns {"adopt" | "duplicate" | "older" | "invalid"} `invalid` when
 *   `incoming` has no id or no valid stamp; `duplicate` for the held stamp;
 *   `older` for an earlier one
 */
export function judgeRevision(held, incoming) {
  const next = revisionOf(incoming);
  if (next === null || typeof incoming?.id !== "string" || !incoming.id) {
    return "invalid";
  }
  if (!held || held.id !== incoming.id) return "adopt";

  const current = revisionOf(held);
  if (current === null || next > current) return "adopt";
  return next === current ? "duplicate" : "older";
}
