import useMeals from "@/src/query/hooks/useMeals";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem";
import {
  getFirstParam,
  resolveAiRecommendationFocusSection,
} from "@/src/utils/navigation/focusTarget";
import { useProportionalScale } from "@/src/utils/scaling";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { useTranslation } from "react-i18next";
import { View, type ScrollViewInstance } from "react-native";
import {
  AiRecommendationIntroScreen,
  AiRecommendationReportScreen,
} from "./AiRecommendationScreens";

function resolveEffectiveDates(params: {
  startDate?: string;
  endDate?: string;
}) {
  const todayIso = formatLocalDateKey(new Date());
  const effectiveDate =
    params.startDate && /^\d{4}-\d{2}-\d{2}/.test(params.startDate)
      ? params.startDate.slice(0, 10)
      : todayIso;
  const effectiveEndDate =
    params.endDate && /^\d{4}-\d{2}-\d{2}/.test(params.endDate)
      ? params.endDate.slice(0, 10)
      : effectiveDate;
  return { effectiveDate, effectiveEndDate };
}

const AiRecommendationScreen = () => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const params = useLocalSearchParams<{
    startDate?: string;
    endDate?: string;
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();
  const focusSection = resolveAiRecommendationFocusSection(params.focusSection);
  const focusNonce = getFirstParam(params.focusTs) ?? (focusSection ?? null);
  const [showReport, setShowReport] = useState(() => Boolean(focusSection));
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);
  const { effectiveDate, effectiveEndDate } = resolveEffectiveDates(params);
  const { meals } = useMeals({
    startDate: effectiveDate,
    endDate: effectiveEndDate,
  });
  const loggedFoods = Object.entries(meals).flatMap(([mealType, items]) =>
    items.map((item) => ({ ...item, mealType })),
  );
  useEffect(() => {
    if (focusSection) {
      return;
    }
    const timer = setTimeout(() => setShowReport(true), 280);
    return () => clearTimeout(timer);
  }, [focusSection]);
  const introBoxSize = Math.round(responsiveSize(220, { min: 150, max: 240 }));

  if (focusSection || showReport) {
    return (
      <AiRecommendationReportScreen
        effectiveDate={effectiveDate}
        focusSection={focusSection}
        focusNonce={focusNonce}
        scrollViewRef={scrollViewRef}
        contentRef={contentRef}
      />
    );
  }
  return (
    <AiRecommendationIntroScreen
      t={t}
      introBoxSize={introBoxSize}
      loggedFoods={loggedFoods}
      onSkip={() => setShowReport(true)}
    />
  );
};

export default AiRecommendationScreen;
