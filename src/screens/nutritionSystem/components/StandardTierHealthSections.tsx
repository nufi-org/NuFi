import { memo, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import type { PhysiologicalStatus } from "@/src/types/nutritionSystem";
import {
  MetricRow,
  NoticeBanner,
  OptionChips,
  SectionCard,
  SwitchRow,
} from "./FormControls";
import {
  buildMedicalNoticeBody,
  buildMedicalReasonsList,
  buildStatusOptions,
  resolveMedicalNoticeKey,
  type StandardTierProfile,
  type StandardTierSummary,
  type UpdateStandardProfile,
} from "./StandardTierSectionModel";

const HealthConfirmBlock = memo(function HealthConfirmBlock({
  confirmed,
  onValueChange,
}: {
  confirmed: boolean;
  onValueChange: (value: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
      <SwitchRow
        label={t("nutritionSystem.standard.healthConfirmLabel")}
        value={confirmed}
        onValueChange={onValueChange}
      />
      <Text
        className={`mt-1 text-[11px] font-medium ${
          confirmed
            ? "text-emerald-700 dark:text-lime-400"
            : "text-amber-700 dark:text-amber-300"
        }`}
      >
        {confirmed
          ? t("nutritionSystem.standard.healthConfirmedBadge")
          : t("nutritionSystem.standard.healthPendingBadge")}
      </Text>
    </View>
  );
});

export const StandardHealthSection = memo(function StandardHealthSection({
  profile,
  summary,
  updateProfile,
}: {
  profile: StandardTierProfile;
  summary: StandardTierSummary;
  updateProfile: UpdateStandardProfile;
}) {
  const { t } = useTranslation();
  const statusOptions = useMemo(
    () => buildStatusOptions(t, profile.sex),
    [profile.sex, t],
  );
  const statusLabel = t(
    `nutritionSystem.body.statuses.${profile.physiologicalStatus}`,
  );
  const medicalReasonsList = buildMedicalReasonsList(
    summary.medicalConsultationReasons,
    t,
    statusLabel,
  );
  const medicalNoticeKey = resolveMedicalNoticeKey({
    isDeficitGoal: profile.goal === "cut",
    hasMedications: profile.medications.trim().length > 0,
  });
  const medicalNoticeBody = buildMedicalNoticeBody({
    reasons: medicalReasonsList,
    noticeKey: medicalNoticeKey,
    t,
  });
  return (
    <FocusHighlight id="standard-health">
      <SectionCard
        title={t("nutritionSystem.standard.healthTitle")}
        subtitle={t("nutritionSystem.standard.healthSubtitle")}
      >
        <OptionChips<PhysiologicalStatus>
          label={t("nutritionSystem.body.status")}
          value={profile.physiologicalStatus}
          onChange={(physiologicalStatus) => updateProfile({ physiologicalStatus })}
          options={statusOptions}
        />
        <HealthConfirmBlock
          confirmed={profile.healthStatusConfirmed}
          onValueChange={(healthStatusConfirmed) =>
            updateProfile({ healthStatusConfirmed })
          }
        />
        {summary.medicalConsultationRequired ? (
          <NoticeBanner
            tone="warning"
            title={t("nutritionSystem.body.medicalNoticeTitle")}
            body={medicalNoticeBody}
          />
        ) : null}
      </SectionCard>
    </FocusHighlight>
  );
});

export const StandardTargetsSection = memo(function StandardTargetsSection({
  summary,
}: {
  summary: StandardTierSummary;
}) {
  const { t } = useTranslation();
  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const gramUnit = t("nutritionSystem.standard.gramUnit");
  const rows = [
    {
      label: t("nutritionSystem.macros.mifflinLabel"),
      value: `${summary.bmrKcal} ${kcalUnit}`,
    },
    {
      label: t("nutritionSystem.standard.tdeeRowLabel", {
        factor: summary.activityFactor,
      }),
      value: `${summary.tdeeKcal} ${kcalUnit}`,
    },
    {
      label: t("nutritionSystem.summaryStrip.dailyTarget"),
      value: `${summary.targetCalories} ${kcalUnit}`,
      highlight: true,
    },
    {
      label: t("nutritionSystem.standard.proteinRow"),
      value: `${summary.proteinGrams} ${gramUnit}`,
    },
    {
      label: t("nutritionSystem.standard.fatRow"),
      value: `${summary.fatGrams} ${gramUnit}`,
    },
    {
      label: t("nutritionSystem.standard.carbsRow"),
      value: `${summary.carbsGrams} ${gramUnit}`,
    },
  ];
  return (
    <FocusHighlight id="standard-targets">
      <SectionCard
        title={t("nutritionSystem.standard.targetsTitle")}
        subtitle={t("nutritionSystem.standard.targetsSubtitle")}
      >
        <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
          {rows.map((row, index) => (
            <MetricRow
              key={row.label}
              label={row.label}
              value={row.value}
              highlight={row.highlight}
              isLast={index === rows.length - 1}
            />
          ))}
        </View>
        {summary.safetyBoundsApplied ? (
          <NoticeBanner
            tone="info"
            body={t("nutritionSystem.macros.safetyBoundsNotice")}
          />
        ) : null}
      </SectionCard>
    </FocusHighlight>
  );
});
