// ── Primary & Secondary Attributes ───────────────────────────────

export interface PrimaryAttributes {
  accurate: number;
  cunning: number;
  discreet: number;
  appealing: number;
  quick: number;
  resolute: number;
  vigilant: number;
  strong: number;
}

export type PrimaryAttributeName = keyof PrimaryAttributes;

export interface Toughness {
  max: number;
  current: number;
}

export interface SecondaryAttributes {
  toughness: Toughness;
  defense: number;
  /** Protection die faces after growth; zero means no die. */
  armor: number;
  /** Flat modifier to the protection roll (ES §dice-conventions). */
  bonusArmor: number;
  painThreshold: number;
  corruptionThreshold: number;
  corruptionMax: number;
}

export interface CharacterAttributes {
  /**
   * Player-authored base values. Validated to [5, 15] per stat. Never
   * mutated by the engine — recalc reads these as the starting point
   * for `primaryEffective`.
   */
  primary: PrimaryAttributes;
  /**
   * Recalc-output snapshot: `primary` + all `kind: "primary"` effect
   * modifiers (addFlat, cap). May exceed 15. Server-controlled — clients
   * receive it for display but cannot write it. All downstream engine
   * stages (secondary formulas, setBase override resolution, future
   * combat/magic derivations) read primaries via `readPrimary`, which
   * pulls from this field.
   */
  primaryEffective: PrimaryAttributes;
  secondary: SecondaryAttributes;
}

// ── Effects (raw / wire shape) ───────────────────────────────────
//
// `RawEffect` is the untrusted wire shape of `character.effects[]`
// (player- / DM-authored persistent overrides) — the one effect source
// that arrives from clients rather than from the reference catalog. It
// is validated and translated into `ResolvedEffect` at the boundary by
// `src/rules/effects.mts#normalizeRawEffect` (warn-and-skip: untrusted
// input must never throw mid-recalc). No code under `src/rules/` other
// than `effects.mts` consumes `RawEffect` directly. The reference
// catalog and equipment `effects[]` are authored as `ResolvedEffect[]`
// end-to-end — this shape is not deprecated; it is the sanctioned
// format for exactly that one field.
//
// Lifecycle (`duration`) is **not** modeled by the engine — sibling
// apps own temporary state. The engine neither reads nor strips it:
// `character.effects[]` persists verbatim; `normalizeRawEffect` simply
// doesn't carry the field onto `ResolvedEffect`.
// TODO(rawEffect-removal): drop once in-character effects[] migrate to
// ResolvedEffect (or a typed wrapper). Tracked in NB-35 (DEFERRED) —
// blocked on Phase 7 clarifying what lifecycle metadata sibling apps
// need on persistent overrides.

/** Wire-shape modifier for `character.effects[]` entries. Engine code
 *  uses the typed `EffectModifier`; this is the pre-validation input
 *  format consumed only by `normalizeRawEffect`. */
export interface RawEffectModifier {
  type: string;
  value?: unknown;
}

/** Untrusted wire shape for `character.effects[]` entries. Parsed into
 *  `ResolvedEffect` by `normalizeRawEffect` (warn-and-skip). Engine code
 *  never consumes this shape directly — see the module note above and
 *  NB-35 for the eventual migration. */
export interface RawEffect {
  id?: string;
  source?: string;
  name?: string;
  description?: string;
  target?: unknown;
  modifier: RawEffectModifier;
  appliesTo?: unknown;
  /** Ignored by the engine — sibling apps own lifecycle (NB-35). */
  duration?: string | null;
  /** Nested effects unwound by `collectAllEffects`. */
  effects?: RawEffect[];
}

// ── Effects (typed engine shape, ADR-015) ────────────────────────

export type SecondaryAttributeName = keyof SecondaryAttributes;

