import { translateText } from "@/src/i18n";
import Ionicons from "@expo/vector-icons/Ionicons";
import { clamp } from "lodash";
import { Alert, Pressable, Text, View } from "react-native";
import { useState } from "react";
import useMe from "@/src/query/hooks/useMe";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";

const BOUNDS = {
  min: 35,
  max: 174,
};

const NumberSelector = () => {
  const { me, updateMe } = useMe();
  const { t } = useTranslation();
  const [value, setValue] = useState(me?.weight);
  const { colorScheme } = useColorScheme();

  const currentValue = value ?? me?.weight ?? 70;
  const tokens = useModeTokens();
  const controlSize = Math.max(44, tokens.targetSize);

  const handleWeightUpdate = () => {
    Alert.alert(
      t("NumberSelector.UPDATE_WEIGHT"),
      t("NumberSelector.UPDATE_WEIGHT_MESSAGE", { currentValue }),
      [
        {
          text: t("General.CANCEL"),
          style: "cancel",
        },
        {
          text: t("General.OK"),
          onPress: async () => {
            await updateMe({ weight: currentValue });
          },
        },
      ],
    );
  };

  return (
    <View
      testID="number-selector-root"
      style={{
        direction: tokens.direction,
        gap: tokens.spacing.sm,
        padding: tokens.spacing.md,
      }}
      className="w-full min-w-0 flex-row flex-wrap items-center justify-between gap-2 rounded-2xl border border-gray-200 bg-white p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <View className="min-w-0 flex-row items-center gap-2">
        <Pressable
          testID="number-selector-decrement"
          style={{ minHeight: controlSize, minWidth: controlSize }}
          className="h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 active:bg-gray-200 dark:bg-zinc-800 dark:active:bg-zinc-700"
          onPress={() =>
            setValue(clamp(currentValue - 1, BOUNDS.min, BOUNDS.max))
          }
        >
          <Ionicons
            name="remove"
            size={20}
            color={colorScheme === "dark" ? "white" : "black"}
          />
        </Pressable>

        <View className="min-w-[70px] max-w-[150px] items-center justify-center px-2">
          <Text
            numberOfLines={2}
            className="text-center text-xl font-black text-gray-900 dark:text-gray-100"
          >
            {currentValue}
            {translateText(" ")}
            <Text className="text-xs font-semibold text-gray-500">
              {t("onboarding.unitNames.kg")}
            </Text>
          </Text>
        </View>

        <Pressable
          testID="number-selector-increment"
          style={{ minHeight: controlSize, minWidth: controlSize }}
          className="h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 active:bg-gray-200 dark:bg-zinc-800 dark:active:bg-zinc-700"
          onPress={() =>
            setValue(clamp(currentValue + 1, BOUNDS.min, BOUNDS.max))
          }
        >
          <Ionicons
            name="add"
            size={20}
            color={colorScheme === "dark" ? "white" : "black"}
          />
        </Pressable>
      </View>

      <Pressable
        testID="number-selector-update"
        onPress={handleWeightUpdate}
        style={{ minHeight: controlSize }}
        className="h-10 max-w-full shrink-0 flex-row items-center justify-center rounded-xl bg-emerald-600 px-4 active:bg-emerald-700 dark:bg-emerald-500 dark:active:bg-emerald-600"
      >
        <Text className="text-xs font-bold text-white">
          {t("home.WEIGHT_UPDATE")}
        </Text>
      </Pressable>
    </View>
  );
};

export default NumberSelector;
