import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { moderateScale } from "@/src/utils/scaling";

export function MeasurementsHeader({
  titleKey,
  subtitleKey,
}: {
  titleKey: string;
  subtitleKey: string;
}) {
  const { t } = useTranslation();
  return (
    <View className="items-center gap-1">
      <Text
        style={{ fontSize: moderateScale(20) }}
        className="text-center font-bold text-gray-900 dark:text-white"
      >
        {t(titleKey)}
      </Text>
      <View className="flex-row items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 dark:bg-gray-800">
        <Ionicons
          name="shield-checkmark-outline"
          size={14}
          color="#10B981"
        />
        <Text className="text-center text-xs font-medium text-gray-600 dark:text-gray-300">
          {t(subtitleKey)}
        </Text>
      </View>
    </View>
  );
}
