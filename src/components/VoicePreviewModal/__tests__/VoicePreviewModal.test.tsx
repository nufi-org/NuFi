import React, { Profiler } from "react";
import { TextInput } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { VoicePreviewModal } from "../index";
import {
  MAX_VOICE_TRANSCRIPT_LENGTH,
  adaptVoiceParseResult,
} from "../voicePreviewModel";
import {
  getTelemetryCount,
  resetTelemetry,
} from "@/src/components/shared/telemetry";
import type { VoiceParsedItem } from "@/src/utils/voiceMealParser";

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { dir: () => "ltr", language: "en" },
  }),
}));
jest.mock("@expo/vector-icons", () => ({
  Ionicons: (props: Record<string, unknown>) => {
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return ReactActual.createElement(View, props);
  },
}));
jest.mock("@/src/components/ConsumedAtChip", () => ({
  ConsumedAtChip: () => null,
}));
jest.mock("@/src/utils/usdaDatabase", () => ({
  localizeFoodDisplayName: (food: { name?: string }) => food.name ?? "Food",
}));

const matchedItem: VoiceParsedItem = {
  raw_name: "eggs",
  matched_meal_id: "usda-eggs",
  matched_food: {
    id: "usda-eggs",
    name: "Eggs",
    nameAr: "بيض",
    calories: 70,
    protein: 6,
    carbs: 0.5,
    fat: 5,
  } as VoiceParsedItem["matched_food"],
  quantity: 2,
  unit: "piece",
  quick_options: [1, 2, 3],
  confidence: 0.95,
  alternatives: [],
} as unknown as VoiceParsedItem;

