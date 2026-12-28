// Character storage — one JSON file per character under
// `data/characters/` plus an in-memory index mirrored to
// `data/index.json` (ADR-002). Internal to the domain layer: outside
// `src/models/`, only the ADR-013 carve-outs (`src/lib/backup.mts`,
// `scripts/hard-delete.mts`) import it. Backup restore still writes live
// files directly, bypassing the invariants below (NB-87).
//
// Invariants:
//   - Every file written here is published whole: staged as a unique
//     sibling temporary file, then renamed over the destination, so a
//     reader sees the old or the new content, never a partial file
//     (NB-85). A failed publication removes its temporary file and leaves
//     the old file in place. Each file is published on its own; nothing
//     makes a character file and the index change together.
//   - `getCharacter` returns `null` only when no file exists; any other
//     read or parse failure throws `StorageError`.
//   - Writers to one character are serialized from the fresh read through
//     validation, publication and index maintenance; readers take no lock.

import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { deletePortrait } from "../lib/uploads.mts";
import { deepMerge } from "./traversal.mts";

import { ENCODING, DATA_DIR } from "#config";

import type { CharacterIndex, CharacterIndexEntry } from "#types";

const LIVE_DATA_DIR = path.join(DATA_DIR, "characters");
const INDEX_FILE = path.join(DATA_DIR, "index.json");
const BACKUP_ROOT_DIR = path.join(DATA_DIR, "backups");
const BACKUP_CHAR_DIR = path.join(BACKUP_ROOT_DIR, "characters");
const BACKUP_INDEX = path.join(BACKUP_ROOT_DIR, "index.json");

/**
 * A stored file could not be read, parsed or published. Callers report it
 * as a server failure — never as a missing character or a bad request.
 * The underlying error is kept as `cause`.
 */
class StorageError extends Error {
  constructor(message: string, options: { cause: unknown }) {
    super(message, options);
    this.name = "StorageError";
  }
}

// Windows refuses to replace a file while another handle — a concurrent
// reader — has it open (EPERM, EACCES or EBUSY). Readers let go within
// milliseconds, so retry briefly there. Linux replaces open files
// atomically, so a failure there is final.
const RENAME_ATTEMPTS = process.platform === "win32" ? 10 : 1;
const RENAME_RETRY_CODES = new Set(["EPERM", "EACCES", "EBUSY"]);

async function renameOver(staged: string, destination: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await fs.rename(staged, destination);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (attempt >= RENAME_ATTEMPTS || !RENAME_RETRY_CODES.has(code)) {
        throw error;
      }
      await delay(Math.min(10 * attempt, 50));
    }
  }
}

/**
 * Replace `destination` with `value` serialized as JSON, all at once.
 * On failure the staged file is removed, the destination is untouched and
 * a `StorageError` is thrown.
 */
