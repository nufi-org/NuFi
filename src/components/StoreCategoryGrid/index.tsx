import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  STORE_CATEGORIES,
  type StoreCategoryDescriptor,
  type StoreCategoryId,
} from "@/src/utils/storeCategories";

export interface StoreCategoryGridProps {
  selectedCategory: StoreCategoryId | null;
  counts: Record<StoreCategoryId, number>;
  onSelectCategory: (categoryId: StoreCategoryId | null) => void;
}

const CategoryRectangle = ({
  category,
  count,
  isSelected,
  isRTL,
  onPress,
  titleSize,
  descSize,
  iconSize,
  cardPaddingX,
  cardPaddingY,
}: {
  category: StoreCategoryDescriptor;
  count: number;
  isSelected: boolean;
  isRTL: boolean;
  onPress: () => void;
  titleSize: number;
  descSize: number;
  iconSize: number;
  cardPaddingX: number;
  cardPaddingY: number;
}) => {
  const { t } = useTranslation();
  const title = t(category.titleKey);
  const subtitle = t(category.subtitleKey);

  return (
    <TouchableOpacity
      testID={`store-category-tile-${category.id}`}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected, expanded: isSelected }}
      accessibilityLabel={t("addonsStore.category_tile_a11y", {
        title,
        count,
      })}
      activeOpacity={0.82}
      onPress={onPress}
      style={[
        styles.tile,
        {
          direction: isRTL ? "rtl" : "ltr",
          paddingHorizontal: cardPaddingX,
          paddingVertical: cardPaddingY,
          borderColor: isSelected ? category.accentColor : "#27272A",
          backgroundColor: isSelected ? category.tintBackground : "#18181B",
        },
      ]}
    >
      <View
        style={[
          styles.tileHeader,
          { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
        ]}
      >
        <Ionicons
          name={category.iconName}
          size={iconSize}
          color={category.accentColor}
        />
        <Text
          style={[
            styles.tileCount,
            {
              color:
                isSelected || count > 0 ? category.accentColor : "#71717A",
            },
          ]}
        >
          {count}
        </Text>
      </View>

      <Text
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[
          styles.tileTitle,
          {
            fontSize: titleSize,
            textAlign: isRTL ? "right" : "left",
          },
        ]}
      >
        {title}
      </Text>

      <Text
        numberOfLines={2}
        ellipsizeMode="tail"
        style={[
          styles.tileDesc,
          {
            fontSize: descSize,
            textAlign: isRTL ? "right" : "left",
          },
        ]}
      >
        {subtitle}
      </Text>
    </TouchableOpacity>
  );
};

export default function StoreCategoryGrid({
  selectedCategory,
  counts,
  onSelectCategory,
}: StoreCategoryGridProps) {
  const { t, i18n } = useTranslation();
  const { scale, responsiveSize } = useProportionalScale();
  const isRTL = i18n.dir() === "rtl";

  const gap = scale(10, { min: 8, max: 14 });
  const cardPaddingX = scale(11, { min: 9, max: 15 });
  const cardPaddingY = responsiveSize(10, { min: 8, max: 13 });
  const titleSize = responsiveSize(13, { min: 12, max: 15 });
  const descSize = responsiveSize(11, { min: 10, max: 12.5 });
  const iconSize = responsiveSize(18, { min: 16, max: 22 });

  const firstRow = STORE_CATEGORIES.slice(0, 2);
  const secondRow = STORE_CATEGORIES.slice(2, 4);

  return (
    <View
      testID="store-category-grid"
      style={[
        styles.wrapper,
        {
          direction: isRTL ? "rtl" : "ltr",
        },
      ]}
    >
      <View
        style={[
          styles.headerRow,
          { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
        ]}
      >
        <Text style={styles.sectionTitle}>
          {t("addonsStore.categories_title")}
        </Text>
        {selectedCategory !== null ? (
          <TouchableOpacity
            testID="store-category-reset"
            accessibilityRole="button"
            onPress={() => onSelectCategory(null)}
            hitSlop={8}
          >
            <Text style={styles.resetText}>
              {t("addonsStore.all_categories")}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {[firstRow, secondRow].map((row, rowIndex) => (
        <View
          key={`category-row-${rowIndex}`}
          style={[
            styles.row,
            {
              flexDirection: "row",
              direction: isRTL ? "rtl" : "ltr",
              gap,
              marginBottom: rowIndex === 0 ? gap : 0,
            },
          ]}
        >
          {row.map((category) => {
            const isSelected = selectedCategory === category.id;
            return (
              <CategoryRectangle
                key={category.id}
                category={category}
                count={counts[category.id] ?? 0}
                isSelected={isSelected}
                isRTL={isRTL}
                onPress={() =>
                  onSelectCategory(isSelected ? null : category.id)
                }
                titleSize={titleSize}
                descSize={descSize}
                iconSize={iconSize}
                cardPaddingX={cardPaddingX}
                cardPaddingY={cardPaddingY}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 16,
  },
  headerRow: {
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionTitle: {
    color: "#E4E4E7",
    fontSize: 13,
    fontWeight: "700",
  },
  resetText: {
    color: "#38BDF8",
    fontSize: 12.5,
    fontWeight: "600",
  },
  row: {
    width: "100%",
    alignItems: "stretch",
  },
  tile: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderWidth: 1.25,
    justifyContent: "flex-start",
  },
  tileHeader: {
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  tileCount: {
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  tileTitle: {
    color: "#F4F4F5",
    fontWeight: "700",
    marginBottom: 3,
  },
  tileDesc: {
    color: "#A1A1AA",
    lineHeight: 15,
  },
});
