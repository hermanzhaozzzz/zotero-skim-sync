import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { decide } from "../src/decision.ts";

type Snapshot = Parameters<typeof decide>[0];
type Decision = ReturnType<typeof decide>;
type Fingerprint = string | null;

// All 15 possible equality and absence patterns of three fingerprints, each
// with and without a registered attachment. Different letters mean different bytes.
const matrix: [Fingerprint, Fingerprint, Fingerprint, Decision, Decision][] = [
  // local, stored, base, unregistered, registered
  [null, null, null, "idle", "pending"],
  ["A", null, null, "create", "pending"],
  [null, "A", null, "conflict", "restore"],
  [null, null, "A", "conflict", "pending"],
  ["A", "A", null, "conflict", "adopt"],
  ["A", "B", null, "conflict", "conflict"],
  ["A", null, "A", "conflict", "pending"],
  ["A", null, "B", "conflict", "pending"],
  [null, "A", "A", "conflict", "conflict"],
  [null, "A", "B", "conflict", "conflict"],
  ["A", "A", "A", "conflict", "idle"],
  ["A", "A", "B", "conflict", "adopt"],
  ["A", "B", "A", "conflict", "restore"],
  ["A", "B", "B", "conflict", "publish"],
  ["A", "B", "C", "conflict", "conflict"],
];

for (const [local, stored, base, untracked, tracked] of matrix) {
  for (const registered of [false, true]) {
    const snapshot = Object.freeze({ local, stored, base, registered });
    const expected = registered ? tracked : untracked;
    test(`${JSON.stringify(snapshot)} → ${expected} on repeated checks`, () => {
      strictEqual(decide(snapshot), expected);
      strictEqual(decide(snapshot), expected);
    });
  }
}

test("first save creates once, waits for bytes, then adopts matching copies", () => {
  const first: Snapshot = {
    local: "v1",
    stored: null,
    base: null,
    registered: false,
  };
  strictEqual(decide(first), "create");
  const registered = { ...first, registered: true };
  strictEqual(decide(registered), "pending");
  const imported = { ...registered, stored: "v1" };
  strictEqual(decide(imported), "adopt");
  strictEqual(decide({ ...imported, base: "v1" }), "idle");
});

test("two devices have independent baselines during a round trip", () => {
  const a = { local: "v1", stored: "v1", base: "v1", registered: true };
  const b = { local: null, stored: "v1", base: null, registered: true };
  strictEqual(decide(b), "restore");
  const bReady = { ...b, local: "v1", base: "v1" };
  strictEqual(decide(bReady), "idle");

  const aEdited = { ...a, local: "v2" };
  strictEqual(decide(aEdited), "publish");
  const aReady = { ...aEdited, stored: "v2", base: "v2" };
  strictEqual(decide(aReady), "idle");
  strictEqual(decide({ ...bReady, stored: "v2" }), "restore");

  const bEdited = { ...bReady, local: "v3", stored: "v2", base: "v2" };
  strictEqual(decide(bEdited), "publish");
  strictEqual(decide({ ...aReady, stored: "v3" }), "restore");
  strictEqual(
    decide({ ...aReady, local: "v3", stored: "v3", base: "v3" }),
    "idle",
  );
});

test("rechecking before a write catches a competing edit from either side", () => {
  const initial = { local: "v1", stored: "v1", base: "v1", registered: true };
  const publishing = { ...initial, local: "v2" };
  const restoring = { ...initial, stored: "v3" };
  strictEqual(decide(publishing), "publish");
  strictEqual(decide(restoring), "restore");
  strictEqual(decide({ ...publishing, stored: "v3" }), "conflict");
  strictEqual(decide({ ...restoring, local: "v2" }), "conflict");
  strictEqual(decide({ ...publishing, stored: "v2" }), "adopt");
});

test("a delayed first download must preserve a local edit made while waiting", () => {
  const waiting = { local: null, stored: null, base: null, registered: true };
  strictEqual(decide(waiting), "pending");
  const edited = { ...waiting, local: "mine" };
  strictEqual(decide(edited), "pending");
  strictEqual(decide({ ...edited, stored: "theirs" }), "conflict");
});

test("losing either copy after alignment never triggers automatic recreation", () => {
  const aligned = { local: "v1", stored: "v1", base: "v1", registered: true };
  strictEqual(decide({ ...aligned, local: null }), "conflict");
  const missing = { ...aligned, stored: null };
  strictEqual(decide(missing), "pending");
  const removed = { ...missing, registered: false };
  strictEqual(decide(removed), "conflict");
  strictEqual(decide({ ...removed, local: "v2" }), "conflict");
});