// `CombatSlotField` enumerates the *numeric / scalar* per-slot fields a
// `combat`-targeted effect may address. `baseDamage` counts die faces
// after growth; `bonusDamage` is flat on the roll (ES §dice-conventions).
// Per-slot `qualities` and `flags`
// are set-membership; effects mutate them via `weaponQuality` /
// `flag` targets (with `appliesTo` narrowing the slot), not via a
// dedicated `combat` field. See ADR-015 §3a.
export type CombatSlotField = "attackAttribute" | "baseDamage" | "bonusDamage";

export type EffectFlag =
  | "evasion"
  | "advantage"
  | "deathDenial"
  | "darkvision"
  | "initiativeExemption"
  | "fastSwap"
  | "elementsProtection"
  | "fireResistance"
  | "poisonResistance"
  | "knowledge:alchemy"
  | "knowledge:alchemy:poisons"
  | "knowledge:world"
  | "knowledge:world:nature"
  | "knowledge:world:warfare"
  | "knowledge:world:geography"
  | "knowledge:world:underworld"
  | "knowledge:world:commerce"
  | "knowledge:magic"
  | "knowledge:magic:arcane"
  | "knowledge:magic:nature"
  | "knowledge:magic:light"
  | "knowledge:magic:elementalism"
  | "knowledge:magic:fel"
  | "knowledge:magic:shadow"
  | "knowledge:magic:enchantment"
  | "trueSight";

export type EffectTarget =
  | { kind: "primary"; stat: PrimaryAttributeName }
  | { kind: "secondary"; stat: SecondaryAttributeName }
  | { kind: "combat"; field: CombatSlotField }
  | { kind: "weaponQuality"; quality: string }
  | { kind: "armorQuality"; quality: string }
  | { kind: "flag"; name: EffectFlag }
  | { kind: "magicAttribute" }
  | { kind: "initiativeAttribute" };

export type WeaponPredicateLeaf =
  | { kind: "type"; values: string[] }
  | { kind: "quality"; values: string[] }
  | { kind: "id"; values: string[] };

// AND across entries; OR within values or one flat group (ES §per-slot-fanout).
export type WeaponPredicate =
  | { kind: "any" }
  | WeaponPredicateLeaf
  | { kind: "anyOf"; predicates: [WeaponPredicateLeaf, WeaponPredicateLeaf, ...WeaponPredicateLeaf[]] };

// `ArmorCondition` is the character-level gate for an effect (ADR-015 §3f).
// Distinct from `WeaponPredicate`/`appliesTo`, which narrows per-slot
// fanout in the combat phase. AND-list semantics across the array;
// OR-within-`values[]`. Only valid on `kind: "secondary"` and
// `kind: "armorQuality"` targets — parser strips elsewhere with a warn.
//
//   armorQuality — at least one equipped armor piece carries the quality
//                  in its `qualitiesEffective`
//   armorId      — at least one equipped armor piece has matching `id`
//   armorSlot    — listed slot(s) currently carry a non-null armor piece;
//                  also used as the implicit gate for registry-synthesized
//                  `armorQuality` effects so they don't bleed across slots
//   noArmor      — both `body` and `plug` slots are empty
export type ArmorCondition =
  | { kind: "armorQuality"; values: string[] }
  | { kind: "armorId"; values: string[] }
  | { kind: "armorSlot"; values: ("body" | "plug")[] }
  | { kind: "noArmor" };

export type EffectModifier =
  | { type: "setBase"; value: PrimaryAttributeName }
  | { type: "addFlat"; value: number }
  | { type: "multiply"; value: number }
  | { type: "cap"; value: number }
  | { type: "remove" };

export type EffectPhase =
  | "primary"
  | "setBase"
  | "formula"
  | "addFlat"
  | "multiply"
  | "cap"
  | "flag";

