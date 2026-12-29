import { useState } from "react";
import type { useTranslation } from "react-i18next";
import {
  DEFAULT_WATER_VESSELS,
  getVesselById,
  type WaterVesselPreset,
  type WaterVesselSilhouette,
} from "./waterLoggingLogic";
import {
  clampCustomVesselCapacity,
  getDefaultVesselShape,
  isShapeCustomized,
  type VesselShapeConfig,
} from "./waterVesselCustomization";
import { useVesselShapeEditor } from "./useVesselShapeEditor";
import type { VesselCustomizeStudioProps } from "./VesselCustomizeStudio";

type Translate = ReturnType<typeof useTranslation>["t"];

interface UseVesselStudioDraftParams {
  sourceVessel: VesselCustomizeStudioProps["sourceVessel"];
  sourceShape: VesselShapeConfig;
  canvasSize: number;
  translate: Translate;
}

const getInitialDraft = (
  sourceVessel: VesselCustomizeStudioProps["sourceVessel"],
) => ({
  baseId: sourceVessel.baseTemplateId ?? sourceVessel.silhouette,
  name: sourceVessel.customName ?? "",
  capacityMl: sourceVessel.capacityMl,
});

const parsePositiveNumber = (value: string): number | null => {
  const parsed = Number(value.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
};

export function useVesselStudioDraft(params: UseVesselStudioDraftParams) {
  const t = params.translate;
  const sourceVessel = params.sourceVessel;
  const isEditingExistingCustom = Boolean(sourceVessel.isCustom);
  const initial = getInitialDraft(sourceVessel);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [draftBaseId, setDraftBaseId] =
    useState<WaterVesselSilhouette>(initial.baseId);
  const [draftName, setDraftName] = useState(initial.name);
  const [draftCapacityMl, setDraftCapacityMl] = useState(initial.capacityMl);
  const [capacityDraft, setCapacityDraft] = useState(
    String(initial.capacityMl),
  );
  const [persistCapacity, setPersistCapacity] = useState(true);
  const editor = useVesselShapeEditor({
    canvasSize: params.canvasSize,
    draftBaseId,
    initialBaseId: initial.baseId,
    sourceShape: params.sourceShape,
  });
  const basePreset = getVesselById(DEFAULT_WATER_VESSELS, draftBaseId);
  const baseLabel = t(basePreset.labelKey);
  const handleApplyCapacity = () => {
    const numeric = parsePositiveNumber(capacityDraft);
    if (numeric === null) return;
    const clamped = clampCustomVesselCapacity(
      numeric,
      basePreset.defaultCapacityMl,
    );
    setDraftCapacityMl(clamped);
    setCapacityDraft(String(clamped));
  };
  const handleResetCapacity = () => {
    setDraftCapacityMl(basePreset.defaultCapacityMl);
    setCapacityDraft(String(basePreset.defaultCapacityMl));
  };
  const handleSwitchTemplate = (preset: WaterVesselPreset) => {
    const templateId = preset.silhouette;
    setDraftBaseId(templateId);
    setDraftCapacityMl(preset.defaultCapacityMl);
    setCapacityDraft(String(preset.defaultCapacityMl));
    editor.setDraftShape(getDefaultVesselShape(templateId));
    setTemplateMenuOpen(false);
  };
  return {
    isEditingExistingCustom,
    templateMenuOpen,
    setTemplateMenuOpen,
    draftBaseId,
    draftName,
    setDraftName,
    draftCapacityMl,
    capacityDraft,
    setCapacityDraft,
    persistCapacity,
    setPersistCapacity,
    ...editor,
    baseLabel,
    hasCustomShape: isShapeCustomized(editor.draftShape, draftBaseId),
    hasCustomCapacity: draftCapacityMl !== basePreset.defaultCapacityMl,
    handleApplyCapacity,
    handleResetCapacity,
    handleResetShape: () =>
      editor.setDraftShape(getDefaultVesselShape(draftBaseId)),
    handleSwitchTemplate,
  };
}
