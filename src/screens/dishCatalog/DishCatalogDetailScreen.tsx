import { ScrollView, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  findDishCatalogItem,
  getDishCatalogBadgeKeys,
  getDishCatalogName,
} from "@/src/utils/dishCatalog/catalogData";
import DishRecipeEditor from "./DishRecipeEditor";

const DishCatalogDetailScreen = () => {
  const { dishId } = useLocalSearchParams<{ dishId: string }>();
  const { t, i18n } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const isArabic =
    i18n.resolvedLanguage?.startsWith("ar") ?? i18n.language.startsWith("ar");
  const dish = findDishCatalogItem(dishId);
  const titleSize = responsiveSize(24, { min: 20, max: 32 }) * tokens.fontScale;
  const bodySize = responsiveSize(15, { min: 14, max: 19 }) * tokens.fontScale;
  const cardRadius = responsiveSize(16, { min: 12, max: 22 });

  if (!dish) {
    return (
      <SafeAreaView
        edges={["top"]}
        className="flex-1 bg-white dark:bg-zinc-950"
        style={{ padding: tokens.spacing.lg }}
      >
        <Text
          className="text-zinc-800 dark:text-zinc-100"
          style={{
            fontSize: bodySize,
            lineHeight: bodySize * Math.max(tokens.lineHeightScale, 1.5),
          }}
        >
          {t("dishCatalog.notFound")}
        </Text>
      </SafeAreaView>
    );
  }

  const badgeKeys = dish.badgeCode
    ? getDishCatalogBadgeKeys(dish.badgeCode)
    : undefined;
  const badgeLabel = badgeKeys ? t(badgeKeys.label) : undefined;
  const badgeReason = badgeKeys ? t(badgeKeys.reason) : undefined;
  const parentName = isArabic
    ? dish.parentArabicName || dish.parentEnglishName
    : dish.parentEnglishName;

  return (
    <SafeAreaView
      edges={["top"]}
      className="flex-1 bg-white dark:bg-zinc-950"
    >
      <ScrollView
        contentContainerStyle={{
          gap: tokens.spacing.md,
          padding: tokens.spacing.lg,
        }}
      >
        <Text
          accessibilityRole="header"
          className="font-bold text-zinc-900 dark:text-zinc-100"
          style={{
            fontSize: titleSize,
            lineHeight: titleSize * Math.max(tokens.lineHeightScale, 1.5),
          }}
        >
          {getDishCatalogName(dish, isArabic)}
        </Text>

        {badgeLabel && badgeReason ? (
          <View
            accessible
            accessibilityLabel={t("dishCatalog.badgeAccessibility", {
              badge: badgeLabel,
              reason: badgeReason,
            })}
            className="bg-amber-50 dark:bg-amber-950/50"
            style={{
              borderRadius: cardRadius,
              gap: tokens.spacing.sm,
              padding: tokens.spacing.md,
            }}
          >
            <Text
              className="font-bold text-amber-900 dark:text-amber-100"
              style={{ fontSize: bodySize }}
            >
              {badgeLabel}
            </Text>
            <Text
              className="text-amber-900 dark:text-amber-100"
              style={{
                fontSize: bodySize,
                lineHeight: bodySize * Math.max(tokens.lineHeightScale, 1.5),
              }}
            >
              {badgeReason}
            </Text>
          </View>
        ) : null}

        {parentName ? (
          <Text
            className="text-zinc-700 dark:text-zinc-200"
            style={{
              fontSize: bodySize,
              lineHeight: bodySize * Math.max(tokens.lineHeightScale, 1.5),
            }}
          >
            {t("dishCatalog.parentLineage", { parent: parentName })}
          </Text>
        ) : null}

        {isArabic && dish.arabicNameStatus === "machine_draft" ? (
          <Text
            className="text-zinc-600 dark:text-zinc-300"
            style={{
              fontSize: bodySize,
              lineHeight: bodySize * Math.max(tokens.lineHeightScale, 1.5),
            }}
          >
            {t("dishCatalog.arabicNameDraft")}
          </Text>
        ) : null}

        <DishRecipeEditor key={dish.dishId} dish={dish} />
      </ScrollView>
    </SafeAreaView>
  );
};

export default DishCatalogDetailScreen;
