/**
 * Inline editing for native sheet fields (`data-behavior="edit-enabled"`).
 *
 * A real click puts the field in edit mode (`data-editing`, which the
 * view's leaf binding skips, ADR-017 §leaf-binding); blur saves a changed
 * value. The save shows the value at once and queues it on
 * `api.writeQueues` under the field's key (NB-65): a newer edit of the same
 * field replaces a save that is still waiting, and one in flight is never
 * aborted, so an edit followed at once by leaving the sheet still lands.
 * A save that does not land puts back what the character holds and shows
 * the sheet's notice.
 */

import * as api from "api";
import * as nagara from "state";
import { updateFieldValue } from "../utils/dom.mjs";
import {
  getPathValue,
  planFieldSet,
  reportWriteOutcome,
} from "../utils/sheet-writes.mjs";

/** The newest queued save per field; an older one settling leaves it busy. */
const latestSave = new WeakMap();

/**
 * Make a field editable on click for the roles in `data-role-allowed`.
 * @param {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} element
 * @returns {(() => void) | undefined} Cleanup, or nothing for other roles
 */
export function initEditable(element) {
  const allowedRoles = element.dataset.roleAllowed?.split(" ") || [];
  const currentRole = nagara.getState().userRole;

  if (!allowedRoles.includes(currentRole) && !allowedRoles.includes("*")) {
    return;
  }

  const clickHandler = (e) => {
    if (e.target.tagName === "BUTTON" || e.target.closest("BUTTON")) return;

    if (!element.hasAttribute("data-editing")) {
      startEditing(element);
    }
  };

  element.addEventListener("click", clickHandler);

  return () => {
    element.removeEventListener("click", clickHandler);
  };
}

function getFieldValue(field) {
  const tagName = field.tagName.toLowerCase();
  const type = field.type;

  if (tagName === "input") {
    if (type === "number") {
      return parseInt(field.value) || 0;
    }
    return field.value;
  }

  if (tagName === "output") {
    return parseFloat(field.value);
  }

  if (tagName === "select") {
    return field.multiple
      ? Array.from(field.selectedOptions).map((opt) => opt.value)
      : field.value;
  }

  if (tagName === "textarea") return field.value;

  return field.value || field.textContent;
}

function startEditing(element) {
  element.setAttribute("data-editing", "true");
  element.removeAttribute("readonly");

  const originalValue = getFieldValue(element);

  const saveHandler = () => {
    const currentValue = getFieldValue(element);

    element.setAttribute("readonly", "");
    element.removeAttribute("data-editing");

    if (currentValue !== originalValue) void saveField(element, currentValue);
  };

  element.addEventListener("blur", saveHandler, { once: true });
}

/**
 * Show `newValue` and queue it for the field's path. The builder runs on the
 * newest revision when the write is sent; a newer edit of this field
 * replaces it while it waits.
 * @param {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} field
 * @param {*} newValue
 * @returns {Promise<void>}
 */
async function saveField(field, newValue) {
  const path = field.dataset.path;
  const characterId = nagara.getState().currentCharacter?.id;
  if (!characterId) return;

  updateFieldValue(field, newValue);
  field.setAttribute("aria-busy", "true");

  const save = api.writeQueues.enqueue(
    characterId,
    (character) => planFieldSet(character, path, newValue),
    { key: `field:${path}` },
  );
  latestSave.set(field, save);
  const outcome = await save;

  const newest = latestSave.get(field) === save;
  if (newest) {
    latestSave.delete(field);
    field.removeAttribute("aria-busy");
  }
  if (outcome.status === "replaced") return;

  reportWriteOutcome(field, outcome, fieldLabel(field));
  // Put back what the character holds, unless a newer edit owns the field.
  if (newest && outcome.status !== "saved" && field.isConnected) {
    updateFieldValue(
      field,
      getPathValue(nagara.getState().currentCharacter, path),
    );
  }
}

function fieldLabel(field) {
  return (
    field.labels?.[0]?.textContent?.trim() || field.name || field.dataset.path
  );
}
