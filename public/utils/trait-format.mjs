/**
 * Compact trait card text. The caller supplies catalogs in one locale;
 * formatting never fetches data, reads the sheet or changes full entries.
 */

/**
 * @typedef {{id: string, name: string}} NamedEntry
 * @typedef {NamedEntry & {kind: string, abbr?: string}} VocabularyEntry
 * @typedef {object} TraitNames
 * @property {(id: string) => VocabularyEntry} attribute
 * @property {(id: string) => VocabularyEntry} secondary
 * @property {(id: string) => string} weaponType
 * @property {(id: string) => string} quality
 * @property {(id: string) => string} weapon
 * @property {(id: string) => string} armor
 * @property {(id: string) => string} trigger - For manual, the SA mark's label, not a condition.
 */

/**
 * Index once per catalog load. Keep namespaces separate: a weapon type,
 * quality and item can share an id. Unknown references are authoring errors.
 * @param {{vocabulary: VocabularyEntry[], qualities: NamedEntry[], weapons: NamedEntry[], armor: NamedEntry[]}} catalogs
 * @returns {TraitNames}
 */
export function createTraitNames({ vocabulary, qualities, weapons, armor }) {
  const words = new Map(vocabulary.map((entry) => [entry.id, entry]));
  function word(kind, id) {
    const entry = words.get(id);
    if (entry?.kind !== kind) throw new RangeError(`Unknown ${kind}: ${id}`);
    return entry;
  }

  function names(kind, entries) {
    const index = new Map(entries.map((entry) => [entry.id, entry.name]));
    return (id) => {
      if (!index.has(id)) throw new RangeError(`Unknown ${kind}: ${id}`);
      return index.get(id);
    };
  }

  return {
    attribute: (id) => word("primary", id),
    secondary: (id) => word("secondary", id),
    weaponType: (id) => word("weaponType", id).name,
    trigger: (id) => word("trigger", id).name,
    quality: names("quality", qualities),
    weapon: names("weapon", weapons),
    armor: names("armor", armor),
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
