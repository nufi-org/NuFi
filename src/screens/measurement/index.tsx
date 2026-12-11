import { translateText } from "@/src/i18n";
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
import { useColorScheme } from "nativewind";
import { useState } from "react";
import Button from "@/src/components/Button";
import useInsertMeal from "@/src/query/hooks/useInsertMeal";

type Measurement = {
  type: string;
  unit: number;
  description: string;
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
  }>();
  const getParam = (value?: string | string[]) =>
    Array.isArray(value) ? value[0] : value;
  const food = getParam(params.food);
  const mealTime = getParam(params.mealTime) ?? "breakfast";
  const startDate = getParam(params.startDate);
  const { colorScheme } = useColorScheme();
  const { foodDetails } = useFoodDetails(food);
  const { t } = useTranslation();
  const [amountsByFood, setAmountsByFood] = useState<
    Record<string, Record<string, number>>
  >({});
  const foodKey = food ?? "";
  const amounts = amountsByFood[foodKey] ?? {};
  const measurements: Measurement[] = (foodDetails?.measurements ?? []).map(
    (measurement) => ({
      ...measurement,
      amount: amounts[measurement.type] ?? 0,
    }),
  );

  const calculateTotalWeight = () => {
    return measurements.reduce((acc, measurement) => {
      return acc + measurement.amount * measurement.unit;
    }, 0);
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

  const handleAmountChange = (type: string, amount: number) => {
    setAmountsByFood((previousByFood) => {
      const previous = previousByFood[foodKey] ?? {};
      return {
        ...previousByFood,
        [foodKey]: {
          ...previous,
          [type]: Math.max(0, (previous[type] ?? 0) + amount),
        },
      };
    });
  };

  return (
    <ScreenView padding scrollable>
      <View className="flex items-center justify-between gap-4">
        <Text className="text-2xl font-bold text-black dark:text-white">
          {foodDetails?.foodName}
        </Text>
        <Image
          className="h-[160px] w-full rounded-lg"
          style={{ resizeMode: "cover" }}
          source={{ uri: foodDetails?.highResImage }}
        />

        <View className="flex w-full flex-col gap-4">
          {measurements.map((measurement) => (
            <View
              key={measurement.type}
              className="flex w-full flex-col items-center justify-between rounded-lg bg-gray-100 pb-2 dark:bg-gray-800"
            >
              <View className="flex w-full flex-row items-center justify-between rounded-lg bg-gray-100 p-4 dark:bg-gray-800">
                <View className="flex flex-row items-center">
                  <Image
                    source={
                      MeasurementIcons[
                        measurement.type as keyof typeof MeasurementIcons
                      ] || MeasurementIcons.serving
                    }
                    className="mr-4 h-10 w-10 rounded-lg"
                    style={{
                      width: 40,
                      height: 40,
                      tintColor: colorScheme === "dark" ? "white" : "black",
                      resizeMode: "contain",
                    }}
                  />
                  <View className="flex flex-col gap-2">
                    <Text className="text-lg font-bold text-black dark:text-white">
                      {t(
                        `home.addMeal.MEASUREMENTS.${measurement.type.toUpperCase()}`,
                      )}
                    </Text>
                  </View>
                </View>

                <View className="flex flex-row items-center gap-2">
                  <TouchableOpacity
                    onPress={() => handleAmountChange(measurement.type, -1)}
                    className="rounded-lg bg-gray-200 px-4 py-2"
                  >
                    <Text className="text-2xl font-bold">
                      {translateText("-")}
                    </Text>
                  </TouchableOpacity>
                  <View className="flex w-10 flex-col items-center justify-center gap-2">
                    <Text className="text-2xl font-bold text-black dark:text-white">
                      {measurements.find((m) => m.type === measurement.type)
                        ?.amount || 0}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleAmountChange(measurement.type, 1)}
                    className="rounded-lg bg-gray-200 px-4 py-2"
                  >
                    <Text className="text-2xl font-bold">
                      {translateText("+")}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
              <Text className="text-sm text-gray-500">
                {measurement.description}
              </Text>
            </View>
          ))}
        </View>
      </View>
      <View className="mt-4 flex flex-col items-center justify-center gap-2">
        <Text className="text-lg font-bold text-black dark:text-white">
          {translateText("Total Weight: ")}
          {calculateTotalWeight()}
          {translateText(" gr ")}
        </Text>
        <Text className="text-lg font-bold text-black dark:text-white">
          {translateText("Total Calories: ")}
          {(calculateTotalWeight() / 100) * (foodDetails?.energy ?? 0)}
          {translateText(" kcal ")}
        </Text>
        <Button
          label={t("home.addMeal.MEASUREMENTS.ADD_MEAL")}
          onPress={() => {
            //log total weight
            const totalWeight = calculateTotalWeight();
            const multiplier = totalWeight / 100;

            if (totalWeight > 0 && multiplier > 0) {
              insertMeal();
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
