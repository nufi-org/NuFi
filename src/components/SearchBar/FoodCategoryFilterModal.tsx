import React, { memo, useEffect, useMemo, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useModalFocusContainment } from "@/src/modes/useModalFocusContainment";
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

const useReadyAfterFirstPaint = (): boolean => {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const frameId = requestAnimationFrame(() => {
      timeoutId = setTimeout(() => {
        if (!cancelled) setReady(true);
      }, 0);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    };
  }, []);

  return ready;
};

type CategoryFilterBodyProps = {
  optionsReady: boolean;
  categories: FoodCategoryFilterOption[];
  excludedSet: Set<number>;
  isRTL: boolean;
  isArabic: boolean;
  isDark: boolean;
  iconBoxSize: number;
  checkBoxSize: number;
  iconSize: number;
  checkSize: number;
  loadingLabel: string;
  onToggleCategory: (categoryId: number) => void;
};

const CategoryFilterBody = ({
  optionsReady,
  categories,
  excludedSet,
  isRTL,
  isArabic,
  isDark,
  iconBoxSize,
  checkBoxSize,
  iconSize,
  checkSize,
  loadingLabel,
  onToggleCategory,
}: CategoryFilterBodyProps) => {
  const tokens = useModeTokens();
  const focusScrollStyle =
    Platform.OS === "web"
      ? ({ scrollPaddingBottom: tokens.surfaces.modal.scrollPaddingBottom } as object)
      : undefined;
  return (
  <ScrollView
    style={{ flexGrow: 0, ...focusScrollStyle }}
    contentContainerStyle={{
      paddingHorizontal: Math.max(12, tokens.surfaces.modal.padding),
      paddingTop: Math.max(8, tokens.surfaces.modal.gap),
      paddingBottom: Math.max(10, tokens.surfaces.modal.scrollPaddingBottom),
      gap: tokens.surfaces.modal.gap,
    }}
    showsVerticalScrollIndicator
  >
    {optionsReady ? (
      categories.map((category) => (
        <FoodCategoryFilterOptionRow
          key={category.id}
          category={category}
          isChecked={!excludedSet.has(category.id)}
          isRTL={isRTL}
          isArabic={isArabic}
          isDark={isDark}
          iconBoxSize={iconBoxSize}
          checkBoxSize={checkBoxSize}
          iconSize={iconSize}
          checkSize={checkSize}
          onToggleCategory={onToggleCategory}
        />
      ))
    ) : (
      <View
        testID="foods-category-filter-loading"
        accessibilityLabel={loadingLabel}
        className="gap-1.5"
      >
        {Array.from({ length: 20 }).map((_, index) => (
          <View
            key={index}
            className="rounded-2xl border border-gray-100 bg-gray-50/70 dark:border-gray-800 dark:bg-gray-800/40"
            style={{
              height: Math.max(
                52,
                Math.round(
                  64 *
                    (tokens.density === "compact"
                      ? 0.85
                      : tokens.density === "spacious"
                        ? 1.12
                        : 1),
                ),
              ),
            }}
          />
        ))}
      </View>
    )}
  </ScrollView>
  );
};

const CategoryFilterModalContent = ({
  onClose,
  categories,
  excludedCategoryIds,
  onToggleCategory,
  onSelectAll,
  onClearAll,
}: Omit<FoodCategoryFilterModalProps, "visible">) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const tokens = useModeTokens();
  useModalFocusContainment(true, "foods-category-filter-modal", onClose);
  const isDark = colorScheme === "dark";
  const isArabic = isArabicLanguage(i18n.language);
  const isRTL = i18n.dir() === "rtl";
  const optionsReady = useReadyAfterFirstPaint();

  const excludedSet = useMemo(
    () => new Set(excludedCategoryIds),
    [excludedCategoryIds],
  );
  const selectedCount = useMemo(
    () => categories.filter((c) => !excludedSet.has(c.id)).length,
    [categories, excludedSet],
  );

  const iconBoxSize = Math.max(
    responsiveSize(36, { min: 32, max: 42 }),
    Math.round(tokens.surfaces.modal.minTargetSize),
  );
  const checkBoxSize = responsiveSize(24, { min: 22, max: 28 });
  const iconSize = responsiveSize(19 * tokens.fontScale, { min: 17, max: 26 });
  const checkSize = responsiveSize(15 * tokens.fontScale, { min: 13, max: 21 });

  return (
    <View
      className="flex-1 items-center justify-center"
      style={{
        backgroundColor: isDark ? "rgba(0,0,0,0.72)" : "rgba(15,23,42,0.48)",
        paddingHorizontal: Math.max(16, tokens.surfaces.modal.padding),
        paddingVertical: Math.max(24, tokens.surfaces.modal.scrollPaddingBottom),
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
        <CategoryFilterBody
          optionsReady={optionsReady}
          categories={categories}
          excludedSet={excludedSet}
          isRTL={isRTL}
          isArabic={isArabic}
          isDark={isDark}
          iconBoxSize={iconBoxSize}
          checkBoxSize={checkBoxSize}
          iconSize={iconSize}
          checkSize={checkSize}
          loadingLabel={t("foods.loading")}
          onToggleCategory={onToggleCategory}
        />
        <FoodCategoryFilterFooter onClose={onClose} />
      </View>
    </View>
  );
};

const FoodCategoryFilterModal = memo(function FoodCategoryFilterModal({
  visible,
  onClose,
  categories,
  excludedCategoryIds,
  onToggleCategory,
  onSelectAll,
  onClearAll,
}: FoodCategoryFilterModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {visible ? (
        <CategoryFilterModalContent
          onClose={onClose}
          categories={categories}
          excludedCategoryIds={excludedCategoryIds}
          onToggleCategory={onToggleCategory}
          onSelectAll={onSelectAll}
          onClearAll={onClearAll}
        />
      ) : null}
    </Modal>
  );
});
FoodCategoryFilterModal.displayName = "FoodCategoryFilterModal";

export default FoodCategoryFilterModal;
