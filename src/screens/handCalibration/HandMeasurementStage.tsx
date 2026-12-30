import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ResizableHandSilhouette } from "./ResizableHandSilhouette";
import { HandPrecisionPanel } from "./HandPrecisionPanels";
import {
  FineTunePair,
  MetricReadoutRow,
  StatColumn,
  UndoButton,
  useHandMeasurementController,
  type HandMeasurementStageProps,
} from "./measurementControls";

export {
  FineTunePair,
  MetricReadoutRow,
  StatColumn,
  UndoButton,
  type HandMeasurementStageProps,
};

export const HandMeasurementStage: React.FC<HandMeasurementStageProps> = (
  props,
) => {
  const ctrl = useHandMeasurementController(props);
  const { handMetrics, t, isDark } = ctrl;

  return (
    <View className="gap-4">
      {handMetrics.consistencyWarning ? (
        <View className="flex-row items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-800/50 dark:bg-amber-950/30">
          <Ionicons
            name="warning-outline"
            size={18}
            color={isDark ? "#fbbf24" : "#b45309"}
          />
          <Text className="flex-1 text-xs font-medium text-amber-800 dark:text-amber-300">
            {t(
              `handCalibration.measurement.consistencyWarnings.${handMetrics.consistencyWarning.code}`,
            )}
          </Text>
        </View>
      ) : null}

      <ResizableHandSilhouette
        session={props.session}
        splitMode={props.splitMode}
        isRtl={ctrl.isRtl}
        shapeKind={ctrl.shapeKind}
        onApplySilhouetteScale={ctrl.handleShapeScale}
        onThumbNudgeMm={props.onUpdateThumbLengthMm}
        onGestureStart={props.onGestureStart}
        onGestureEnd={props.onGestureEnd}
        onQuickToggleHand={props.onQuickToggleHand}
      />

      <View className="border-t border-neutral-200 pt-2 dark:border-neutral-800">
        <View className="flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: ctrl.showPrecisionModes }}
            onPress={ctrl.togglePrecisionModes}
            className="min-h-[44px] flex-1 flex-row items-center justify-between rounded-xl px-1"
          >
            <Text className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {t("handCalibration.flow.precisionFineTuneToggle")}
            </Text>
            <Ionicons
              name={ctrl.showPrecisionModes ? "chevron-up" : "chevron-down"}
              size={18}
              color={isDark ? "#a3a3a3" : "#525252"}
            />
          </Pressable>
          <UndoButton
            label={t("handCalibration.measurement.undo")}
            disabled={!props.canUndo}
            onPress={props.onUndo}
          />
        </View>

        {ctrl.showPrecisionModes ? <HandPrecisionPanel ctrl={ctrl} /> : null}
      </View>
    </View>
  );
};

export default HandMeasurementStage;
