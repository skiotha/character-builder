/**
 * Compact trait card text. The caller supplies catalogs in one locale;
 * formatting never fetches data, reads the sheet or changes full entries.
 */

import { TRAIT_TIERS } from "./xp.mjs";

/**
 * @typedef {{id: string, name: string}} NamedEntry
 * @typedef {NamedEntry & {kind: string, abbr?: string}} VocabularyEntry
 * @typedef {object} TraitNames
 * @property {(id: string) => VocabularyEntry} attribute
 * @property {(id: string) => VocabularyEntry} secondary
 * @property {(id: string) => string} weaponType
 * @property {(id: string) => string} quality
 * @property {(id: string) => boolean} hasWeapon
 * @property {(id: string) => string} weapon
 * @property {(id: string) => string} armor
 * @property {(key: string) => string} tradition
 * @property {(id: string) => string} trigger - For manual, the SA mark's label, not a condition.
 *
 * @typedef {object} CatalogEffect
 * @property {string} [description]
 * @property {string[]} [check]
 * @property {{kind: string, stat?: string, field?: string, quality?: string}} [target]
 * @property {{type: string, value?: number|string}} [modifier]
 * @property {unknown[]} [appliesTo]
 * @property {object[]} [condition]
 *
 * @typedef {object} CatalogAction
 * @property {string} id
 * @property {string} name
 * @property {string} trigger
 * @property {string} [description]
 * @property {boolean} [isFree]
 * @property {unknown[]} [appliesTo]
 *
 * @typedef {"novice"|"adept"|"master"} TraitTier
 * @typedef {{effects?: CatalogEffect[], specialAttacks?: CatalogAction[], reactions?: CatalogAction[],
 *   summary?: string, description?: string}} CatalogRank
 * @typedef {NamedEntry & {source: "ability"|"spell", shortName?: string, tiers: Record<TraitTier, CatalogRank>,
 *   traditions?: string[], startingEquipment?: {kind: "weapon"|"armor", id: string, count?: number}[]}} CatalogTrait
 * @typedef {{label: string, value: string, outsideTraditions?: boolean}} MetaLine
 *
 * @typedef {object} CompactPart
 * @property {string} text - Plain text, including the trailing * when marked.
 * @property {"conditional"|"see description"|null} marker - Accessible name of the *.
 * @property {string[]} descriptions - Original tooltip text.
 *
 * @typedef {CompactPart & {kind: "specialAttack"|"reaction", markLabel: string,
 *   name: string, conditions: string, description: string}} CompactAction
 */

/**
 * Index once per catalog load, before filtering out learned traits: spells
 * need the names of their granting abilities. Unknown references are errors.
 * @param {{vocabulary: VocabularyEntry[], qualities: NamedEntry[], weapons: NamedEntry[], armor: NamedEntry[],
 *   traits?: (NamedEntry & {tradition?: string})[]}} catalogs - Full traits catalog for tradition labels.
 * @returns {TraitNames}
 */
export function createTraitNames({ vocabulary, qualities, weapons, armor, traits = [] }) {
  const words = new Map(vocabulary.map((entry) => [entry.id, entry]));
  function word(kind, id) {
    const entry = words.get(id);
    if (entry?.kind !== kind) throw new RangeError(`Unknown ${kind}: ${id}`);
    return entry;
  }

  function indexNames(entries) {
    return new Map(entries.map((entry) => [entry.id, entry.name]));
  }
  function names(kind, index) {
    return (id) => {
      if (!index.has(id)) throw new RangeError(`Unknown ${kind}: ${id}`);
      return index.get(id);
    };
  }

  const weaponNames = indexNames(weapons);
  const traditionNames = new Map();
  for (const { id, name, tradition } of traits) {
    if (tradition) traditionNames.set(tradition, compactTraitName({ id, name }));
  }
  return {
    attribute: (id) => word("primary", id),
    secondary: (id) => word("secondary", id),
    weaponType: (id) => word("weaponType", id).name,
    trigger: (id) => word("trigger", id).name,
    quality: names("quality", indexNames(qualities)),
    hasWeapon: (id) => weaponNames.has(id),
    weapon: names("weapon", weaponNames),
    armor: names("armor", indexNames(armor)),
    tradition: names("tradition", traditionNames),
  };
}

