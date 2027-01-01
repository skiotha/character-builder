import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { judgeRevision, revisionOf } from "../public/utils/revision.mjs";
import { createWriteQueues } from "../public/utils/write-queue.mjs";

interface Revision {
  id: string;
  lastModified: string;
  weapons: string[];
}

interface Answer {
  status: number;
  body: Record<string, unknown>;
}

const T0 = Date.parse("2026-12-31T10:00:00.000Z");

function revision(ms: number, weapons: string[], id = "c1"): Revision {
  return { id, lastModified: new Date(T0 + ms).toISOString(), weapons };
}

/** Every PATCH and GET waits until the test answers it. */
function fakeTransport(timeoutMs?: number) {
  const sends: {
    updates: { field: string; value: unknown }[];
    signal: AbortSignal;
    answer: PromiseWithResolvers<Answer>;
  }[] = [];
  const loads: PromiseWithResolvers<object>[] = [];
  const revisions: string[] = [];

  const queues = createWriteQueues({
    send: (_id, updates, { signal }) => {
      const answer = Promise.withResolvers<Answer>();
      sends.push({ updates, signal, answer });
      return answer.promise;
    },
    load: () => {
      const answer = Promise.withResolvers<object>();
      loads.push(answer);
      return answer.promise;
    },
    onRevision: (character: object) => {
      revisions.push((character as Revision).lastModified);
    },
    timeoutMs,
  });

  return { queues, sends, loads, revisions };
}

/** Let pending promise chains settle. */
const tick = () => new Promise((resolve) => setImmediate(resolve));

/** Remove a weapon by id, never by index, from the revision at send time. */
function removeWeapon(weaponId: string) {
  return (character: object) => {
    const { weapons } = character as Revision;
    return weapons.includes(weaponId)
      ? {
          type: "send",
          updates: [{ field: "weapons", value: weapons.filter((w) => w !== weaponId) }],
        }
      : { type: "nothing" };
  };
}

function setValue(value: unknown) {
  return () => ({ type: "send", updates: [{ field: "x", value }] });
}

function saved(ms: number, weapons: string[]): Answer {
  return { status: 200, body: { success: true, character: revision(ms, weapons) } };
}

function sentValue(send: { updates: { value: unknown }[] } | undefined) {
  return send!.updates[0]!.value;
}

// ── Revision order ────────────────────────────────────────────────

describe("revisionOf / judgeRevision", () => {
  it("orders revisions of one character by lastModified", () => {
    assert.equal(judgeRevision(revision(0, []), revision(1, [])), "adopt");
    assert.equal(judgeRevision(revision(1, []), revision(1, ["x"])), "duplicate");
    assert.equal(judgeRevision(revision(1, []), revision(0, [])), "older");
  });

  it("adopts a stamped revision when nothing or another character is held", () => {
    assert.equal(judgeRevision(null, revision(0, [])), "adopt");
    assert.equal(judgeRevision(revision(5, [], "c2"), revision(0, [])), "adopt");
  });

  it("refuses a revision without an id or a valid stamp", () => {
    const held = revision(0, []);
    for (const bad of [
      { id: "c1" },
      { id: "c1", lastModified: "not a date" },
      { id: "c1", lastModified: "0" },
      { id: "c1", lastModified: "2026-02-30T12:00:00.000Z" },
      { id: "c1", lastModified: T0 + 1 },
      { lastModified: revision(1, []).lastModified },
    ]) {
      assert.equal(judgeRevision(held, bad), "invalid");
      assert.equal(judgeRevision(null, bad), "invalid");
    }
    assert.equal(revisionOf({ id: "c1", lastModified: "not a date" }), null);
    assert.equal(revisionOf(revision(1, [])), T0 + 1);
  });

  it("lets a stamped revision replace a held copy without a valid stamp", () => {
    assert.equal(judgeRevision({ id: "c1" }, revision(0, [])), "adopt");
  });
});

// ── Write queue ───────────────────────────────────────────────────

