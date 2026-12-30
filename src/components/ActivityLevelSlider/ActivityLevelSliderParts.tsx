import { ACTIVITY_LEVELS, type ActivityLevelKey } from "@/src/utils/measurementUnits";
import Ionicons from "@expo/vector-icons/Ionicons";
import React from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  Pressable,
  Text,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from "react-native";
import { ACTIVITY_SLIDER_HORIZONTAL_PADDING as HORIZONTAL_PADDING } from "./useActivityLevelSlider";

const alwaysTrue = () => true;
const rejectTermination = () => false;

const webTrackStyle = (): ViewStyle | undefined => {
  if (Platform.OS !== "web") return undefined;
  return { cursor: "pointer", userSelect: "none" } as ViewStyle;
};

export const ActivitySliderHeader = () => {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center justify-between gap-2">
      <View className="flex-row items-center gap-1.5">
        <Ionicons name="walk-outline" size={16} color="#10B981" />
        <Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">
          {t("onboarding.activity.title")}
        </Text>
      </View>
      <Text className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
        {t("onboarding.activity.dragHint")}
      </Text>
    </View>
  );
};

const ActivityTrackFill = ({
  usableTrackWidth,
  progressRatio,
}: {
  usableTrackWidth: number;
  progressRatio: number;
}) => (
  <View
    style={{
      position: "absolute",
      left: HORIZONTAL_PADDING,
      width: usableTrackWidth * progressRatio,
      height: 6,
      borderRadius: 999,
      pointerEvents: "none",
    }}
    className="bg-emerald-500"
  />
);

const ActivityStopDots = ({
  trackWidth,
  usableTrackWidth,
  selectedIndex,
  maxIndex,
}: {
  trackWidth: number;
  usableTrackWidth: number;
  selectedIndex: number;
  maxIndex: number;
}) => {
  if (trackWidth <= 0) return null;
  return (
    <>
      {ACTIVITY_LEVELS.map((level, index) => {
        const dotLeft =
          HORIZONTAL_PADDING + (index / maxIndex) * usableTrackWidth - 5;
        const isReached = index <= selectedIndex;
        return (
          <View
            key={level.key}
            style={{
              position: "absolute",
              left: dotLeft,
              width: 10,
              height: 10,
              borderRadius: 999,
              pointerEvents: "none",
            }}
            className={
              isReached
                ? "bg-emerald-500"
                : "border border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-800"
            }
          />
        );
      })}
    </>
  );
};

const ActivitySliderThumb = ({ thumbCenterX }: { thumbCenterX: number }) => (
  <View
    style={{
      position: "absolute",
      left: thumbCenterX - 12,
      width: 24,
      height: 24,
      borderRadius: 999,
      alignItems: "center",
      justifyContent: "center",
      pointerEvents: "none",
    }}
    className="border-2 border-white bg-emerald-600 shadow-sm dark:border-gray-900 dark:bg-emerald-500"
  >
    <View className="h-2 w-2 rounded-full bg-white" />
  </View>
);

const ActivityStopLabels = ({
  selectedIndex,
  value,
  onSelect,
}: {
  selectedIndex: number;
  value: ActivityLevelKey;
  onSelect: (nextLevel: ActivityLevelKey) => void;
}) => {
  const { t } = useTranslation();
  return (
    <View className="flex-row justify-between px-0.5 pt-0.5">
      {ACTIVITY_LEVELS.map((level, index) => {
        const isSelected = index === selectedIndex;
        return (
          <Pressable
            key={level.key}
            onPress={() => {
              if (level.key !== value) onSelect(level.key);
            }}
            className="flex-1 items-center py-0.5"
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              className={`text-center text-[10px] ${
                isSelected
                  ? "font-bold text-emerald-700 dark:text-emerald-300"
                  : "font-medium text-gray-500 dark:text-gray-400"
              }`}
            >
              {t(`onboarding.activity.levels.${level.key}.shortLabel`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

export const ActivitySliderTrack = ({
  geometry,
  value,
  onSelect,
  onLayout,
  onResponderGrant,
  onResponderMove,
}: {
  geometry: {
    trackWidth: number;
    usableTrackWidth: number;
    progressRatio: number;
    thumbCenterX: number;
    selectedIndex: number;
    maxIndex: number;
  };
  value: ActivityLevelKey;
  onSelect: (nextLevel: ActivityLevelKey) => void;
  onLayout: (width: number) => void;
  onResponderGrant: (event: GestureResponderEvent) => void;
  onResponderMove: (event: GestureResponderEvent) => void;
}) => (
  <View>
    <View
      onLayout={(event) => onLayout(event.nativeEvent.layout.width)}
      onStartShouldSetResponder={alwaysTrue}
      onMoveShouldSetResponder={alwaysTrue}
      onResponderTerminationRequest={rejectTermination}
      onResponderGrant={onResponderGrant}
      onResponderMove={onResponderMove}
      style={[{ height: 34, justifyContent: "center" }, webTrackStyle()]}
    >
      <View
        style={{
          position: "absolute",
          left: HORIZONTAL_PADDING,
          right: HORIZONTAL_PADDING,
          height: 6,
          borderRadius: 999,
          pointerEvents: "none",
        }}
        className="bg-gray-200 dark:bg-gray-700"
      />
      <ActivityTrackFill
        usableTrackWidth={geometry.usableTrackWidth}
        progressRatio={geometry.progressRatio}
      />
      <ActivityStopDots
        trackWidth={geometry.trackWidth}
        usableTrackWidth={geometry.usableTrackWidth}
        selectedIndex={geometry.selectedIndex}
        maxIndex={geometry.maxIndex}
      />
      {geometry.trackWidth > 0 ? (
        <ActivitySliderThumb thumbCenterX={geometry.thumbCenterX} />
      ) : null}
    </View>
    <ActivityStopLabels
      selectedIndex={geometry.selectedIndex}
      value={value}
      onSelect={onSelect}
    />
  </View>
);

export const ActivityLevelSummary = ({ value }: { value: ActivityLevelKey }) => {
  const { t } = useTranslation();
  return (
    <View className="rounded-xl border border-emerald-200/80 bg-emerald-50/90 px-3 py-2 dark:border-emerald-800/50 dark:bg-emerald-950/30">
      <Text className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
        {t(`onboarding.activity.levels.${value}.title`)}
      </Text>
      <Text className="mt-0.5 text-[11px] leading-4 text-emerald-700 dark:text-emerald-300">
        {t(`onboarding.activity.levels.${value}.description`)}
      </Text>
    </View>
  );
};
