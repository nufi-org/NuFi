import type { TFunction } from "i18next";
import type {
  BiologicalSex,
  NutritionAuditReason,
  NutritionGoal,
  PhysiologicalStatus,
} from "@/src/types/nutritionSystem";

export function buildStatusOptions(
  sex: BiologicalSex,
  t: TFunction,
): { value: PhysiologicalStatus; label: string }[] {
  const base: { value: PhysiologicalStatus; label: string }[] = [
    {
      value: "standard",
      label: t("nutritionSystem.body.statuses.standard"),
    },
  ];
  if (sex === "female") {
    base.push(
      {
        value: "pregnant",
        label: t("nutritionSystem.body.statuses.pregnant"),
      },
      {
        value: "lactating",
        label: t("nutritionSystem.body.statuses.lactating"),
      },
      {
        value: "postpartum",
        label: t("nutritionSystem.body.statuses.postpartum"),
      },
    );
  }
  base.push({
    value: "medical_condition",
    label: t("nutritionSystem.body.statuses.medical_condition"),
  });
  return base;
}

export function resolveMedicalNoticeKey(
  isDeficitGoal: boolean,
  hasMedications: boolean,
): string {
  if (isDeficitGoal && hasMedications) {
    return "nutritionSystem.body.medicalNoticeWithReasons";
  }
  if (isDeficitGoal) {
    return "nutritionSystem.body.medicalNoticeDeficitOnly";
  }
  if (hasMedications) {
    return "nutritionSystem.body.medicalNoticeSupplementsOnly";
  }
  return "nutritionSystem.body.medicalNoticeMedicalConditionOnly";
}

export interface MedicalNoticeViewModel {
  statusLabel: string;
  reasonsText: string;
  hasReasons: boolean;
  body: string;
}

export function buildMedicalNoticeViewModel(params: {
  physiologicalStatus: PhysiologicalStatus;
  reasons: readonly string[];
  medications: string;
  goal: NutritionGoal;
  t: TFunction;
}): MedicalNoticeViewModel {
  const { physiologicalStatus, reasons, medications, goal, t } = params;
  const statusLabel = t(`nutritionSystem.body.statuses.${physiologicalStatus}`);
  const reasonLabels = reasons.map((reason) =>
    t(`nutritionSystem.body.medicalReasons.${reason}`, { status: statusLabel }),
  );
  const reasonsText = reasonLabels.join(
    t("nutritionSystem.body.medicalReasonSeparator"),
  );
  const hasMedications = medications.trim().length > 0;
  const noticeKey = resolveMedicalNoticeKey(goal === "cut", hasMedications);
  const body =
    reasonLabels.length > 0
      ? t(noticeKey, { reasons: reasonsText })
      : t("nutritionSystem.body.medicalNoticeBody");

  return {
    statusLabel,
    reasonsText,
    hasReasons: reasonLabels.length > 0,
    body,
  };
}

export function formatPendingConflictsBody(
  pendingConflicts: readonly NutritionAuditReason[],
  t: TFunction,
  limit = 3,
): string {
  return pendingConflicts
    .slice(-limit)
    .map(
      (entry) =>
        `${t("nutritionSystem.conflicts.precedencePrefix", {
          tier: entry.precedence,
        })} ${t(entry.messageKey)}`,
    )
    .join("\n");
}
