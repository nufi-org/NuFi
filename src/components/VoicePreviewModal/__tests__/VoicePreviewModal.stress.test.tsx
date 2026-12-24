import React from "react";
import { Modal, TextInput } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { VoicePreviewModal } from "../index";
import { adaptVoiceParseResult } from "../voicePreviewModel";
import { RequestLifecycleGuard } from "@/src/components/shared/asyncGuards";
import {
  getTelemetryCount,
  resetTelemetry,
} from "@/src/components/shared/telemetry";
import type { VoiceParsedItem } from "@/src/utils/voiceMealParser";

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "dark" }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { dir: () => "rtl", language: "ar" },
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
  localizeFoodDisplayName: (food: { nameAr?: string; name?: string }) =>
    food.nameAr ?? food.name ?? "طعام",
}));

const sampleItem: VoiceParsedItem = {
  raw_name: "بيض",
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
  confidence: 0.92,
  alternatives: [],
} as unknown as VoiceParsedItem;

const baseProps = () => ({
  visible: true,
  flowState: "review_cards" as const,
  spokenText: "2 بيض مسلوق",
  parseResult: {
    transcript: "2 بيض مسلوق",
    preview_duration_ms: 900,
    items: [sampleItem],
    unmatched_segments: [],
    status: "ready_for_review" as const,
  },
  items: [sampleItem],
  editingTranscript: true,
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
});

describe("VoicePreviewModal stress, drift, RTL & Expo edge tests", () => {
  beforeEach(() => {
    resetTelemetry();
  });

  it("emits schema.drift on version mismatch and unexpected fields without dropping valid fields", () => {
    const adapted = adaptVoiceParseResult({
      schemaVersion: 2,
      raw_text: "2 eggs",
      items: [sampleItem],
      unmatchedSegments: ["olive oil"],
      experimentalFlag: true,
    } as Record<string, unknown>);

    expect(adapted?.transcript).toBe("2 eggs");
    expect(adapted?.unmatched_segments).toEqual(["olive oil"]);
    expect(adapted?.items).toHaveLength(1);
    expect(getTelemetryCount("schema.drift")).toBe(2);
    expect(getTelemetryCount("voice.payload_adapted")).toBe(1);
  });

  it("survives rapid open/close/reopen cycles, RTL rendering, disabled Pressable Undo/Redo, and Escape/onRequestClose", () => {
    const props = baseProps();
    let tree!: TestRenderer.ReactTestRenderer;

    act(() => {
      tree = TestRenderer.create(<VoicePreviewModal {...props} />);
    });

    const undoBtn = tree.root.findByProps({ testID: "voice-draft-undo-btn" });
    const redoBtn = tree.root.findByProps({ testID: "voice-draft-redo-btn" });
    expect(undoBtn.props.accessibilityState).toEqual({ disabled: true });
    expect(redoBtn.props.accessibilityState).toEqual({ disabled: true });

    const input = tree.root.findByType(TextInput);
    act(() => {
      input.props.onChangeText("3 بيضات");
    });
    expect(
      tree.root.findByProps({ testID: "voice-draft-undo-btn" }).props.accessibilityState,
    ).toEqual({ disabled: false });

    const modal = tree.root.findByType(Modal);
    act(() => {
      modal.props.onRequestClose();
    });
    expect(
      tree.root.findAllByProps({ testID: "voice-unsaved-guard" }).length,
    ).toBeGreaterThan(0);

    act(() => {
      tree.update(<VoicePreviewModal {...props} visible={false} />);
      tree.update(<VoicePreviewModal {...props} visible={true} />);
      tree.update(<VoicePreviewModal {...props} visible={false} />);
      tree.update(<VoicePreviewModal {...props} visible={true} />);
    });

    expect(JSON.stringify(tree.toJSON())).toContain("بيض");

    act(() => {
      tree.unmount();
    });
  });

  it("aborts in-flight requests and rejects out-of-order responses with correlationId tracking", () => {
    const guard = new RequestLifecycleGuard("voice");
    const t1 = guard.begin();
    const t2 = guard.begin();
    const t3 = guard.begin();

    expect(t1.signal.aborted).toBe(true);
    expect(t2.signal.aborted).toBe(true);
    expect(t3.signal.aborted).toBe(false);
    expect(t3.correlationId).toContain(guard.getSessionId());
    expect(guard.isCurrent(t1)).toBe(false);
    expect(guard.isCurrent(t2)).toBe(false);
    expect(guard.isCurrent(t3)).toBe(true);
    expect(getTelemetryCount("async.aborted")).toBe(2);
    expect(getTelemetryCount("async.stale_ignored")).toBe(2);
  });
});
