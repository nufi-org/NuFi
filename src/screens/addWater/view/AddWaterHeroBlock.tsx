import type { Animated } from "react-native";
import type { useAddWaterViewData } from "./useAddWaterViewData";
import type { useHeroDrag } from "./useHeroDrag";
import type { useWaterLoggingDraft } from "../useWaterLoggingDraft";
import { HeroCupStage } from "./HeroCupStage";

export function AddWaterHeroBlock({
  draft,
  derived,
  drag,
  bounceAnim,
  triggerBounce,
  customizeOpen,
  isDark,
  isRTL,
  isWeb,
  isHeroPinned,
  heroCapacityLabel,
  heroGlyphSize,
  onTogglePin,
  onOpenCustomize,
}: {
  draft: ReturnType<typeof useWaterLoggingDraft>;
  derived: ReturnType<typeof useAddWaterViewData>;
  drag: ReturnType<typeof useHeroDrag>;
  bounceAnim: Animated.Value;
  triggerBounce: () => void;
  customizeOpen: boolean;
  isDark: boolean;
  isRTL: boolean;
  isWeb: boolean;
  isHeroPinned: boolean;
  heroCapacityLabel: string;
  heroGlyphSize: number;
  onTogglePin: () => void;
  onOpenCustomize: () => void;
}) {
  if (draft.isOverflowActive) return null;
  return (
    <HeroCupStage
      heroVessel={draft.heroVessel}
      heroShape={draft.heroShape}
      heroLabel={derived.heroLabel}
      isHeroPinned={isHeroPinned}
      startBadgeConfig={derived.startBadgeConfig}
      customizeOpen={customizeOpen}
      isDark={isDark}
      isRTL={isRTL}
      isWeb={isWeb}
      isOverflowActive={draft.isOverflowActive}
      bounceAnim={bounceAnim}
      triggerBounce={triggerBounce}
      drag={drag}
      fillRatio={draft.fillRatio}
      formattedCurrentAmount={derived.formattedCurrentAmount}
      fillPercent={derived.fillPercent}
      heroCapacityLabel={heroCapacityLabel}
      heroGlyphSize={heroGlyphSize}
      unit={draft.unit}
      unitLabel={derived.unitLabel}
      scaleTicks={derived.scaleTicks}
      onTogglePin={onTogglePin}
      onOpenCustomize={onOpenCustomize}
    />
  );
}
