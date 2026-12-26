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
  getVoiceItemStableKeys,
  getVoiceMealSlotsSummary,
  normalizeVoiceConfidence,
  rankInlineCandidates,
  reconcileVoiceTriageSession,
  setVoiceTriagePickerActive,
  swapVoiceItemCandidate,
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

  it("treats confidence strictly below 50% as low confidence (50% itself is not low)", () => {
    const items = [
      makeItem("below", "Almost Fifty", 0.499),
      makeItem("exact", "Exactly Fifty", 0.5),
      makeItem("exactPct", "Exactly Fifty Pct", 50),
      makeItem("belowPct", "Below Fifty Pct", 49.9),
      makeItem("missing", "Missing Score", Number.NaN),
    ];

    const session = createVoiceTriageSession(items, "boundary-50");
    const rows = getOrderedVoiceTriageRows(session, items);
    const byId = new Map(rows.map((r) => [r.item.matched_meal_id, r]));

    assert.equal(byId.get("below")?.isLowConfidence, true);
    assert.equal(byId.get("below")?.bucket, "needs_review");
    assert.equal(byId.get("belowPct")?.isLowConfidence, true);
    assert.equal(byId.get("belowPct")?.bucket, "needs_review");
    assert.equal(byId.get("exact")?.isLowConfidence, false);
    assert.equal(byId.get("exact")?.bucket, "resolved");
    assert.equal(byId.get("exactPct")?.isLowConfidence, false);
    assert.equal(byId.get("exactPct")?.bucket, "resolved");
    assert.equal(byId.get("missing")?.isLowConfidence, false);
    assert.equal(byId.get("missing")?.bucket, "resolved");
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

  it("keeps keys stable with item_id across swaps and remaps single-index swaps without item_id", () => {
    const withId = [
      makeItem("old-food", "Mystery", 0.24, { item_id: "uid-1", needs_verification: true }),
      makeItem("rice", "Rice", 0.9, { item_id: "uid-2" }),
    ];
    const keysBefore = getVoiceItemStableKeys(withId);
    assert.equal(keysBefore[0], "id::uid-1::0");

    let state = createVoiceTriageSession(withId, "swap-id");
    state = confirmVoiceTriageItem(state, keysBefore[0]);
    const swappedWithId = [
      makeItem("new-food", "Egg White", 0.9, { item_id: "uid-1", needs_verification: false }),
      withId[1],
    ];
    assert.equal(getVoiceItemStableKeys(swappedWithId)[0], keysBefore[0]);
    state = reconcileVoiceTriageSession(state, swappedWithId);
    const rowsAfterId = getOrderedVoiceTriageRows(state, swappedWithId);
    assert.equal(rowsAfterId[0].item.matched_meal_id, "new-food");
    assert.equal(rowsAfterId[0].isConfirmed, true);

    // Without item_id: single-index swap remaps key and preserves slot/expansion/confirmed state
    const noId = [
      makeItem("old-no-id", "Mystery", 0.24, { needs_verification: true }),
      makeItem("rice", "Rice", 0.9),
      makeItem("oats", "Oats", 0.85),
    ];
    let stateNoId = createVoiceTriageSession(noId, "swap-no-id");
    const oldKey = getOrderedVoiceTriageRows(stateNoId, noId)[0].key;
    stateNoId = confirmVoiceTriageItem(stateNoId, oldKey);
    const swappedNoId = [
      makeItem("new-no-id", "Egg Yolk", 0.88, { needs_verification: false }),
      noId[1],
      noId[2],
    ];
    stateNoId = reconcileVoiceTriageSession(stateNoId, swappedNoId);
    const rowsNoId = getOrderedVoiceTriageRows(stateNoId, swappedNoId);
    assert.equal(rowsNoId[0].item.matched_meal_id, "new-no-id");
    assert.equal(rowsNoId[0].isConfirmed, true);
    assert.equal(rowsNoId[0].isExpanded, true);
  });

  it("blocks cross-bucket jumps during active interaction even on async updates", () => {
    const items = [
      makeItem("low", "Pending Item", 0.3, { needs_verification: true }),
      makeItem("high", "High Item", 0.95),
    ];
    let state = createVoiceTriageSession(items, "async-guard");
    const lowKey = getOrderedVoiceTriageRows(state, items)[0].key;
    state = setVoiceTriagePickerActive(state, lowKey);

    // Async update arrives boosting confidence AND appending a new low-conf item
    const updated = [
      makeItem("low", "Pending Item", 0.99, { needs_verification: false }),
      items[1],
      makeItem("late", "Late Item", 0.2, { needs_verification: true }),
    ];
    state = reconcileVoiceTriageSession(state, updated);
    const rows = getOrderedVoiceTriageRows(state, updated);
    assert.deepEqual(
      rows.map((r) => r.item.matched_meal_id),
      ["low", "high", "late"],
    );
  });

  it("removes stale item state and interaction keys when items are deleted", () => {
    const items = [
      makeItem("review", "Review", 0.3, { needs_verification: true }),
      makeItem("resolved", "Resolved", 0.9),
    ];
    let state = createVoiceTriageSession(items, "remove-item");
    const [reviewKey, resolvedKey] = getVoiceItemStableKeys(items);
    state = confirmVoiceTriageItem(state, reviewKey);
    state = setVoiceTriagePickerActive(state, reviewKey);

    const remainingItems = [items[1]];
    state = reconcileVoiceTriageSession(state, remainingItems);

    assert.deepEqual(state.displayOrder, [resolvedKey]);
    assert.deepEqual(state.confirmedKeys, {});
    assert.deepEqual(state.pendingDemotionKeys, {});
    assert.deepEqual(state.demotedOrder, []);
    assert.deepEqual(state.expandedKeys, { [resolvedKey]: true });
    assert.equal(state.activeInteractionKey, null);
    assert.equal(state.focusedKey, null);
  });

  it("ranks bounded inline candidates (max 5, deduped, excludes current, context boosted)", () => {
    const item = makeItem("current-id", "white", 0.24, {
      parent_context_id: "local-egg",
      sub_part_key: "egg_white",
      alternatives: [
        { id: "current-id", name: "Current", calories: 100, protein: 5, carbs: 10, fat: 2, score: 0.99 },
        { id: "rice-white", name: "White Rice", calories: 130, protein: 2.7, carbs: 28, fat: 0.3, score: 0.62 },
        { id: "local-egg-white", name: "Egg White", calories: 52, protein: 10.9, carbs: 0.7, fat: 0.2, score: 0.56 },
        { id: "rice-white", name: "White Rice Dup", calories: 130, protein: 2.7, carbs: 28, fat: 0.3, score: 0.6 },
        { id: "alt-3", name: "Alt 3", calories: 100, protein: 5, carbs: 10, fat: 2, score: 0.5 },
        { id: "alt-4", name: "Alt 4", calories: 100, protein: 5, carbs: 10, fat: 2, score: 0.45 },
        { id: "alt-5", name: "Alt 5", calories: 100, protein: 5, carbs: 10, fat: 2, score: 0.4 },
        { id: "alt-6", name: "Alt 6", calories: 100, protein: 5, carbs: 10, fat: 2, score: 0.35 },
      ],
    });
    const ranked = rankInlineCandidates(item, 10);
    assert.equal(ranked.length, 5);
    assert.equal(ranked[0].id, "local-egg-white");
    assert.ok(!ranked.some((a) => a.id === "current-id"));
    assert.equal(new Set(ranked.map((a) => a.id)).size, 5);
  });

  it("summarizes unique meal slots in encounter order with explicit and fallback precedence", () => {
    const multi = [
      makeItem("a", "Rice", 0.9, { meal_slot: "lunch" }),
      makeItem("b", "Salad", 0.9, { meal_slot: "lunch" }),
      makeItem("c", "Soup", 0.9, { meal_slot: "dinner" }),
    ];
    assert.deepEqual(getVoiceMealSlotsSummary(multi, "breakfast", ["snack"]), ["lunch", "dinner"]);
    assert.deepEqual(getVoiceMealSlotsSummary([makeItem("x", "Tea", 0.9)], "breakfast", ["dinner", "lunch"]), ["dinner", "lunch"]);
    assert.deepEqual(getVoiceMealSlotsSummary([makeItem("x", "Tea", 0.9)], "breakfast"), ["breakfast"]);
  });

  it("swaps candidate food safely preserving valid qty and manual meal slot while falling back on incompatible units", () => {
    const original = makeItem("mystery", "mystery", 0.24, {
      quantity: 2,
      unit: "cup",
      meal_slot: "dinner",
      is_meal_slot_manual: true,
      is_default_quantity: false,
      needs_verification: true,
    });

    const pieceOnlyFood = {
      id: "local-egg-white",
      name: "Egg white",
      calories: 52,
      protein: 10.9,
      carbs: 0.73,
      fat: 0.17,
      measurements: [
        { id: "ew-piece", type: "piece", unit: 33, description: "1 egg white (33g)" },
        { id: "ew-g", type: "gram", unit: 1, description: "1 g" },
      ],
    };

    const swapped = swapVoiceItemCandidate(original, pieceOnlyFood);
    assert.equal(swapped.matched_meal_id, "local-egg-white");
    assert.equal(swapped.quantity, 2);
    assert.equal(swapped.unit, "piece");
    assert.equal(swapped.meal_slot, "dinner");
    assert.equal(swapped.is_meal_slot_manual, true);
    assert.equal(swapped.needs_verification, false);
    assert.ok(swapped.confidence >= 0.85);

    const gramOnlyFood = {
      id: "custom-oil",
      name: "Oil",
      calories: 884,
      protein: 0,
      carbs: 0,
      fat: 100,
      measurements: [{ id: "oil-g", type: "gram", unit: 1, description: "1 g" }],
    };
    const swappedGram = swapVoiceItemCandidate(original, gramOnlyFood);
    assert.equal(swappedGram.unit, "gram");
    assert.equal(swappedGram.quantity, 100);
    assert.equal(swappedGram.meal_slot, "dinner");
  });
});
