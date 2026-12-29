import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { WaterVesselGlyph } from "../WaterVesselGlyph";
import {
  formatVolumeLabel,
  type WaterDisplayUnit,
  type WaterVesselPreset,
} from "../waterLoggingLogic";
import type { VesselShapeConfig } from "../waterVesselCustomization";
import { resolveSideCupTone, resolveVesselLabel } from "./helpers";

export function SideVesselCup({
  vessel,
  isPinned,
  isDark,
  isRTL,
  unit,
  unitLabel,
  sideGlyphSize,
  cupWidth,
  shape,
  onSelect,
}: {
  vessel: WaterVesselPreset;
  isPinned: boolean;
  isDark: boolean;
  isRTL: boolean;
  unit: WaterDisplayUnit;
  unitLabel: string;
  sideGlyphSize: number;
  cupWidth: number;
  shape: VesselShapeConfig;
  onSelect: (vesselId: WaterVesselPreset["id"]) => void;
}) {
  const { t } = useTranslation();
  const capText = formatVolumeLabel(vessel.capacityMl, unit, unitLabel, isRTL);
  const vesselName = resolveVesselLabel(t, vessel);
  const tone = resolveSideCupTone(isPinned, Boolean(vessel.isCustom));
  return (
    <Pressable
      testID={`add-water-side-cup-${vessel.id}`}
      accessibilityRole="button"
      accessibilityLabel={t("home.addWater.labels.sideCupA11y", {
        vessel: vesselName,
        capacity: capText,
      })}
      onPress={() => onSelect(vessel.id)}
      className={`relative items-center justify-center rounded-2xl px-1.5 py-1.5 active:scale-95 ${tone}`}
      style={{ width: cupWidth }}
    >
      {vessel.isCustom ? (
        <View
          testID={`add-water-custom-dot-${vessel.id}`}
          className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-indigo-500"
        />
      ) : null}
      <WaterVesselGlyph
        idSuffix={vessel.id}
        silhouette={vessel.silhouette}
        shape={shape}
        fillRatio={0.34}
        size={sideGlyphSize}
        isDark={isDark}
        isRTL={isRTL}
      />
      <Text
        numberOfLines={1}
        className="mt-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-200"
      >
        {vesselName}
      </Text>
      <Text
        style={{ fontVariant: ["tabular-nums"] }}
        className="text-[10px] font-bold text-sky-700 dark:text-sky-300"
      >
        {capText}
      </Text>
    </Pressable>
  );
}
