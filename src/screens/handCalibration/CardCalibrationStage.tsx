import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { HandCalibrationSession } from "@/src/types/handCalibration";
import { INTERACTION_DEFAULTS } from "@/src/utils/handCalibration";
import {
  useCardCalibrationController,
  type CardCalibrationController,
} from "./cardCalibrationController";
import {
  CardAdvancedOptionsPanel,
  CardContextualNotices,
  CardStageSurface,
  CardTemplateSizeControls,
  CardTouchCaptureControls,
} from "./CardCalibrationSections";
import { buildCardStageHint } from "./stageHints";

export interface CardCalibrationStageProps {
  session: HandCalibrationSession;
  splitMode: boolean;
  onSelectMethod: (
    method: "card_template" | "card_touch" | "device" | "non_standard_card",
  ) => void;
  onTogglePivotLock: () => void;
  onRotate90: () => void;
  onTuneCardMm: (deltaMm: number, aspectLock: boolean) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  onSwitchToTemplate: () => void;
  onApplyTouchCalibration: (
    pxPerMmX: number,
    pxPerMmY: number,
    edgeBowFlag: boolean,
  ) => void;
  onUndo: () => void;
  canUndo: boolean;
}

export {
  buildCardStageHint,
  useCardCalibrationController,
  type CardCalibrationController,
};

export const CardCalibrationStage: React.FC<CardCalibrationStageProps> = (
  props,
) => {
  const { t } = useTranslation();
  const ctrl = useCardCalibrationController(props);
  const hint = buildCardStageHint(
    ctrl.screen.method,
    INTERACTION_DEFAULTS.dwellMs,
  );

  return (
    <View className={props.splitMode ? "gap-3" : "gap-4"}>
      <Text className="text-xs leading-5 text-neutral-600 dark:text-neutral-400">
        {hint.params ? t(hint.key, hint.params) : t(hint.key)}
      </Text>

      <CardStageSurface ctrl={ctrl} />
      <CardContextualNotices ctrl={ctrl} />

      {ctrl.screen.method === "card_touch" ? (
        <CardTouchCaptureControls ctrl={ctrl} />
      ) : (
        <CardTemplateSizeControls ctrl={ctrl} />
      )}

      <CardAdvancedOptionsPanel ctrl={ctrl} />
    </View>
  );
};

export default CardCalibrationStage;