export interface ResolvedEffect {
  source: string;
  target: EffectTarget;
  modifier: EffectModifier;
  appliesTo?: WeaponPredicate[];
  /**
   * Character-level gate (ADR-015 §3f). Independent of `appliesTo`.
   * AND-list across entries; OR-within `values[]`. Only meaningful on
   * `target.kind ∈ {"secondary", "armorQuality"}`; parser strips with a
   * warn when present on other target kinds.
   */
  condition?: ArmorCondition[];
}

// ── Triggered Actions (ADR-014) ──────────────────────────────────

/**
 * Locked vocabulary mirroring [ADR-015 §5](../docs/decisions/015-typed-effect-targets-final.md).
 * The engine treats every value as opaque — only `"manual"` carries
 * semantics (routes the action into `SpecialAttack[]` rather than
 * `Reaction[]`). Adding or removing a value is a one-line change.
 */
export type TriggerKind =
  | "manual"
  | "onHit"
  | "onMiss"
  | "onContact"
  | "onProne"
  | "onAttacked"
  | "onCheck"
  | "onDodged"
  | "onAdvantage"
  | "onEnemyMovement"
  | "onAllyAttacked"
  | "onResisted"
  | "onSpellCast"
  | "onNewDay"
  | "onDamaged";

export interface Action {
  /**
   * REQUIRED stable identifier. Locale-independent. Used for
   * rewrite-group dedupe in the engine: when two actions share the
   * same `id`, the one granted at the higher ability rank
   * (master > adept > novice) replaces the lower (ADR-014 §action-rewrite).
   *
   * Authoring convention: prefix with the parent ability/spell id,
   * e.g. `intrigues-backstab`, `sulfur-cascade-scorch`. The lint in
   * `test/rules/reference-lint.test.mts` enforces presence and per-tier /
   * cross-parent uniqueness.
   */
  id: string;
  name: string;
  /**
   * Optional locale-bearing prose describing the action's effect for
   * UI / sibling-app display. The engine never reads this. Authoring
   * convention: keep it short — long-form lore belongs on the parent
   * ability/spell.
   */
  description?: string;
  trigger: TriggerKind;
  attackAttribute?: PrimaryAttributeName;
  damage?: number;
  /**
   * Faces of a separate die rolled in addition to the carrying slot's
   * damage (Backstab pattern; ADR-014 §inheritance-fields). Requires
   * `appliesTo` to scope which weapons the bonus applies to.
   *
   * Declarative: the engine carries this verbatim and never inlines
   * weapon stats — sibling apps resolve it against the live carried
   * weapon at play time (weapon swaps are sibling-side).
   */
  damageBonus?: number;
  /**
   * Marks the action as bypassing target armor (ADR-014
   * §inheritance-fields). Declarative — the engine carries it verbatim;
   * sibling combat resolvers apply it at play time.
   */
  ignoresArmor?: boolean;
  /**
   * Status ids inflicted on the target on resolution (ADR-014 §inflicts).
   * Each entry must match an id in `reference/statuses.{en,ru}.json`;
   * the reference-lint enforces this. Engine treats statuses as
   * opaque tokens — sibling apps render the rich description.
   */
  inflicts?: string[];
  /**
   * Per-slot narrowing for actions scoped to carried weapons (ADR-014
   * §inheritance-fields). When present on a manual / triggered action,
   * the action only fires for slots whose weapon matches every
   * predicate (AND-list; OR within `values[]` or `anyOf`). Declarative — the
   * engine carries it verbatim; sibling apps resolve it against the
   * live carried weapon at play time.
   */
  appliesTo?: WeaponPredicate[];
  /**
   * If `true`, the action does not consume the actor's action economy
   * (ADR-014 §is-free). Authoring lint forbids `isFree: true` on
   * anything other than `trigger: "manual"`.
   */
  isFree?: boolean;
  /** Per-use effects; never folded into the passive slot (ES §actions-declarative). */
  effects?: ResolvedEffect[];
}

export type SpecialAttack = Action & { trigger: "manual" };
export type Reaction = Action & { trigger: Exclude<TriggerKind, "manual"> };

