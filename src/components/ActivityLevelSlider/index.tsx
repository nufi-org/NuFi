import {
  ACTIVITY_LEVELS,
  type ActivityLevelKey,
} from "@/src/utils/measurementUnits";
import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type GestureResponderEvent,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";

type ActivityLevelSliderProps = {
  value: ActivityLevelKey;
  onChange: (nextLevel: ActivityLevelKey) => void;
};

const HORIZONTAL_PADDING = 12;

const ActivityLevelSlider = ({ value, onChange }: ActivityLevelSliderProps) => {
  const { t } = useTranslation();
  const [trackWidth, setTrackWidth] = useState(0);
  const trackWidthRef = useRef(0);
  const startLocationXRef = useRef(0);
  const startPageXRef = useRef(0);

  const selectedIndex = useMemo(() => {
    const idx = ACTIVITY_LEVELS.findIndex((item) => item.key === value);
    return idx >= 0 ? idx : 2;
  }, [value]);

  const maxIndex = ACTIVITY_LEVELS.length - 1;

  const commitFromX = (rawX: number) => {
    const usableWidth = Math.max(
      1,
      trackWidthRef.current - HORIZONTAL_PADDING * 2,
    );
    const clampedX = Math.min(
      usableWidth,
      Math.max(0, rawX - HORIZONTAL_PADDING),
    );
    const ratio = clampedX / usableWidth;
    const nextIndex = Math.min(
      maxIndex,
      Math.max(0, Math.round(ratio * maxIndex)),
    );
    const nextOption = ACTIVITY_LEVELS[nextIndex];
    if (nextOption && nextOption.key !== value) {
      onChange(nextOption.key);
    }
  };

  const handleResponderGrant = (event: GestureResponderEvent) => {
    const locationX = event.nativeEvent.locationX ?? 0;
    const pageX = event.nativeEvent.pageX ?? 0;
    startLocationXRef.current = locationX;
    startPageXRef.current = pageX;
    commitFromX(locationX);
  };

  const handleResponderMove = (event: GestureResponderEvent) => {
    const pageX = event.nativeEvent.pageX;
    if (typeof pageX === "number") {
      const dx = pageX - startPageXRef.current;
      commitFromX(startLocationXRef.current + dx);
      return;
    }
    commitFromX(event.nativeEvent.locationX ?? startLocationXRef.current);
  };

  const progressRatio = maxIndex > 0 ? selectedIndex / maxIndex : 0;
  const usableTrackWidth = Math.max(0, trackWidth - HORIZONTAL_PADDING * 2);
  const thumbCenterX = HORIZONTAL_PADDING + progressRatio * usableTrackWidth;

  return (
    <View className="gap-2 rounded-2xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-gray-900/60">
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

      {/* Forced LTR track so dragging right always represents higher activity */}
      <View style={{ direction: "ltr" }}>
        <View
          onLayout={(event) => {
            const width = event.nativeEvent.layout.width;
            trackWidthRef.current = width;
            setTrackWidth(width);
          }}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={handleResponderGrant}
          onResponderMove={handleResponderMove}
          style={[
            { height: 34, justifyContent: "center" },
            Platform.OS === "web"
              ? ({ cursor: "pointer", userSelect: "none" } as any)
              : null,
          ]}
        >
          {/* Background track */}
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

          {/* Active emerald track fill */}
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

          {/* Discrete stop dots */}
          {trackWidth > 0 &&
            ACTIVITY_LEVELS.map((level, index) => {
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

          {/* Draggable thumb */}
          {trackWidth > 0 && (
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
          )}
        </View>

        {/* Tappable stop labels */}
        <View className="flex-row justify-between px-0.5 pt-0.5">
          {ACTIVITY_LEVELS.map((level, index) => {
            const isSelected = index === selectedIndex;
            return (
              <Pressable
                key={level.key}
                onPress={() => {
                  if (level.key !== value) onChange(level.key);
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
      </View>

      {/* Clear contextual sentence describing the active selection */}
      <View className="rounded-xl border border-emerald-200/80 bg-emerald-50/90 px-3 py-2 dark:border-emerald-800/50 dark:bg-emerald-950/30">
        <Text className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
          {t(`onboarding.activity.levels.${value}.title`)}
        </Text>
        <Text className="mt-0.5 text-[11px] leading-4 text-emerald-700 dark:text-emerald-300">
          {t(`onboarding.activity.levels.${value}.description`)}
        </Text>
      </View>
    </View>
  );
};

export default ActivityLevelSlider;
