import * as nagara from "./state.mjs";
import { requireRevision } from "./utils/revision.mjs";
import { createWriteQueues } from "./utils/write-queue.mjs";

const { protocol, hostname, port } = window.location;
const base = `${protocol}//${hostname}${port ? ":" + port : ""}`;
const API_BASE = `${base}/api/v1`;

// NOTE: the server resolves `Accept-Language` before its default locale, so
// pickers that clone catalog entries into the character must pin the locale
// or a RU browser would persist RU display strings. EN is the project default.
export const CATALOG_LOCALE = "en";

// One queue per character for the life of this tab. A late response may
// advance its own queue, never select a different sheet (ADR-017 §revision-order).
export const writeQueues = createWriteQueues({
  send: sendPatch,
  load: getCharacter,
  onRevision(character) {
    if (nagara.getState().currentCharacter?.id === character.id) {
      nagara.setCurrentCharacter(character);
    }
  },
});

// const API_BASE = "http://127.0.0.1:3000/api/v1";
// const API_BASE = "https://nagara.team/api/v1";

export async function getCharacters() {
  const headers = {};

  const playerToken = nagara.getPlayerToken();
  if (playerToken) {
    headers["x-player-id"] = playerToken;
  }

  const dmToken = nagara.getDMToken();
  if (dmToken) {
    headers["x-dm-id"] = dmToken;
  }

  try {
    const response = await fetch(
      `${API_BASE}/characters?playerId=${encodeURIComponent(playerToken)}`,
      {
        headers,
      },
    );

    if (!response.ok) {
      throw new Error(`Failed to fetch characters: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error("Error fetching characters: ", error);
    throw error;
  }
}

/**
 * Fetch a stamped snapshot of the requested character, including permissions.
 * @param {string} characterId
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<object>}
 */
export async function getCharacter(characterId, { signal } = {}) {
  try {
    const headers = {};

    const playerToken = nagara.getPlayerToken();
    if (playerToken) {
      headers["x-player-id"] = playerToken;
    }

    const dmToken = nagara.getDMToken();
    if (dmToken) {
      headers["x-dm-id"] = dmToken;
    }

    const response = await fetch(`${API_BASE}/characters/${characterId}`, {
      headers,
      signal,
    });

    if (!response.ok) {
      const error = new Error(`Failed to fetch character: ${response.status}`);
      error.status = response.status;
      throw error;
    }

    return requireRevision(characterId, await response.json());
  } catch (error) {
    console.error("Error fetching character: ", error);
    throw error;
  }
}

export async function createCharacter(characterData) {
  const headers = { "Content-Type": "application/json" };

  const playerToken = nagara.getPlayerToken();
  if (playerToken) {
    headers["x-player-id"] = playerToken;
  }

  const dmToken = nagara.getDMToken();
  if (dmToken) {
    headers["x-dm-id"] = dmToken;
  }

  try {
    const response = await fetch(`${API_BASE}/characters`, {
      method: "POST",
      headers,
      body: JSON.stringify(characterData),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const message =
        body?.error || `Failed to create character: ${response.status}`;
      const err = new Error(message);
      err.details = body?.details;
      err.warnings = body?.warnings;
      throw err;
    }

    return await response.json();
  } catch (error) {
    console.error("Error creating character: ", error);
    if (error.details) console.error("Validation details:", error.details);
    throw error;
  }
}

/**
 * PATCH a character (ADR-017 §patch-helper). Resolves with the parsed body on
 * any HTTP status — callers branch on `body.success`; network and abort errors
 * propagate untouched so callers can tell them apart.
 *
 * @param {string} characterId
 * @param {{ field: string, value: * }[]} updates
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<object>} Parsed response body
 */
export async function patchCharacter(characterId, updates, options) {
  // Direct writers still send immediately. Hold the id across navigation
  // and offer the response even if the original host has disconnected.
  writeQueues.retain(characterId);
  try {
    const { body } = await sendPatch(characterId, updates, options);
    if (body?.success) {
      writeQueues.offer(requireRevision(characterId, body.character));
    }
    return body;
  } finally {
    writeQueues.release(characterId);
  }
}

/** Shared transport: the queue needs the HTTP status as well as the body. */
async function sendPatch(characterId, updates, { signal } = {}) {
  const headers = { "Content-Type": "application/json" };

  const playerToken = nagara.getPlayerToken();
  if (playerToken) {
    headers["x-player-id"] = playerToken;
  }

  const dmToken = nagara.getDMToken();
  if (dmToken) {
    headers["x-dm-id"] = dmToken;
  }

  const response = await fetch(`${API_BASE}/characters/${characterId}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ updates }),
    signal,
  });

  return { status: response.status, body: await response.json() };
}

/**
 * Upload a portrait image for a character. Resolves with
 * the parsed body on any HTTP status — callers branch on `body.success`;
 * network errors propagate. The server stores the file and PATCHes
 * `portrait.path` / `portrait.status` itself; the crop is a separate PATCH.
 *
 * @param {string} characterId
 * @param {File} file - Image file from an `<input type="file">` or drop
 * @returns {Promise<{ success?: boolean, portraitPath?: string, error?: string }>}
 */
