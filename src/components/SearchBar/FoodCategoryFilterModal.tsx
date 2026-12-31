import React, {
  memo,
  startTransition,
  useEffect,
  useMemo,
  useState,
} from "react";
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

const CATEGORY_RENDER_BATCH = 4;

const useProgressiveCategoryCount = (total: number): number => {
  const [visibleCount, setVisibleCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let frameId = 0;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    if (total <= 0) return;
    let next = Math.min(CATEGORY_RENDER_BATCH, total);
    const scheduleNextBatch = (delayFrame: boolean) => {
      const commit = () => {
        timeoutId = setTimeout(() => {
          if (cancelled) return;
          startTransition(() => setVisibleCount(next));
          if (next < total) {
            next = Math.min(total, next + CATEGORY_RENDER_BATCH);
            scheduleNextBatch(false);
          }
        }, 0);
      };
      if (delayFrame) {
        frameId = requestAnimationFrame(commit);
      } else {
        commit();
      }
    };
    scheduleNextBatch(true);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    };
  }, [total]);

  return visibleCount;
};

type CategoryFilterBodyProps = {
  visibleCount: number;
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
  visibleCount,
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
  const optionsReady = visibleCount > 0;
  const modalGap = tokens.surfaces.modal.gap;
  const estimatedRowHeight = Math.max(
    52,
    Math.round(
      64 *
        (tokens.density === "compact"
          ? 0.85
          : tokens.density === "spacious"
            ? 1.12
            : 1),
    ),
  );
  const renderCategories = optionsReady ? categories.slice(0, visibleCount) : [];
  const remainingCount = categories.length - renderCategories.length;
  const placeholderHeight =
    estimatedRowHeight * 20 + modalGap * 19;
  const remainingHeight =
    remainingCount > 0
      ? estimatedRowHeight * remainingCount +
        modalGap * Math.max(0, remainingCount - 1)
      : 0;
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
      <>
        {renderCategories.map((category) => (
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
        ))}
        {remainingHeight > 0 ? (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            pointerEvents="none"
            style={{ height: remainingHeight }}
          />
        ) : null}
      </>
    ) : (
      <View
        testID="foods-category-filter-loading"
        accessibilityLabel={loadingLabel}
        className="rounded-2xl border border-gray-100 bg-gray-50/70 dark:border-gray-800 dark:bg-gray-800/40"
        style={{ height: placeholderHeight }}
      />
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
  const visibleCount = useProgressiveCategoryCount(categories.length);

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
          visibleCount={visibleCount}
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
