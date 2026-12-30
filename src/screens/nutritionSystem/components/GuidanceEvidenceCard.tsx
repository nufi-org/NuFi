import { memo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DisclosureSection } from "@/src/components/shared/DisclosureSection";

const GUIDANCE_SECTIONS = [
  {
    id: "medical",
    titleKey: "nutritionSystem.guidanceLayer.medicalTitle",
    bodyKey: "nutritionSystem.guidanceLayer.medicalBody",
  },
  {
    id: "sodium",
    titleKey: "nutritionSystem.guidanceLayer.sodiumTitle",
    bodyKey: "nutritionSystem.guidanceLayer.sodiumBody",
  },
  {
    id: "sugar",
    titleKey: "nutritionSystem.guidanceLayer.sugarTitle",
    bodyKey: "nutritionSystem.guidanceLayer.sugarBody",
  },
  {
    id: "fatFiber",
    titleKey: "nutritionSystem.guidanceLayer.fatFiberTitle",
    bodyKey: "nutritionSystem.guidanceLayer.fatFiberBody",
  },
  {
    id: "hydration",
    titleKey: "nutritionSystem.guidanceLayer.hydrationTitle",
    bodyKey: "nutritionSystem.guidanceLayer.hydrationBody",
  },
  {
    id: "protein",
    titleKey: "nutritionSystem.guidanceLayer.proteinTitle",
    bodyKey: "nutritionSystem.guidanceLayer.proteinBody",
  },
] as const;

const GuidanceEvidenceCard = memo(function GuidanceEvidenceCard() {
  const { t } = useTranslation();

  return (
    <View
      testID="nutrition-guidance-evidence-card"
      className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-2 dark:border-indigo-900/50 dark:bg-indigo-950/30"
    >
      <DisclosureSection
        title={t("nutritionSystem.guidanceLayer.title")}
        testID="nutrition-guidance-disclosure"
        contentTestID="nutrition-guidance-disclosure-content"
      >
        <Text className="text-xs leading-5 text-indigo-900 dark:text-indigo-100">
          {t("nutritionSystem.guidanceLayer.subtitle")}
        </Text>
        {GUIDANCE_SECTIONS.map((section) => (
          <View
            key={section.id}
            className="gap-1 rounded-xl border border-indigo-200/70 bg-white/85 p-3 dark:border-indigo-900/40 dark:bg-zinc-900/70"
          >
            <Text className="text-xs font-extrabold text-indigo-950 dark:text-indigo-100">
              {t(section.titleKey)}
            </Text>
            <Text className="text-[11px] leading-5 text-indigo-900 dark:text-indigo-100/90">
              {t(section.bodyKey)}
            </Text>
          </View>
        ))}
        <Text className="text-[10px] leading-4 text-indigo-800/85 dark:text-indigo-200/80">
          {t("nutritionSystem.guidanceLayer.sourcesLabel")}
        </Text>
      </DisclosureSection>
    </View>
  );
});

export default GuidanceEvidenceCard;
