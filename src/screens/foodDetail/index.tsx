import ScreenView from "@/src/components/ScreenView";
import useFoodDetails from "@/src/query/hooks/useFoodDetails";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useColorScheme } from "nativewind";
import {
  Text,
  View,
  Image as RNImage,
  ImageSourcePropType,
  ActivityIndicator,
  Pressable,
} from "react-native";
import { Defs, LinearGradient, Rect, Stop, Svg } from "react-native-svg";
import { IconColors } from "@/src/constants/Colors";
import {
  CaffeineIcon,
  CalciumIcon,
  CarbsIcon,
  CholesterolIcon,
  EnergyIcon,
  FatIcon,
  FiberIcon,
  IronIcon,
  MagnesiumIcon,
  PotassiumIcon,
  ProteinIcon,
  SeleniumIcon,
  SodiumIcon,
  SugarIcon,
  Vitamin_AIcon,
  Vitamin_CIcon,
  Vitamin_DIcon,
  Vitamin_EIcon,
  Vitamin_KIcon,
} from "@/src/assets/icons";
import GenericNutrientIcon from "@/src/assets/icons/generic_nutrient.png";
import Animated, { FadeIn } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import nutritionInfo from "../nutritionDetail/constants";
import { getUsdaCategoryInfo } from "@/src/utils/usdaDatabase";

const NutrientIconMap: Record<number, ImageSourcePropType> = {
  1057: CaffeineIcon,
  1087: CalciumIcon,
  1253: CholesterolIcon,
  1079: FiberIcon,
  1089: IronIcon,
  1090: MagnesiumIcon,
  1092: PotassiumIcon,
  1103: SeleniumIcon,
  1093: SodiumIcon,
  2000: SugarIcon,
  1106: Vitamin_AIcon,
  1104: Vitamin_AIcon,
  1162: Vitamin_CIcon,
  1114: Vitamin_DIcon,
  1110: Vitamin_DIcon,
  1109: Vitamin_EIcon,
  1185: Vitamin_KIcon,
};

const InfoCard = ({
  title,
  value,
  unit,
  icon,
  iconColor,
  delay,
  onPress,
}: {
  title: string;
  value: number;
  unit: string;
  icon: ImageSourcePropType;
  iconColor?: string;
  delay: number;
  onPress?: () => void;
}) => (
  <Animated.View entering={FadeIn.delay(delay)} className="flex-1">
    <Pressable
      onPress={onPress}
      className="items-center justify-center rounded-lg bg-gray-100 p-2 dark:bg-gray-700"
    >
      <RNImage
        source={icon}
        className="h-8 w-8"
        style={{ width: 32, height: 32, tintColor: iconColor }}
      />
      <View className="items-center justify-center">
        <Text
          numberOfLines={1}
          className="text-xs font-semibold text-gray-500 dark:text-gray-400"
        >
          {title}
        </Text>
        <Text
          numberOfLines={1}
          className="text-lg font-extrabold text-black dark:text-white"
        >
          {value} <Text className="text-xs font-normal">{unit}</Text>
        </Text>
      </View>
    </Pressable>
  </Animated.View>
);

const Row = ({ children }: { children: React.ReactNode }) => (
  <View className="flex flex-row justify-between gap-2">{children}</View>
);

