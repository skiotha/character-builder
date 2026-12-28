// Parse PATCH bodies before queueing. Authorization and validation depend
// on the locked character, never on an earlier request snapshot (NB-61).

import { StorageError, mutateCharacter } from "#models";
import { validateCharacterUpdate } from "#models/validation";
import { validateDmToken } from "#auth";
import { sanitizeCharacterForRole } from "#models/sanitization";
import { BodyTooLargeError, MAX_JSON_BODY, readBody } from "../lib/body.mts";

import type { ServerResponse } from "node:http";
import type { NagaraRequest } from "#types";

export async function handleUpdateCharacter(
  req: NagaraRequest,
  res: ServerResponse,
  characterId: string,
): Promise<boolean> {
  const playerId = req.headers["x-player-id"] as string | undefined;

  const dmId = req.headers["x-dm-id"];
  const isDM = validateDmToken(dmId);

  if (!playerId && !isDM) {
    res.writeHead(403);
    res.end(JSON.stringify({ error: "Player ID or DM token required" }));

    return true;
  }

  try {
    const body = await readBody(req, MAX_JSON_BODY);
    const { updates } = JSON.parse(body);

    if (!Array.isArray(updates) || updates.length === 0) {
      throw new Error("No updates provided");
    }

    const result = await mutateCharacter(characterId, async (character) => {
      if (!isDM && character.playerId !== playerId) {
        return { character: null, forbidden: true };
      }
      return validateCharacterUpdate(updates, character, isDM ? "dm" : "owner");
    });

    if (res.headersSent) {
      console.error("Headers already sent", {
        url: req.url,
        method: req.method,
      });
    } else if (!result) {
      res.writeHead(404);
      res.end(JSON.stringify({ error: "Character not found" }));
    } else if ("forbidden" in result) {
      res.writeHead(403);
      res.end(JSON.stringify({ error: "Not authorized" }));
    } else if (!result.character) {
      res.writeHead(422);
      res.end(
        JSON.stringify({
          error: "Some updates failed",
          validUpdates: result.validUpdates,
          errors: result.errors,
        }),
      );
    } else {
      const character = sanitizeCharacterForRole(
        result.character,
        isDM ? "dm" : "owner",
      );
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true, character }));
    }

    return true;
  } catch (error) {
    console.error("PATCH error:", error);
    if (!res.headersSent) {
      if (error instanceof BodyTooLargeError) {
        res.writeHead(413);
        res.end(JSON.stringify({ error: error.message }));
      } else if (error instanceof StorageError) {
        res.writeHead(500);
        res.end(JSON.stringify({ error: "Internal server error" }));
      } else {
        res.writeHead(400);
        res.end(JSON.stringify({ error: (error as Error).message }));
      }
    }
    return true;
  }
}