/**
 * Only the two attribute and tradition families have a redundant prefix.
 * Identify them by stable id, not by the spelling of the localized prefix.
 * @param {NamedEntry & {shortName?: string}} entry
 * @returns {string}
 */
export function compactTraitName({ id, name, shortName }) {
  if (shortName) return shortName;
  if (id.startsWith("exceptional-attribute-") || id.startsWith("mystical-tradition-")) {
    return name.replace(/^[^:]+:\s*(?=\S)/, "");
  }
  return name;
}

function authored(text) {
  const value = text?.trim();
  return value && value !== "[placeholder]" ? value : "";
}

function statChange(label, { type, value }, names, die = false) {
  switch (type) {
    case "setBase":
      // A candidate, not a guaranteed replacement (ES §setbase).
      return `${names.attribute(value).name} for ${label}`;
    case "addFlat":
      return `${value < 0 ? "−" : "+"}${die ? "d" : ""}${Math.abs(value)} ${label}`;
    case "multiply":
      return `${label} ×${value}`;
    case "cap":
      return `${label} cap ${die ? "d" : ""}${value}`;
    default:
      throw new RangeError(`Unknown stat modifier: ${type}`);
  }
}

/** Catalog grants only: neither resolved character values nor cumulative tiers. */
function grantText({ target, modifier, description }, names) {
  switch (target.kind) {
    case "primary":
      return statChange(names.attribute(target.stat).name, modifier, names);
    case "secondary":
      return statChange(names.secondary(target.stat).name, modifier, names, target.stat === "armor");
    case "combat":
      if (target.field === "attackAttribute") return statChange("Attack", modifier, names);
      if (target.field === "baseDamage") return statChange("Damage", modifier, names, true);
      if (target.field === "bonusDamage") return statChange("Damage", modifier, names);
      throw new RangeError(`Unknown combat field: ${target.field}`);
    case "magicAttribute":
      return statChange("Magic", modifier, names);
    case "initiativeAttribute":
      return statChange("Initiative", modifier, names);
    case "weaponQuality":
    case "armorQuality":
      return `${modifier.type === "remove" ? "−" : "+"}${names.quality(target.quality)}`;
    case "flag":
      return authored(description);
    default:
      throw new RangeError(`Unknown effect target: ${target.kind}`);
  }
}

function isWeaponGate(predicate) {
  return predicate && typeof predicate === "object" && "kind" in predicate && predicate.kind !== "any";
}

/**
 * A real weapon predicate on a secondary withholds the amount entirely
 * (ES §conditional-secondary). Other gates qualify the grant, not its units.
 * @param {CatalogEffect} effect
 * @param {TraitNames} names
 * @returns {CompactPart}
 */
export function summarizeEffect(effect, names) {
  const descriptions = effectDescriptions([effect]);
  const scoped = effect.appliesTo?.some(isWeaponGate);
  const withheld = !effect.target || (effect.target.kind === "secondary" && scoped);
  const grant = withheld ? "" : grantText(effect, names);
  if (!grant) return { text: "*", marker: "see description", descriptions };
  if (scoped || effect.condition?.length) {
    return { text: `${grant} *`, marker: "conditional", descriptions };
  }
  return { text: grant, marker: null, descriptions };
}

