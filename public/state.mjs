import { validateDM, validateToken } from "./api.mjs";
import { changedPaths } from "./utils/diff.mjs";
import { judgeRevision } from "./utils/revision.mjs";

function getNestedValue(obj, path) {
  return path.split(".").reduce((o, k) => o?.[k], obj);
}

const state = {
  playerToken: null,
  player: null,
  characters: [],
  currentCharacter: null,
  schema: null,
  userRole: "public",
};

const subscribers = new Map();

function getState() {
  return { ...state };
}

function setState(updatedState) {
  return { ...state, ...updatedState };
}

export function getPlayerToken() {
  return state.playerToken || localStorage.getItem("x-player-id");
}

async function setPlayerToken(token) {
  if (!token && isDM()) {
    localStorage.removeItem("x-player-id");
  }

  try {
    const ok = await validateToken(token);

    if (ok) {
      localStorage.setItem("x-player-id", token);
      state.playerToken = token;
    } else localStorage.removeItem("x-player-id");
  } catch (error) {
    console.error(`Couldn't validate player token:`, error);
  }

  notify("playerToken", token);
}

function setPlayerRole(role) {
  state.userRole = role;
}

/**
 * Make `character` the current character, or clear it with `null`. A
 * revision of the held character replaces it only when its `lastModified`
 * is newer (ADR-017 §revision-order). An equal stamp may still supply
 * GET permissions without notifying. A character without an id or a valid
 * stamp is refused with an error. Adopted revisions notify by structural diff
 * (ADR-017 §structural-diff).
 * @param {object | null} character
 * @returns {boolean} Whether the character was adopted (or cleared)
 */
function setCurrentCharacter(character) {
  const oldCharacter = state.currentCharacter;

  if (character !== null) {
    const verdict = judgeRevision(oldCharacter, character);
    if (verdict === "invalid") {
      console.error(
        "[state] Refusing a character without an id or a valid lastModified:",
        character?.id,
        character?.lastModified,
      );
      return false;
    }
    // The first GET after creation can have the POST's very same stamp.
    // Permissions are request metadata, not a revision or a render trigger.
    if (verdict === "duplicate" && character._permissions) {
      state.currentCharacter = {
        ...oldCharacter,
        _permissions: character._permissions,
      };
    }
    if (verdict !== "adopt") return false;
  }

  // `_permissions` rides only on GET responses (ADR-017 §structural-diff);
  // PATCH / SSE payloads omit it, so keep the last one for the same character.
  if (
    character &&
    !character._permissions &&
    oldCharacter?._permissions &&
    oldCharacter.id === character.id
  ) {
    character = { ...character, _permissions: oldCharacter._permissions };
  }

  state.currentCharacter = character;

  notifyChangedPaths(oldCharacter, character);
  return true;
}

function setCharacters(characters) {
  state.characters = characters;
  notify("characters", characters);
}

function subscribe(key, callback) {
  if (!subscribers.has(key)) subscribers.set(key, new Set());

  subscribers.get(key).add(callback);

  return () => subscribers.get(key).delete(callback);
}

export function subscribeField(path, callback) {
  if (!subscribers.has(path)) subscribers.set(path, new Set());

  subscribers.get(path).add(callback);

  return () => subscribers.get(path).delete(callback);
}

/**
 * Subscribe to any change of the current character (the root path `""`).
 * The callback receives `(character, "", character)`.
 * @param {(character: object, path: string, character: object) => void} callback
 * @returns {() => void} Unsubscribe
 */
export function subscribeCharacter(callback) {
  return subscribeField("", callback);
}

export function getDMToken() {
  return localStorage.getItem("x-dm-id");
}

export function isDM() {
  return !!getDMToken();
}

export async function setDMToken(token) {
  if (await validateDM(token)) state.userRole = "dm";
}

function notify(path, character) {
  if (subscribers.has(path)) {
    const newValue = path === "" ? character : getNestedValue(character, path);
    subscribers.get(path).forEach((cb) => cb(newValue, path, character));
  }
}

// Structural diff with ancestor bubbling (ADR-017 §structural-diff): identical
// payloads notify nobody, subtree subscribers hear about deep changes.
function notifyChangedPaths(oldChar, newChar) {
  for (const path of changedPaths(oldChar, newChar)) {
    notify(path, newChar);
  }
}

function setSchema(schema) {
  state.schema = schema;
}

function getSchema() {
  return state.schema;
}

export {
  subscribe,
  setCharacters,
  setPlayerToken,
  getState,
  setCurrentCharacter,
  setState,
  setPlayerRole,
  setSchema,
  getSchema,
};
