/**
 * Pure XP arithmetic behind the catalog pickers (ES §xp-ledger).
 *
 * DOM-free so the pricing, refund cap and creation-draft rules are covered
 * directly by `node:test` (`test/client-xp.test.mts`).
 *
 * Invariants:
 * - A **delta** is `{ unspent, total }`, signed from the character's side:
 *   a spend is a negative `unspent`; a refund is a positive `unspent` with
 *   `total` untouched; a sin raises both fields by the same amount.
 * - For a character built under the picker,
 *   `total − unspent = Σ trait cumulative costs + Σ boon level costs`. The
 *   server never reconstructs that sum; it enforces only
 *   `0 ≤ unspent ≤ total`, so a refund is capped to what was ever spent
 *   (`clampRefund`). Sins add equally to both fields and cancel.
 * - Only traits (abilities and spells) refund. Talent levels never go down
 *   (`talentDelta` throws on a decrease); the picker must not offer one.
 * - Affordability and creation tier eligibility are separate guards
 *   (`canAfford` vs `isCreationTierAllowed`): sins can make 60+ XP
 *   available at creation without making master selectable.
 * - The creation balance is derived from the staged picks, never stored
 *   (`draftExperience`): both pickers read the same draft.
 */

/** Rank order of a learned trait, lowest first. */
export const TRAIT_TIERS = ["novice", "adept", "master"];

/** Incremental XP price of reaching each trait tier from the one below. */
export const TRAIT_TIER_COST = { novice: 10, adept: 20, master: 30 };

/** XP charged per boon level. */
export const BOON_LEVEL_COST = 5;

/** XP granted, to both `total` and `unspent`, per sin level. */
export const SIN_LEVEL_GRANT = 5;

/** XP a new character starts with, before sins. */
export const CREATION_BUDGET = 50;

/** Highest trait tier selectable during creation (plan decision 15). */
export const CREATION_TIER_CEILING = "adept";

/**
 * Cumulative XP price of holding a trait at `tier`.
 * @param {"novice"|"adept"|"master"|null|undefined} tier - null / undefined = not learned
 * @returns {number} 0 when not learned; 10 / 30 / 60 for novice / adept / master
 * @throws {RangeError} On an unknown tier
 */
export function traitCumulativeCost(tier) {
  if (tier === null || tier === undefined) return 0;
  const index = TRAIT_TIERS.indexOf(tier);
  if (index === -1) throw new RangeError(`Unknown trait tier: ${tier}`);
  let sum = 0;
  for (let i = 0; i <= index; i++) sum += TRAIT_TIER_COST[TRAIT_TIERS[i]];
  return sum;
}

/**
 * Delta for moving a trait between tiers: a purchase or upgrade spends the
 * tiers gained; a downgrade or removal refunds the tiers dropped. The
 * refund is the raw amount — pass it through `clampRefund` / `applyDelta`
 * for the ceiling.
 * @param {"novice"|"adept"|"master"|null} fromTier - Held tier, null when not learned
 * @param {"novice"|"adept"|"master"|null} toTier - Target tier, null to remove
 * @returns {{ unspent: number, total: number }}
 * @throws {RangeError} On an unknown tier
 */
export function traitDelta(fromTier, toTier) {
  return {
    unspent: traitCumulativeCost(fromTier) - traitCumulativeCost(toTier),
    total: 0,
  };
}

/**
 * Delta for raising a talent (boon or sin) from `fromLevel` to `toLevel`.
 * A boon spends 5 per level; a sin grants 5 per level to both fields.
 * Talents are never refunded, so a decrease is a caller bug.
 * @param {"boon"|"sin"} source
 * @param {number} fromLevel - Held level, 0 when not learned
 * @param {number} toLevel - Target level
 * @returns {{ unspent: number, total: number }}
 * @throws {RangeError} On an unknown source, a non-integer or negative
 *   level, or `toLevel < fromLevel`
 */
