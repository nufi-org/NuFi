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
});
