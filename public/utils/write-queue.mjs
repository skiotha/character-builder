/**
 * Per-character write queue (NB-65).
 *
 * Sheet writers PATCH independently today, each building its updates from
 * the copy it last rendered: two quick edits build from the same pre-image
 * and the later one undoes the earlier. This queue serializes the writes
 * for one character and builds each one from the newest revision it knows
 * when the write is sent, not when the user acted.
 *
 * - **A write is a function.** `build(character)` runs synchronously at
 *   send time on a copy of the newest revision. It returns
 *   `{ type: "send", updates }` to PATCH, or any other `{ type }` (nothing
 *   to do, stale, …) to resolve without a request; the caller reads its own
 *   verdict back from the outcome. Builders name their targets by id,
 *   never by array index: an earlier write may have shifted the array.
 * - **One revision rule.** Every snapshot (a GET, a PATCH response, an SSE
 *   event) enters through `offer()` or the queue's own requests and is
 *   adopted only when newer (ADR-017 §revision-order), so a late, older
 *   response never becomes the base of the next write. `onRevision` hears
 *   each adopted revision; the app decides whether it is on screen.
 * - **The queue holds its own snapshot,** because leaving the sheet clears
 *   the view state: a write whose host is gone is still sent. `retain(id)`
 *   keeps the snapshot of the open sheet or an outstanding direct PATCH;
 *   each holder calls `release(id)` when done.
 * - **A write in flight is never aborted.** A newer write with the same
 *   `key` replaces one that is still waiting.
 * - **A failed write never stalls the queue.** A 4xx means the server
 *   refused it and nothing changed. No answer (a network error, a timeout,
 *   an unreadable or 5xx response) means the outcome is unknown: the queue
 *   refetches the character before the next write builds, and if that
 *   refetch fails, the writes still waiting fail instead of building from
 *   a stale copy.
 *
 * DOM-free with the transport injected; covered by
 * `test/client-write-queue.test.mts`.
 */

import { judgeRevision, requireRevision } from "./revision.mjs";

const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * @typedef {{ field: string, value: * }} Update
 * @typedef {{ type: string, updates?: Update[] }} WritePlan
 *   `type: "send"` with a non-empty `updates` PATCHes; anything else
 *   resolves `skipped` without a request
 * @typedef {object} WriteOutcome
 * @property {"saved" | "rejected" | "unknown" | "skipped" | "replaced" | "failed"} status
 * @property {WritePlan} [plan] - What `build` returned, when it ran
 * @property {object | null} [character] - Newest held revision once the
 *   write settled (`saved`; `unknown`, where `null` means the refetch failed)
 * @property {number} [httpStatus] - Response status (`rejected`, a 5xx `unknown`)
 * @property {object} [body] - Parsed response body (`saved`, `rejected`)
 * @property {*} [error] - Why (`unknown`, `failed`)
 * @property {*} [refetchError] - Why the refetch after an `unknown` failed
 * @typedef {object} WriteQueues
 * @property {(character: object) => boolean} offer
 * @property {(id: string) => object | null} snapshot
 * @property {(id: string, build: (character: object) => WritePlan, options?: { key?: string }) => Promise<WriteOutcome>} enqueue
 * @property {(id: string) => void} retain
 * @property {(id: string) => void} release
 */

/**
 * Create the write queues, one per character id on demand.
 * @param {object} transport
 * @param {(id: string, updates: Update[], options: { signal: AbortSignal }) => Promise<{ status: number, body: object }>} transport.send
 *   PATCH the character; resolves with the HTTP status and parsed body on
 *   any status, rejects when no readable answer arrived
 * @param {(id: string, options: { signal: AbortSignal }) => Promise<object>} transport.load - GET the
 *   character; rejects on failure
 * @param {(character: object) => void} [transport.onRevision] - Called
 *   with every newer revision the queue adopts, for any id
 * @param {number} [transport.timeoutMs] - Deadline for each PATCH or GET
 * @returns {WriteQueues}
 */