describe("VoicePreviewModal behavioral, replay, and guard tests", () => {
  beforeEach(() => {
    resetTelemetry();
  });

  it("adapts legacy unmatchedSegments payload shape safely", () => {
    const adapted = adaptVoiceParseResult({
      raw_text: "2 eggs and unknown item",
      normalized_text: "2 eggs",
      items: [matchedItem],
      unmatchedSegments: ["mystery snack"],
    } as Record<string, unknown>);

    expect(adapted?.unmatched_segments).toEqual(["mystery snack"]);
    expect(getTelemetryCount("voice.payload_adapted")).toBe(1);
  });

  it("supports transcript validation, undo/redo, unsaved discard guard, and duplicate-save idempotency", () => {
    const onCancel = jest.fn();
    const onReparse = jest.fn();
    const onConfirmSave = jest.fn();
    let renderCount = 0;

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <Profiler
          id="voice-modal"
          onRender={() => {
            renderCount += 1;
          }}
        >
          <VoicePreviewModal
            visible
            flowState="review_cards"
            spokenText="2 eggs"
            parseResult={{
              transcript: "2 eggs",
              preview_duration_ms: 1000,
              items: [matchedItem],
              unmatched_segments: [],
              status: "ready_for_review",
            }}
            items={[matchedItem]}
            editingTranscript
            onStopListening={jest.fn()}
            onSkipPreview={jest.fn()}
            onCancel={onCancel}
            onRetry={jest.fn()}
            onManualSearch={jest.fn()}
            onReparseTranscript={onReparse}
            onUpdateQuantity={jest.fn()}
            onSelectAlternative={jest.fn()}
            onRemoveItem={jest.fn()}
            onConfirmSave={onConfirmSave}
          />
        </Profiler>,
      );
    });

    const input = tree.root.findByType(TextInput);
    // Empty transcript rejected
    act(() => {
      input.props.onChangeText("   ");
    });
    const reparseBtn = tree.root.findByProps({ testID: "voice-reparse-btn" });
    act(() => {
      reparseBtn.props.onPress();
    });
    expect(onReparse).not.toHaveBeenCalled();
    expect(
      tree.root.findAllByProps({ testID: "voice-transcript-validation-error" }).length,
    ).toBeGreaterThan(0);

    // Oversized transcript rejected
    act(() => {
      input.props.onChangeText("a".repeat(MAX_VOICE_TRANSCRIPT_LENGTH + 1));
    });
    act(() => {
      reparseBtn.props.onPress();
    });
    expect(onReparse).not.toHaveBeenCalled();

    // Valid edit + undo/redo
    act(() => {
      input.props.onChangeText("3 boiled eggs");
    });
    const undoBtn = tree.root.findByProps({ testID: "voice-draft-undo-btn" });
    act(() => {
      undoBtn.props.onPress();
    });
    const redoBtn = tree.root.findByProps({ testID: "voice-draft-redo-btn" });
    act(() => {
      redoBtn.props.onPress();
    });
    expect(tree.root.findByType(TextInput).props.value).toBe("3 boiled eggs");

    // Unsaved changes guard blocks immediate cancel, discard closes
    const cancelBtn = tree.root.findByProps({ testID: "voice-review-cancel-btn" });
    act(() => {
      cancelBtn.props.onPress();
    });
    expect(onCancel).not.toHaveBeenCalled();
    expect(
      tree.root.findAllByProps({ testID: "voice-unsaved-guard" }).length,
    ).toBeGreaterThan(0);

    const keepBtn = tree.root.findByProps({ testID: "voice-unsaved-keep-btn" });
    act(() => {
      keepBtn.props.onPress();
    });
    expect(
      tree.root.findAllByProps({ testID: "voice-unsaved-guard" }),
    ).toHaveLength(0);

    // Confirm save deduplicates rapid duplicate taps
    const saveBtn = tree.root.findByProps({ testID: "voice-review-save-btn" });
    act(() => {
      saveBtn.props.onPress();
      saveBtn.props.onPress();
    });
    expect(onConfirmSave).toHaveBeenCalledTimes(1);
    expect(getTelemetryCount("mutation.duplicate_ignored")).toBe(1);
    expect(renderCount).toBeGreaterThan(0);

    // Unmount cleanup runs cleanly
    act(() => {
      tree.unmount();
    });
  });

  it("renders meal slot selector, unit switcher chips, hidden companion chips, repeat hint, and quiet type-instead button", () => {
    const onChangeMealTime = jest.fn();
    const onSwitchPortion = jest.fn();
    const onAddCompanionSuggestion = jest.fn();
    const onOpenTextInput = jest.fn();

    const portionItem: VoiceParsedItem = {
      ...matchedItem,
      unit: "gram",
      quantity: 100,
      matched_food: {
        ...matchedItem.matched_food!,
        measurements: [
          { id: "m-egg-piece", type: "piece", unit: 50, description: "1 large egg (50g)" },
          { id: "m-egg-g", type: "gram", unit: 1, description: "1 g" },
        ],
      },
    };

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <VoicePreviewModal
          visible
          flowState="review_cards"
          spokenText="نفس فطور امس"
          selectedMealTime="breakfast"
          parseResult={{
            transcript: "نفس فطور امس",
            preview_duration_ms: 1000,
            items: [portionItem],
            unmatched_segments: [],
            status: "ready_for_review",
            repeat_meal_request: { scope: "yesterday", mealTime: "breakfast" },
            hidden_suggestions: [
              {
                id: "coffee_sugar",
                labelKey: "voice.companions.coffeeSugar",
                quantity: 4,
                unit: "gram",
                food: {
                  id: "usda-sugar",
                  name: "Sugar",
                  calories: 387,
                  protein: 0,
                  carbs: 100,
                  fat: 0,
                },
              },
            ],
          }}
          items={[portionItem]}
          onChangeMealTime={onChangeMealTime}
          onSwitchPortion={onSwitchPortion}
          onAddCompanionSuggestion={onAddCompanionSuggestion}
          onStopListening={jest.fn()}
          onSkipPreview={jest.fn()}
          onCancel={jest.fn()}
          onRetry={jest.fn()}
          onManualSearch={jest.fn()}
          onReparseTranscript={jest.fn()}
          onUpdateQuantity={jest.fn()}
          onSelectAlternative={jest.fn()}
          onRemoveItem={jest.fn()}
          onConfirmSave={jest.fn()}
        />,
      );
    });

    expect(
      tree.root.findAllByProps({ testID: "voice-repeat-hint" }).length,
    ).toBeGreaterThan(0);
    const lunchChip = tree.root.findByProps({ testID: "voice-meal-slot-lunch" });
    act(() => {
      lunchChip.props.onPress();
    });
    expect(onChangeMealTime).toHaveBeenCalledWith("lunch");

    const unitChip = tree.root.findByProps({ testID: "voice-unit-chip-0-m-egg-piece" });
    act(() => {
      unitChip.props.onPress();
    });
    expect(onSwitchPortion).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ id: "m-egg-piece" }),
    );

    const companionChip = tree.root.findByProps({ testID: "voice-companion-chip-coffee_sugar" });
    act(() => {
      companionChip.props.onPress();
    });
    expect(onAddCompanionSuggestion).toHaveBeenCalledWith(
      expect.objectContaining({ id: "coffee_sugar" }),
    );

    act(() => {
      tree.update(
        <VoicePreviewModal
          visible
          flowState="error_fallback"
          errorKind="permission_denied"
          spokenText=""
          parseResult={null}
          items={[]}
          onOpenTextInput={onOpenTextInput}
          onStopListening={jest.fn()}
          onSkipPreview={jest.fn()}
          onCancel={jest.fn()}
          onRetry={jest.fn()}
          onManualSearch={jest.fn()}
          onReparseTranscript={jest.fn()}
          onUpdateQuantity={jest.fn()}
          onSelectAlternative={jest.fn()}
          onRemoveItem={jest.fn()}
          onConfirmSave={jest.fn()}
        />,
      );
    });

    const typeQuietlyBtn = tree.root.findByProps({ testID: "voice-type-quietly-btn" });
    act(() => {
      typeQuietlyBtn.props.onPress();
    });
    expect(onOpenTextInput).toHaveBeenCalledTimes(1);

    act(() => {
      tree.unmount();
    });
  });

  it("orders needs-review (<50%) first, applies 1/2/3/4+ default expansion, rotates chevron, and preserves edits across toggles", () => {
    const makeReviewItem = (
      id: string,
      name: string,
      confidence: number,
      needsVerification = false,
      qty = 1,
    ): VoiceParsedItem =>
      ({
        raw_name: name,
        matched_meal_id: id,
        matched_food: {
          id,
          name,
          name_en: name,
          calories: 100,
          protein: 5,
          carbs: 15,
          fat: 2,
        },
        quantity: qty,
        unit: "piece",
        is_default_quantity: needsVerification,
        quick_options: [1, 2, 3],
        confidence,
        alternatives: [],
        needs_verification: needsVerification,
      }) as unknown as VoiceParsedItem;

    const threeItems = [
      makeReviewItem("high-chicken", "Chicken", 0.92, false, 1),
      makeReviewItem("low-apple", "Apple", 0.42, true, 1),
      makeReviewItem("mid-rice", "Rice", 0.85, false, 1),
    ];

    let tree!: TestRenderer.ReactTestRenderer;
    const renderModal = (
      itemsList: VoiceParsedItem[],
      spoken = "chicken apple rice",
      extra?: { onUpdateQuantity?: jest.Mock },
    ) => {
      const ui = (
        <VoicePreviewModal
          visible
          flowState="review_cards"
          spokenText={spoken}
          parseResult={{
            transcript: spoken,
            preview_duration_ms: 1000,
            items: itemsList,
            unmatched_segments: [],
            status: "ready_for_review",
          }}
          items={itemsList}
          onStopListening={jest.fn()}
          onSkipPreview={jest.fn()}
          onCancel={jest.fn()}
          onRetry={jest.fn()}
          onManualSearch={jest.fn()}
          onReparseTranscript={jest.fn()}
          onUpdateQuantity={extra?.onUpdateQuantity ?? jest.fn()}
          onSelectAlternative={jest.fn()}
          onRemoveItem={jest.fn()}
          onConfirmSave={jest.fn()}
        />
      );
      act(() => {
        if (!tree) {
          tree = TestRenderer.create(ui);
        } else {
          tree.update(ui);
        }
      });
    };

    const findHostByTestID = (id: string) =>
      tree.root.findAll(
        (node) => typeof node.type === "string" && node.props?.testID === id,
      );

    // 3 items: only lowest confidence item (orig index 1 = Apple) expanded by default; others collapsed
    renderModal(threeItems);
    expect(findHostByTestID("voice-expanded-body-1")).toHaveLength(1);
    expect(findHostByTestID("voice-expanded-body-0")).toHaveLength(0);
    expect(findHostByTestID("voice-expanded-body-2")).toHaveLength(0);

    // Low confidence cue (<50%) shown ONLY on low-confidence Apple (orig 1), NOT on Rice/Chicken
    expect(findHostByTestID("voice-low-confidence-cue-1")).toHaveLength(1);
    expect(findHostByTestID("voice-low-confidence-cue-0")).toHaveLength(0);
    expect(findHostByTestID("voice-low-confidence-cue-2")).toHaveLength(0);

    const getStyleRotation = (styleProp: unknown): unknown => {
      if (Array.isArray(styleProp)) {
        const match = styleProp.find(
          (entry): entry is { transform?: unknown } =>
            Boolean(entry && typeof entry === "object" && "transform" in entry),
        );
        return match?.transform;
      }
      if (styleProp && typeof styleProp === "object" && "transform" in styleProp) {
        return (styleProp as { transform?: unknown }).transform;
      }
      return undefined;
    };

    // Up-pointing chevron rotates 0deg when expanded, 180deg when collapsed + accessibility attributes
    const expandedToggle = tree.root.findByProps({ testID: "voice-item-toggle-1" });
    expect(expandedToggle.props.accessibilityState).toEqual({ expanded: true });
    expect(expandedToggle.props.accessibilityLabel).toBe("voice.collapseItem");
    expect(expandedToggle.props.accessibilityHint).toBe("voice.toggleDetailsHint");
    const expandedChevron = findHostByTestID("voice-chevron-1")[0];
    expect(getStyleRotation(expandedChevron.props.style)).toEqual([{ rotate: "0deg" }]);

    const collapsedToggle = tree.root.findByProps({ testID: "voice-item-toggle-0" });
    expect(collapsedToggle.props.accessibilityState).toEqual({ expanded: false });
    expect(collapsedToggle.props.accessibilityLabel).toBe("voice.expandItem");
    const collapsedChevron = findHostByTestID("voice-chevron-0")[0];
    expect(getStyleRotation(collapsedChevron.props.style)).toEqual([{ rotate: "180deg" }]);

    // Order check: Apple (needs review, orig 1) precedes Rice (0.85, orig 2) precedes Chicken (0.92, orig 0)
    const cardTestIDsBefore = tree.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          typeof node.props?.testID === "string" &&
          node.props.testID.startsWith("voice-meal-card-"),
      )
      .map((node) => node.props.testID);
    expect(cardTestIDsBefore).toEqual([
      "voice-meal-card-1",
      "voice-meal-card-2",
      "voice-meal-card-0",
    ]);

    // Confirm Apple -> remains pinned at index 0 with Confirmed badge (deferred demotion!)
    const confirmAppleBtn = tree.root.findByProps({ testID: "voice-confirm-item-1" });
    act(() => {
      confirmAppleBtn.props.onPress();
    });
    expect(findHostByTestID("voice-confirmed-badge-1")).toHaveLength(1);

    // Edit Apple quantity chip -> stays pinned & update callback receives original index 1
    const onUpdateQuantity = jest.fn();
    const updatedThree = threeItems.map((it, idx) => (idx === 1 ? { ...it, quantity: 3 } : it));
    renderModal(updatedThree, "chicken apple rice", { onUpdateQuantity });
    const qtyChip3 = tree.root.findByProps({ testID: "voice-qty-chip-1-2" });
    act(() => {
      qtyChip3.props.onPress();
    });
    expect(onUpdateQuantity).toHaveBeenCalledWith(1, 2);

    // Collapse confirmed Apple -> NOW demotes to bottom bucket and edit (qty=3) is preserved!
    act(() => {
      tree.root.findByProps({ testID: "voice-item-toggle-1" }).props.onPress();
    });
    const cardTestIDsAfter = tree.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          typeof node.props?.testID === "string" &&
          node.props.testID.startsWith("voice-meal-card-"),
      )
      .map((node) => node.props.testID);
    expect(cardTestIDsAfter).toEqual([
      "voice-meal-card-2",
      "voice-meal-card-0",
      "voice-meal-card-1",
    ]);

    // Re-expand Apple -> quantity 3 is still preserved in full view!
    act(() => {
      tree.root.findByProps({ testID: "voice-item-toggle-1" }).props.onPress();
    });
    expect(findHostByTestID("voice-card-qty-1")[0].props.children).toContain("3");

    // 4+ items: ALL collapsed by default
    const fourItems = [
      ...threeItems,
      makeReviewItem("dates", "Dates", 0.48, true, 1),
    ];
    renderModal(fourItems, "chicken apple rice dates");
    expect(findHostByTestID("voice-expanded-body-0")).toHaveLength(0);
    expect(findHostByTestID("voice-expanded-body-1")).toHaveLength(0);
    expect(findHostByTestID("voice-expanded-body-2")).toHaveLength(0);
    expect(findHostByTestID("voice-expanded-body-3")).toHaveLength(0);

    // 2 items: ALL expanded by default
    const twoItems = [threeItems[0], threeItems[1]];
    renderModal(twoItems, "chicken apple");
    expect(findHostByTestID("voice-expanded-body-0")).toHaveLength(1);
    expect(findHostByTestID("voice-expanded-body-1")).toHaveLength(1);

    act(() => {
      tree.unmount();
    });
  });

  it("auto-shows inline candidate picker on ~24% low-confidence item, swaps cleanly, supports manual search fallback, and places confirm above qty chips", () => {
    const onSelectAlternative = jest.fn();
    const onManualSearch = jest.fn();
    const lowConfItem: VoiceParsedItem = {
      raw_name: "biyad",
      matched_meal_id: "local-egg",
      matched_food: {
        id: "local-egg",
        name: "Egg",
        calories: 143,
        protein: 12.6,
        carbs: 0.7,
        fat: 9.5,
      } as VoiceParsedItem["matched_food"],
      quantity: 1,
      unit: "piece",
      quick_options: [1, 2, 3],
      confidence: 0.24,
      needs_verification: true,
      alternatives: [
        { id: "local-egg-white", name: "Egg White", score: 0.56 },
        { id: "local-egg-yolk", name: "Egg Yolk", score: 0.44 },
      ],
    } as unknown as VoiceParsedItem;

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <VoicePreviewModal
          visible
          flowState="review_cards"
          spokenText="biyad"
          parseResult={{
            transcript: "biyad",
            preview_duration_ms: 800,
            items: [lowConfItem],
            unmatched_segments: [],
            status: "ready_for_review",
          }}
          items={[lowConfItem]}
          onStopListening={jest.fn()}
          onSkipPreview={jest.fn()}
          onCancel={jest.fn()}
          onRetry={jest.fn()}
          onManualSearch={onManualSearch}
          onReparseTranscript={jest.fn()}
          onUpdateQuantity={jest.fn()}
          onSelectAlternative={onSelectAlternative}
          onRemoveItem={jest.fn()}
          onConfirmSave={jest.fn()}
        />,
      );
    });

    const findHost = (id: string) =>
      tree.root.findAll((n) => typeof n.type === "string" && n.props?.testID === id);

    // Inline candidate picker renders automatically on 24% matched item
    expect(findHost("voice-candidate-picker-0")).toHaveLength(1);
    expect(findHost("voice-alt-0-local-egg-white")).toHaveLength(1);

    // Top-reachable confirm button appears BEFORE qty chips inside expanded body
    const expandedBody = findHost("voice-expanded-body-0")[0];
    const bodyOrder = expandedBody
      .findAll(
        (n) =>
          typeof n.type === "string" &&
          (n.props?.testID === "voice-confirm-item-0" ||
            n.props?.testID === "voice-qty-chip-0-1"),
      )
      .map((n) => n.props.testID);
    expect(bodyOrder[0]).toBe("voice-confirm-item-0");
    expect(bodyOrder[1]).toBe("voice-qty-chip-0-1");

    // Manual search fallback fires callback
    const manualSearchBtn = tree.root.findByProps({ testID: "voice-manual-search-0" });
    act(() => {
      manualSearchBtn.props.onPress();
    });
    expect(onManualSearch).toHaveBeenCalledTimes(1);

    // Selecting candidate fires onSelectAlternative cleanly
    const eggWhiteAlt = tree.root.findByProps({ testID: "voice-alt-0-local-egg-white" });
    act(() => {
      eggWhiteAlt.props.onPress();
    });
    expect(onSelectAlternative).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ id: "local-egg-white" }),
    );

    // After swap to high-confidence egg white, inline picker dismisses cleanly
    const swappedItem: VoiceParsedItem = {
      ...lowConfItem,
      matched_meal_id: "local-egg-white",
      matched_food: { ...lowConfItem.matched_food!, id: "local-egg-white", name: "Egg White" },
      confidence: 0.9,
      needs_verification: false,
    };
    act(() => {
      tree.update(
        <VoicePreviewModal
          visible
          flowState="review_cards"
          spokenText="biyad"
          parseResult={{
            transcript: "biyad",
            preview_duration_ms: 800,
            items: [swappedItem],
            unmatched_segments: [],
            status: "ready_for_review",
          }}
          items={[swappedItem]}
          onStopListening={jest.fn()}
          onSkipPreview={jest.fn()}
          onCancel={jest.fn()}
          onRetry={jest.fn()}
          onManualSearch={onManualSearch}
          onReparseTranscript={jest.fn()}
          onUpdateQuantity={jest.fn()}
          onSelectAlternative={onSelectAlternative}
          onRemoveItem={jest.fn()}
          onConfirmSave={jest.fn()}
        />,
      );
    });
    expect(findHost("voice-candidate-picker-0")).toHaveLength(0);

    act(() => {
      tree.unmount();
    });
  });

  it("renders combined multi-meal header, editable per-item meal chip without toggling chevron, and zero-item fallback", () => {
    const onChangeItemMealSlot = jest.fn();
    const onManualSearch = jest.fn();

    const multiItems: VoiceParsedItem[] = [
      {
        ...matchedItem,
        raw_name: "rice",
        matched_meal_id: "local-rice",
        meal_slot: "lunch",
        confidence: 0.42,
        needs_verification: true,
      },
      {
        ...matchedItem,
        raw_name: "soup",
        matched_meal_id: "local-soup",
        meal_slot: "dinner",
        confidence: 0.9,
        needs_verification: false,
      },
    ];

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <VoicePreviewModal
          visible
          flowState="review_cards"
          spokenText="lunch rice and dinner soup"
          selectedMealTime="lunch"
          detectedTimeLabel="Evening"
          parseResult={{
            transcript: "lunch rice and dinner soup",
            preview_duration_ms: 900,
            items: multiItems,
            unmatched_segments: [],
            status: "ready_for_review",
            detected_meal_times: ["lunch", "dinner"],
          }}
          items={multiItems}
          onChangeItemMealSlot={onChangeItemMealSlot}
          onStopListening={jest.fn()}
          onSkipPreview={jest.fn()}
          onCancel={jest.fn()}
          onRetry={jest.fn()}
          onManualSearch={onManualSearch}
          onReparseTranscript={jest.fn()}
          onUpdateQuantity={jest.fn()}
          onSelectAlternative={jest.fn()}
          onRemoveItem={jest.fn()}
          onConfirmSave={jest.fn()}
        />,
      );
    });

    const findHost = (id: string) =>
      tree.root.findAll((n) => typeof n.type === "string" && n.props?.testID === id);

    // Unified header counter intact + combined multi-meal header shown
    expect(findHost("voice-triage-summary")).toHaveLength(1);
    const headerLabel = findHost("voice-target-meal-label")[0];
    const headerText = Array.isArray(headerLabel.props.children)
      ? headerLabel.props.children.join("")
      : String(headerLabel.props.children);
    expect(headerText).toContain("Evening");

    // Editable meal chip opens picker and calls onChangeItemMealSlot without collapsing chevron
    const expandBefore = tree.root.findByProps({ testID: "voice-item-toggle-0" }).props
      .accessibilityState.expanded;
    act(() => {
      tree.root.findByProps({ testID: "voice-item-meal-chip-0" }).props.onPress();
    });
    expect(findHost("voice-item-meal-picker-0")).toHaveLength(1);
    act(() => {
      tree.root.findByProps({ testID: "voice-item-meal-option-0-breakfast" }).props.onPress();
    });
    expect(onChangeItemMealSlot).toHaveBeenCalledWith(0, "breakfast");
    expect(
      tree.root.findByProps({ testID: "voice-item-toggle-0" }).props.accessibilityState.expanded,
    ).toBe(expandBefore);

    act(() => {
      tree.unmount();
    });
  });

  it("renders graceful zero-item fallback with manual search entry", () => {
    const onManualSearch = jest.fn();
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <VoicePreviewModal
          visible
          flowState="review_cards"
          spokenText="blah blah"
          parseResult={{
            transcript: "blah blah",
            preview_duration_ms: 400,
            items: [],
            unmatched_segments: [],
            status: "ready_for_review",
          }}
          items={[]}
          onStopListening={jest.fn()}
          onSkipPreview={jest.fn()}
          onCancel={jest.fn()}
          onRetry={jest.fn()}
          onManualSearch={onManualSearch}
          onReparseTranscript={jest.fn()}
          onUpdateQuantity={jest.fn()}
          onSelectAlternative={jest.fn()}
          onRemoveItem={jest.fn()}
          onConfirmSave={jest.fn()}
        />,
      );
    });
    const findHost = (id: string) =>
      tree.root.findAll((n) => typeof n.type === "string" && n.props?.testID === id);
    expect(findHost("voice-empty-review-state")).toHaveLength(1);
    act(() => {
      tree.root.findByProps({ testID: "voice-empty-manual-search-btn" }).props.onPress();
    });
    expect(onManualSearch).toHaveBeenCalledTimes(1);

    act(() => {
      tree.unmount();
    });
  });
});
