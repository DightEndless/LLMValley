import assert from "node:assert/strict";
import { test } from "node:test";
import {
  RELATIONSHIP_LABELS,
  serializeRelationshipPresets,
  type RelationshipDraft,
} from "./relationship-setup.ts";

const draft = (overrides: Partial<RelationshipDraft> = {}): RelationshipDraft => ({
  enabled: true,
  withId: "resident-1",
  label: "friend",
  ...overrides,
});

function presets(rows: readonly RelationshipDraft[]) {
  const result = serializeRelationshipPresets(rows);
  if (!result.ok) assert.fail(result.message);
  return result.presets;
}

function invalid(row: RelationshipDraft, field: string): void {
  const result = serializeRelationshipPresets([row]);
  assert.equal(result.ok, false);
  if (result.ok) assert.fail("Expected validation failure");
  assert.equal(result.field, field);
  assert.equal(result.withId, row.withId);
  assert.ok(result.message.length > 0);
}

test("empty and disabled rows produce no presets, even with invalid dormant values", () => {
  assert.deepEqual(presets([]), []);
  assert.deepEqual(presets([
    draft({ enabled: false, withId: "", label: "custom", customLabel: " " }),
    draft({ enabled: false, label: "lover", allowRomance: false, impression: "长".repeat(501) }),
  ]), []);
});

test("each supported label serializes with romance disabled unless explicitly enabled", () => {
  assert.deepEqual(Object.keys(RELATIONSHIP_LABELS), [
    "stranger", "neighbor", "friend", "family", "business_partner", "rival", "lover", "custom",
  ]);
  for (const label of Object.keys(RELATIONSHIP_LABELS) as RelationshipDraft["label"][]) {
    if (label === "lover") continue;
    const custom = label === "custom" ? { customLabel: "旧识" } : {};
    assert.deepEqual(presets([draft({ label, ...custom })]), [
      { withId: "resident-1", label, allowRomance: false, ...custom },
    ]);
  }
});

test("lover requires explicit consent and revoking consent never rewrites the label", () => {
  const row = draft({ label: "lover" });
  invalid(row, "allowRomance");
  row.allowRomance = true;
  assert.deepEqual(presets([row]), [{ withId: "resident-1", label: "lover", allowRomance: true }]);
  row.allowRomance = false;
  invalid(row, "allowRomance");
  assert.equal(row.label, "lover");
  assert.deepEqual(presets([draft({ label: "friend", allowRomance: true })]), [
    { withId: "resident-1", label: "friend", allowRomance: true },
  ]);
});

test("custom labels are required, trimmed, and limited to 32 characters", () => {
  invalid(draft({ label: "custom" }), "customLabel");
  invalid(draft({ label: "custom", customLabel: " \n\t " }), "customLabel");
  invalid(draft({ label: "custom", customLabel: "字".repeat(33) }), "customLabel");
  const customLabel = "字".repeat(32);
  assert.equal(presets([draft({ label: "custom", customLabel: ` ${customLabel} ` })])[0]?.customLabel, customLabel);
  assert.equal(presets([draft({ customLabel: "字".repeat(33) })])[0]?.customLabel, undefined);
});

test("impressions and shared history accept their exact limits but reject overflow", () => {
  const limits = { impression: 500, peerImpression: 500, sharedHistory: 1000 } as const;
  for (const [field, max] of Object.entries(limits) as [keyof typeof limits, number][]) {
    const value = "字".repeat(max);
    assert.equal(presets([draft({ [field]: ` ${value} ` })])[0]?.[field], value);
    invalid(draft({ [field]: `${value}字` }), field);
  }
});

test("serialization preserves impression direction and only emits enabled API fields", () => {
  const rows = [
    draft({ enabled: false, withId: "skip" }),
    draft({ impression: " 新对旧 ", peerImpression: " 旧对新 ", sharedHistory: " 曾经同窗 " }),
    draft({ withId: "resident-2", label: "neighbor", impression: " \n ", peerImpression: "", sharedHistory: "\t" }),
  ];
  const before = structuredClone(rows);
  assert.deepEqual(presets(rows), [
    {
      withId: "resident-1", label: "friend", allowRomance: false,
      impression: "新对旧", peerImpression: "旧对新", sharedHistory: "曾经同窗",
    },
    { withId: "resident-2", label: "neighbor", allowRomance: false },
  ]);
  assert.deepEqual(rows, before);
});

test("invalid labels, missing resident IDs and duplicate enabled targets are rejected", () => {
  for (const label of ["invalid", "constructor", "__proto__"]) {
    invalid(draft({ label: label as RelationshipDraft["label"] }), "label");
  }
  invalid(draft({ withId: " \t " }), "withId");
  const result = serializeRelationshipPresets([draft(), draft()]);
  assert.equal(result.ok, false);
  if (result.ok) assert.fail("Duplicate targets must be rejected");
  assert.equal(result.field, "withId");
  assert.equal(presets([draft({ enabled: false }), draft()]).length, 1);
});