export function createWriteQueues({
  send,
  load,
  onRevision = () => {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  // `needsLoad`: an unknown outcome left the held copy possibly behind.
  /** @type {Map<string, { id: string, character: object | null, waiting: object[], busy: boolean, needsLoad: boolean, holders: number }>} */
  const entries = new Map();

  function entryFor(id) {
    let entry = entries.get(id);
    if (!entry) {
      entry = {
        id,
        character: null,
        waiting: [],
        busy: false,
        needsLoad: false,
        holders: 0,
      };
      entries.set(id, entry);
    }
    return entry;
  }

  function releaseIfIdle(entry) {
    if (entry.holders || entry.busy || entry.waiting.length > 0) {
      return;
    }
    entries.delete(entry.id);
  }

  function adopt(entry, character) {
    const verdict = judgeRevision(entry.character, character);
    if (verdict === "invalid") {
      console.error(
        "[write-queue] Refusing a revision without a valid lastModified:",
        entry.id,
      );
      return false;
    }
    if (verdict !== "adopt") return false;

    entry.character = character;
    try {
      onRevision(character);
    } catch (error) {
      console.error("[write-queue] onRevision failed:", error);
    }
    return true;
  }

  async function refresh(entry) {
    const character = await withTimeout((signal) => load(entry.id, { signal }));
    // A valid duplicate (or a GET overtaken by SSE) is fine. A bad GET
    // cannot vouch for the pre-write copy left behind after a lost answer.
    adopt(entry, requireRevision(entry.id, character));
    entry.needsLoad = false;
  }

  async function withTimeout(request) {
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error(`No answer within ${timeoutMs} ms`);
        error.name = "TimeoutError";
        controller.abort(error);
        reject(error);
      }, timeoutMs);
    });
    try {
      return await Promise.race([request(controller.signal), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function settleUnknown(entry, plan, detail) {
    entry.needsLoad = true;
    try {
      await refresh(entry);
      return { status: "unknown", plan, ...detail, character: entry.character };
    } catch (refetchError) {
      return { status: "unknown", plan, ...detail, character: null, refetchError };
    }
  }

  async function run(entry, job) {
    let plan;
    try {
      plan = job.build(structuredClone(entry.character));
    } catch (error) {
      return { status: "failed", error };
    }

    const updates = plan?.type === "send" ? plan.updates : null;
    if (!Array.isArray(updates) || updates.length === 0) {
      return { status: "skipped", plan };
    }

    try {
      const { status, body } = await withTimeout((signal) =>
        send(entry.id, updates, { signal }),
      );
      if (status >= 200 && status < 300 && body?.success === true) {
        adopt(entry, requireRevision(entry.id, body.character));
        return { status: "saved", plan, body, character: entry.character };
      }
      if (status >= 400 && status < 500) {
        return { status: "rejected", plan, httpStatus: status, body };
      }
      return settleUnknown(entry, plan, { httpStatus: status, body });
    } catch (error) {
      return settleUnknown(entry, plan, { error });
    }
  }

  function failWaiting(entry, error) {
    for (const job of entry.waiting.splice(0)) {
      job.resolve({ status: "failed", error });
    }
  }

  async function drain(entry) {
    entry.busy = true;
    try {
      while (entry.waiting.length > 0) {
        if (entry.needsLoad || !entry.character) {
          try {
            await refresh(entry);
          } catch (error) {
            failWaiting(entry, error);
            break;
          }
        }

        const job = entry.waiting.shift();
        const outcome = await run(entry, job);
        job.resolve(outcome);

        // An unknown outcome whose refetch failed: nothing fresh to build on.
        if (entry.needsLoad) {
          failWaiting(entry, outcome.refetchError);
          break;
        }
      }
    } finally {
      entry.busy = false;
      releaseIfIdle(entry);
    }
  }

  return {
    /**
     * Offer a snapshot from outside the queue (a GET or an SSE event). It
     * is kept only for a retained or busy id, and only when newer.
     * @param {object} character
     * @returns {boolean} Whether it became the held revision
     */
    offer(character) {
      const entry = entries.get(character?.id);
      return entry ? adopt(entry, character) : false;
    },

    /**
     * The newest revision held for `id`.
     * @param {string} id
     * @returns {object | null}
     */
    snapshot(id) {
      return entries.get(id)?.character ?? null;
    },

    /**
     * Queue a write. A waiting write with the same `key` is replaced and
     * resolves `replaced`; a write in flight is never touched.
     * @param {string} id - Character id
     * @param {(character: object) => WritePlan} build - Runs at send time
     * @param {{ key?: string }} [options]
     * @returns {Promise<WriteOutcome>}
     */
    enqueue(id, build, { key } = {}) {
      if (!id) throw new TypeError("enqueue needs a character id");
      const entry = entryFor(id);
      return new Promise((resolve) => {
        const job = { build, key, resolve };
        const index =
          key === undefined
            ? -1
            : entry.waiting.findIndex((waiting) => waiting.key === key);
        if (index >= 0) {
          entry.waiting[index].resolve({ status: "replaced" });
          entry.waiting[index] = job;
        } else {
          entry.waiting.push(job);
        }
        if (!entry.busy) void drain(entry);
      });
    },

    /**
     * Keep the snapshot of `id` until the matching release, even when idle.
     * @param {string} id
     * @returns {void}
     */
    retain(id) {
      entryFor(id).holders++;
    },

    /**
     * Drop one hold; the last holder releases the snapshot once idle.
     * @param {string} id
     * @returns {void}
     */
    release(id) {
      const entry = entries.get(id);
      if (!entry?.holders) throw new Error(`No hold to release for ${id}`);
      entry.holders--;
      releaseIfIdle(entry);
    },
  };
}
