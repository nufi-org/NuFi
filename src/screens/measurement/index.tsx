import ScreenView from "@/src/components/ScreenView";
import useFoodDetails from "@/src/query/hooks/useFoodDetails";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { Alert, Image, Text, TouchableOpacity, View } from "react-native";
import {
  ServingIcon,
  OunceIcon,
  CupIcon,
  GramIcon,
  PieceIcon,
  SliceIcon,
  DozenIcon,
  BowlIcon,
  PortionIcon,
  PlateIcon,
} from "@/src/assets/icons";
import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { useColorScheme } from "nativewind";
import { useEffect, useState } from "react";
import Button from "@/src/components/Button";
import useInsertMeal from "@/src/query/hooks/useInsertMeal";
import { Ionicons } from "@expo/vector-icons";
import { HandPortionWidget } from "@/src/components/HandPortionWidget";
import { useCustomizationStore } from "@/src/store/customizationStore";
import { getUsdaCategoryInfo } from "@/src/utils/usdaDatabase";

type Measurement = {
  id?: string;
  type: string;
  unit: number;
  description: string;
  description_en?: string;
  description_ar?: string;
  amount: number;
};

const MeasurementIcons = {
  serving: ServingIcon,
  ounce: OunceIcon,
  cup: CupIcon,
  gram: GramIcon,
  piece: PieceIcon,
  slice: SliceIcon,
  dozen: DozenIcon,
  bowl: BowlIcon,
  portion: PortionIcon,
  plate: PlateIcon,
} as const;

