import { memo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  BiologicalSex,
  CorePhysiologyProfile,
  GoalPace,
  NutritionAuditReason,
  NutritionGoal,
  PhysiologicalStatus,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { formatPendingConflictsBody } from "../../shared/medicalNotice";
import {
  NoticeBanner,
  NumericField,
  OptionChips,
  SectionCard,
  SwitchRow,
  TextField,
} from "../FormControls";

interface CoreCardProps {
  sex: BiologicalSex;
  age: number;
  heightCm: number;
  weightKg: number;
  goal: NutritionGoal;
  goalPace: GoalPace;
  sexOptions: { value: BiologicalSex; label: string }[];
  goalOptions: { value: NutritionGoal; label: string }[];
  paceOptions: { value: GoalPace; label: string }[];
  onUpdate: (patch: Partial<CorePhysiologyProfile>) => void;
}

export const RecommendedCoreCard = memo(function RecommendedCoreCard(
  props: CoreCardProps,
) {
  const { t } = useTranslation();
  return (
    <FocusHighlight id="recommended-core">
      <SectionCard
        title={t("nutritionSystem.recommended.coreTitle")}
        subtitle={t("nutritionSystem.recommended.coreSubtitle")}
      >
        <OptionChips<BiologicalSex>
          label={t("nutritionSystem.body.sex")}
          value={props.sex}
          onChange={(sex) => props.onUpdate({ sex })}
          options={props.sexOptions}
        />

        <View className="flex-row gap-2.5">
          <View className="flex-1">
            <NumericField
              label={t("nutritionSystem.body.age")}
              value={props.age}
              decimal={false}
              min={10}
              max={110}
              onChangeNumber={(v) =>
                props.onUpdate({ age: v && v > 0 ? v : 18 })
              }
            />
          </View>
          <View className="flex-1">
            <NumericField
              label={t("nutritionSystem.body.heightCm")}
              value={props.heightCm}
              decimal={true}
              min={80}
              max={260}
              onChangeNumber={(v) =>
                props.onUpdate({ heightCm: v && v > 0 ? v : 170 })
              }
            />
          </View>
          <View className="flex-1">
            <NumericField
              label={t("nutritionSystem.body.weightKg")}
              value={props.weightKg}
              decimal={true}
              min={25}
              max={350}
              onChangeNumber={(v) =>
                props.onUpdate({ weightKg: v && v > 0 ? v : 70 })
              }
            />
          </View>
        </View>

        <OptionChips<NutritionGoal>
          label={t("nutritionSystem.body.goal")}
          value={props.goal}
          onChange={(goal) => props.onUpdate({ goal })}
          options={props.goalOptions}
        />

        {props.goal !== "maintain" ? (
          <OptionChips<GoalPace>
            label={t("nutritionSystem.recommended.paceLabel")}
            value={props.goalPace}
            onChange={(goalPace) => props.onUpdate({ goalPace })}
            options={props.paceOptions}
          />
        ) : null}
      </SectionCard>
    </FocusHighlight>
  );
});

interface HealthCardProps {
  physiologicalStatus: PhysiologicalStatus;
  healthConditions: string;
  healthStatusConfirmed: boolean;
  medicalConsultationRequired: boolean;
  medicalNoticeBody: string;
  pendingConflicts: NutritionAuditReason[];
  statusOptions: { value: PhysiologicalStatus; label: string }[];
  onUpdate: (patch: Partial<CorePhysiologyProfile>) => void;
}

export const RecommendedHealthCard = memo(function RecommendedHealthCard(
  props: HealthCardProps,
) {
  const { t } = useTranslation();
  return (
    <FocusHighlight id="recommended-health">
      <SectionCard
        title={t("nutritionSystem.standard.healthTitle")}
        subtitle={t("nutritionSystem.standard.healthSubtitle")}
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
        {props.pendingConflicts.length > 0 ? (
          <NoticeBanner
            tone="warning"
            title={t("nutritionSystem.conflicts.needsConfirmationTitle")}
            body={formatPendingConflictsBody(props.pendingConflicts, t)}
          />
        ) : null}
        <View className="rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
          <SwitchRow
            label={t("nutritionSystem.standard.healthConfirmLabel")}
            value={props.healthStatusConfirmed}
            onValueChange={(healthStatusConfirmed) =>
              props.onUpdate({ healthStatusConfirmed })
            }
          />
          <Text
            className={`mt-1 text-[11px] font-medium ${
              props.healthStatusConfirmed
                ? "text-emerald-700 dark:text-lime-400"
                : "text-amber-700 dark:text-amber-300"
            }`}
          >
            {props.healthStatusConfirmed
              ? t("nutritionSystem.standard.healthConfirmedBadge")
              : t("nutritionSystem.standard.healthPendingBadge")}
          </Text>
        </View>
        {props.medicalConsultationRequired ? (
          <NoticeBanner
            tone="warning"
            title={t("nutritionSystem.body.medicalNoticeTitle")}
            body={props.medicalNoticeBody}
          />
        ) : null}
      </SectionCard>
    </FocusHighlight>
  );
});
