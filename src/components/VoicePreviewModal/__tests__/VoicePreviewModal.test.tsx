import React, { Profiler } from "react";
import { TextInput } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import {
  VoicePreviewModal,
  type VoicePreviewModalProps,
} from "../index";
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

type ReadyParseResult = NonNullable<VoicePreviewModalProps["parseResult"]>;

const readyParseResult = (
  transcript: string,
  items: VoiceParsedItem[],
  extra: Record<string, unknown> = {},
): ReadyParseResult =>
  ({
    transcript,
    preview_duration_ms: 1000,
    items,
    unmatched_segments: [],
    status: "ready_for_review",
    ...extra,
  }) as ReadyParseResult;

const createVoiceProps = (
  overrides: Partial<VoicePreviewModalProps> = {},
): VoicePreviewModalProps => ({
  visible: true,
  flowState: "review_cards",
  spokenText: "2 eggs",
  parseResult: readyParseResult("2 eggs", [matchedItem]),
  items: [matchedItem],
  onStopListening: jest.fn(),
  onSkipPreview: jest.fn(),
  onCancel: jest.fn(),
  onRetry: jest.fn(),
  onManualSearch: jest.fn(),
  onReparseTranscript: jest.fn(),
  onUpdateQuantity: jest.fn(),
  onSelectAlternative: jest.fn(),
  onRemoveItem: jest.fn(),
  onConfirmSave: jest.fn(),
  ...overrides,
});

const mountModal = (
  overrides: Partial<VoicePreviewModalProps> = {},
): TestRenderer.ReactTestRenderer => {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      <VoicePreviewModal {...createVoiceProps(overrides)} />,
    );
  });
  return tree;
};

const updateModal = (
  tree: TestRenderer.ReactTestRenderer,
  overrides: Partial<VoicePreviewModalProps> = {},
): void => {
  act(() => {
    tree.update(<VoicePreviewModal {...createVoiceProps(overrides)} />);
  });
};

const findHost = (
  tree: TestRenderer.ReactTestRenderer,
  testID: string,
) =>
  tree.root.findAll(
    (node) => typeof node.type === "string" && node.props?.testID === testID,
  );

const hasTransform = (entry: unknown): entry is { transform?: unknown } => {
  if (!entry || typeof entry !== "object") return false;
  return "transform" in entry;
};

const getStyleRotation = (styleProp: unknown): unknown => {
  if (Array.isArray(styleProp)) {
    return styleProp.find(hasTransform)?.transform;
  }
  if (!hasTransform(styleProp)) return undefined;
  return styleProp.transform;
};

const makeReviewItem = ({
  id,
  name,
  confidence,
  needsVerification = false,
  quantity = 1,
}: {
  id: string;
  name: string;
  confidence: number;
  needsVerification?: boolean;
  quantity?: number;
}): VoiceParsedItem =>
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
    quantity,
    unit: "piece",
    is_default_quantity: needsVerification,
    quick_options: [1, 2, 3],
    confidence,
    alternatives: [],
    needs_verification: needsVerification,
  }) as unknown as VoiceParsedItem;

const threeReviewItems = [
  makeReviewItem({
    id: "high-chicken",
    name: "Chicken",
    confidence: 0.92,
  }),
  makeReviewItem({
    id: "low-apple",
    name: "Apple",
    confidence: 0.42,
    needsVerification: true,
  }),
  makeReviewItem({
    id: "mid-rice",
    name: "Rice",
    confidence: 0.85,
  }),
];

const renderReviewTree = (
  items: VoiceParsedItem[],
  spoken: string,
  onUpdateQuantity: jest.Mock = jest.fn(),
) => {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      <VoicePreviewModal
        {...createVoiceProps({
          spokenText: spoken,
          parseResult: readyParseResult(spoken, items),
          items,
          onUpdateQuantity,
        })}
      />,
    );
  });
  return tree;
};

const updateReviewTree = (
  tree: TestRenderer.ReactTestRenderer,
  items: VoiceParsedItem[],
  spoken: string,
  onUpdateQuantity: jest.Mock = jest.fn(),
): void => {
  act(() => {
    tree.update(
      <VoicePreviewModal
        {...createVoiceProps({
          spokenText: spoken,
          parseResult: readyParseResult(spoken, items),
          items,
          onUpdateQuantity,
        })}
      />,
    );
  });
};