export function talentDelta(source, fromLevel, toLevel) {
  if (source !== "boon" && source !== "sin") {
    throw new RangeError(`Unknown talent source: ${source}`);
  }
  for (const level of [fromLevel, toLevel]) {
    if (!Number.isInteger(level) || level < 0) {
      throw new RangeError(`Invalid talent level: ${level}`);
    }
  }
  if (toLevel < fromLevel) {
    throw new RangeError("Talent levels never decrease (talents do not refund)");
  }
  const levels = toLevel - fromLevel;
  if (source === "sin") {
    const grant = SIN_LEVEL_GRANT * levels;
    return { unspent: grant, total: grant };
  }
  return { unspent: 0 - BOON_LEVEL_COST * levels, total: 0 };
}

/**
 * Whether a delta can be applied without driving `unspent` below zero.
 * @param {number} unspent - Current spendable XP
 * @param {{ unspent: number }} delta
 * @returns {boolean}
 */
export function canAfford(unspent, delta) {
  return unspent + delta.unspent >= 0;
}

/**
 * Cap a refund so `unspent` never rises above `total` (the server ceiling,
 * ES §xp-ledger). Lowering or removing a trait stays allowed when the cap
 * is 0; only the refund shrinks.
 * @param {number} unspent - Current spendable XP
 * @param {number} total - Lifetime XP
 * @param {number} refund - Raw refund, never negative
 * @returns {number} The part of `refund` that can be recovered
 * @throws {RangeError} On a negative refund
 */
export function clampRefund(unspent, total, refund) {
  if (refund < 0) throw new RangeError("A refund is never negative");
  return Math.max(0, Math.min(refund, total - unspent));
}

/**
 * Apply a delta to an experience pair, capping a trait refund at the
 * ceiling. The result is what a picker PATCHes: `experience.unspent`, plus
 * `experience.total` when it changed (sins).
 * @param {{ total: number, unspent: number }} experience
 * @param {{ unspent: number, total: number }} delta
 * @returns {{ total: number, unspent: number }}
 */
export function applyDelta(experience, delta) {
  const { total, unspent } = experience;
  const change =
    delta.total === 0 && delta.unspent > 0
      ? clampRefund(unspent, total, delta.unspent)
      : delta.unspent;
  return { total: total + delta.total, unspent: unspent + change };
}

/**
 * Whether a trait tier may be selected while creating a character.
 * Independent of affordability (plan decision 15).
 * @param {"novice"|"adept"|"master"} tier
 * @returns {boolean}
 * @throws {RangeError} On an unknown tier
 */
export function isCreationTierAllowed(tier) {
  const index = TRAIT_TIERS.indexOf(tier);
  if (index === -1) throw new RangeError(`Unknown trait tier: ${tier}`);
  return index <= TRAIT_TIERS.indexOf(CREATION_TIER_CEILING);
}

/**
 * The staged traits that break the creation tier ceiling — the submit-time
 * counterpart of the picker-time `isCreationTierAllowed` check.
 * @param {{ id: string, tier: string }[]} traits - Staged learned traits
 * @returns {{ id: string, tier: string }[]} The offending entries, in order
 */
export function creationTierViolations(traits) {
  return traits.filter((trait) => !isCreationTierAllowed(trait.tier));
}

/**
 * The creation experience derived from the staged picks:
 * `total = CREATION_BUDGET + Σ sin grants`, and
 * `unspent = total − Σ trait cumulative costs − Σ boon costs`. `unspent`
 * goes negative for an overspent draft; callers gate on `unspent >= 0`.
 * Removing a staged pick is plain editing: it just drops out of the sums.
 * @param {{ tier: string }[]} traits - Staged learned traits
 * @param {{ source: string, level: number }[]} talents - Staged learned talents
 * @returns {{ total: number, unspent: number }}
 * @throws {RangeError} On an unknown tier, source or level
 */
export function draftExperience(traits, talents) {
  let total = CREATION_BUDGET;
  let spent = 0;
  for (const trait of traits) spent += traitCumulativeCost(trait.tier);
  for (const talent of talents) {
    const delta = talentDelta(talent.source, 0, talent.level);
    total += delta.total;
    // The ledger's `total − unspent` moves by 5 per boon level and by 0 per
    // sin level (a sin raises both fields).
    spent += delta.total - delta.unspent;
  }
  return { total, unspent: total - spent };
}
