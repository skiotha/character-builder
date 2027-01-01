/**
 * Shared pieces of the sheet writers (NB-65).
 *
 * Every sheet writer (`behaviors/editable.mjs`, and the equipment-list,
 * weapon-slots, armor-slot and portrait hosts) queues a send-time builder
 * on `api.writeQueues` (ADR-017 §patch-helper) and passes the outcome to
 * `reportWriteOutcome`. A write that does not land reverts its own control
 * (the writer's job, since only it knows the control) and shows one line in
 * the sheet's notice; the sheet's next saved write clears it.
 *
 * TODO(player-announcements): the notice is an interim surface; the
 * announcements component replaces it (docs/roadmap.md, Phase 8
 * "Player announcements component").
 *
 * `getPathValue`, `planFieldSet` and `describeWriteOutcome` are DOM-free,
 * covered by `test/client-sheet-writes.test.mts`.
 */

/**
 * Read a dotted path such as `experience.unspent`.
 * @param {object | null | undefined} character
 * @param {string} path
 * @returns {*} `undefined` when any segment is missing
 */
export function getPathValue(character, path) {
  return String(path)
    .split(".")
    .reduce((node, key) => (node == null ? undefined : node[key]), character);
}

/**
 * Build the write that sets one field. A field that already holds the value
 * when the write is sent is nothing to do.
 * @param {object} character - Newest revision when the write is sent
 * @param {string} path - Dotted field path
 * @param {*} value
 * @returns {{ type: "send", updates: { field: string, value: * }[] } | { type: "nothing" }}
 */
export function planFieldSet(character, path, value) {
  return Object.is(getPathValue(character, path), value)
    ? { type: "nothing" }
    : { type: "send", updates: [{ field: path, value }] };
}

/**
 * The line to show for a queued write's outcome.
 * @param {{ status: string, plan?: { type: string, reason?: string }, body?: object, httpStatus?: number, character?: object | null, error?: * }} outcome
 *   From `api.writeQueues.enqueue`
 * @param {string} subject - What the player changed, e.g. "Main-hand"
 * @returns {string | null} `null` when there is nothing to say: saved,
 *   replaced by a newer write, or nothing to do
 */
export function describeWriteOutcome(outcome, subject) {
  switch (outcome?.status) {
    case "skipped":
      return outcome.plan?.type === "stale"
        ? `${subject} not saved: ${sentence(outcome.plan.reason)}.`
        : null;
    case "rejected":
      return `${subject} not saved: ${sentence(rejectionReason(outcome))}.`;
    case "unknown":
      // Only queued PATCHes have a recovery GET. An upload may have
      // reached the server even if its response never arrived.
      if (outcome.character === undefined) {
        return `${subject}: the server did not confirm the change.`;
      }
      return outcome.character
        ? `${subject}: the server did not confirm the change. The sheet shows the saved state.`
        : `${subject}: the server did not confirm the change, and the character could not be reloaded.`;
    case "failed":
      return `${subject} not saved: ${sentence(outcome.error?.message ?? "the character could not be reloaded")}.`;
    default:
      return null;
  }
}

/**
 * The sheet's notice: one `role="alert"` line, present (empty) from the
 * start so that a later message is announced as a change.
 * @returns {HTMLParagraphElement}
 */
export function createWriteNotice() {
  const notice = document.createElement("p");
  notice.classList.add("write-notice");
  notice.setAttribute("role", "alert");
  return notice;
}

/**
 * Log a write that did not land and show it in the notice of the sheet
 * holding `anchor`; a saved write clears the notice. A disconnected anchor
 * (the sheet was left) skips the UI, and a replaced write says nothing: a
 * newer write owns the control.
 * @param {Element} anchor - The writer's host or control
 * @param {{ status: string }} outcome - From `api.writeQueues.enqueue`
 * @param {string} subject - What the player changed
 * @returns {void}
 */
export function reportWriteOutcome(anchor, outcome, subject) {
  const message = describeWriteOutcome(outcome, subject);
  if (message) console.warn(`[sheet-writes] ${message}`, outcome);

  if (!anchor?.isConnected) return;
  const notice = anchor
    .closest("#character-view")
    ?.querySelector(":scope > p.write-notice");
  if (!notice) return;

  if (outcome.status === "saved") {
    notice.textContent = "";
  } else if (message) {
    notice.textContent = message;
  }
}

function rejectionReason({ body, httpStatus }) {
  // A 422's top-level `error` only says "Some updates failed".
  const reasons = Array.isArray(body?.errors)
    ? body.errors
        .map((entry) => entry?.error)
        .filter((text) => typeof text === "string" && text !== "")
    : [];
  if (reasons.length > 0) return reasons.map(sentence).join("; ");
  if (typeof body?.error === "string" && body.error !== "") return body.error;
  return `the server refused it (HTTP ${httpStatus})`;
}

/** Trim trailing full stops so the caller's own punctuation ends the line. */
function sentence(text) {
  return String(text).replace(/[.\s]+$/, "");
}