const MeasurementScreen = () => {
  const params = useLocalSearchParams<{
    food?: string | string[];
    mealTime?: string | string[];
    startDate?: string | string[];
    preserveTimestamp?: string | string[];
  }>();
  const getParam = (value?: string | string[]) =>
    Array.isArray(value) ? value[0] : value;
  const food = getParam(params.food);
  const mealTime = getParam(params.mealTime) ?? "breakfast";
  const startDate = getParam(params.startDate);
  const preserveTimestamp = getParam(params.preserveTimestamp) === "1";
  const { initializeForDay, getSubmitPayload, resetToNow } =
    useEntryTimestamp();

  useEffect(() => {
    if (!preserveTimestamp) {
      initializeForDay(startDate);
    }
  }, [initializeForDay, preserveTimestamp, startDate]);

  const { colorScheme } = useColorScheme();
  const { foodDetails } = useFoodDetails(food);
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language?.startsWith("ar");

  const [amountsByFood, setAmountsByFood] = useState<
    Record<string, Record<string, number>>
  >({});
  const [handOverrideByFood, setHandOverrideByFood] = useState<
    Record<string, number | null>
  >({});
  const foodKey = food ?? "";
  const amounts = amountsByFood[foodKey] ?? {};
  const activeHandOverrideGrams = handOverrideByFood[foodKey] ?? null;

  const measurementLayout = useCustomizationStore(
    (state) => state.layouts.measurement,
  );
  const handWidgetLayoutItem = measurementLayout?.find(
    (item) => item.widgetId === "nutrition.hand_portion_widget",
  );
  const isHandWidgetVisible = handWidgetLayoutItem
    ? handWidgetLayoutItem.visible
    : true;

  const measurements: Measurement[] = (foodDetails?.measurements ?? []).map(
    (measurement, index) => {
      const itemKey = measurement.id || `${measurement.type}-${index}`;
      return {
        ...measurement,
        id: itemKey,
        amount: amounts[itemKey] ?? 0,
      };
    },
  );

  const calculateStandardWeight = () => {
    return measurements.reduce((acc, measurement) => {
      return acc + measurement.amount * measurement.unit;
    }, 0);
  };

  const calculateTotalWeight = () => {
    if (activeHandOverrideGrams !== null && activeHandOverrideGrams > 0) {
      return activeHandOverrideGrams;
    }
    return calculateStandardWeight();
  };

  const { insertMeal } = useInsertMeal({
    foods: [
      {
        id: food ?? "",
        multiplier: calculateTotalWeight() / 100,
      },
    ],
    mealTime,
    date:
      startDate && !Number.isNaN(new Date(startDate).getTime())
        ? new Date(startDate)
        : new Date(),
  });

  const handleAmountChange = (key: string, amount: number) => {
    setHandOverrideByFood((prev) => ({
      ...prev,
      [foodKey]: null,
    }));
    setAmountsByFood((previousByFood) => {
      const previous = previousByFood[foodKey] ?? {};
      return {
        ...previousByFood,
        [foodKey]: {
          ...previous,
          [key]: Math.max(0, (previous[key] ?? 0) + amount),
        },
      };
    });
  };

  const displayName = isArabic
    ? foodDetails?.name_ar || foodDetails?.name || foodDetails?.foodName || ""
    : foodDetails?.name_en || foodDetails?.name || foodDetails?.foodName || "";

  const categoryInfo = getUsdaCategoryInfo(
    foodDetails?.category_id ?? foodDetails?.wweia_category_number,
    i18n.language,
  );
  const categoryTitle = isArabic
    ? foodDetails?.category_ar ||
      categoryInfo.name ||
      foodDetails?.category_description
    : foodDetails?.category_description ||
      categoryInfo.name ||
      foodDetails?.category_ar;

  const totalWeight = Math.round(calculateTotalWeight() * 10) / 10;
  const totalCalories =
    Math.round(((calculateTotalWeight() / 100) * (foodDetails?.energy ?? 0)) * 10) / 10;

  return (
    <ScreenView padding scrollable>
      <View className="flex items-center justify-between gap-4">
        <Text className="text-2xl font-bold text-center text-black dark:text-white">
          {displayName}
        </Text>

        <View className="w-full">
          <ConsumedAtChip
            variant="form"
            testID="measurement-consumed-at-chip"
          />
        </View>

        {foodDetails?.highResImage ? (
          <Image
            className="h-[160px] w-full rounded-lg"
            style={{ resizeMode: "cover" }}
            source={{ uri: foodDetails.highResImage }}
          />
        ) : (
          <View className="h-32 w-full items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/40">
            <Ionicons
              name={(categoryInfo.icon as any) || "nutrition"}
              size={48}
              color="#059669"
            />
            {categoryTitle ? (
              <Text className="mt-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {categoryTitle}
              </Text>
            ) : null}
          </View>
        )}

        {isHandWidgetVisible && foodDetails ? (
          <HandPortionWidget
            food={{
              id: foodKey,
              fdcId: Number.isFinite(Number(foodKey.replace(/\D/g, "")))
                ? Number(foodKey.replace(/\D/g, "")) || null
                : null,
              categoryId:
                foodDetails.category_id ?? foodDetails.wweia_category_number ?? 0,
              nameEn:
                foodDetails.name_en ||
                foodDetails.name ||
                foodDetails.foodName ||
                "",
              nameAr: foodDetails.name_ar || "",
              source:
                foodDetails.food_source === "foundation" ||
                foodDetails.food_source === "fndds" ||
                foodDetails.food_source === "sr_legacy"
                  ? foodDetails.food_source
                  : undefined,
            }}
            measurements={measurements}
            activeEstimateGrams={activeHandOverrideGrams}
            size={handWidgetLayoutItem?.size ?? "full"}
            onApplyEstimateGrams={(grams) =>
              setHandOverrideByFood((prev) => ({
                ...prev,
                [foodKey]: grams,
              }))
            }
            onSwitchToGrams={() =>
              setHandOverrideByFood((prev) => ({
                ...prev,
                [foodKey]: null,
              }))
            }
          />
        ) : null}

        <View className="flex w-full flex-col gap-4">
          {measurements.map((measurement, index) => {
            const itemKey = measurement.id || `${measurement.type}-${index}`;
            const desc = isArabic
              ? measurement.description_ar || measurement.description
              : measurement.description_en || measurement.description;

            const iconKey = measurement.type?.toLowerCase() as keyof typeof MeasurementIcons;
            const iconSource = MeasurementIcons[iconKey] || MeasurementIcons.serving;

            return (
              <View
                key={itemKey}
                className="flex w-full flex-col items-center justify-between rounded-lg bg-gray-100 pb-2 dark:bg-gray-800"
              >
                <View className="flex w-full flex-row items-center justify-between rounded-lg bg-gray-100 p-4 dark:bg-gray-800">
                  <View className="flex flex-row items-center flex-1 mr-2">
                    <Image
                      source={iconSource}
                      className="mr-3 h-10 w-10 rounded-lg"
                      style={{
                        width: 40,
                        height: 40,
                        tintColor: colorScheme === "dark" ? "white" : "black",
                        resizeMode: "contain",
                      }}
                    />
                    <View className="flex flex-col flex-1">
                      <Text className="text-base font-bold text-black dark:text-white">
                        {t(
                          `home.addMeal.MEASUREMENTS.${measurement.type.toUpperCase()}`,
                          { defaultValue: measurement.type },
                        )}
                      </Text>
                      {(() => {
                        const subtitleText = `${desc} (${measurement.unit} ${t("foods.units.g")})`;
                        return (
                          <Text className="text-xs text-gray-500 dark:text-gray-400">
                            {subtitleText}
                          </Text>
                        );
                      })()}
                    </View>
                  </View>

                  <View className="flex flex-row items-center gap-2">
                    <TouchableOpacity
                      onPress={() => handleAmountChange(itemKey, -1)}
                      className="rounded-lg bg-gray-200 p-2 dark:bg-gray-700"
                    >
                      <Ionicons
                        name="remove"
                        size={18}
                        color={colorScheme === "dark" ? "white" : "black"}
                      />
                    </TouchableOpacity>
                    <View className="flex w-8 flex-col items-center justify-center">
                      <Text className="text-xl font-bold text-black dark:text-white">
                        {measurement.amount}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleAmountChange(itemKey, 1)}
                      className="rounded-lg bg-gray-200 p-2 dark:bg-gray-700"
                    >
                      <Ionicons
                        name="add"
                        size={18}
                        color={colorScheme === "dark" ? "white" : "black"}
                      />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      </View>

      <View className="mt-4 flex flex-col items-center justify-center gap-2">
        <Text className="text-lg font-bold text-black dark:text-white">
          {t("home.addMeal.MEASUREMENTS.TOTAL_WEIGHT")}
          {totalWeight} {t("foods.units.g")}
        </Text>
        <Text className="text-lg font-bold text-black dark:text-white">
          {t("home.addMeal.MEASUREMENTS.TOTAL_CALORIES")}
          {totalCalories} {t("foods.units.kcal")}
        </Text>
        <Button
          label={t("home.addMeal.MEASUREMENTS.ADD_MEAL")}
          onPress={() => {
            const currentTotalWeight = calculateTotalWeight();
            const multiplier = currentTotalWeight / 100;

            if (currentTotalWeight > 0 && multiplier > 0) {
              const payload = getSubmitPayload();
              insertMeal({
                foods: [
                  {
                    id: food ?? "",
                    multiplier,
                  },
                ],
                mealTime,
                date: payload.date,
                consumedAt: payload.consumedAt,
                timezone: payload.timezone,
                utcOffsetMinutes: payload.utcOffsetMinutes,
              });
              resetToNow();
              router.replace("/(auth)/(tabs)/(home)");
            } else {
              Alert.alert(t("home.addMeal.MEASUREMENTS.NO_MEASUREMENT"));
            }
          }}
        />
      </View>
    </ScreenView>
  );
};

export default MeasurementScreen;
