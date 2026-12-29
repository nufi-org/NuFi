import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { BodyFatInputMethod } from "@/src/types/nutritionSystem";
import {
  NoticeBanner,
  OptionChips,
  SectionCard,
} from "./FormControls";
import { BodyFatCircumferenceSection } from "./bodyFat/BodyFatCircumferenceSection";
import { BodyFatDirectSection } from "./bodyFat/BodyFatDirectSection";
import { BodyFatNotesFields } from "./bodyFat/BodyFatNotesFields";
import { BodyFatResultsCard } from "./bodyFat/BodyFatResultsCard";
import {
  buildBfMethodOptions,
  buildBfSites,
} from "./bodyFat/bodyFatViewData";
import { useBodyFatReadings } from "./bodyFat/useBodyFatReadings";

const BodyFatSection = memo(function BodyFatSection() {
  const { t } = useTranslation();
  const profile = useNutritionSystemStore(
    useShallow((s) => ({
      sex: s.state.profile.sex,
      bodyFatMethod: s.state.profile.bodyFatMethod,
      directBodyFatPct: s.state.profile.directBodyFatPct,
      circumferences: s.state.profile.circumferences,
      visualAssessmentNotes: s.state.profile.visualAssessmentNotes,
      performanceNotes: s.state.profile.performanceNotes,
    })),
  );
  const bodyComp = useNutritionSystemStore((s) => s.plan.bodyComposition);
  const updateProfile = useNutritionSystemStore((s) => s.updateProfile);
  const {
    verifyOpen,
    shapeOpen,
    updateSiteReading,
    toggleVerify,
    toggleShape,
    updateChest,
    updateThigh,
  } = useBodyFatReadings(profile, updateProfile);

  const bfMethodOptions = useMemo(() => buildBfMethodOptions(t), [t]);
  const bfSites = useMemo(
    () =>
      buildBfSites({
        t,
        sex: profile.sex,
        circumferenceAverages: bodyComp.circumferenceAverages,
      }),
    [t, profile.sex, bodyComp.circumferenceAverages],
  );

  const kgUnit = t("nutritionSystem.summaryStrip.kgUnit");
  const bfPercentText =
    bodyComp.effectiveBodyFatPct !== null
      ? `${bodyComp.effectiveBodyFatPct}%`
      : "—";
  const lbmText = `${bodyComp.lbmKg} ${kgUnit}`;
  const fmText = `${bodyComp.fmKg} ${kgUnit}`;
  const showWaistSecond =
    verifyOpen.waist || profile.circumferences.waist[1] !== null;

  return (
    <SectionCard
      title={t("nutritionSystem.body.bfTitle")}
      subtitle={
        profile.bodyFatMethod === "circumference"
          ? profile.sex === "female"
            ? t("nutritionSystem.body.circumferenceHintFemale")
            : t("nutritionSystem.body.circumferenceHintMale")
          : undefined
      }
    >
      <OptionChips<BodyFatInputMethod>
        label={t("nutritionSystem.body.bfMethod")}
        value={profile.bodyFatMethod}
        onChange={(bodyFatMethod) => updateProfile({ bodyFatMethod })}
        options={bfMethodOptions}
      />

      {profile.bodyFatMethod === "direct" ? (
        <BodyFatDirectSection
          directBodyFatPct={profile.directBodyFatPct}
          waistReadings={profile.circumferences.waist}
          showWaistSecond={showWaistSecond}
          onDirectBodyFatPctChange={(directBodyFatPct) =>
            updateProfile({ directBodyFatPct })
          }
          onToggleWaistVerify={() => toggleVerify("waist", showWaistSecond)}
          onWaistReadingChange={(index, value) =>
            updateSiteReading("waist", index, value)
          }
        />
      ) : (
        <BodyFatCircumferenceSection
          sex={profile.sex}
          sites={bfSites}
          circumferences={profile.circumferences}
          verifyOpen={verifyOpen}
          shapeOpen={shapeOpen}
          onToggleVerify={toggleVerify}
          onReadingChange={updateSiteReading}
          onToggleShape={toggleShape}
          onChestChange={updateChest}
          onThighChange={updateThigh}
        />
      )}

      <BodyFatResultsCard
        bodyFatSource={bodyComp.bodyFatSource}
        bfPercentText={bfPercentText}
        lbmText={lbmText}
        fmText={fmText}
        waistToHeightRatio={bodyComp.waistToHeightRatio}
      />

      <BodyFatNotesFields
        visualAssessmentNotes={profile.visualAssessmentNotes}
        performanceNotes={profile.performanceNotes}
        onVisualAssessmentNotesChange={(visualAssessmentNotes) =>
          updateProfile({ visualAssessmentNotes })
        }
        onPerformanceNotesChange={(performanceNotes) =>
          updateProfile({ performanceNotes })
        }
      />

      <NoticeBanner tone="info" body={t(bodyComp.accuracyLimitNoticeKey)} />
    </SectionCard>
  );
});

export default BodyFatSection;