const findCardTestIDs = (tree: TestRenderer.ReactTestRenderer): string[] =>
  tree.root
    .findAll(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props?.testID === "string" &&
        node.props.testID.startsWith("voice-meal-card-"),
    )
    .map((node) => node.props.testID);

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

const buildLowConfModalProps = (
  overrides: Partial<VoicePreviewModalProps> = {},
): Partial<VoicePreviewModalProps> => ({
  spokenText: "biyad",
  parseResult: readyParseResult("biyad", [lowConfItem], {
    preview_duration_ms: 800,
  }),
  items: [lowConfItem],
  ...overrides,
});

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

  it("rejects empty and oversized transcripts before reparsing", () => {
    const onReparse = jest.fn();
    const tree = mountModal({ editingTranscript: true, onReparseTranscript: onReparse });

    const input = tree.root.findByType(TextInput);
    act(() => {
      input.props.onChangeText("   ");
    });
    const reparseBtn = tree.root.findByProps({ testID: "voice-reparse-btn" });
    act(() => {
      reparseBtn.props.onPress();
    });
    expect(onReparse).not.toHaveBeenCalled();
    expect(findHost(tree, "voice-transcript-validation-error").length).toBeGreaterThan(0);

    act(() => {
      input.props.onChangeText("a".repeat(MAX_VOICE_TRANSCRIPT_LENGTH + 1));
    });
    act(() => {
      tree.root.findByProps({ testID: "voice-reparse-btn" }).props.onPress();
    });
    expect(onReparse).not.toHaveBeenCalled();

    act(() => {
      tree.unmount();
    });
  });

  it("supports transcript edit undo and redo", () => {
    const tree = mountModal({ editingTranscript: true });

    const input = tree.root.findByType(TextInput);
    act(() => {
      input.props.onChangeText("3 boiled eggs");
    });
    act(() => {
      tree.root.findByProps({ testID: "voice-draft-undo-btn" }).props.onPress();
    });
    act(() => {
      tree.root.findByProps({ testID: "voice-draft-redo-btn" }).props.onPress();
    });
    expect(tree.root.findByType(TextInput).props.value).toBe("3 boiled eggs");

    act(() => {
      tree.unmount();
    });
  });

  it("guards unsaved cancel, cleans up unmount, and deduplicates rapid save taps", () => {
    const onCancel = jest.fn();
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
            {...createVoiceProps({
              editingTranscript: true,
              onCancel,
              onConfirmSave,
            })}
          />
        </Profiler>,
      );
    });

    act(() => {
      tree.root.findByType(TextInput).props.onChangeText("3 boiled eggs");
    });

    act(() => {
      tree.root.findByProps({ testID: "voice-review-cancel-btn" }).props.onPress();
    });
    expect(onCancel).not.toHaveBeenCalled();
    expect(findHost(tree, "voice-unsaved-guard").length).toBeGreaterThan(0);

    act(() => {
      tree.root.findByProps({ testID: "voice-unsaved-keep-btn" }).props.onPress();
    });
    expect(findHost(tree, "voice-unsaved-guard")).toHaveLength(0);

    const saveBtn = tree.root.findByProps({ testID: "voice-review-save-btn" });
    act(() => {
      saveBtn.props.onPress();
      saveBtn.props.onPress();
    });
    expect(onConfirmSave).toHaveBeenCalledTimes(1);
    expect(getTelemetryCount("mutation.duplicate_ignored")).toBe(1);
    expect(renderCount).toBeGreaterThan(0);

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
          {...createVoiceProps({
            spokenText: "نفس فطور امس",
            selectedMealTime: "breakfast",
            parseResult: {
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
            },
            items: [portionItem],
            onChangeMealTime,
            onSwitchPortion,
            onAddCompanionSuggestion,
          })}
        />,
      );
    });

    expect(findHost(tree, "voice-repeat-hint").length).toBeGreaterThan(0);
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
          {...createVoiceProps({
            flowState: "error_fallback",
            errorKind: "permission_denied",
            spokenText: "",
            parseResult: null,
            items: [],
            onOpenTextInput,
          })}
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

  it("orders needs-review first, expands only the lowest-confidence item, cues low confidence, and rotates chevrons", () => {
    const tree = renderReviewTree(threeReviewItems, "chicken apple rice");

    expect(findHost(tree, "voice-expanded-body-1")).toHaveLength(1);
    expect(findHost(tree, "voice-expanded-body-0")).toHaveLength(0);
    expect(findHost(tree, "voice-expanded-body-2")).toHaveLength(0);

    expect(findHost(tree, "voice-low-confidence-cue-1")).toHaveLength(1);
    expect(findHost(tree, "voice-low-confidence-cue-0")).toHaveLength(0);
    expect(findHost(tree, "voice-low-confidence-cue-2")).toHaveLength(0);

    const expandedToggle = tree.root.findByProps({ testID: "voice-item-toggle-1" });
    expect(expandedToggle.props.accessibilityState).toEqual({ expanded: true });
    expect(expandedToggle.props.accessibilityLabel).toBe("voice.collapseItem");
    expect(expandedToggle.props.accessibilityHint).toBe("voice.toggleDetailsHint");
    expect(
      getStyleRotation(findHost(tree, "voice-chevron-1")[0].props.style),
    ).toEqual([{ rotate: "0deg" }]);

    const collapsedToggle = tree.root.findByProps({ testID: "voice-item-toggle-0" });
    expect(collapsedToggle.props.accessibilityState).toEqual({ expanded: false });
    expect(collapsedToggle.props.accessibilityLabel).toBe("voice.expandItem");
    expect(
      getStyleRotation(findHost(tree, "voice-chevron-0")[0].props.style),
    ).toEqual([{ rotate: "180deg" }]);

    expect(findCardTestIDs(tree)).toEqual([
      "voice-meal-card-1",
      "voice-meal-card-2",
      "voice-meal-card-0",
    ]);

    act(() => {
      tree.unmount();
    });
  });

  it("keeps confirmed items pinned, edits by original index, demotes on collapse, and preserves quantity on re-expand", () => {
    const tree = renderReviewTree(threeReviewItems, "chicken apple rice");

    act(() => {
      tree.root.findByProps({ testID: "voice-confirm-item-1" }).props.onPress();
    });
    expect(findHost(tree, "voice-confirmed-badge-1")).toHaveLength(1);

    const onUpdateQuantity = jest.fn();
    const updatedThree = threeReviewItems.map((it, idx) =>
      idx === 1 ? { ...it, quantity: 3 } : it,
    );
    updateReviewTree(tree, updatedThree, "chicken apple rice", onUpdateQuantity);
    act(() => {
      tree.root.findByProps({ testID: "voice-qty-chip-1-2" }).props.onPress();
    });
    expect(onUpdateQuantity).toHaveBeenCalledWith(1, 2);

    act(() => {
      tree.root.findByProps({ testID: "voice-item-toggle-1" }).props.onPress();
    });
    expect(findCardTestIDs(tree)).toEqual([
      "voice-meal-card-2",
      "voice-meal-card-0",
      "voice-meal-card-1",
    ]);

    act(() => {
      tree.root.findByProps({ testID: "voice-item-toggle-1" }).props.onPress();
    });
    expect(findHost(tree, "voice-card-qty-1")[0].props.children).toContain("3");

    act(() => {
      tree.unmount();
    });
  });

  it("applies 1/2/3/4+ default expansion rules", () => {
    const tree = renderReviewTree(threeReviewItems, "chicken apple rice");

    const fourItems = [
      ...threeReviewItems,
      makeReviewItem({
        id: "dates",
        name: "Dates",
        confidence: 0.48,
        needsVerification: true,
      }),
    ];
    updateReviewTree(tree, fourItems, "chicken apple rice dates");
    expect(findHost(tree, "voice-expanded-body-0")).toHaveLength(0);
    expect(findHost(tree, "voice-expanded-body-1")).toHaveLength(0);
    expect(findHost(tree, "voice-expanded-body-2")).toHaveLength(0);
    expect(findHost(tree, "voice-expanded-body-3")).toHaveLength(0);

    const twoItems = [threeReviewItems[0], threeReviewItems[1]];
    updateReviewTree(tree, twoItems, "chicken apple");
    expect(findHost(tree, "voice-expanded-body-0")).toHaveLength(1);
    expect(findHost(tree, "voice-expanded-body-1")).toHaveLength(1);

    act(() => {
      tree.unmount();
    });
  });

  it("auto-shows inline candidate picker, places confirm above qty chips, and fires manual search or alternative callbacks", () => {
    const onSelectAlternative = jest.fn();
    const onManualSearch = jest.fn();
    const tree = mountModal(
      buildLowConfModalProps({ onSelectAlternative, onManualSearch }),
    );

    expect(findHost(tree, "voice-candidate-picker-0")).toHaveLength(1);
    expect(findHost(tree, "voice-alt-0-local-egg-white")).toHaveLength(1);

    const expandedBody = findHost(tree, "voice-expanded-body-0")[0];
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

    act(() => {
      tree.root.findByProps({ testID: "voice-manual-search-0" }).props.onPress();
    });
    expect(onManualSearch).toHaveBeenCalledTimes(1);

    act(() => {
      tree.root.findByProps({ testID: "voice-alt-0-local-egg-white" }).props.onPress();
    });
    expect(onSelectAlternative).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ id: "local-egg-white" }),
    );

    act(() => {
      tree.unmount();
    });
  });

  it("dismisses inline candidate picker after swapping to a high-confidence alternative", () => {
    const onSelectAlternative = jest.fn();
    const tree = mountModal(buildLowConfModalProps({ onSelectAlternative }));

    const swappedItem: VoiceParsedItem = {
      ...lowConfItem,
      matched_meal_id: "local-egg-white",
      matched_food: { ...lowConfItem.matched_food!, id: "local-egg-white", name: "Egg White" },
      confidence: 0.9,
      needs_verification: false,
    };
    updateModal(tree, {
      spokenText: "biyad",
      parseResult: readyParseResult("biyad", [swappedItem], {
        preview_duration_ms: 800,
      }),
      items: [swappedItem],
      onSelectAlternative,
    });
    expect(findHost(tree, "voice-candidate-picker-0")).toHaveLength(0);

    act(() => {
      tree.unmount();
    });
  });

  it("renders combined multi-meal header and editable per-item meal chip without toggling chevron", () => {
    const onChangeItemMealSlot = jest.fn();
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

    const tree = mountModal({
      spokenText: "lunch rice and dinner soup",
      selectedMealTime: "lunch",
      detectedTimeLabel: "Evening",
      parseResult: readyParseResult("lunch rice and dinner soup", multiItems, {
        preview_duration_ms: 900,
        detected_meal_times: ["lunch", "dinner"],
      }),
      items: multiItems,
      onChangeItemMealSlot,
    });

    expect(findHost(tree, "voice-triage-summary")).toHaveLength(1);
    const headerLabel = findHost(tree, "voice-target-meal-label")[0];
    const headerText = Array.isArray(headerLabel.props.children)
      ? headerLabel.props.children.join("")
      : String(headerLabel.props.children);
    expect(headerText).toContain("Evening");

    const expandBefore = tree.root.findByProps({ testID: "voice-item-toggle-0" }).props
      .accessibilityState.expanded;
    act(() => {
      tree.root.findByProps({ testID: "voice-item-meal-chip-0" }).props.onPress();
    });
    expect(findHost(tree, "voice-item-meal-picker-0")).toHaveLength(1);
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
    const tree = mountModal({
      spokenText: "blah blah",
      parseResult: readyParseResult("blah blah", [], { preview_duration_ms: 400 }),
      items: [],
      onManualSearch,
    });
    expect(findHost(tree, "voice-empty-review-state")).toHaveLength(1);
    act(() => {
      tree.root.findByProps({ testID: "voice-empty-manual-search-btn" }).props.onPress();
    });
    expect(onManualSearch).toHaveBeenCalledTimes(1);

    act(() => {
      tree.unmount();
    });
  });
});