describe("createWriteQueues", () => {
  it("builds each write from the newest revision when it is sent, not when it was queued (NB-65)", async () => {
    const { queues, sends } = fakeTransport();
    queues.retain("c1");
    queues.offer(revision(0, ["nat", "sword", "staff", "stiletto"]));

    const first = queues.enqueue("c1", removeWeapon("sword"));
    const second = queues.enqueue("c1", removeWeapon("staff"));
    await tick();
    assert.equal(sends.length, 1, "the second write waits for the first");
    assert.deepEqual(sentValue(sends[0]), ["nat", "staff", "stiletto"]);

    sends[0]!.answer.resolve(saved(1, ["nat", "staff", "stiletto"]));
    await tick();
    assert.deepEqual(sentValue(sends[1]), ["nat", "stiletto"]);

    sends[1]!.answer.resolve(saved(2, ["nat", "stiletto"]));
    assert.equal((await first).status, "saved");
    const outcome = await second;
    assert.equal(outcome.status, "saved");
    assert.deepEqual((outcome.character as Revision).weapons, ["nat", "stiletto"]);
  });

  it("keeps a newer SSE revision over an older PATCH response and builds the next write on it", async () => {
    const { queues, sends, revisions } = fakeTransport();
    queues.retain("c1");
    queues.offer(revision(0, ["a", "b", "c"]));

    const first = queues.enqueue("c1", removeWeapon("b"));
    const second = queues.enqueue("c1", removeWeapon("c"));
    await tick();
    // The server applied the first write, then another client added "x";
    // both SSE events arrive before the first response.
    assert.equal(queues.offer(revision(2, ["a", "c", "x"])), true);
    sends[0]!.answer.resolve(saved(1, ["a", "c"]));

    const outcome = await first;
    assert.equal(outcome.status, "saved");
    assert.equal((outcome.character as Revision).lastModified, revision(2, []).lastModified);
    await tick();
    assert.deepEqual(sentValue(sends[1]), ["a", "x"]);
    assert.deepEqual(revisions, [revision(0, []).lastModified, revision(2, []).lastModified]);

    sends[1]!.answer.resolve(saved(3, ["a", "x"]));
    assert.equal((await second).status, "saved");
  });

  it("never lets an older or equal offer replace the held revision", () => {
    const { queues, revisions } = fakeTransport();
    queues.retain("c1");
    assert.equal(queues.offer(revision(1, ["new"])), true);
    assert.equal(queues.offer(revision(0, ["old"])), false);
    assert.equal(queues.offer(revision(1, ["same stamp"])), false);
    assert.equal(queues.offer({ id: "c1", weapons: [] }), false);
    assert.deepEqual((queues.snapshot("c1") as Revision).weapons, ["new"]);
    assert.equal(revisions.length, 1);
  });

  it("replaces a waiting write with the same key but never the one in flight", async () => {
    const { queues, sends } = fakeTransport();
    queues.retain("c1");
    queues.offer(revision(0, []));

    const v1 = queues.enqueue("c1", setValue("v1"), { key: "crop" });
    const v2 = queues.enqueue("c1", setValue("v2"), { key: "crop" });
    const other = queues.enqueue("c1", setValue("other"));
    const v3 = queues.enqueue("c1", setValue("v3"), { key: "crop" });
    assert.equal((await v2).status, "replaced");

    sends[0]!.answer.resolve(saved(1, []));
    await tick();
    sends[1]!.answer.resolve(saved(2, []));
    await tick();
    sends[2]!.answer.resolve(saved(3, []));

    assert.deepEqual(
      [(await v1).status, (await v3).status, (await other).status],
      ["saved", "saved", "saved"],
    );
    assert.deepEqual(
      sends.map((send) => sentValue(send)),
      ["v1", "v3", "other"],
      "the replacement keeps the replaced write's place",
    );
  });

  it("isolates failures: a rejection, a throwing builder and a skipped plan do not stall the queue", async () => {
    const { queues, sends } = fakeTransport();
    queues.retain("c1");
    queues.offer(revision(0, ["a"]));

    const rejected = queues.enqueue("c1", setValue("bad"));
    const throwing = queues.enqueue("c1", () => {
      throw new Error("builder bug");
    });
    const stale = queues.enqueue("c1", () => ({ type: "stale", reason: "already learned" }));
    const empty = queues.enqueue("c1", () => ({ type: "send", updates: [] }));
    const nothing = queues.enqueue("c1", removeWeapon("missing"));
    const good = queues.enqueue("c1", setValue("good"));

    await tick();
    const body = { error: "Some updates failed", errors: [{ field: "x", error: "no" }] };
    sends[0]!.answer.resolve({ status: 422, body });
    const outcome = await rejected;
    assert.equal(outcome.status, "rejected");
    assert.equal(outcome.httpStatus, 422);
    assert.deepEqual(outcome.body, body);

    const failed = await throwing;
    assert.equal(failed.status, "failed");
    assert.equal((failed.error as Error).message, "builder bug");
    const skipped = await stale;
    assert.equal(skipped.status, "skipped");
    assert.equal(skipped.plan?.type, "stale");
    assert.equal((await empty).status, "skipped");
    assert.equal((await nothing).status, "skipped");

    await tick();
    assert.equal(sends.length, 2, "only the two real writes reach the server");
    sends[1]!.answer.resolve(saved(1, ["a"]));
    assert.equal((await good).status, "saved");
  });

  it("refetches after a lost answer before the next write builds", async () => {
    const { queues, sends, loads } = fakeTransport();
    queues.retain("c1");
    queues.offer(revision(0, ["a", "b", "c"]));

    const first = queues.enqueue("c1", removeWeapon("b"));
    const second = queues.enqueue("c1", removeWeapon("c"));
    await tick();
    sends[0]!.answer.reject(new TypeError("Failed to fetch"));
    await tick();
    assert.equal(loads.length, 1);
    assert.equal(sends.length, 1, "nothing builds before the refetch answers");

    // The server had applied the lost write.
    loads[0]!.resolve(revision(1, ["a", "c"]));
    const outcome = await first;
    assert.equal(outcome.status, "unknown");
    assert.equal((outcome.error as Error).name, "TypeError");
    assert.deepEqual((outcome.character as Revision).weapons, ["a", "c"]);

    await tick();
    assert.deepEqual(sentValue(sends[1]), ["a"]);
    sends[1]!.answer.resolve(saved(2, ["a"]));
    assert.equal((await second).status, "saved");
  });

  it("treats a 5xx answer and a timeout as unknown outcomes", async (t) => {
    const server = fakeTransport();
    server.queues.retain("c1");
    server.queues.offer(revision(0, []));
    const broken = server.queues.enqueue("c1", setValue("x"));
    await tick();
    server.sends[0]!.answer.resolve({ status: 500, body: { error: "Internal server error" } });
    await tick();
    server.loads[0]!.resolve(revision(1, []));
    const outcome = await broken;
    assert.equal(outcome.status, "unknown");
    assert.equal(outcome.httpStatus, 500);

    t.mock.timers.enable({ apis: ["setTimeout"] });
    const slow = fakeTransport(20);
    slow.queues.retain("c1");
    slow.queues.offer(revision(0, []));
    const silent = slow.queues.enqueue("c1", setValue("x"));
    t.mock.timers.tick(20);
    await tick();
    assert.equal(slow.sends[0]!.signal.aborted, true);
    slow.loads[0]!.resolve(revision(0, []));
    const timedOut = await silent;
    assert.equal(timedOut.status, "unknown");
    assert.equal((timedOut.error as Error).name, "TimeoutError");
  });

  it("never builds on a held copy after a malformed or wrong-character recovery GET", async () => {
    for (const bad of [
      { id: "c1" },
      { id: "c1", lastModified: "invalid" },
      revision(1, [], "c2"),
    ]) {
      const { queues, sends, loads } = fakeTransport();
      queues.retain("c1");
      queues.offer(revision(0, ["a", "b"]));
      const lost = queues.enqueue("c1", removeWeapon("a"));
      let built = false;
      const waiting = queues.enqueue("c1", () => {
        built = true;
        return { type: "nothing" };
      });
      sends[0]!.answer.reject(new TypeError("Lost response"));
      await tick();
      loads[0]!.resolve(bad);
      const outcome = await lost;
      assert.equal(outcome.status, "unknown");
      assert.equal(outcome.character, null);
      assert.ok(outcome.refetchError instanceof Error);
      assert.equal((await waiting).status, "failed");
      assert.equal(built, false);

      const later = queues.enqueue("c1", removeWeapon("b"));
      assert.equal(sends.length, 1);
      loads[1]!.resolve(revision(1, ["b"]));
      await tick();
      assert.deepEqual(sentValue(sends[1]), []);
      sends[1]!.answer.resolve(saved(2, []));
      assert.equal((await later).status, "saved");
    }
  });

  it("reconciles a malformed PATCH success with a GET overtaken by SSE", async () => {
    const { queues, sends, loads } = fakeTransport();
    queues.retain("c1");
    queues.offer(revision(0, ["a", "b"]));
    const first = queues.enqueue("c1", removeWeapon("a"));
    const second = queues.enqueue("c1", removeWeapon("b"));
    sends[0]!.answer.resolve({
      status: 200,
      body: { success: true, character: { id: "c1" } },
    });
    await tick();
    assert.equal(sends.length, 1);
    queues.offer(revision(2, ["b", "c"]));
    loads[0]!.resolve(revision(1, ["b"]));
    assert.equal((await first).status, "unknown");
    assert.deepEqual(sentValue(sends[1]), ["c"]);
    sends[1]!.answer.resolve(saved(3, ["c"]));
    assert.equal((await second).status, "saved");
  });

  it("fails the waiting writes when the refetch fails, and refetches again for the next write", async () => {
    const { queues, sends, loads } = fakeTransport();
    queues.retain("c1");
    queues.offer(revision(0, []));

    const lost = queues.enqueue("c1", setValue("lost"));
    const waitingA = queues.enqueue("c1", setValue("a"));
    const waitingB = queues.enqueue("c1", setValue("b"));
    await tick();
    sends[0]!.answer.reject(new TypeError("Failed to fetch"));
    await tick();
    loads[0]!.reject(new TypeError("Failed to fetch"));

    const outcome = await lost;
    assert.equal(outcome.status, "unknown");
    assert.equal(outcome.character, null);
    assert.ok(outcome.refetchError);
    assert.deepEqual([(await waitingA).status, (await waitingB).status], ["failed", "failed"]);
    assert.equal(sends.length, 1);

    const later = queues.enqueue("c1", setValue("later"));
    await tick();
    assert.equal(loads.length, 2, "the next write refetches first");
    assert.equal(sends.length, 1);
    loads[1]!.resolve(revision(1, []));
    await tick();
    sends[1]!.answer.resolve(saved(2, []));
    assert.equal((await later).status, "saved");
  });

  it("loads the character before the first write when it holds no revision", async () => {
    const { queues, sends, loads } = fakeTransport();
    const write = queues.enqueue("c1", removeWeapon("a"));
    await tick();
    assert.equal(loads.length, 1);
    assert.equal(sends.length, 0);
    loads[0]!.resolve(revision(0, ["a"]));
    await tick();
    assert.deepEqual(sentValue(sends[0]), []);
    sends[0]!.answer.resolve(saved(1, []));
    assert.equal((await write).status, "saved");
  });

  it("releases an idle queue unless its sheet retains it", async () => {
    const { queues, sends } = fakeTransport();
    assert.equal(queues.offer(revision(0, [])), false, "nobody holds c1");
    assert.equal(queues.snapshot("c1"), null);

    queues.retain("c1");
    queues.offer(revision(0, ["a"]));
    const write = queues.enqueue("c1", setValue("x"));
    await tick();
    queues.release("c1");
    assert.notEqual(queues.snapshot("c1"), null, "kept while a write is pending");
    assert.equal(queues.offer(revision(1, ["a"])), true, "a busy queue still takes revisions");

    sends[0]!.answer.resolve(saved(2, ["a"]));
    assert.equal((await write).status, "saved");
    await tick();
    assert.equal(queues.snapshot("c1"), null, "released once idle");

    queues.retain("c1");
    queues.offer(revision(3, ["a"]));
    queues.release("c1");
    assert.equal(queues.snapshot("c1"), null);
  });

  it("keeps an outstanding PATCH across teardown and a returning sheet's slower GET", async () => {
    const { queues, sends } = fakeTransport();
    queues.retain("c1"); // original sheet
    queues.offer(revision(0, ["a"]));
    const write = queues.enqueue("c1", setValue("x"));
    queues.release("c1");
    queues.retain("c2");
    queues.offer(revision(1, ["b"], "c2"));
    queues.offer(revision(2, ["a", "x"])); // SSE echo while viewing c2
    assert.deepEqual(queues.snapshot("c2"), revision(1, ["b"], "c2"));

    queues.release("c2");
    queues.retain("c1"); // returning sheet, GET still pending
    sends[0]!.answer.resolve(saved(2, ["a", "x"]));
    assert.equal((await write).status, "saved");
    assert.equal(queues.offer(revision(1, ["a"])), false);
    assert.deepEqual(queues.snapshot("c1"), revision(2, ["a", "x"]));
    queues.release("c1");
    assert.equal(queues.snapshot("c1"), null);
  });
});
