import React from "react";
import { useTranslation } from "react-i18next";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  View,
} from "react-native";
import { useProportionalScale } from "@/src/utils/scaling";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useModalFocusContainment } from "@/src/modes/useModalFocusContainment";
import {
  type WaterDisplayUnit,
  type WaterVesselId,
  type WaterVesselPreset,
  type WaterVesselSilhouette,
} from "./waterLoggingLogic";
import type { VesselShapeConfig } from "./waterVesselCustomization";
import { VesselManualControls } from "./VesselManualControls";
import { VesselStudioCanvas } from "./VesselStudioCanvas";
import {
  VesselStudioFooter,
  VesselStudioHeader,
  VesselTemplatePicker,
} from "./vesselStudioChrome";
import { useVesselStudioController } from "./useVesselStudioController";

export interface VesselCustomizeStudioProps {
  visible: boolean;
  onClose: () => void;
  /** The active vessel that the user tapped "Customize" on. */
  sourceVessel: WaterVesselPreset;
  sourceShape: VesselShapeConfig;
  unit: WaterDisplayUnit;
  unitLabel: string;
  isDark: boolean;
  isRTL: boolean;
  isSourcePinned: boolean;
  onCreateCustomVessel: (input: {
    baseTemplateId: WaterVesselSilhouette;
    name?: string;
    capacityMl: number;
    shape: VesselShapeConfig;
    persist?: boolean;
    selectAsHero?: boolean;
  }) => void;
  onUpdateCustomVessel: (
    vesselId: WaterVesselId,
    patch: {
      baseTemplateId?: WaterVesselSilhouette;
      name?: string;
      capacityMl?: number;
      shape?: VesselShapeConfig;
      persist?: boolean;
    },
  ) => void;
  onDeleteCustomVessel: (vesselId: WaterVesselId) => void;
  onTogglePinPreferred: (vesselId: WaterVesselId) => void;
}

const useStudioInstance = (
  props: VesselCustomizeStudioProps,
  canvasSize: number,
  translate: ReturnType<typeof useTranslation>["t"],
) =>
  useVesselStudioController({
    sourceVessel: props.sourceVessel,
    sourceShape: props.sourceShape,
    canvasSize,
    translate,
    onClose: props.onClose,
    onCreateCustomVessel: props.onCreateCustomVessel,
    onUpdateCustomVessel: props.onUpdateCustomVessel,
    onDeleteCustomVessel: props.onDeleteCustomVessel,
  });

export const VesselCustomizeStudio: React.FC<VesselCustomizeStudioProps> = (
  props,
) => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const tokens = useModeTokens();
  useModalFocusContainment(props.visible, "add-water-customize-studio", props.onClose);
  const canvasSize = responsiveSize(244, { min: 214, max: 280 });
  const controller = useStudioInstance(props, canvasSize, t);
  if (!props.visible) return null;
  return (
    <Modal
      visible={props.visible}
      animationType={tokens.reducedMotion ? "none" : "slide"}
      presentationStyle="fullScreen"
      onRequestClose={props.onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ direction: tokens.direction }}
        className="flex-1 bg-white dark:bg-zinc-950"
      >
        <View
          testID="add-water-customize-studio"
          className="flex-1 bg-white dark:bg-zinc-950"
        >
          <VesselStudioHeader
            isRTL={props.isRTL}
            isDark={props.isDark}
            isEditingExistingCustom={controller.isEditingExistingCustom}
            templateMenuOpen={controller.templateMenuOpen}
            baseLabel={controller.baseLabel}
            onClose={props.onClose}
            onToggleTemplateMenu={() =>
              controller.setTemplateMenuOpen((previous) => !previous)
            }
            translate={t}
          />
          <VesselTemplatePicker
            isOpen={controller.templateMenuOpen}
            selectedTemplateId={controller.draftBaseId}
            isDark={props.isDark}
            isRTL={props.isRTL}
            onSelect={controller.handleSwitchTemplate}
            translate={t}
          />
          <ScrollView
            scrollEnabled={!controller.activeHandle}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingBottom: tokens.surfaces.contentList.listPaddingBottom,
              paddingStart: tokens.spacing.md,
              paddingEnd: tokens.spacing.md,
              paddingTop: tokens.spacing.md,
            }}
            className="flex-1"
          >
            <VesselStudioCanvas
              canvasSize={canvasSize}
              draftBaseId={controller.draftBaseId}
              draftShape={controller.draftShape}
              isDark={props.isDark}
              isRTL={props.isRTL}
              activeHandle={controller.activeHandle}
              activeDimension={controller.activeDimension}
              handles={controller.handles}
              beginHandleDrag={controller.beginHandleDrag}
              moveHandleDrag={controller.moveHandleDrag}
              endHandleDrag={controller.endHandleDrag}
              isEditingExistingCustom={controller.isEditingExistingCustom}
              draftCapacityMl={controller.draftCapacityMl}
              unit={props.unit}
              unitLabel={props.unitLabel}
              isSourcePinned={props.isSourcePinned}
              sourceVessel={props.sourceVessel}
              baseLabel={controller.baseLabel}
              onTogglePinPreferred={props.onTogglePinPreferred}
              hasCustomShape={controller.hasCustomShape}
              onResetShape={controller.handleResetShape}
              translate={t}
            />
            <VesselManualControls
              draftName={controller.draftName}
              setDraftName={controller.setDraftName}
              draftShape={controller.draftShape}
              applyShapePatch={controller.applyShapePatch}
              capacityDraft={controller.capacityDraft}
              setCapacityDraft={controller.setCapacityDraft}
              hasCustomCapacity={controller.hasCustomCapacity}
              handleApplyCapacity={controller.handleApplyCapacity}
              handleResetCapacity={controller.handleResetCapacity}
              persistCapacity={controller.persistCapacity}
              setPersistCapacity={controller.setPersistCapacity}
              isEditingExistingCustom={controller.isEditingExistingCustom}
              handleDeleteCustom={controller.handleDeleteCustom}
              isDark={props.isDark}
              translate={t}
            />
          </ScrollView>
          <VesselStudioFooter
            isEditingExistingCustom={controller.isEditingExistingCustom}
            onSaveAsNew={controller.handleSaveAsNew}
            onSaveChanges={controller.handleSaveChanges}
            translate={t}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};
