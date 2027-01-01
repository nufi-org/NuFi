import { memo } from "react";
import { Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import SearchBar from "@/src/components/SearchBar";
import CustomBuilderEntry from "@/src/components/CustomBuilderEntry";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import type { FoodCategoryFilterOption } from "@/src/utils/usdaDatabase";

type FoodsHeaderProps = {
  value: string;
  onChangeText: (text: string) => void;
  categories: FoodCategoryFilterOption[];
  excludedCategoryIds: number[];
  onToggleCategory: (categoryId: number) => void;
  onSelectAllCategories: () => void;
  onClearAllCategories: () => void;
  disabled: boolean;
  onLayout: (event: LayoutChangeEvent) => void;
};

const FoodsHeaderComponent = ({
  value,
  onChangeText,
  categories,
  excludedCategoryIds,
  onToggleCategory,
  onSelectAllCategories,
  onClearAllCategories,
  disabled,
  onLayout,
}: FoodsHeaderProps) => {
  const router = useRouter();
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const fontSize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;

  return (
    <View onLayout={onLayout}>
      <SearchBar
        value={value}
        onChangeText={onChangeText}
        categories={categories}
        excludedCategoryIds={excludedCategoryIds}
        onToggleCategory={onToggleCategory}
        onSelectAllCategories={onSelectAllCategories}
        onClearAllCategories={onClearAllCategories}
        disabled={disabled}
        // Keep manual-search fallback on this screen and focus the search input
        showVoiceButton
        focusSearchOnVoiceManual
      />
      <View style={{ paddingHorizontal: tokens.spacing.md }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("dishCatalog.openCatalog")}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={() =>
            router.push("/(auth)/(tabs)/(foods)/catalog" as Href)
          }
          className="items-center justify-center border border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40"
          style={{
            borderRadius: responsiveSize(12, { min: 10, max: 18 }),
            minHeight: Math.max(
              tokens.targetSize,
              responsiveSize(44, { min: 44, max: 56 }),
            ),
            paddingHorizontal: tokens.spacing.md,
          }}
        >
          <Text
            className="font-semibold text-emerald-800 dark:text-emerald-200"
            style={{
              fontSize,
              lineHeight: fontSize * Math.max(tokens.lineHeightScale, 1.5),
            }}
          >
            {t("dishCatalog.openCatalog")}
          </Text>
        </Pressable>
      </View>
      <CustomBuilderEntry />
    </View>
  );
};

export const FoodsHeader = memo(FoodsHeaderComponent);
FoodsHeader.displayName = "FoodsHeader";
