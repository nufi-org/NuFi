import type { ActivityLevelKey } from "@/src/utils/measurementUnits";
import React from "react";
import { View } from "react-native";
import {
  ActivityLevelSummary,
  ActivitySliderHeader,
  ActivitySliderTrack,
} from "./ActivityLevelSliderParts";
import { useActivityLevelSlider } from "./useActivityLevelSlider";

type ActivityLevelSliderProps = {
  value: ActivityLevelKey;
  onChange: (nextLevel: ActivityLevelKey) => void;
};

const ActivityLevelSlider = ({ value, onChange }: ActivityLevelSliderProps) => {
  const slider = useActivityLevelSlider({ value, onChange });

  return (
    <View className="gap-2 rounded-2xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-gray-900/60">
      <ActivitySliderHeader />

      {/* Forced LTR track so dragging right always represents higher activity */}
      <View style={{ direction: "ltr" }}>
        <ActivitySliderTrack
          geometry={{
            trackWidth: slider.trackWidth,
            usableTrackWidth: slider.usableTrackWidth,
            progressRatio: slider.progressRatio,
            thumbCenterX: slider.thumbCenterX,
            selectedIndex: slider.selectedIndex,
            maxIndex: slider.maxIndex,
          }}
          value={value}
          onSelect={onChange}
          onLayout={slider.handleLayout}
          onResponderGrant={slider.handleResponderGrant}
          onResponderMove={slider.handleResponderMove}
        />
      </View>

      <ActivityLevelSummary value={value} />
    </View>
  );
};

export default ActivityLevelSlider;
