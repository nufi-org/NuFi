import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import {
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
  searchAllFoods,
} from "@/src/utils/usdaDatabase";
import { inferSearchItemType } from "@/src/utils/foodSearchEngine";
import { inferFoodItemType, type FavoriteItemType } from "@/src/utils/favorites";
import { isFoodAllowedForDrinkSearch } from "@/src/utils/nutritionSystem";
import { useProportionalScale } from "@/src/utils/scaling";

export interface CatalogPickerFood {
  id: string;
  name_en: string;
  name_ar: string;
  aliases: string[];
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  categoryId: number;
  image?: string;
}

export interface CatalogPickerModalProps {
  visible: boolean;
  mode?: FavoriteItemType;
  title: string;
  onSelect: (food: CatalogPickerFood) => void;
  onClose: () => void;
  testID?: string;
}

const CatalogPickerModal: React.FC<CatalogPickerModalProps> = ({
  visible,
  mode,
  title,
  onSelect,
  onClose,
  testID = "catalog-picker-modal",
}) => {
  const { t, i18n } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const language = i18n.resolvedLanguage ?? i18n.language ?? "ar";
  const isRTL = i18n.dir(language) === "rtl";
  const [term, setTerm] = useState("");
  const [items, setItems] = useState<CatalogPickerFood[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setFailed(false);
      try {
        const result = await searchAllFoods({
          searchTerm: term,
          pageSize: 25,
          language,
          filterPredicate: (item) => {
            const itemType = inferFoodItemType({
              id: item.id,
              categoryId: item.categoryId,
              itemType: inferSearchItemType(item),
            });
            if (mode === "drink") {
              return isFoodAllowedForDrinkSearch(item);
            }
            if (mode === "food") {
              return itemType === "food";
            }
            return true;
          },
        });
        if (cancelled) return;
        setItems(
          result.data.map((item) => ({
            id: item.id,
            name_en: item.name_en,
            name_ar: item.name_ar,
            aliases: item.aliases ?? [],
            energy: item.energy,
            protein: item.protein,
            carbohydrate: item.carbohydrate,
            fat: item.fat,
            categoryId: item.categoryId,
            image: item.image,
          })),
        );
      } catch {
        if (!cancelled) {
          setItems([]);
          setFailed(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [language, mode, term, visible]);

  const displayName = useMemo(
    () => (item: CatalogPickerFood) =>
      localizeFoodDisplayName(item, language),
    [language],
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-end bg-black/45">
        <View
          testID={testID}
          className="max-h-[85%] rounded-t-3xl bg-white p-4 dark:bg-zinc-950"
          style={{ direction: isRTL ? "rtl" : "ltr" }}
        >
          <View className="mb-3 flex-row items-center justify-between gap-2">
            <Text
              className="flex-1 text-lg font-bold text-zinc-900 dark:text-white"
              style={{ textAlign: isRTL ? "right" : "left" }}
            >
              {title}
            </Text>
            <Pressable
              testID={`${testID}-close`}
              accessibilityRole="button"
              accessibilityLabel={t("favorites.picker.close")}
              hitSlop={10}
              onPress={onClose}
              className="h-9 w-9 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800"
            >
              <Ionicons name="close" size={responsiveSize(20)} color="#64748B" />
            </Pressable>
          </View>

          <View className="mb-3 flex-row items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 dark:border-zinc-700 dark:bg-zinc-900">
            <Ionicons name="search" size={responsiveSize(18)} color="#64748B" />
            <TextInput
              testID={`${testID}-search`}
              value={term}
              onChangeText={setTerm}
              placeholder={t("favorites.picker.searchPlaceholder")}
              placeholderTextColor="#94A3B8"
              className="min-h-11 flex-1 text-sm text-zinc-900 dark:text-white"
              style={{ textAlign: isRTL ? "right" : "left" }}
              autoCorrect={false}
            />
          </View>

          {loading ? (
            <View className="items-center justify-center py-8">
              <ActivityIndicator color="#059669" />
              <Text className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                {t("favorites.picker.loading")}
              </Text>
            </View>
          ) : failed ? (
            <Text className="py-6 text-center text-sm text-red-600 dark:text-red-300">
              {t("favorites.picker.loadError")}
            </Text>
          ) : items.length === 0 ? (
            <Text className="py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
              {t("favorites.picker.empty")}
            </Text>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled">
              {items.map((item) => {
                const category = getUsdaCategoryInfo(item.categoryId, language);
                return (
                  <Pressable
                    key={item.id}
                    testID={`${testID}-item-${item.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={t("favorites.picker.selectItem", {
                      name: displayName(item),
                    })}
                    onPress={() => onSelect(item)}
                    className="flex-row items-center justify-between gap-3 border-b border-zinc-100 py-3 dark:border-zinc-800"
                  >
                    <View className="min-w-0 flex-1">
                      <Text
                        numberOfLines={2}
                        className="text-sm font-semibold text-zinc-900 dark:text-white"
                        style={{ textAlign: isRTL ? "right" : "left" }}
                      >
                        {displayName(item)}
                      </Text>
                      <Text
                        numberOfLines={1}
                        className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400"
                        style={{ textAlign: isRTL ? "right" : "left" }}
                      >
                        {t("favorites.picker.itemMeta", {
                          category: category.name,
                          value: Math.round(item.energy),
                        })}
                      </Text>
                    </View>
                    <Ionicons
                      name="add-circle-outline"
                      size={responsiveSize(24)}
                      color="#059669"
                    />
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

export default CatalogPickerModal;
