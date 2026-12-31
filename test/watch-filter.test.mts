import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createChangeFilter } from "../scripts/watch-filter.mts";
import { createTempDir } from "./helpers/temp-dir.mts";

import type { TempDir } from "./helpers/temp-dir.mts";

describe("createChangeFilter (NB-94)", () => {
  let temp: TempDir;
  let root: string;
  let file: string;

  before(async () => {
    temp = await createTempDir();
    root = path.join(temp.dir, "src");
    fs.mkdirSync(path.join(root, "sse"), { recursive: true });
    file = path.join(root, "sse", "broadcast.mts");
    fs.writeFileSync(file, "export {};\n");
  });

  after(async () => {
    await temp.cleanup();
  });

  it("ignores a directory's own event and a file touched without a change", () => {
    // Whole milliseconds, so restoring the mtime through a Date is exact.
    const mtime = new Date("2026-01-01T00:00:00.000Z");
    fs.utimesSync(file, mtime, mtime);
    const changes = createChangeFilter([root]);
    assert.equal(changes.isRealChange(path.join(root, "sse"), "change"), false);

    fs.utimesSync(file, new Date(), mtime);
    assert.equal(changes.isRealChange(file, "change"), false);
  });

  it("counts a content change once", () => {
    const changes = createChangeFilter([root]);
    fs.writeFileSync(file, "export const x = 1;\n");
    fs.utimesSync(file, new Date(), new Date(Date.now() + 1_000));
    assert.equal(changes.isRealChange(file, "change"), true);
    assert.equal(changes.isRealChange(file, "change"), false);
  });

  it("counts a new file and a removed recorded one, not a vanished unknown path", () => {
    const changes = createChangeFilter([root]);
    const added = path.join(root, "added.mts");
    fs.writeFileSync(added, "export {};\n");
    assert.equal(changes.isRealChange(added, "rename"), true);

    fs.rmSync(added);
    assert.equal(changes.isRealChange(added, "rename"), true);
    assert.equal(changes.isRealChange(path.join(root, "ghost.tmp"), "rename"), false);
  });

  it("counts a directory that brings or takes files, not an empty one", () => {
    const changes = createChangeFilter([root]);
    const empty = path.join(root, "empty");
    fs.mkdirSync(empty);
    assert.equal(changes.isRealChange(empty, "rename"), false);

    const outside = path.join(temp.dir, "staged");
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, "module.mts"), "export {};\n");
    const moved = path.join(root, "moved");
    fs.renameSync(outside, moved);
    assert.equal(changes.isRealChange(moved, "rename"), true);

    fs.rmSync(moved, { recursive: true });
    assert.equal(changes.isRealChange(moved, "rename"), true);
  });
});