const FoodDetail = () => {
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language?.startsWith("ar");
  const { colorScheme } = useColorScheme();
  const stopColor = colorScheme === "dark" ? "#000000" : "#ffffff";

  const { foodId } = useLocalSearchParams<{ foodId: string }>();
  const { foodDetails, isLoading } = useFoodDetails(foodId);

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="large" color="#10B981" />
      </View>
    );
  }

  const categoryInfo = getUsdaCategoryInfo(foodDetails?.category_id, i18n.language);
  const displayName = isArabic
    ? foodDetails?.name_ar || foodDetails?.name || foodDetails?.foodName || ""
    : foodDetails?.name_en || foodDetails?.name || foodDetails?.foodName || "";

  const categoryTitle = isArabic
    ? foodDetails?.category_ar || categoryInfo.name || foodDetails?.category_description
    : foodDetails?.category_description || categoryInfo.name || foodDetails?.category_ar;

  const mainDesc = isArabic
    ? foodDetails?.main_food_description_ar || foodDetails?.main_food_description
    : foodDetails?.main_food_description || foodDetails?.main_food_description_ar;

  const infoCardData = [
    [
      {
        id: "calories",
        title: t("foods.nutrients.calories"),
        value: foodDetails?.energy ?? 0,
        unit: t("foods.units.cal"),
        icon: EnergyIcon,
        iconColor: IconColors.energy,
        color: "#FFDDC1",
        darkColor: "#FFABAB",
      },
      {
        id: "protein",
        title: t("foods.nutrients.protein"),
        value: foodDetails?.protein ?? 0,
        unit: t("foods.units.g"),
        icon: ProteinIcon,
        iconColor: IconColors.protein,
        color: "#C1E1FF",
        darkColor: "#A0D6E3",
      },
      {
        id: "carbs",
        title: t("foods.nutrients.carbs"),
        value: foodDetails?.carbohydrate ?? 0,
        unit: t("foods.units.g"),
        icon: CarbsIcon,
        iconColor: IconColors.carbohydrate,
        color: "#FFECBC",
        darkColor: "#FFE8A1",
      },
      {
        id: "fat",
        title: t("foods.nutrients.fat"),
        value: foodDetails?.total_fat ?? foodDetails?.fat ?? 0,
        unit: t("foods.units.g"),
        icon: FatIcon,
        iconColor: IconColors.fat,
        color: "#C4E1C1",
        darkColor: "#A8D8B9",
      },
    ],
    [
      {
        id: "sugars",
        title: t("foods.nutrients.sugars"),
        value: foodDetails?.sugars_total ?? 0,
        unit: t("foods.units.g"),
        icon: SugarIcon,
        color: "#FFB2B2",
        darkColor: "#FF8D8D",
      },
      {
        id: "calcium",
        title: t("foods.nutrients.calcium"),
        value: foodDetails?.calcium ?? 0,
        unit: t("foods.units.mg"),
        icon: CalciumIcon,
        color: "#B2D3FF",
        darkColor: "#A1C6FF",
      },
      {
        id: "sodium",
        title: t("foods.nutrients.sodium"),
        value: foodDetails?.sodium ?? 0,
        unit: t("foods.units.mg"),
        icon: SodiumIcon,
        color: "#FFC3B1",
        darkColor: "#FFAB91",
      },
      {
        id: "cholesterol",
        title: t("foods.nutrients.cholesterol"),
        value: foodDetails?.cholesterol ?? 0,
        unit: t("foods.units.mg"),
        icon: CholesterolIcon,
        color: "#D1C4E9",
        darkColor: "#B39DDB",
      },
      {
        id: "fiber",
        title: t("foods.nutrients.fiber"),
        value: foodDetails?.fiber_total ?? 0,
        unit: t("foods.units.g"),
        icon: FiberIcon,
        color: "#C8E6C9",
        darkColor: "#A5D6A7",
      },
    ],
    [
      {
        id: "iron",
        title: t("foods.nutrients.iron"),
        value: foodDetails?.iron ?? 0,
        unit: t("foods.units.mg"),
        icon: IronIcon,
        color: "#FFCCBC",
        darkColor: "#FFAB91",
      },
      {
        id: "magnesium",
        title: t("foods.nutrients.magnesium"),
        value: foodDetails?.magnesium ?? 0,
        unit: t("foods.units.mg"),
        icon: MagnesiumIcon,
        color: "#B3E5FC",
        darkColor: "#81D4FA",
      },
      {
        id: "caffeine",
        title: t("foods.nutrients.caffeine"),
        value: foodDetails?.caffeine ?? 0,
        unit: t("foods.units.mg"),
        icon: CaffeineIcon,
        color: "#FFE57F",
        darkColor: "#FFD740",
      },
      {
        id: "potassium",
        title: t("foods.nutrients.potassium"),
        value: foodDetails?.potassium ?? 0,
        unit: t("foods.units.mg"),
        icon: PotassiumIcon,
        color: "#B2DFDB",
        darkColor: "#80CBC4",
      },
      {
        id: "selenium",
        title: t("foods.nutrients.selenium"),
        value: foodDetails?.selenium ?? 0,
        unit: t("foods.units.mcg"),
        icon: SeleniumIcon,
        color: "#FFABAB",
        darkColor: "#FF6F6F",
      },
    ],
    [
      {
        id: "vitamin_c",
        title: t("foods.nutrients.vitamin_c"),
        value: foodDetails?.vitamin_c ?? 0,
        unit: t("foods.units.mg"),
        icon: Vitamin_CIcon,
        color: "#C5CAE9",
        darkColor: "#9FA8DA",
      },
      {
        id: "vitamin_d",
        title: t("foods.nutrients.vitamin_d"),
        value: foodDetails?.vitamin_d ?? 0,
        unit: t("foods.units.mcg"),
        icon: Vitamin_DIcon,
        color: "#E1BEE7",
        darkColor: "#D81B60",
      },
      {
        id: "vitamin_k",
        title: t("foods.nutrients.vitamin_k"),
        value: foodDetails?.vitamin_k ?? 0,
        unit: t("foods.units.mcg"),
        icon: Vitamin_KIcon,
        color: "#C8E6C9",
        darkColor: "#A5D6A7",
      },
      {
        id: "vitamin_a",
        title: t("foods.nutrients.vitamin_a"),
        value: foodDetails?.vitamin_a ?? 0,
        unit: t("foods.units.mcg"),
        icon: Vitamin_AIcon,
        color: "#FFCCBC",
        darkColor: "#FFAB91",
      },
      {
        id: "vitamin_e",
        title: t("foods.nutrients.vitamin_e"),
        value: foodDetails?.vitamin_e ?? 0,
        unit: t("foods.units.mg"),
        icon: Vitamin_EIcon,
        color: "#D1C4E9",
        darkColor: "#B39DDB",
      },
    ],
  ];

  // Group all non-zero additional nutrients dynamically (filtering out zero values)
  const additional = foodDetails?.additionalNutrients ?? [];
  const groupedNutrients: Record<string, typeof additional> = {};
  for (const item of additional) {
    if (item.amount <= 0) continue;
    const g = item.group || "other";
    if (!groupedNutrients[g]) groupedNutrients[g] = [];
    groupedNutrients[g].push(item);
  }

  const groupTitleMap: Record<string, string> = {
    vitamin: t("foods.vitamins"),
    mineral: t("foods.minerals"),
    fatty_acid: t("foods.fattyAcids"),
    amino_acid: t("foods.aminoAcids"),
    carbohydrate: t("foods.carbohydratesAndSugars"),
    other: t("foods.otherNutrients"),
  };

  const measurements = foodDetails?.measurements ?? [];

  return (
    <ScreenView scrollable>
      <View className="h-80 items-center justify-center overflow-hidden bg-emerald-50 dark:bg-emerald-950/30">
        {foodDetails?.highResImage ? (
          <Image
            source={{
              uri: foodDetails.highResImage,
            }}
            style={{ width: "100%", height: "100%", position: "absolute" }}
            transition={{
              duration: 300,
              effect: "cross-dissolve",
            }}
          />
        ) : (
          <View className="items-center justify-center">
            <View className="mb-4 h-24 w-24 items-center justify-center rounded-3xl bg-emerald-100 shadow-sm dark:bg-emerald-900/60">
              <Ionicons
                name={(categoryInfo.icon as any) || "nutrition"}
                size={48}
                color="#059669"
              />
            </View>
            {categoryTitle ? (
              <View className="rounded-full bg-emerald-100/90 px-3 py-1 dark:bg-emerald-900/80">
                <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                  {categoryTitle}
                </Text>
              </View>
            ) : null}
          </View>
        )}

        <Svg
          width="100%"
          height="320"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute"
        >
          <Defs>
            <LinearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={stopColor} stopOpacity="0" />
              <Stop offset="0.2" stopColor={stopColor} stopOpacity="0.1" />
              <Stop offset="0.6" stopColor={stopColor} stopOpacity="0.7" />
              <Stop offset="0.95" stopColor={stopColor} stopOpacity="1" />
              <Stop offset="1" stopColor={stopColor} stopOpacity="1" />
            </LinearGradient>
          </Defs>

          <Rect x="0" y="0" width="100" height="100" fill="url(#grad)" />
        </Svg>

        <View className="absolute bottom-4 left-4 right-4 z-10 items-center">
          <Text
            numberOfLines={2}
            className="text-center text-2xl font-bold text-black dark:text-white"
          >
            {displayName}
          </Text>
          <Text className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {t("foods.standard100g")}
          </Text>
        </View>
      </View>

      <View
        className="flex-1 p-4"
        style={{ borderTopLeftRadius: 24, borderTopRightRadius: 24 }}
      >
        <Text className="mb-2 text-lg font-semibold text-black dark:text-white">
          {t("foods.macroNutrients")}
        </Text>
        <Row>
          {infoCardData[0].map((card, index) => (
            <InfoCard
              key={index}
              {...card}
              delay={100 + (index + 1) * 100}
              onPress={() => {
                router.push({
                  pathname: "/nutritionDetail",
                  params: {
                    foodId,
                    nutrientId: card.id,
                  },
                });
              }}
            />
          ))}
        </Row>

        <Text className="my-2 text-lg font-semibold text-black dark:text-white">
          {t("foods.detail")}
        </Text>

        <View className="flex flex-col gap-1 rounded-lg bg-gray-100 p-4 dark:bg-gray-800">
          {categoryTitle ? (
            <Text className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {categoryTitle}
            </Text>
          ) : null}
          <Text className="text-sm text-gray-800 dark:text-gray-300">
            {mainDesc || displayName}
          </Text>
        </View>

        {measurements.length > 0 ? (
          <View className="mt-4">
            <View className="mb-2 flex-row items-center justify-between">
              <Text className="text-lg font-semibold text-black dark:text-white">
                {t("foods.portions")}
              </Text>
              <Pressable
                onPress={() => {
                  router.push({
                    pathname: "/measurement",
                    params: { food: foodId },
                  });
                }}
                className="rounded-full bg-emerald-600 px-3 py-1"
              >
                <Text className="text-xs font-semibold text-white">
                  {t("home.addMeal.MEASUREMENTS.ADD_MEAL")}
                </Text>
              </Pressable>
            </View>
            <View className="flex flex-col gap-2 rounded-lg bg-gray-100 p-3 dark:bg-gray-800">
              {measurements.map((m, idx) => {
                const desc = isArabic
                  ? m.description_ar || m.description
                  : m.description_en || m.description;
                return (
                  <View
                    key={m.id || `${m.type}-${idx}`}
                    className="flex-row items-center justify-between border-b border-gray-200 py-1.5 last:border-b-0 dark:border-gray-700"
                  >
                    <Text className="flex-1 text-sm text-gray-800 dark:text-gray-200">
                      {desc}
                    </Text>
                    <Text className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {m.unit} {t("foods.units.g")}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        <Text className="my-2 mt-4 text-lg font-semibold text-black dark:text-white">
          {t("foods.otherNutrients")}
        </Text>
        <View className="mb-4 flex flex-col gap-2">
          {infoCardData.slice(1).map((row, index_row) => (
            <Row key={index_row}>
              {row.map((card, index) => (
                <InfoCard
                  onPress={() => {
                    if (!Object.keys(nutritionInfo).includes(card.id)) {
                      return;
                    }

                    router.push({
                      pathname: "/nutritionDetail",
                      params: {
                        foodId,
                        nutrientId: card.id,
                      },
                    });
                  }}
                  key={card.id}
                  {...card}
                  delay={500 + (index + 1) * 100 + (index_row + 1) * 100}
                />
              ))}
            </Row>
          ))}
        </View>

        {Object.keys(groupedNutrients).length > 0 ? (
          <View className="mt-2 flex flex-col gap-4">
            {Object.entries(groupedNutrients).map(([groupKey, items]) => (
              <View
                key={groupKey}
                className="rounded-xl bg-gray-100 p-4 dark:bg-gray-800"
              >
                <Text className="mb-2 text-sm font-bold text-gray-900 dark:text-gray-100">
                  {groupTitleMap[groupKey] || groupKey}
                </Text>
                <View className="flex flex-col gap-1.5">
                  {items.map((item) => {
                    const itemAmountText = `${item.amount} ${isArabic ? item.unit_ar : item.unit_en}`;
                    const nutrientIcon = NutrientIconMap[item.id] || GenericNutrientIcon;
                    const nutrientName = isArabic ? item.name_ar : item.name_en;

                    return (
                      <View
                        key={item.id}
                        className="flex-row items-center justify-between py-1.5 border-b border-gray-200/50 dark:border-gray-700/50 last:border-b-0"
                      >
                        <View className="flex-row items-center flex-1 mr-2">
                          <RNImage
                            source={nutrientIcon}
                            className="mr-2 h-5 w-5"
                            style={{ width: 20, height: 20, resizeMode: "contain", tintColor: "#10B981" }}
                          />
                          <Text className="text-xs text-gray-700 dark:text-gray-300 flex-1" numberOfLines={1}>
                            {nutrientName}
                          </Text>
                        </View>
                        <Text className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                          {itemAmountText}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </ScreenView>
  );
};

export default FoodDetail;
