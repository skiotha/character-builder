// ── Dev watcher: real-change filter ──────────────────────────────
//
// `scripts/watcher.mts` restarts the dev server on file-system events
// under its watched roots. On Windows, Node's recursive `fs.watch` also
// reports attribute, security and last-access changes, including a bare
// event for a directory whose own metadata changed, so the server used to
// restart with no file changed, dropping every open SSE stream (NB-94).
//
// This filter decides whether an event changed anything the server
// serves or runs. It records each file's mtime and size at startup and
// keeps the record current:
//   - a file counts when its signature differs from the recorded one;
//   - a directory's own `change` event never counts; a directory that
//     appears (`rename`) counts when it brings files;
//   - a path that disappeared counts when it held recorded files.
// Kept apart from the watcher, which starts the server on import, so
// `test/watch-filter.test.mts` can cover it.

import { readdirSync, statSync } from "node:fs";
import { join, sep } from "node:path";

import type { Stats } from "node:fs";

export interface ChangeFilter {
  /** Whether the event at `absPath` changed a file; records the new state. */
  isRealChange(absPath: string, eventType: string): boolean;
}

function signatureOf(stats: Stats): string {
  return `${stats.mtimeMs}:${stats.size}`;
}

/** Record every file under `dir`; returns how many were new or changed. */
function recordTree(dir: string, signatures: Map<string, string>): number {
  let changed = 0;
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const stats = statSync(path, { throwIfNoEntry: false });
    if (!stats) continue;
    const signature = signatureOf(stats);
    if (signatures.get(path) !== signature) {
      signatures.set(path, signature);
      changed += 1;
    }
  }
  return changed;
}

/**
 * Snapshot the files under `roots` (absolute paths) and return a filter
 * for later watch events against them.
 */
export function createChangeFilter(roots: readonly string[]): ChangeFilter {
  const signatures = new Map<string, string>();
  for (const root of roots) {
    if (statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
      recordTree(root, signatures);
    }
  }

  return {
    isRealChange(absPath: string, eventType: string): boolean {
      const stats = statSync(absPath, { throwIfNoEntry: false });

      if (!stats) {
        let removed = false;
        for (const path of signatures.keys()) {
          if (path === absPath || path.startsWith(absPath + sep)) {
            signatures.delete(path);
            removed = true;
          }
        }
        return removed;
      }

      if (stats.isDirectory()) {
        return eventType === "rename" && recordTree(absPath, signatures) > 0;
      }

      const signature = signatureOf(stats);
      if (signatures.get(absPath) === signature) return false;
      signatures.set(absPath, signature);
      return true;
    },
  };
}
