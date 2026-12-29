import ScreenView from "@/src/components/ScreenView";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import {
  buildNutritionDetailViewModel,
  type NutritionDetailRouteParams,
} from "./nutritionDetailModel";
import {
  NutritionDetailAmountCard,
  NutritionDetailGroupBadge,
  NutritionDetailTextSection,
} from "./nutritionDetailSections";

const NutritionDetail = () => {
  const { t, i18n } = useTranslation();
  const routeParams = useLocalSearchParams<NutritionDetailRouteParams>();
  const view = buildNutritionDetailViewModel({
    routeParams,
    isArabic: i18n.language.startsWith("ar"),
    t,
  });

  if (!view.available) {
    return (
      <ScreenView scrollable padding>
        <Text className="text-black dark:text-white">
          {t("foods.nutritionDetail.unavailable")}
        </Text>
      </ScreenView>
    );
  }

  return (
    <ScreenView scrollable padding>
      <Text className="text-3xl font-bold text-black dark:text-white">
        {view.name}
      </Text>
      <NutritionDetailGroupBadge
        visible={view.showGroupBadge}
        text={view.groupBadgeText}
      />
      <NutritionDetailAmountCard
        formattedAmount={view.formattedAmount}
        servingContext={view.servingContext}
      />
      <NutritionDetailTextSection
        heading={t("foods.nutritionDetail.description")}
        body={view.description}
      />
      <NutritionDetailTextSection
        heading={view.consumptionHeading}
        body={view.consumption}
      />
      <NutritionDetailTextSection
        heading={view.benefitsHeading}
        body={view.benefits}
      />
    </ScreenView>
  );
};
export default NutritionDetail;
