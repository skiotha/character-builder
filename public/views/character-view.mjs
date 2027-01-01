import * as api from "api";
import * as sse from "../sse/characterStream.mjs";
import { enhanceElement, cleanupBehaviors } from "../behaviors/index.mjs";
import { renderCharacterForm } from "../renderers/form-renderer.mjs";
import {
  getState,
  subscribeField,
  setPlayerRole,
  setCurrentCharacter,
} from "../state.mjs";
import { updateFieldValue, createViewNav } from "../utils/dom.mjs";
import { createWriteNotice } from "../utils/sheet-writes.mjs";

// Only native controls are bound to the leaf update path (ADR-017 §leaf-binding);
// component hosts manage their own updates.
const LEAF_CONTROL_SELECTOR =
  "input[data-path], select[data-path], textarea[data-path], output[data-path]";

/**
 * @param {HTMLElement} container
 * @param {{ id: string }} params
 * @returns {Promise<() => void>} Sheet teardown
 */
export async function renderCharacter(container, params) {
  const characterId = params.id;
  let unsubscribes = [];

  // Disconnect hosts before clearing state so they never render null.
  function cleanup() {
    for (const unsubscribe of unsubscribes) unsubscribe();
    cleanupBehaviors(container);
    container.replaceChildren();
    container.removeAttribute("id");
    sse.disconnectCharacterStream();
    api.writeQueues.release(characterId);
    setCurrentCharacter(null);
    setPlayerRole("public");
  }

  // A pending write may settle while this returning sheet's GET is in flight.
  api.writeQueues.retain(characterId);
  try {
    container.innerHTML = "<div>Loading character screen</div>";

    const [schema, fetched] = await Promise.all([
      api.getSchema(),
      api.getCharacter(characterId),
    ]);

    // Creation and deep links can preload state. Pick the newest data, but
    // use this GET's permissions even if its stamp lost (ADR-017 §revision-order).
    const held = getState().currentCharacter;
    if (held?.id === characterId) api.writeQueues.offer(held);
    api.writeQueues.offer(fetched);
    const characterData = {
      ...api.writeQueues.snapshot(characterId),
      _permissions: fetched._permissions,
    };
    setCurrentCharacter(characterData);

    const role = characterData._permissions?.role || "public";
    setPlayerRole(role);

    const form = renderCharacterForm(schema, characterData, role, "view");

    container.setAttribute("id", "character-view");
    container.innerHTML = "";

    // Nav for anchor positioning (character-name uses --main)
    container.appendChild(createViewNav());

    container.appendChild(form);
    container.appendChild(createWriteNotice());

    unsubscribes = bindFieldsToState(container);
    enhanceElement(container);
    sse.connectCharacterStream(characterId);
    return cleanup;
  } catch (error) {
    cleanup();
    console.error("Failed to render character view:", error);
    container.innerHTML = `
      <div class="error">
        <h2>Failed to load</h2>
        <p>${error.message}</p>
      </div>
    `;
    return () => container.replaceChildren();
  }
}

/**
 * Subscribe every native leaf control to its `data-path`.
 * @param {HTMLElement} container
 * @returns {Array<() => void>} Unsubscribe functions, released by the view's cleanup
 */
function bindFieldsToState(container) {
  const fields = container.querySelectorAll(LEAF_CONTROL_SELECTOR);

  return Array.from(fields, (field) =>
    subscribeField(field.dataset.path, (newValue) =>
      updateFieldValue(field, newValue),
    ),
  );
}