// ── Learned Traits, Talents & Progression ────────────────────────

export type AbilityTier = "novice" | "adept" | "master";

export type TraitSource = "ability" | "spell";

export type TalentSource = "sin" | "boon";

export interface LearnedTrait {
  id: string;
  tier: AbilityTier;
  source: TraitSource;
}

export interface LearnedRitual {
  id: string;
  level: number;
}

export interface LearnedTalent {
  id: string;
  level: number;
  source: TalentSource;
}

// ── Combat (ADR-014: per-slot, derived) ──────────────────────────
//
// Slot naming convention (canonical — use these names everywhere, never
// numeric indices in prose, UI labels or commit messages):
//
//   index 0 → "main-hand" — carried weapon, optional, may be null
//   index 1 → "off-hand"  — carried weapon, optional, may be null
//   index 2 → "own"       — innate weapon, required, never null,
//                            must reference a weapon with the `own` quality
//
// All `CombatSlot` fields except `weaponIndex` are server-derived. The
// combat phase fans out per slot, narrowing weapon-targeted effects via
// `WeaponPredicate` (`appliesTo`) so each slot resolves independently.

export interface CombatSlot {
  weaponIndex: number;
  attackAttribute: PrimaryAttributeName;
  baseDamage: number;
  bonusDamage: number;
  qualities: string[];
  flags: string[];
}

export interface Combat {
  carried: [CombatSlot | null, CombatSlot | null, CombatSlot];
}

// ── Equipment ─────────────────────────────────────────────────────
//
// `Weapon` / `ArmorPiece` model an *instance* the character carries.
// Reference catalog entries (`reference/weapons.*.json`,
// `reference/armor.*.json`) use a structurally compatible shape and are
// loaded through `src/models/reference.mts`. Effects on equipment are
// authored directly as `ResolvedEffect[]`. Quality ids are validated
// against the quality registry (ADR-016); full structural validation of
// catalog entries against the `Weapon` / `ArmorPiece` shape below is
// deliberately out of scope (see ADR-016 §7a). Tracked in
// NB-43 (DEFERRED).

export interface Weapon {
  id: string;
  name: string;
  type: string;
  damage: number;
  qualities: string[];
  cost?: number | string;
  /** Effects intrinsic to this weapon. When the weapon occupies a
   *  combat slot, these effects are applied to that slot only
   *  (implicit `appliesTo` = this weapon). */
  effects?: ResolvedEffect[];
}

export interface ArmorPiece {
  id: string;
  name: string;
  armor: number;
  qualities: string[];
  /**
   * Recalc-output snapshot of the piece's qualities after registry
   * fan-out and `armorQuality`-targeted effects have applied. Server-
   * controlled — clients receive it for display but cannot write it.
   * Engine consumers (other effect phases, sibling-app readers) should
   * read qualities through this field; `qualities` is the authored set
   * and is never mutated by the engine. Mirrors
   * `primary` / `primaryEffective`. Optional in the type so existing
   * on-disk fixtures load cleanly; engine populates it on every recalc
   * (when `recalculate()` runs, the field is reset from `qualities`
   * before any `armorQuality` effect applies — NB-31 reset pattern).
   */
  qualitiesEffective?: string[];
  cost?: number | string;
  /** Effects intrinsic to this armor piece. Applied globally during
   *  recalc (collected by `collectAllEffects`). */
  effects?: ResolvedEffect[];
}

// ── Quality registry (ADR-016) ────────────────────────────────────
//
// Boilerplate-effect registry for weapon/armor qualities. A flat keyed
// map (no weapon/armor split — single namespace). The engine looks up
// each id mentioned in `Weapon.qualities` / `ArmorPiece.qualities` and
// fans out the registry's `effects[]` with implicit `appliesTo`:
//   * weapon-mounted qualities → scoped to the carrying weapon
//   * armor-mounted qualities → applied globally
//
// Localized fields (`name`, `description`) are display-only; the engine
// never reads them. `effects[]` is byte-identical across locale files
// (the locale-drift lint enforces).

