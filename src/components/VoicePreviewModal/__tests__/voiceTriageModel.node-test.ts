import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { VoiceParsedItem } from "../../../utils/voiceMealParser";
import {
  confirmAllVoiceTriageItems,
  confirmVoiceTriageItem,
  createVoiceTriageSession,
  flushPendingDemotions,
  focusVoiceTriageItem,
  getOrderedVoiceTriageRows,
  normalizeVoiceConfidence,
  reconcileVoiceTriageSession,
  setVoiceTriagePickerActive,
  toggleVoiceTriageExpand,
  unconfirmVoiceTriageItem,
} from "../voiceTriageModel";

const makeItem = (
  id: string,
  name: string,
  confidence: number,
  overrides: Partial<VoiceParsedItem> = {},
): VoiceParsedItem => ({
  raw_name: name,
  matched_meal_id: id,
  quantity: 1,
  unit: "piece",
  is_default_quantity: false,
  confidence,
  quick_options: [0.5, 1, 2],
  alternatives: [],
  matched_food: {
    id,
    name,
    calories: 100,
    protein: 5,
    carbs: 15,
    fat: 2,
  },
  needs_verification: false,
  ...overrides,
});

describe("voiceTriageModel pure logic (node:test)", () => {
  it("normalizes mixed confidence scales, missing values, and bounds safely", () => {
    assert.equal(normalizeVoiceConfidence(undefined), 1);
    assert.equal(normalizeVoiceConfidence(null), 1);
    assert.equal(normalizeVoiceConfidence(Number.NaN), 1);
    assert.equal(normalizeVoiceConfidence(-0.4), 0);
    assert.equal(normalizeVoiceConfidence(0), 0);
    assert.equal(normalizeVoiceConfidence(0.42), 0.42);
    assert.equal(normalizeVoiceConfidence(1), 1);
    assert.equal(normalizeVoiceConfidence(45), 0.45);
    assert.equal(normalizeVoiceConfidence(88), 0.88);
    assert.equal(normalizeVoiceConfidence(100), 1);
    assert.equal(normalizeVoiceConfidence(145), 1);
  });

  it("partitions needs-review vs resolved (<50% + flags) and sorts ascending with stable tie-breaking", () => {
    const items = [
      makeItem("rice", "rice", 0.92), // resolved (orig 0)
      makeItem("fig", "fig", 0.45), // low conf <50% (orig 1)
      makeItem("mango", "mango", 0.85, { needs_verification: true }), // review flag (orig 2)
      makeItem("oats", "oats", 0.85), // resolved equal conf (orig 3)
      makeItem("egg", "egg", 0.85), // resolved equal conf (orig 4)
      makeItem("unknown", "Mystery Dish", 38, { matched_meal_id: null, matched_food: null }), // 0.38 unmatched (orig 5)
    ];

    const session = createVoiceTriageSession(items, "s1");
    const rows = getOrderedVoiceTriageRows(session, items);

    assert.deepEqual(
      rows.map((r) => r.item.raw_name),
      ["Mystery Dish", "fig", "mango", "oats", "egg", "rice"],
    );
    assert.deepEqual(
      rows.map((r) => r.bucket),
      ["needs_review", "needs_review", "needs_review", "resolved", "resolved", "resolved"],
    );
    // Ascending tie-breaker for equal confidence (0.85) in resolved bucket
    assert.equal(rows[3].originalIndex, 3);
    assert.equal(rows[4].originalIndex, 4);
  });

  it("enforces default expansion rules for item counts 1, 2, 3, and 4+", () => {
    const one = [makeItem("a", "Apple", 0.9)];
    const rows1 = getOrderedVoiceTriageRows(createVoiceTriageSession(one, "c1"), one);
    assert.deepEqual(rows1.map((r) => r.isExpanded), [true]);

    const two = [makeItem("a", "Apple", 0.9), makeItem("b", "Banana", 0.4)];
    const rows2 = getOrderedVoiceTriageRows(createVoiceTriageSession(two, "c2"), two);
    assert.deepEqual(rows2.map((r) => r.isExpanded), [true, true]);

    const three = [
      makeItem("a", "Apple", 0.9),
      makeItem("b", "Banana", 0.42),
      makeItem("c", "Egg", 0.8),
    ];
    const rows3 = getOrderedVoiceTriageRows(createVoiceTriageSession(three, "c3"), three);
    assert.equal(rows3[0].item.raw_name, "Banana"); // lowest confidence first
    assert.deepEqual(rows3.map((r) => r.isExpanded), [true, false, false]);

    const four = [
      makeItem("a", "Apple", 0.9),
      makeItem("b", "Banana", 0.42),
      makeItem("c", "Egg", 0.8),
      makeItem("d", "Dates", 0.48),
    ];
    const rows4 = getOrderedVoiceTriageRows(createVoiceTriageSession(four, "c4"), four);
    assert.deepEqual(rows4.slice(0, 2).map((r) => r.bucket), ["needs_review", "needs_review"]);
    assert.deepEqual(rows4.map((r) => r.isExpanded), [false, false, false, false]);
  });

  it("defers demotion during active interaction and flushes only at clean boundaries with picker guard and stable bottom placement", () => {
    const items = [
      makeItem("high", "Steak", 0.95),
      makeItem("rev1", "Mango", 0.35, { needs_verification: true }),
      makeItem("rev2", "Dates", 0.45, { needs_verification: true }),
      makeItem("mid", "Rice", 0.88),
    ];

    let state = createVoiceTriageSession(items, "defer");
    let rows = getOrderedVoiceTriageRows(state, items);
    assert.deepEqual(rows.map((r) => r.item.raw_name), ["Mango", "Dates", "Rice", "Steak"]);

    const mangoKey = rows[0].key;
    const datesKey = rows[1].key;

    // 1. Expand and confirm Mango -> stays pinned at index 0 (no mid-gesture jump!)
    state = toggleVoiceTriageExpand(state, mangoKey, items);
    state = confirmVoiceTriageItem(state, mangoKey);
    rows = getOrderedVoiceTriageRows(state, items);
    assert.deepEqual(rows.map((r) => r.item.raw_name), ["Mango", "Dates", "Rice", "Steak"]);
    assert.equal(rows[0].isConfirmed, true);
    assert.equal(rows[0].isPendingDemotion, true);

    // 2. Appending an item mid-review does NOT jump pinned Mango
    const appendedItems = [...items, makeItem("new", "Tea", 0.96)];
    state = reconcileVoiceTriageSession(state, appendedItems);
    rows = getOrderedVoiceTriageRows(state, appendedItems);
    assert.equal(rows[0].item.raw_name, "Mango");

    // 3. Open picker/edit on Mango blocks focus-shift demotion
    state = setVoiceTriagePickerActive(state, mangoKey);
    state = focusVoiceTriageItem(state, datesKey, appendedItems);
    rows = getOrderedVoiceTriageRows(state, appendedItems);
    assert.equal(rows[0].item.raw_name, "Mango");

    // 4. Release picker guard, then collapse Mango -> Mango cleanly demotes to end of bottom bucket!
    state = setVoiceTriagePickerActive(state, null);
    state = toggleVoiceTriageExpand(state, mangoKey, appendedItems);
    rows = getOrderedVoiceTriageRows(state, appendedItems);
    assert.deepEqual(rows.map((r) => r.item.raw_name), ["Dates", "Rice", "Steak", "Tea", "Mango"]);

    // 5. Undo on demoted Mango restores it into top bucket; re-confirm & confirmAll clears queue
    state = unconfirmVoiceTriageItem(state, mangoKey, appendedItems);
    rows = getOrderedVoiceTriageRows(state, appendedItems);
    assert.equal(rows[0].item.raw_name, "Mango");
    assert.equal(rows[0].needsReview, true);

    state = confirmAllVoiceTriageItems(state, appendedItems);
    rows = getOrderedVoiceTriageRows(state, appendedItems);
    assert.ok(rows.every((r) => !r.needsReview && r.isConfirmed));

    // 6. Focus-shift boundary test without collapsing: confirm Dates then focus Steak -> Dates demotes
    let state2 = createVoiceTriageSession(items, "focus-shift");
    const initial2 = getOrderedVoiceTriageRows(state2, items);
    const kMango = initial2[0].key;
    const kDates = initial2[1].key;
    state2 = focusVoiceTriageItem(state2, kMango, items);
    state2 = confirmVoiceTriageItem(state2, kMango);
    // Focus shift to kDates cleanly demotes kMango when no picker is active
    state2 = focusVoiceTriageItem(state2, kDates, items);
    const afterShift = getOrderedVoiceTriageRows(state2, items);
    assert.deepEqual(afterShift.map((r) => r.item.raw_name), ["Dates", "Rice", "Steak", "Mango"]);

    // Save/reopen boundary clears pending
    let state3 = createVoiceTriageSession(items, "save-boundary");
    const initial3 = getOrderedVoiceTriageRows(state3, items);
    state3 = confirmVoiceTriageItem(state3, initial3[0].key);
    state3 = flushPendingDemotions(state3, items, "save");
    assert.equal(getOrderedVoiceTriageRows(state3, items)[3].item.raw_name, "Mango");
  });
});
