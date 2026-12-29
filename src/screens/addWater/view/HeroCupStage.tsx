import { Animated, View } from "react-native";
import type { WaterDisplayUnit, WaterVesselPreset } from "../waterLoggingLogic";
import type { VesselShapeConfig } from "../waterVesselCustomization";
import type { StartBadgeConfig } from "./helpers";
import { HeroDragSurface } from "./HeroDragSurface";
import { HeroHeader } from "./HeroHeader";
import { HeroReadout } from "./HeroReadout";
import { HeroScaleRuler } from "./HeroScaleRuler";
import type { useHeroDrag } from "./useHeroDrag";

interface ScaleTick {
  ratio: number;
  ml: number;
}

export function HeroCupStage({
  heroVessel,
  heroShape,
  heroLabel,
  isHeroPinned,
  startBadgeConfig,
  customizeOpen,
  isDark,
  isRTL,
  isWeb,
  isOverflowActive,
  bounceAnim,
  triggerBounce,
  drag,
  fillRatio,
  formattedCurrentAmount,
  fillPercent,
  heroCapacityLabel,
  heroGlyphSize,
  unit,
  unitLabel,
  scaleTicks,
  onTogglePin,
  onOpenCustomize,
}: {
  heroVessel: WaterVesselPreset;
  heroShape: VesselShapeConfig;
  heroLabel: string;
  isHeroPinned: boolean;
  startBadgeConfig: StartBadgeConfig | null;
  customizeOpen: boolean;
  isDark: boolean;
  isRTL: boolean;
  isWeb: boolean;
  isOverflowActive: boolean;
  bounceAnim: Animated.Value;
  triggerBounce: () => void;
  drag: ReturnType<typeof useHeroDrag>;
  fillRatio: number;
  formattedCurrentAmount: string;
  fillPercent: number;
  heroCapacityLabel: string;
  heroGlyphSize: number;
  unit: WaterDisplayUnit;
  unitLabel: string;
  scaleTicks: ScaleTick[];
  onTogglePin: () => void;
  onOpenCustomize: () => void;
}) {
  return (
    <View testID="add-water-cups-stage" className="items-center pt-1">
      <HeroHeader
        heroLabel={heroLabel}
        isHeroPinned={isHeroPinned}
        customizeOpen={customizeOpen}
        isDark={isDark}
        startBadgeConfig={startBadgeConfig}
        onTogglePin={onTogglePin}
        onOpenCustomize={onOpenCustomize}
      />
      <Animated.View
        testID="add-water-hero-cup"
        accessible={false}
        style={{ transform: [{ scale: bounceAnim }] }}
        className="mt-1 w-full items-center"
      >
        <HeroDragSurface
          drag={drag}
          heroVessel={heroVessel}
          heroShape={heroShape}
          heroLabel={heroLabel}
          formattedCurrentAmount={formattedCurrentAmount}
          heroCapacityLabel={heroCapacityLabel}
          heroGlyphSize={heroGlyphSize}
          fillRatio={fillRatio}
          isDark={isDark}
          isRTL={isRTL}
          isWeb={isWeb}
          isOverflowActive={isOverflowActive}
          triggerBounce={triggerBounce}
        />
        <HeroReadout
          formattedCurrentAmount={formattedCurrentAmount}
          fillPercent={fillPercent}
          heroCapacityLabel={heroCapacityLabel}
        />
      </Animated.View>
      <HeroScaleRuler
        scaleTicks={scaleTicks}
        unit={unit}
        heroVesselId={heroVessel.id}
        capacityMl={heroVessel.capacityMl}
      />
    </View>
  );
}
