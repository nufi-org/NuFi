import { Text, View } from "react-native";
import { WaterVesselGlyph } from "../WaterVesselGlyph";
import {
  formatVolumeLabel,
  type WaterDisplayUnit,
  type WaterVesselPreset,
} from "../waterLoggingLogic";
import type { VesselShapeConfig } from "../waterVesselCustomization";

export function CenterHeroMarker({
  heroVessel,
  heroShape,
  heroLabel,
  fillRatio,
  isDark,
  isRTL,
  unit,
  unitLabel,
  sideGlyphSize,
  cupWidth,
}: {
  heroVessel: WaterVesselPreset;
  heroShape: VesselShapeConfig;
  heroLabel: string;
  fillRatio: number;
  isDark: boolean;
  isRTL: boolean;
  unit: WaterDisplayUnit;
  unitLabel: string;
  sideGlyphSize: number;
  cupWidth: number;
}) {
  return (
    <View
      testID={`add-water-center-marker-${heroVessel.id}`}
      className="relative items-center justify-center rounded-2xl border-2 border-sky-500 bg-sky-50 px-1.5 py-1.5 dark:border-sky-400 dark:bg-sky-950"
      style={{ width: cupWidth }}
    >
      {heroVessel.isCustom ? (
        <View
          testID={`add-water-custom-dot-${heroVessel.id}`}
          className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-indigo-500"
        />
      ) : null}
      <WaterVesselGlyph
        idSuffix={`center-${heroVessel.id}`}
        silhouette={heroVessel.silhouette}
        shape={heroShape}
        fillRatio={Math.max(0.45, fillRatio)}
        size={sideGlyphSize}
        isDark={isDark}
        isRTL={isRTL}
      />
      <Text
        numberOfLines={1}
        className="mt-0.5 text-[10px] font-extrabold text-sky-900 dark:text-sky-100"
      >
        {heroLabel}
      </Text>
      <Text
        style={{ fontVariant: ["tabular-nums"] }}
        className="text-[10px] font-bold text-sky-700 dark:text-sky-300"
      >
        {formatVolumeLabel(heroVessel.capacityMl, unit, unitLabel, isRTL)}
      </Text>
    </View>
  );
}
