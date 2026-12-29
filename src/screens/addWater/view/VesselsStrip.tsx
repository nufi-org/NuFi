import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type {
  OrderedVesselLayout,
  WaterDisplayUnit,
  WaterVesselId,
  WaterVesselPreset,
} from "../waterLoggingLogic";
import type { VesselShapeConfig } from "../waterVesselCustomization";
import { CenterHeroMarker } from "./CenterHeroMarker";
import { SideVesselCup } from "./SideVesselCup";

export function VesselsStrip({
  orderedLayout,
  heroVessel,
  heroShape,
  heroLabel,
  pinnedVesselId,
  fillRatio,
  isDark,
  isRTL,
  unit,
  unitLabel,
  sideGlyphSize,
  cupWidth,
  getVesselShape,
  onSelectSide,
}: {
  orderedLayout: OrderedVesselLayout;
  heroVessel: WaterVesselPreset;
  heroShape: VesselShapeConfig;
  heroLabel: string;
  pinnedVesselId: WaterVesselId | null;
  fillRatio: number;
  isDark: boolean;
  isRTL: boolean;
  unit: WaterDisplayUnit;
  unitLabel: string;
  sideGlyphSize: number;
  cupWidth: number;
  getVesselShape: (vesselId: WaterVesselId) => VesselShapeConfig;
  onSelectSide: (vesselId: WaterVesselId) => void;
}) {
  const { t } = useTranslation();
  const renderCup = (vessel: WaterVesselPreset) => (
    <SideVesselCup
      key={vessel.id}
      vessel={vessel}
      isPinned={pinnedVesselId === vessel.id}
      isDark={isDark}
      isRTL={isRTL}
      unit={unit}
      unitLabel={unitLabel}
      sideGlyphSize={sideGlyphSize}
      cupWidth={cupWidth}
      shape={getVesselShape(vessel.id)}
      onSelect={onSelectSide}
    />
  );
  return (
    <View
      testID="add-water-side-strip"
      accessibilityLabel={t("home.addWater.labels.vesselsListLabel")}
      className="mt-2.5 w-full flex-row flex-wrap items-stretch justify-center gap-1.5"
    >
      {orderedLayout.startSide.map(renderCup)}
      <CenterHeroMarker
        heroVessel={heroVessel}
        heroShape={heroShape}
        heroLabel={heroLabel}
        fillRatio={fillRatio}
        isDark={isDark}
        isRTL={isRTL}
        unit={unit}
        unitLabel={unitLabel}
        sideGlyphSize={sideGlyphSize}
        cupWidth={cupWidth}
      />
      {orderedLayout.endSide.map(renderCup)}
    </View>
  );
}
