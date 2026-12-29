import type { TFunction } from "i18next";
import type { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type {
  BiologicalSex,
  GoalPace,
  NutritionGoal,
  PhysiologicalStatus,
} from "@/src/types/nutritionSystem";

type StoreState = ReturnType<typeof useNutritionSystemStore.getState>;

export type StandardTierProfile = Pick<
  StoreState["state"]["profile"],
  | "sex"
  | "age"
  | "heightCm"
  | "weightKg"
  | "goal"
  | "goalPace"
  | "physiologicalStatus"
  | "medications"
  | "standardActivityLevel"
  | "healthStatusConfirmed"
>;
export type StandardTierSummary = StoreState["plan"]["standard"];
export type UpdateStandardProfile = StoreState["updateProfile"];

export const buildSexOptions = (
  t: TFunction,
): { value: BiologicalSex; label: string }[] => [
  { value: "male", label: t("nutritionSystem.body.male") },
  { value: "female", label: t("nutritionSystem.body.female") },
];

export const buildGoalOptions = (
  t: TFunction,
): { value: NutritionGoal; label: string }[] => [
  { value: "cut", label: t("nutritionSystem.body.goals.cut") },
  { value: "maintain", label: t("nutritionSystem.body.goals.maintain") },
  { value: "bulk", label: t("nutritionSystem.body.goals.bulk") },
];

export const buildPaceOptions = (
  t: TFunction,
): { value: GoalPace; label: string }[] => [
  { value: "conservative", label: t("nutritionSystem.body.paces.conservative") },
  { value: "moderate", label: t("nutritionSystem.body.paces.moderate") },
  { value: "aggressive", label: t("nutritionSystem.body.paces.aggressive") },
];

export const buildStatusOptions = (
  t: TFunction,
  sex: BiologicalSex,
): { value: PhysiologicalStatus; label: string }[] => {
  const base: { value: PhysiologicalStatus; label: string }[] = [
    { value: "standard", label: t("nutritionSystem.body.statuses.standard") },
  ];
  if (sex === "female") {
    base.push(
      { value: "pregnant", label: t("nutritionSystem.body.statuses.pregnant") },
      { value: "lactating", label: t("nutritionSystem.body.statuses.lactating") },
      { value: "postpartum", label: t("nutritionSystem.body.statuses.postpartum") },
    );
  }
  base.push({
    value: "medical_condition",
    label: t("nutritionSystem.body.statuses.medical_condition"),
  });
  return base;
};

export const resolveMedicalNoticeKey = (params: {
  isDeficitGoal: boolean;
  hasMedications: boolean;
}) => {
  const { isDeficitGoal, hasMedications } = params;
  if (isDeficitGoal && hasMedications) {
    return "nutritionSystem.body.medicalNoticeWithReasons";
  }
  if (isDeficitGoal) return "nutritionSystem.body.medicalNoticeDeficitOnly";
  if (hasMedications) return "nutritionSystem.body.medicalNoticeSupplementsOnly";
  return "nutritionSystem.body.medicalNoticeMedicalConditionOnly";
};

export const buildMedicalReasonsList = (
  reasons: readonly string[],
  t: TFunction,
  statusLabel: string,
) =>
  reasons.map((reason) =>
    t(`nutritionSystem.body.medicalReasons.${reason}`, { status: statusLabel }),
  );

export const buildMedicalNoticeBody = (params: {
  reasons: string[];
  noticeKey: string;
  t: TFunction;
}) => {
  const { reasons, noticeKey, t } = params;
  if (reasons.length === 0) return t("nutritionSystem.body.medicalNoticeBody");
  const reasonsText = reasons.join(t("nutritionSystem.body.medicalReasonSeparator"));
  return t(noticeKey, { reasons: reasonsText });
};