export async function uploadPortrait(characterId, file) {
  const headers = {};

  const playerToken = nagara.getPlayerToken();
  if (playerToken) {
    headers["x-player-id"] = playerToken;
  }

  const dmToken = nagara.getDMToken();
  if (dmToken) {
    headers["x-dm-id"] = dmToken;
  }

  const body = new FormData();
  body.append("portrait", file);

  const response = await fetch(
    `${API_BASE}/characters/${characterId}/portrait`,
    { method: "POST", headers, body },
  );

  return await response.json();
}

export async function recoverCharacter(characterName, backupCode) {
  try {
    const response = await fetch(`${API_BASE}/recover`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ characterName, backupCode }),
    });

    if (!response.ok) {
      throw new Error(`Failed to recover character: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error("Error recovering characters: ", error);
    throw error;
  }
}

export async function validateToken(playerId) {
  try {
    const response = await fetch(
      `${API_BASE}/characters?playerId=${encodeURIComponent(playerId)}`,
      {
        headers: {
          "x-player-id": playerId,
        },
      },
    );
    return response.ok;
  } catch (error) {
    console.log("Error validating token:", error);
    return false;
  }
}

/**
 * Fetch the traits catalog at `CATALOG_LOCALE`.
 * Throws on a non-2xx response so pickers can render an
 * "unavailable" state.
 * @returns {Promise<object[]>} Raw catalog entries
 */
export async function getTraits() {
  const response = await fetch(`${API_BASE}/traits?locale=${CATALOG_LOCALE}`);
  if (!response.ok) {
    throw new Error(`Traits catalog fetch failed: ${response.status}`);
  }
  return await response.json();
}

/**
 * Fetch the talents catalog at `CATALOG_LOCALE`.
 * Throws on a non-2xx response.
 * @returns {Promise<object[]>} Raw catalog entries
 */
export async function getTalents() {
  const response = await fetch(`${API_BASE}/talents?locale=${CATALOG_LOCALE}`);
  if (!response.ok) {
    throw new Error(`Talents catalog fetch failed: ${response.status}`);
  }
  return await response.json();
}

/**
 * Fetch the weapons catalog at `CATALOG_LOCALE`. Throws on a non-2xx
 * response so pickers can render an "unavailable" state.
 * @returns {Promise<object[]>} Raw catalog entries
 */
export async function getWeapons() {
  const response = await fetch(`${API_BASE}/weapons?locale=${CATALOG_LOCALE}`);
  if (!response.ok) {
    throw new Error(`Weapons catalog fetch failed: ${response.status}`);
  }
  return await response.json();
}

/**
 * Fetch the armor catalog at `CATALOG_LOCALE`.
 * Throws on a non-2xx response.
 * @returns {Promise<object[]>} Raw catalog entries
 */
export async function getArmor() {
  const response = await fetch(`${API_BASE}/armor?locale=${CATALOG_LOCALE}`);
  if (!response.ok) {
    throw new Error(`Armor catalog fetch failed: ${response.status}`);
  }
  return await response.json();
}

/**
 * Fetch the quality registry at `CATALOG_LOCALE` (weapon and armor
 * qualities share one namespace, ADR-016). Throws on a non-2xx response.
 * @returns {Promise<object[]>} Raw registry entries
 */
export async function getQualities() {
  const response = await fetch(`${API_BASE}/qualities?locale=${CATALOG_LOCALE}`);
  if (!response.ok) {
    throw new Error(`Qualities catalog fetch failed: ${response.status}`);
  }
  return await response.json();
}

/**
 * Fetch card vocabulary at `CATALOG_LOCALE`. Throws on a non-2xx response.
 * @returns {Promise<{id: string, kind: string, name: string, abbr?: string}[]>}
 */
export async function getVocabulary() {
  const response = await fetch(`${API_BASE}/vocabulary?locale=${CATALOG_LOCALE}`);
  if (!response.ok) {
    throw new Error(`Vocabulary catalog fetch failed: ${response.status}`);
  }
  return await response.json();
}

let cachedSchemaETag = null;
let cachedSchema = null;

export async function getSchema() {
  const headers = {};
  if (cachedSchemaETag) {
    headers["If-None-Match"] = cachedSchemaETag;
  }

  const response = await fetch(`${API_BASE}/schema`, { headers });

  if (response.status === 304 && cachedSchema) {
    return cachedSchema;
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch schema: ${response.status}`);
  }

  cachedSchema = await response.json();
  cachedSchemaETag = response.headers.get("ETag");
  return cachedSchema;
}

export async function validateDM(dmToken) {
  try {
    const response = await fetch(`${API_BASE}/dm/validate`, {
      headers: { "x-dm-id": dmToken },
    });
    return response.ok;
  } catch {
    return false;
  }
}
