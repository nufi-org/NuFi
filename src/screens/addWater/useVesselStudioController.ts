import type { useTranslation } from "react-i18next";
import { clampCustomVesselCapacity, clampVesselShape } from "./waterVesselCustomization";
import { useVesselStudioDraft } from "./useVesselStudioDraft";
import type { VesselCustomizeStudioProps } from "./VesselCustomizeStudio";

type Translate = ReturnType<typeof useTranslation>["t"];

interface UseVesselStudioControllerParams {
  sourceVessel: VesselCustomizeStudioProps["sourceVessel"];
  sourceShape: VesselCustomizeStudioProps["sourceShape"];
  canvasSize: number;
  translate: Translate;
  onClose: () => void;
  onCreateCustomVessel: VesselCustomizeStudioProps["onCreateCustomVessel"];
  onUpdateCustomVessel: VesselCustomizeStudioProps["onUpdateCustomVessel"];
  onDeleteCustomVessel: VesselCustomizeStudioProps["onDeleteCustomVessel"];
}

export function useVesselStudioController(
  params: UseVesselStudioControllerParams,
) {
  const draft = useVesselStudioDraft({
    sourceVessel: params.sourceVessel,
    sourceShape: params.sourceShape,
    canvasSize: params.canvasSize,
    translate: params.translate,
  });
  const resolveCapacity = (): number => {
    const parsed = Number(draft.capacityDraft.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return clampCustomVesselCapacity(parsed, draft.draftCapacityMl);
    }
    return draft.draftCapacityMl;
  };
  const resolveName = (): string =>
    draft.draftName.trim() ||
    params.translate("home.addWater.customize.defaultCustomName", {
      template: draft.baseLabel,
    });
  const handleSaveAsNew = () => {
    params.onCreateCustomVessel({
      baseTemplateId: draft.draftBaseId,
      name: resolveName(),
      capacityMl: resolveCapacity(),
      shape: clampVesselShape(draft.draftShape, draft.draftBaseId),
      persist: draft.persistCapacity,
      selectAsHero: true,
    });
    params.onClose();
  };
  const handleSaveChanges = () => {
    if (!draft.isEditingExistingCustom) {
      handleSaveAsNew();
      return;
    }
    params.onUpdateCustomVessel(params.sourceVessel.id, {
      baseTemplateId: draft.draftBaseId,
      name: resolveName(),
      capacityMl: resolveCapacity(),
      shape: clampVesselShape(draft.draftShape, draft.draftBaseId),
      persist: draft.persistCapacity,
    });
    params.onClose();
  };
  const handleDeleteCustom = () => {
    if (!draft.isEditingExistingCustom) return;
    params.onDeleteCustomVessel(params.sourceVessel.id);
    params.onClose();
  };
  return {
    ...draft,
    handleSaveAsNew,
    handleSaveChanges,
    handleDeleteCustom,
  };
}
