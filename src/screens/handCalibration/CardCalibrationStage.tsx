import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { HandCalibrationSession } from "@/src/types/handCalibration";
import { INTERACTION_DEFAULTS } from "@/src/utils/handCalibration";
import { useCardCalibrationController } from "./cardCalibrationGestures";
import {
  CardAdvancedOptionsPanel,
  CardContextualNotices,
  CardStageSurface,
  CardTemplateSizeControls,
  CardTouchCaptureControls,
} from "./CardCalibrationSections";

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

export const CardCalibrationStage: React.FC<CardCalibrationStageProps> = (
  props,
) => {
  const { t } = useTranslation();
  const ctrl = useCardCalibrationController(props);

  return (
    <View className={props.splitMode ? "gap-3" : "gap-4"}>
      <Text className="text-xs leading-5 text-neutral-600 dark:text-neutral-400">
        {ctrl.screen.method === "card_touch"
          ? t("handCalibration.calibration.touchHint", {
              ms: INTERACTION_DEFAULTS.dwellMs,
            })
          : t("handCalibration.flow.screenStepHint")}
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
