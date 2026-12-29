import React, { useMemo } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  FoodCategoryFilterOption,
  isArabicLanguage,
} from "@/src/utils/usdaDatabase";
import {
  FoodCategoryFilterFooter,
  FoodCategoryFilterHeader,
  FoodCategoryFilterOptionRow,
} from "./FoodCategoryFilterModalParts";

type FoodCategoryFilterModalProps = {
  visible: boolean;
  onClose: () => void;
  categories: FoodCategoryFilterOption[];
  excludedCategoryIds: number[];
  onToggleCategory: (categoryId: number) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
};

const FoodCategoryFilterModal = ({
  visible,
  onClose,
  categories,
  excludedCategoryIds,
  onToggleCategory,
  onSelectAll,
  onClearAll,
}: FoodCategoryFilterModalProps) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const isDark = colorScheme === "dark";
  const isArabic = isArabicLanguage(i18n.language);
  const isRTL = i18n.dir() === "rtl";

  const excludedSet = useMemo(
    () => new Set(excludedCategoryIds),
    [excludedCategoryIds],
  );

  const selectedCount = useMemo(
    () => categories.filter((c) => !excludedSet.has(c.id)).length,
    [categories, excludedSet],
  );

  const iconBoxSize = responsiveSize(36, { min: 32, max: 42 });
  const checkBoxSize = responsiveSize(24, { min: 22, max: 28 });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        className="flex-1 items-center justify-center px-4 py-6"
        style={{
          backgroundColor: isDark ? "rgba(0,0,0,0.72)" : "rgba(15,23,42,0.48)",
        }}
      >
        <Pressable
          onPress={onClose}
          accessibilityLabel={t("foods.search.done")}
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
          }}
        />

        <View
          testID="foods-category-filter-modal"
          className="w-full overflow-hidden rounded-3xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
          style={{
            maxWidth: 480,
            maxHeight: "82%",
            direction: isRTL ? "rtl" : "ltr",
            shadowColor: "#000000",
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: isDark ? 0.45 : 0.16,
            shadowRadius: 24,
            elevation: 12,
          }}
        >
          <FoodCategoryFilterHeader
            selectedCount={selectedCount}
            totalCount={categories.length}
            isRTL={isRTL}
            onClose={onClose}
            onSelectAll={onSelectAll}
            onClearAll={onClearAll}
          />

          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{
              paddingHorizontal: 14,
              paddingVertical: 10,
              gap: 6,
            }}
            showsVerticalScrollIndicator
          >
            {categories.map((category) => (
              <FoodCategoryFilterOptionRow
                key={category.id}
                category={category}
                isChecked={!excludedSet.has(category.id)}
                isRTL={isRTL}
                isArabic={isArabic}
                isDark={isDark}
                iconBoxSize={iconBoxSize}
                checkBoxSize={checkBoxSize}
                onToggleCategory={onToggleCategory}
              />
            ))}
          </ScrollView>

          <FoodCategoryFilterFooter onClose={onClose} />
        </View>
      </View>
    </Modal>
  );
};

export default FoodCategoryFilterModal;
