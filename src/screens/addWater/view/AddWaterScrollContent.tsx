import type { Animated } from "react-native";
import { ScrollView } from "react-native";
import type { useAddWaterViewData } from "./useAddWaterViewData";
import type { useHeroDrag } from "./useHeroDrag";
import type { useWaterLoggingDraft } from "../useWaterLoggingDraft";
import { AddWaterHeroBlock } from "./AddWaterHeroBlock";
import { ManualInputSection } from "./ManualInputSection";
import { MultistageGuidance } from "./MultistageGuidance";
import { OverflowWarning } from "./OverflowWarning";
import { RestoreFeedbackBanner } from "./RestoreFeedbackBanner";
import { TopBar } from "./TopBar";
import { VesselsStrip } from "./VesselsStrip";

export function AddWaterScrollContent({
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
  sideGlyphSize,
  cupWidth,
  onTogglePin,
  onOpenCustomize,
  onSelectSide,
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
  sideGlyphSize: number;
  cupWidth: number;
  onTogglePin: () => void;
  onOpenCustomize: () => void;
  onSelectSide: (vesselId: string) => void;
}) {
  return (
    <ScrollView
      scrollEnabled={!drag.isDraggingHero}
      contentContainerStyle={{ paddingBottom: 16, flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      className="z-10 flex-1 px-4 pt-1"
    >
      <TopBar
        unit={draft.unit}
        unitLabel={derived.unitLabel}
        onSelectUnit={draft.setUnit}
      />
      {draft.restoreFeedbackVisible ? (
        <RestoreFeedbackBanner
          isDark={isDark}
          onDismiss={draft.dismissRestoreFeedback}
        />
      ) : null}
      {draft.isOverflowActive ? (
        <OverflowWarning
          isDark={isDark}
          formattedCurrentAmount={derived.formattedCurrentAmount}
          cooldownActive={draft.cooldownActive}
          cooldownSecondsDisplay={derived.cooldownSecondsDisplay}
        />
      ) : null}
      <AddWaterHeroBlock
        draft={draft}
        derived={derived}
        drag={drag}
        bounceAnim={bounceAnim}
        triggerBounce={triggerBounce}
        customizeOpen={customizeOpen}
        isDark={isDark}
        isRTL={isRTL}
        isWeb={isWeb}
        isHeroPinned={isHeroPinned}
        heroCapacityLabel={heroCapacityLabel}
        heroGlyphSize={heroGlyphSize}
        onTogglePin={onTogglePin}
        onOpenCustomize={onOpenCustomize}
      />
      <ManualInputSection
        isDark={isDark}
        validationError={draft.validationError}
        isOverflowActive={draft.isOverflowActive}
        manualInputText={draft.manualInputText}
        onChangeText={draft.handleManualInputChange}
        unitLabel={derived.unitLabel}
        autoSwap={draft.autoSwap}
        autoSwapReasonText={derived.autoSwapReasonText}
        heroLabel={derived.heroLabel}
        previousVesselLabel={derived.previousVesselLabel}
        onRevertAutoSwap={draft.revertAutoSwap}
        boundaryState={draft.boundaryState}
      />
      {!draft.isOverflowActive ? (
        <VesselsStrip
          orderedLayout={draft.orderedLayout}
          heroVessel={draft.heroVessel}
          heroShape={draft.heroShape}
          heroLabel={derived.heroLabel}
          pinnedVesselId={draft.pinnedVesselId}
          fillRatio={draft.fillRatio}
          isDark={isDark}
          isRTL={isRTL}
          unit={draft.unit}
          unitLabel={derived.unitLabel}
          sideGlyphSize={sideGlyphSize}
          cupWidth={cupWidth}
          getVesselShape={draft.getVesselShape}
          onSelectSide={onSelectSide}
        />
      ) : null}
      <MultistageGuidance isDark={isDark} />
    </ScrollView>
  );
}