function weaponAlternatives(predicates, names) {
  const phrases = [];
  for (const { kind, values } of predicates) {
    switch (kind) {
      case "type":
        phrases.push(...values.map(names.weaponType));
        break;
      case "quality":
        phrases.push(`${values.map(names.quality).join(" or ").toLowerCase()} weapons`);
        break;
      case "id":
        if (!values.every(names.hasWeapon)) return null; // NB-81
        phrases.push(values.map(names.weapon).join(" or "));
        break;
      default:
        throw new RangeError(`Unknown weapon predicate: ${kind}`);
    }
  }
  // Share a common noun ("short or light weapons"), never shorten item names.
  const suffix = " weapons";
  if (predicates.length > 1 && predicates.every(({ kind }) => kind !== "id") &&
      phrases.every((phrase) => phrase.endsWith(suffix))) {
    return phrases.map((phrase) => phrase.slice(0, -suffix.length)).join(" or ") + suffix;
  }
  return phrases.join(" or ");
}

/** Empty means unrestricted; null withholds the entire restriction, never just one alternative. */
function weaponRestriction(appliesTo, names) {
  const gates = appliesTo.filter(isWeaponGate);
  const phrases = [];
  for (const gate of gates) {
    const group = gate.kind === "anyOf";
    const phrase = weaponAlternatives(group ? gate.predicates : [gate], names);
    if (phrase === null) return null;
    const needsGrouping = gates.length > 1 && (group || gate.values.length > 1);
    phrases.push(needsGrouping ? `(${phrase})` : phrase);
  }
  return phrases.join(" and ");
}

/**
 * Keep the mark and Term tooltip fields separate for the picker as well as
 * the full plain-text line. Per-use effects stay in the authored description
 * (ES §actions-declarative), never in the rank's passive grants.
 * @param {CatalogAction} action
 * @param {TraitNames} names
 * @returns {CompactAction}
 */
export function summarizeAction(action, names) {
  const name = authored(action.name);
  if (!name) throw new RangeError(`Missing action name: ${action.id}`);
  const description = authored(action.description);
  const manual = action.trigger === "manual";
  const trigger = names.trigger(action.trigger);
  const restriction = weaponRestriction(action.appliesTo ?? [], names);
  const conditions = [manual ? "" : trigger, action.isFree ? "free" : "", restriction]
    .filter(Boolean).join("; ");
  const marker = restriction === null ? "see description" : null;
  const heading = conditions ? `${name} (${conditions})` : name;
  const line = description ? `${heading}: ${description}` : heading;
  return {
    kind: manual ? "specialAttack" : "reaction",
    markLabel: manual ? trigger : "Reaction",
    name, conditions, description,
    text: marker ? `${line} *` : line,
    marker,
    descriptions: description ? [description] : [],
  };
}

/**
 * Format one rank's own grants. An authored summary covers only
 * the narrative part. Use the rank description only when neither is present.
 * @param {CatalogRank} rank
 * @param {TraitNames} names
 * @returns {{text: string, parts: (CompactPart|CompactAction)[], usedDescription: boolean}}
 */
export function summarizeRank(rank, names) {
  /** @type {(CompactPart|CompactAction)[]} */
  const parts = [];
  const withheld = [];
  const prose = [];
  const qualities = new Map();
  for (const effect of rank.effects ?? []) {
    if (!effect.target) {
      prose.push(effect);
      continue;
    }
    const part = summarizeEffect(effect, names);
    if (part.marker === "see description") {
      withheld.push(effect);
      continue;
    }
    // Variants such as hampering_2/3/4 share a label. Numeric grants stack.
    const { kind } = effect.target;
    if (kind === "weaponQuality" || kind === "armorQuality") {
      const key = `${kind}:${part.text}`;
      const previous = qualities.get(key);
      if (previous) {
        previous.descriptions.push(...part.descriptions);
        continue;
      }
      qualities.set(key, part);
    }
    parts.push(part);
  }
  for (const action of [...rank.specialAttacks ?? [], ...rank.reactions ?? []]) {
    parts.push(summarizeAction(action, names));
  }

  const summary = authored(rank.summary);
  const usedDescription = !parts.length && !withheld.length && !summary;
  if (summary || usedDescription) {
    const text = summary || authored(rank.description);
    if (!text) throw new RangeError("Rank has no displayable text");
    parts.push({ text, marker: null, descriptions: effectDescriptions(prose) });
  } else {
    withheld.push(...prose);
  }

  // A withheld explanation takes precedence over a trailing conditional mark.
  if (withheld.length) {
    const descriptions = effectDescriptions(withheld);
    const last = parts.at(-1);
    if (last) {
      if (!last.marker) last.text += " *";
      last.marker = "see description";
      last.descriptions.push(...descriptions);
    } else {
      parts.push({ text: "*", marker: "see description", descriptions });
    }
  }
  const text = parts.map((part, index) =>
    index === parts.length - 1 || /[.!?]$/.test(part.text) ? part.text : `${part.text};`
  ).join(" ");
  return { text, parts, usedDescription };
}

