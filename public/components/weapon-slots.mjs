/**
 * Weapon-slots component override (ADR-014, ADR-017).
 *
 * `<nagara-weapon-slots>` renders the 3-element `combat.carried` tuple as
 * three labeled slots:
 *   - Main-hand (carried weapon, optional)
 *   - Off-hand  (carried weapon, optional)
 *   - Own       (innate weapon, required, must have `own` quality)
 *
 * Each slot has a <select> populated from `equipment.weapons[]`, one
 * option per weapon id. The main-hand and off-hand dropdowns include an
 * "— empty —" option; the own slot is filtered to weapons that carry the
 * `own` quality (the server seeds `natural_weapon` on creation so this list
 * is never empty).
 *
 * A change queues "this slot holds this weapon id" (or nothing) on
 * `api.writeQueues`. The builder resolves the id to its index in the newest
 * revision when the write is sent, so a removal queued just before cannot
 * shift the pick onto another weapon (NB-65). The other two slots are
 * written back as that revision holds them, stripped to `{ weaponIndex }`.
 * The element re-renders from the response via its deps (ADR-017 §deps).
 * Per-slot derived fields (`attackAttribute`, `baseDamage`, `bonusDamage`,
 * `qualities`) are pure recalc output — shown read-only below the dropdown
 * but never written.
 */

import * as api from "api";
import { NagaraElement, componentFactory, isWritable } from "./base.mjs";
import { reportWriteOutcome } from "../utils/sheet-writes.mjs";
import { planCarrySlot } from "../utils/weapons.mjs";

const SLOT_LABELS = ["Main-hand", "Off-hand", "Own"];
const EMPTY_OPTION = "— empty —";

class WeaponSlotsElement extends NagaraElement {
  static deps = ["combat.carried", "equipment.weapons"];

  render(character) {
    const carried = Array.isArray(character?.combat?.carried)
      ? character.combat.carried
      : [null, null, null];
    const weapons = Array.isArray(character?.equipment?.weapons)
      ? character.equipment.weapons
      : [];
    const writable = isWritable(this.fieldSchema, this.role, this.mode);

    const list = document.createElement("ol");
    list.classList.add("weapon-slots");

    for (let i = 0; i < 3; i++) {
      list.appendChild(this.#renderSlot(i, carried[i], weapons, writable));
    }

    this.rebuild(list);
  }

  #renderSlot(index, slot, weapons, writable) {
    const li = document.createElement("li");
    li.classList.add("weapon-slot");
    li.dataset.slot = String(index);

    const heading = document.createElement("h4");
    heading.textContent = SLOT_LABELS[index];
    li.appendChild(heading);

    const select = document.createElement("select");
    select.dataset.slot = String(index);
    if (!writable) select.disabled = true;

    const isOwnSlot = index === 2;

    if (!isOwnSlot) {
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = EMPTY_OPTION;
      if (slot === null || slot === undefined) empty.selected = true;
      select.appendChild(empty);
    }

    for (let w = 0; w < weapons.length; w++) {
      const weapon = weapons[w] || {};
      const qualities = Array.isArray(weapon.qualities) ? weapon.qualities : [];
      if (isOwnSlot && !qualities.includes("own")) continue;

      const option = document.createElement("option");
      option.value = weapon.id;
      option.textContent = weapon.name || `(weapon ${w})`;
      if (slot && slot.weaponIndex === w) option.selected = true;
      select.appendChild(option);
    }

    if (writable) {
      select.addEventListener("change", () =>
        this.#onSlotChange(index, select.value === "" ? null : select.value),
      );
    }
    li.appendChild(select);

    li.appendChild(renderDerivedDisplay(slot));
    return li;
  }

  /**
   * Queue the slot's new weapon; a newer pick for the same slot replaces a
   * waiting one. Anything but a save reverts the selects and shows the notice.
   * @param {number} slot
   * @param {string | null} weaponId
   */
  async #onSlotChange(slot, weaponId) {
    const outcome = await api.writeQueues.enqueue(
      this.character.id,
      (character) => planCarrySlot(character, slot, weaponId),
      { key: `combat.carried.${slot}` },
    );
    if (outcome.status === "replaced") return;
    reportWriteOutcome(this, outcome, SLOT_LABELS[slot]);
    // The sheet may have been torn down (and its state cleared) meanwhile.
    if (this.isConnected && outcome.status !== "saved") this.update();
  }
}

customElements.define("nagara-weapon-slots", WeaponSlotsElement);

/**
 * Registry factory for the `weapon-slots` override.
 * @type {(path: string, fieldSchema: object, value: *, role: string, mode: string, data: object) => WeaponSlotsElement}
 */
export const renderWeaponSlots = componentFactory(WeaponSlotsElement);

function renderDerivedDisplay(slot) {
  const dl = document.createElement("dl");
  dl.classList.add("weapon-slot-derived");

  const fields = [
    ["Attack", slot?.attackAttribute ?? "—"],
    ["Base damage", slot?.baseDamage ?? "—"],
    ["Bonus damage", slot?.bonusDamage ?? 0],
    [
      "Qualities",
      Array.isArray(slot?.qualities) && slot.qualities.length > 0
        ? slot.qualities.join(", ")
        : "—",
    ],
  ];

  for (const [label, value] of fields) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = String(value);
    dl.appendChild(dt);
    dl.appendChild(dd);
  }

  return dl;
}
