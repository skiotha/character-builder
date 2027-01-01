import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { planPortraitCrop } from "../public/utils/portrait.mjs";
import {
  describeWriteOutcome,
  planFieldSet,
} from "../public/utils/sheet-writes.mjs";

describe("planFieldSet", () => {
  const character = { experience: { total: 50, unspent: 20 } };

  it("sets the field when the value sent differs from the newest revision", () => {
    assert.deepEqual(planFieldSet(character, "experience.unspent", 30), {
      type: "send",
      updates: [{ field: "experience.unspent", value: 30 }],
    });
  });

  it("has nothing to do when the field already holds the value", () => {
    assert.deepEqual(planFieldSet(character, "experience.unspent", 20), { type: "nothing" });
  });
});

describe("planPortraitCrop", () => {
  const crop = { x: -20, y: 0, scale: 1.5, rotation: 0 };
  const originalSize = { width: 640, height: 480 };
  const character = { portrait: { crop, dimensions: originalSize } };

  it("sends all six leaves together even when only the source dimensions changed", () => {
    const plan = planPortraitCrop(character, { crop, originalSize: { width: 800, height: 480 } });
    assert.deepEqual(plan, {
      type: "send",
      updates: [
        { field: "portrait.crop.x", value: -20 },
        { field: "portrait.crop.y", value: 0 },
        { field: "portrait.crop.scale", value: 1.5 },
        { field: "portrait.crop.rotation", value: 0 },
        { field: "portrait.dimensions.width", value: 800 },
        { field: "portrait.dimensions.height", value: 480 },
      ],
    });
  });

  it("skips a crop already present on the newest revision, but sends a new gesture", () => {
    assert.deepEqual(planPortraitCrop(character, { crop, originalSize }), { type: "nothing" });
    const next = { crop: { ...crop, x: -25 }, originalSize };
    assert.equal(planPortraitCrop(character, next).type, "send");
  });
});

describe("describeWriteOutcome", () => {
  it("says nothing for a saved, replaced or nothing-to-do write", () => {
    assert.equal(describeWriteOutcome({ status: "saved" }, "Body"), null);
    assert.equal(describeWriteOutcome({ status: "replaced" }, "Body"), null);
    assert.equal(
      describeWriteOutcome({ status: "skipped", plan: { type: "nothing" } }, "Body"),
      null,
    );
  });

  it("names the stale reason", () => {
    const outcome = {
      status: "skipped",
      plan: { type: "stale", reason: "that weapon is no longer in the weapons list" },
    };
    assert.equal(
      describeWriteOutcome(outcome, "Main-hand"),
      "Main-hand not saved: that weapon is no longer in the weapons list.",
    );
  });

  it("shows a 422's per-field errors, not its generic top-level error", () => {
    const outcome = {
      status: "rejected",
      httpStatus: 422,
      body: {
        success: false,
        error: "Some updates failed",
        errors: [{ field: "experience.unspent", error: "Unspent XP (60) cannot exceed total XP (50)." }],
      },
    };
    assert.equal(
      describeWriteOutcome(outcome, "Unspent XP"),
      "Unspent XP not saved: Unspent XP (60) cannot exceed total XP (50).",
    );
  });

  it("falls back to the body's error, then the status, for other rejections", () => {
    assert.equal(
      describeWriteOutcome({ status: "rejected", httpStatus: 403, body: { error: "Forbidden" } }, "Body"),
      "Body not saved: Forbidden.",
    );
    assert.equal(
      describeWriteOutcome({ status: "rejected", httpStatus: 409, body: {} }, "Body"),
      "Body not saved: the server refused it (HTTP 409).",
    );
  });

  it("never claims an unconfirmed write failed", () => {
    const upload = describeWriteOutcome({ status: "unknown" }, "Portrait upload");
    const reloaded = describeWriteOutcome({ status: "unknown", character: { id: "c1" } }, "Weapons");
    const notReloaded = describeWriteOutcome({ status: "unknown", character: null }, "Weapons");
    assert.equal(upload, "Portrait upload: the server did not confirm the change.");
    assert.match(reloaded!, /did not confirm/);
    assert.doesNotMatch(reloaded!, /not saved/);
    assert.match(notReloaded!, /could not be reloaded/);
  });
});