export interface Quality {
  id: string;
  name?: string;
  description?: string;
  effects: ResolvedEffect[];
}

export interface Rune {
  name: string;
  description?: string;
  qualities: string[];
}

export interface CharacterEquipment {
  money: number;
  weapons: Weapon[];
  ammunition: unknown[];
  armor: {
    body: ArmorPiece | null;
    plug: ArmorPiece | null;
  };
  runes: Rune[];
  assassin: unknown[];
  tools: unknown[];
  inventory: {
    carried: unknown[];
    home: unknown[];
  };
  artifacts: unknown[];
}

// ── Affiliations ──────────────────────────────────────────────────

export interface Affiliation {
  name: string;
  reputation: number;
}

// ── Background ────────────────────────────────────────────────────

export interface JournalEntry {
  [key: string]: unknown;
}

export interface CharacterBackground {
  race: string;
  shadow?: string;
  age: number;
  profession?: string;
  journal: {
    open: JournalEntry[];
    done: JournalEntry[];
    rumours: JournalEntry[];
  };
  notes: unknown[];
  kinkList: unknown[];
}

// ── Portrait ──────────────────────────────────────────────────────

export interface PortraitCrop {
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

export interface PortraitDimensions {
  width: number;
  height: number;
}

export interface CharacterPortrait {
  path: string;
  crop: PortraitCrop;
  dimensions: PortraitDimensions;
  status: string;
}

// ── Permissions ───────────────────────────────────────────────────

export interface RoleAccess {
  read: boolean;
  write: boolean;
}

export interface FieldAccessMap {
  owner: RoleAccess;
  dm: RoleAccess;
  public: RoleAccess;
}

// ── Character ─────────────────────────────────────────────────────

export interface Character {
  id: string;
  backupCode: string;
  schemaVersion: number;
  playerId: string;
  player: string;
  characterName: string;
  created: string;
  lastModified: string;
  attributes: CharacterAttributes;
  combat: Combat;
  /**
   * Server-derived primary attribute used when rolling magic-bearing
   * abilities (spells, rituals, scrolls). Default `"resolute"`. Engine
   * resolves via `resolveSetBase` against `kind: "magicAttribute"`
   * effects (setBase only). Read by sibling apps at roll time.
   */
  magicAttribute: PrimaryAttributeName;
  /**
   * Server-derived primary attribute used when rolling initiative.
   * Default `"quick"`. Engine resolves via `resolveSetBase` against
   * `kind: "initiativeAttribute"` effects (setBase only). Read by
   * sibling apps at combat start.
   */
  initiativeAttribute: PrimaryAttributeName;
  experience: {
    total: number;
    unspent: number;
  };
  corruption: {
    permanent: number;
    temporary: number;
  };
  location?: string;
  traits: LearnedTrait[];
  rituals: LearnedRitual[];
  talents: LearnedTalent[];
  /** Engine-derived tradition keys (ES §traditions); server-controlled. */
  traditions: string[];
  /** Manual / persistent overrides authored by player or DM. Lifecycle is
   *  sibling-app-owned; the engine treats every entry as permanent. */
  effects: RawEffect[];
  affiliations: Affiliation[];
  background: CharacterBackground;
  equipment: CharacterEquipment;
  portrait: CharacterPortrait;
  // ── Server-derived (ADR-014) ────────────────────────────────────
  /** Active boolean flags written by the `flag` phase of recalc. */
  flags: string[];
  /** Trigger === "manual" actions. Derived; never accept from input. */
  specialAttacks: SpecialAttack[];
  /** Trigger !== "manual" actions. Derived; never accept from input. */
  reactions: Reaction[];
  deleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
}
