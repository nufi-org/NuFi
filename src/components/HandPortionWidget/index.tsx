import React from "react";
import { View } from "react-native";
import type {
  CatalogHandEligibilityInput,
  HandCalibrationSession,
} from "@/src/types/handCalibration";
import type {
  FoodMeasurementRef,
} from "@/src/utils/handCalibration";
import {
  HandPortionApplyButton,
  HandPortionExcludedNotice,
  HandPortionHandToggle,
  HandPortionHeader,
  HandPortionPrepSelector,
  HandPortionQuantityRow,
  HandPortionRatioInfo,
  HandPortionRecheckBanner,
} from "./HandPortionBasicSections";
import { HandPortionScaleSection } from "./HandPortionScaleSection";
import {
  isEligibleHandPortionEstimate,
  useHandPortionChrome,
  useHandPortionEstimate,
  useHandPortionSelectionState,
  useHandPortionSessionController,
  type EligibleHandPortionEstimate,
  type HandPortionSelectionController,
  type HandPortionSize,
} from "./useHandPortionWidget";

export interface HandPortionWidgetProps {
  food: CatalogHandEligibilityInput;
  measurements?: readonly FoodMeasurementRef[];
  /** Optional injected session (useful for live previews and deterministic tests). */
  session?: HandCalibrationSession;
  /** Optional callback notified whenever Shadow Mode scale calibration updates session. */
  onSessionChange?: (nextSession: HandCalibrationSession) => void;
  /** True when the user currently applies a hand estimate instead of standard grams. */
  activeEstimateGrams: number | null;
  onApplyEstimateGrams: (grams: number) => void;
  onSwitchToGrams: () => void;
  /** Optional layout density hint when placed via the customization registry. */
  size?: HandPortionSize;
  testID?: string;
}

interface HandPortionContentProps {
  estimate: EligibleHandPortionEstimate;
  activeSession: HandCalibrationSession;
  commitSessionUpdate: (nextSession: HandCalibrationSession) => void;
  selection: HandPortionSelectionController;
  foodId: string;
  activeEstimateGrams: number | null;
  onApplyEstimateGrams: (grams: number) => void;
  onSwitchToGrams: () => void;
  testID: string;
  chrome: ReturnType<typeof useHandPortionChrome>;
}

const HandPortionContent = ({
  estimate,
  activeSession,
  commitSessionUpdate,
  selection,
  foodId,
  activeEstimateGrams,
  onApplyEstimateGrams,
  onSwitchToGrams,
  testID,
  chrome,
}: HandPortionContentProps) => (
  <View
    testID={testID}
    className="w-full gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/25"
    style={{
      padding: chrome.cardPadding,
      direction: chrome.isRtl ? "rtl" : "ltr",
    }}
  >
    <HandPortionHeader
      estimate={estimate}
      onSwitchToGrams={onSwitchToGrams}
    />
    <HandPortionRecheckBanner
      estimate={estimate}
      currentReturnTo={chrome.currentReturnTo}
    />
    <HandPortionHandToggle estimate={estimate} selection={selection} />
    <HandPortionPrepSelector
      prepState={selection.prepState}
      onSelect={selection.setPrepState}
    />
    <HandPortionQuantityRow
      estimate={estimate}
      selection={selection}
      isCompact={chrome.isCompact}
    />
    <HandPortionRatioInfo estimate={estimate} />
    <HandPortionScaleSection
      estimate={estimate}
      activeSession={activeSession}
      foodId={foodId}
      commitSessionUpdate={commitSessionUpdate}
      selection={selection}
    />
    <HandPortionApplyButton
      estimate={estimate}
      isApplied={activeEstimateGrams !== null}
      onApplyEstimateGrams={onApplyEstimateGrams}
    />
  </View>
);

/**
 * Decoupled Hand Measurement Portion Widget (Batch 5 — Shadow Mode only).
 *
 * - Normal Mode: interactive estimator with instant toggle to standard grams.
 * - Control/Customization Mode: registered in `builtInRegistry.ts` as
 *   `nutrition.hand_portion_widget` so users can move, resize, hide, replace,
 *   or remove it without affecting standard meal logging.
 * - Zero hardcoded strings (strict i18n + RTL/LTR + adaptive screen sizing).
 */
export const HandPortionWidget: React.FC<HandPortionWidgetProps> = ({
  food,
  measurements,
  session: sessionProp,
  onSessionChange,
  activeEstimateGrams,
  onApplyEstimateGrams,
  onSwitchToGrams,
  size = "full",
  testID = "hand-portion-widget",
}) => {
  const chrome = useHandPortionChrome(size);
  const sessionController = useHandPortionSessionController({
    sessionProp,
    onSessionChange,
  });
  const selection = useHandPortionSelectionState(food.id);
  const estimate = useHandPortionEstimate({
    food,
    measurements,
    activeSession: sessionController.activeSession,
    quantity: selection.quantity,
    prepState: selection.prepState,
    handSide: selection.handSide,
    secondaryConfirmed: selection.secondaryConfirmed,
  });
  if (!isEligibleHandPortionEstimate(estimate)) {
    return (
      <HandPortionExcludedNotice
        estimate={estimate}
        testID={testID}
        cardPadding={chrome.cardPadding}
      />
    );
  }
  return (
    <HandPortionContent
      estimate={estimate}
      activeSession={sessionController.activeSession}
      commitSessionUpdate={sessionController.commitSessionUpdate}
      selection={selection}
      foodId={food.id}
      activeEstimateGrams={activeEstimateGrams}
      onApplyEstimateGrams={onApplyEstimateGrams}
      onSwitchToGrams={onSwitchToGrams}
      testID={testID}
      chrome={chrome}
    />
  );
};

export default HandPortionWidget;
