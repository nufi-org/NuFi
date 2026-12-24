import { memo } from "react";
import { useTranslation } from "react-i18next";
import type {
  CorePhysiologyProfile,
  NutritionAuditReason,
  PhysiologicalStatus,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { formatPendingConflictsBody } from "../../shared/medicalNotice";
import {
  CollapsibleCard,
  NoticeBanner,
  OptionChips,
  TextField,
} from "../FormControls";

interface PhysiologyStatusCardProps {
  physiologicalStatus: PhysiologicalStatus;
  healthConditions: string;
  medications: string;
  labResults: string;
  summary: string;
  medicalConsultationRequired: boolean;
  medicalNoticeBody: string;
  pendingConflicts: NutritionAuditReason[];
  statusOptions: { value: PhysiologicalStatus; label: string }[];
  expandTrigger: string | null;
  onUpdate: (patch: Partial<CorePhysiologyProfile>) => void;
}

export const PhysiologyStatusCard = memo(function PhysiologyStatusCard(
  props: PhysiologyStatusCardProps,
) {
  const { t } = useTranslation();
  return (
    <FocusHighlight id="physiology-status">
      <CollapsibleCard
        title={t("nutritionSystem.body.physiologyTitle")}
        summary={props.summary}
        defaultExpanded={props.medicalConsultationRequired}
        expandTrigger={props.expandTrigger}
      >
        <OptionChips<PhysiologicalStatus>
          label={t("nutritionSystem.body.status")}
          value={props.physiologicalStatus}
          onChange={(physiologicalStatus) =>
            props.onUpdate({ physiologicalStatus })
          }
          options={props.statusOptions}
        />
        <TextField
          label={t("nutritionSystem.body.healthConditions")}
          value={props.healthConditions}
          onChangeText={(healthConditions) =>
            props.onUpdate({ healthConditions })
          }
          placeholder={t("nutritionSystem.body.healthConditionsPlaceholder")}
          commitOnBlurOrSubmit
        />
        <TextField
          label={t("nutritionSystem.body.medications")}
          value={props.medications}
          onChangeText={(medications) => props.onUpdate({ medications })}
          placeholder={t("nutritionSystem.body.medicationsPlaceholder")}
          commitOnBlurOrSubmit
        />
        <TextField
          label={t("nutritionSystem.body.labResults")}
          value={props.labResults}
          onChangeText={(labResults) => props.onUpdate({ labResults })}
          placeholder={t("nutritionSystem.body.labResultsPlaceholder")}
          multiline
          commitOnBlurOrSubmit
        />
        {props.pendingConflicts.length > 0 ? (
          <NoticeBanner
            tone="warning"
            title={t("nutritionSystem.conflicts.needsConfirmationTitle")}
            body={formatPendingConflictsBody(props.pendingConflicts, t)}
          />
        ) : null}
        {props.medicalConsultationRequired ? (
          <NoticeBanner
            tone="warning"
            title={t("nutritionSystem.body.medicalNoticeTitle")}
            body={props.medicalNoticeBody}
          />
        ) : null}
      </CollapsibleCard>
    </FocusHighlight>
  );
});