async function publishJsonFile(
  destination: string,
  value: unknown,
): Promise<void> {
  const staged = `${destination}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(staged, JSON.stringify(value, null, 2), { flag: "wx" });
    await renameOver(staged, destination);
  } catch (error) {
    // The publication failure is the error worth reporting; a failed
    // cleanup must not replace it.
    await fs.rm(staged, { force: true }).catch(() => undefined);
    throw new StorageError(`Could not write ${path.basename(destination)}`, {
      cause: error,
    });
  }
}

function characterFile(id: string): string {
  return path.join(LIVE_DATA_DIR, `${id}.json`);
}

async function ensureBackupDirs(): Promise<void> {
  const fs = await import("fs/promises");
  await fs.mkdir(BACKUP_CHAR_DIR, { recursive: true });
}

await fs.mkdir(LIVE_DATA_DIR, { recursive: true });

let characterIndex: CharacterIndex = {} as CharacterIndex;

try {
  const indexData = await fs.readFile(INDEX_FILE, ENCODING);
  characterIndex = JSON.parse(indexData) as CharacterIndex;
} catch {
  characterIndex = {
    byId: {},
    byBackupCode: {},
    byPlayer: {},
    all: [],
  };

  await saveIndex();
}

async function writeCharacterFile(
  character: Record<string, unknown>,
): Promise<void> {
  await publishJsonFile(characterFile(character.id as string), character);
}

async function updateIndexMetadata(
  character: Record<string, unknown>,
): Promise<void> {
  characterIndex.byId[character.id as string] = buildIndexEntry(character);

  await saveIndex();
}

function buildIndexEntry(
  character: Record<string, unknown>,
): CharacterIndexEntry {
  return {
    name: character.characterName as string,
    playerId: character.playerId as string,
    backupCode: character.backupCode as string,
    created: character.created as string,
    deleted: (character.deleted as boolean) || false,
    deletedAt: character.deletedAt as string | undefined,
  };
}

async function saveIndex(): Promise<void> {
  await publishJsonFile(INDEX_FILE, characterIndex);
}

// ── Per-character write serialization ───────────────────────────
//
// Defense-in-depth against concurrent writes to the same character file.
// Lives in storage so the lock is acquired regardless of caller (the
// no-storage-imports convention from ADR-013 is enforced by review, not
// by the runtime — this lock keeps us correct even if someone slips).
//
// Each entry chains a new write onto the previous promise. Map entries are
// removed when their chain settles, but only if the slot still points at
// the same promise (a fresher enqueue wins the slot).

const writeLocks = new Map<string, Promise<unknown>>();

async function withWriteLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const previous = writeLocks.get(id) ?? Promise.resolve();
  const next = previous.then(fn, fn);
  writeLocks.set(id, next);

  // Schedule cleanup without holding onto the rejection — the caller's
  // `await next` is the only place the error should surface.
  next.then(
    () => {
      if (writeLocks.get(id) === next) writeLocks.delete(id);
    },
    () => {
      if (writeLocks.get(id) === next) writeLocks.delete(id);
    },
  );

  return next;
}

async function saveCharacter(
  character: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return withWriteLock(character.id as string, () =>
    _saveCharacterUnlocked(character),
  );
}

async function _saveCharacterUnlocked(
  character: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  // Publish first: a failed write must not leave the id in the index.
  await writeCharacterFile(character);

  characterIndex.byId[character.id as string] = buildIndexEntry(character);

  characterIndex.byBackupCode[character.backupCode as string] =
    character.id as string;

  if (!characterIndex.byPlayer[character.playerId as string]) {
    characterIndex.byPlayer[character.playerId as string] = [];
  }
  if (
    !characterIndex.byPlayer[character.playerId as string]!.includes(
      character.id as string,
    )
  ) {
    characterIndex.byPlayer[character.playerId as string]!.push(
      character.id as string,
    );
  }

  if (!characterIndex.all.includes(character.id as string)) {
    characterIndex.all.push(character.id as string);
  }

  await saveIndex();

  return character;
}

/**
 * The stamp for a new revision: now, or 1 ms past the stored stamp when
 * the clock reads earlier. `lastModified` therefore strictly increases
 * per character even if the server clock steps back; clients order
 * revisions by it.
 */
function nextLastModified(stored: unknown): string {
  const now = Date.now();
  const previous = typeof stored === "string" ? Date.parse(stored) : NaN;
  const stamp = Number.isNaN(previous) ? now : Math.max(now, previous + 1);
  return new Date(stamp).toISOString();
}

interface MutationDecision {
  character: Record<string, unknown> | null;
}

type PrepareMutation<T extends MutationDecision> = (
  current: Readonly<Record<string, unknown>>,
) => T | Promise<T>;

type Transform = (character: Record<string, unknown>) => Record<string, unknown>;

/** Trusted partial writes use the same locked path as validated edits. */
async function updateCharacter(
  id: string,
  updates: Record<string, unknown>,
  transform?: Transform,
): Promise<Record<string, unknown>> {
  const result = await mutateCharacter(
    id,
    (current) => ({
      character: deepMerge(current, updates, { skipUndefined: true }),
    }),
    transform,
  );
  if (!result) throw new Error("Character not found");
  return result.character;
}

/**
 * `null` means missing. A decision with `character: null` rejects the
 * mutation and returns its diagnostics untouched. Otherwise stamp and
 * transform that exact candidate, never merge it again (NB-61, NB-84).
 * `prepare` must leave the original intact for the metadata comparison
 * and must not enqueue another write to the same id.
 */
async function mutateCharacter<T extends MutationDecision>(
  id: string,
  prepare: PrepareMutation<T>,
  transform?: Transform,
): Promise<T | null> {
  return withWriteLock(id, async () => {
    const existing = await getCharacter(id);
    if (!existing) return null;

    const decision = await prepare(existing);
    if (!decision.character) return decision;

    let updated = decision.character;
    updated.lastModified = nextLastModified(existing.lastModified);

    if (transform) {
      updated = transform(updated);
    }

    await writeCharacterFile(updated);

    const metadataFields = [
      "characterName",
      "playerId",
      "backupCode",
      "deleted",
      "deletedAt",
    ];
    const metadataChanged = metadataFields.some(
      (field) => existing[field] !== updated[field],
    );

    if (metadataChanged) {
      await updateIndexMetadata(updated);
    }

    return { ...decision, character: updated };
  });
}

/**
 * Read one stored character. `null` means no file exists for `id`; any
 * other read or parse failure throws `StorageError` (NB-85), so a damaged
 * file is never mistaken for a deleted character.
 */
async function getCharacter(
  id: string,
): Promise<Record<string, unknown> | null> {
  let data: string;
  try {
    data = await fs.readFile(characterFile(id), ENCODING);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new StorageError(`Could not read character ${id}`, { cause: error });
  }

  try {
    return JSON.parse(data) as Record<string, unknown>;
  } catch (error) {
    throw new StorageError(`Could not parse character ${id}`, {
      cause: error,
    });
  }
}

async function getCharactersByPlayer(
  playerId: string,
): Promise<Record<string, unknown>[]> {
  const charIds = characterIndex.byPlayer[playerId] || [];
  const characters: Record<string, unknown>[] = [];

  for (const id of charIds) {
    const char = await getCharacter(id);
    if (char && !(char as Record<string, unknown>).deleted)
      characters.push(char);
  }

  return characters;
}

async function findCharacterByNameAndCode(
  name: string,
  backupCode: string,
): Promise<Record<string, unknown> | null> {
  const charId = characterIndex.byBackupCode[backupCode];
  if (!charId) return null;

  const char = await getCharacter(charId);
  if (
    char &&
    (char.characterName as string).toLowerCase() === name.toLowerCase()
  ) {
    return char;
  }
  return null;
}

async function getAllCharacters(): Promise<Record<string, unknown>[]> {
  const characters: Record<string, unknown>[] = [];
  for (const id of characterIndex.all) {
    const char = await getCharacter(id);
    if (char) characters.push(char);
  }
  return characters;
}

async function hardDeleteCharacter(characterId: string): Promise<boolean> {
  return withWriteLock(characterId, () =>
    _hardDeleteCharacterUnlocked(characterId),
  );
}

async function _hardDeleteCharacterUnlocked(
  characterId: string,
): Promise<boolean> {
  try {
    const charInfo = characterIndex.byId[characterId];

    try {
      await deletePortrait(characterId);
    } catch (portraitError) {
      console.warn(
        `Portrait deletion failed for ${characterId}:`,
        (portraitError as Error).message,
      );
    }

    const filename = characterFile(characterId);
    await fs.unlink(filename);

    if (charInfo) {
      delete characterIndex.byId[characterId];

      delete characterIndex.byBackupCode[charInfo.backupCode];

      if (characterIndex.byPlayer[charInfo.playerId]) {
        characterIndex.byPlayer[charInfo.playerId] = characterIndex.byPlayer[
          charInfo.playerId
        ]!.filter((id: string) => id !== characterId);

        if (characterIndex.byPlayer[charInfo.playerId]!.length === 0) {
          delete characterIndex.byPlayer[charInfo.playerId];
        }
      }

      characterIndex.all = characterIndex.all.filter(
        (id) => id !== characterId,
      );

      await saveIndex();
    }

    return true;
  } catch (error) {
    console.log("Hard delete failed:", error);
    throw new Error("Failed to delete character");
  }
}

export type { MutationDecision, PrepareMutation };
export {
  StorageError,
  saveCharacter,
  getCharacter,
  updateCharacter,
  mutateCharacter,
  getCharactersByPlayer,
  findCharacterByNameAndCode,
  getAllCharacters,
  ensureBackupDirs,
  LIVE_DATA_DIR,
  BACKUP_CHAR_DIR,
  BACKUP_INDEX,
  hardDeleteCharacter,
};
