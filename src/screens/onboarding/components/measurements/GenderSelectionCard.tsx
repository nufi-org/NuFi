import Ionicons from "@expo/vector-icons/Ionicons";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { Text, TouchableOpacity, View } from "react-native";

export function GenderSelectionCard({
  gender,
  onGenderSelect,
}: {
  gender: string;
  onGenderSelect: (gender: string) => void;
}) {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const genderOptions = [
    {
      key: "male",
      label: t("profile.GENDER.MALE"),
      icon: "male-outline" as const,
    },
    {
      key: "female",
      label: t("profile.GENDER.FEMALE"),
      icon: "female-outline" as const,
    },
    {
      key: "prefer_not_to_say",
      label: t("profile.GENDER.OTHER"),
      icon: "person-outline" as const,
    },
  ];

  return (
    <View className="gap-2 rounded-2xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-gray-900/60">
      <View className="flex-row items-center justify-between">
        <Text className="text-sm font-semibold text-gray-800 dark:text-gray-200">
          {t("onboarding.slides.measurements.genderLabel")}
        </Text>
        <Text className="text-[11px] text-gray-500 dark:text-gray-400">
          {t("onboarding.slides.measurements.genderHint")}
        </Text>
      </View>

      <View className="flex-row gap-2">
        {genderOptions.map((item) => {
          const isSelected = gender === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              activeOpacity={0.8}
              onPress={() => onGenderSelect(item.key)}
              className={`min-h-[50px] flex-1 items-center justify-center gap-1 rounded-xl border px-2 py-2 ${
                isSelected
                  ? "border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50"
                  : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
              }`}
            >
              <Ionicons
                name={item.icon}
                size={18}
                color={isSelected ? "#10B981" : isDark ? "#9CA3AF" : "#6B7280"}
              />
              <Text
                numberOfLines={1}
                className={`text-xs font-semibold ${
                  isSelected
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-gray-600 dark:text-gray-300"
                }`}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}
