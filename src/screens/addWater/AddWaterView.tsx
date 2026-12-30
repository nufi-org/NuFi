import React, { useCallback, useState } from "react";
import { KeyboardAvoidingView, Platform } from "react-native";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import { VesselCustomizeStudio } from "./VesselCustomizeStudio";
import { WaterOverflowOverlay } from "./WaterVesselGlyph";
import { formatVolumeLabel } from "./waterLoggingLogic";
import { useWaterLoggingDraft } from "./useWaterLoggingDraft";
import { AddWaterScrollContent } from "./view/AddWaterScrollContent";
import { BottomActionDock } from "./view/BottomActionDock";
import { useAddWaterViewData } from "./view/useAddWaterViewData";
import { useHeroBounce } from "./view/useHeroBounce";
import { useHeroDrag } from "./view/useHeroDrag";

export interface AddWaterSubmitPayload {
  amount: number;
  vesselId: string;
}

export interface AddWaterViewProps {
  isWeb?: boolean;
  onSave: (payload: AddWaterSubmitPayload) => void;
  onCancel?: () => void;
}

export const AddWaterView: React.FC<AddWaterViewProps> = ({
  isWeb = false,
  onSave,
}) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const { responsiveSize } = useProportionalScale();
  const draft = useWaterLoggingDraft({ isRTL });
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const { bounceAnim, triggerBounce } = useHeroBounce();
  const derived = useAddWaterViewData({
    t,
    isRTL,
    vessels: draft.vessels,
    heroVessel: draft.heroVessel,
    heroSelectionSource: draft.heroSelectionSource,
    unit: draft.unit,
    volumeMl: draft.volumeMl,
    fillRatio: draft.fillRatio,
    autoSwap: draft.autoSwap,
    cooldownRemainingMs: draft.cooldownRemainingMs,
  });
  const drag = useHeroDrag({
    capacityMl: draft.heroVessel.capacityMl,
    maxAllowedMl: derived.maxPresetMl,
    onDragVolumeMl: draft.handleDragVolumeMl,
    isWeb, vessels: draft.vessels, heroVesselId: draft.heroVessel.id,
    isRTL, onCommitCupSwitch: draft.commitDragCupSwitch,
  });
  const heroCapacityLabel = formatVolumeLabel(
    draft.heroVessel.capacityMl,
    draft.unit,
    derived.unitLabel,
    isRTL,
  );
  const isHeroPinned = draft.pinnedVesselId === draft.heroVessel.id;
  const heroGlyphSize = responsiveSize(134, { min: 116, max: 172 });
  const sideGlyphSize = responsiveSize(28, { min: 24, max: 34 });
  const cupWidth = responsiveSize(78, { min: 72, max: 86 });
  const actionMinHeight = responsiveSize(46, { min: 44, max: 52 });
  const handleOpenCustomize = useCallback(() => {
    setCustomizeOpen(true);
  }, []);
  const handleSavePress = () => {
    if (!draft.canSave) return;
    draft.markLogSucceeded(draft.heroVessel.id, draft.volumeMl);
    onSave({ amount: draft.volumeMl, vesselId: draft.heroVessel.id });
  };
  const handleSelectSide = (vesselId: string) => {
    draft.selectSideVessel(vesselId);
    triggerBounce();
  };
  const handleFillHero = () => {
    draft.fillHeroCup();
    triggerBounce();
  };
  const handleTogglePin = () =>
    draft.togglePinPreferredVessel(draft.heroVessel.id);
  const handleCloseCustomize = () => setCustomizeOpen(false);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ direction: isRTL ? "rtl" : "ltr" }}
      className="relative flex-1 bg-white dark:bg-zinc-950"
    >
      <WaterOverflowOverlay visible={draft.isOverflowActive} isDark={isDark} />
      <AddWaterScrollContent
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
        sideGlyphSize={sideGlyphSize}
        cupWidth={cupWidth}
        onTogglePin={handleTogglePin}
        onOpenCustomize={handleOpenCustomize}
        onSelectSide={handleSelectSide}
      />
      <BottomActionDock
        cooldownActive={draft.cooldownActive}
        canSave={draft.canSave}
        actionMinHeight={actionMinHeight}
        cooldownSecondsDisplay={derived.cooldownSecondsDisplay}
        volumeMl={draft.volumeMl}
        formattedCurrentAmount={derived.formattedCurrentAmount}
        onUndoOrCancel={draft.undoOrCancelRestore}
        onFillHero={handleFillHero}
        onSave={handleSavePress}
      />
      {customizeOpen ? (
        <VesselCustomizeStudio
          visible
          onClose={handleCloseCustomize}
          sourceVessel={draft.heroVessel}
          sourceShape={draft.heroShape}
          unit={draft.unit}
          unitLabel={derived.unitLabel}
          isDark={isDark}
          isRTL={isRTL}
          isSourcePinned={isHeroPinned}
          onCreateCustomVessel={draft.createCustomVessel}
          onUpdateCustomVessel={draft.updateCustomVessel}
          onDeleteCustomVessel={draft.deleteCustomVessel}
          onTogglePinPreferred={draft.togglePinPreferredVessel}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
};