function effectDescriptions(effects) {
  return effects.map((effect) => authored(effect.description)).filter(Boolean);
}

/** Entry-wide, including unlearned ranks. Keep the first occurrence of each key. */
function traitAttributes(entry, names) {
  const keys = new Set();
  if (entry.source === "spell") keys.add("resolute");
  for (const tier of TRAIT_TIERS) {
    for (const { check, modifier } of entry.tiers[tier].effects ?? []) {
      for (const key of check ?? []) keys.add(key);
      if (modifier?.type === "setBase") keys.add(modifier.value);
    }
  }
  return Array.from(keys, names.attribute);
}

/**
 * Assemble all three rows for a sheet card or picker preview. Only learned
 * state depends on tier. The full picker entry uses entryMeta instead of
 * meta: full attribute names and equipment even outside the compact preview.
 * @param {CatalogTrait} entry
 * @param {TraitTier} tier
 * @param {TraitNames} names
 * @param {{preview?: boolean, traditions?: string[]}} [options] - Character's tradition keys for the badge.
 * @returns {{kind: "ability"|"spell", name: string, meta: MetaLine[], entryMeta: MetaLine[],
 *   ranks: {tier: string, label: string, learned: boolean, summary: string,
 *   parts: (CompactPart|CompactAction)[], usedDescription: boolean}[]}}
 */
export function traitCardLines(entry, tier, names, { preview = false, traditions = [] } = {}) {
  const selected = TRAIT_TIERS.indexOf(tier);
  if (selected < 0) throw new RangeError(`Unknown trait tier: ${tier}`);

  const entryMeta = [];
  const meta = [];
  if (entry.startingEquipment?.length) {
    const items = entry.startingEquipment.map(({ kind, id, count = 1 }) => {
      const name = names[kind](id);
      return count === 1 ? name : `${count} × ${name}`;
    });
    const equipment = { label: "Equipment", value: items.join(", ") };
    entryMeta.push(equipment);
    if (preview) meta.push(equipment);
  }
  const attributes = traitAttributes(entry, names);
  if (attributes.length) {
    entryMeta.push({ label: "Attributes", value: attributes.map(({ name }) => name).join(", ") });
    const abbreviations = attributes.map(({ id, abbr }) => {
      if (!abbr) throw new RangeError(`Missing attribute abbreviation: ${id}`);
      return abbr;
    });
    meta.push({ label: "Attributes", value: abbreviations.join(", ") });
  }
  if (entry.traditions?.length) {
    const line = {
      label: "Traditions",
      value: entry.traditions.map(names.tradition).join(", "),
      outsideTraditions: traditions.length > 0 && !entry.traditions.some((key) => traditions.includes(key)),
    };
    entryMeta.push(line);
    meta.push(line);
  }

  const ranks = TRAIT_TIERS.map((rank, index) => {
    const { text, parts, usedDescription } = summarizeRank(entry.tiers[rank], names);
    return {
      tier: rank, label: rank[0].toUpperCase() + rank.slice(1), learned: index <= selected,
      summary: text, parts, usedDescription,
    };
  });
  return { kind: entry.source, name: compactTraitName(entry), meta, entryMeta, ranks };
}
