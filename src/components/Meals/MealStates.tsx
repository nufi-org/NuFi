import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

export type MoreRecordsProps = {
  count: number;
  onPress: () => void;
};

// Shown when no meals are recorded
export const NoRecords = () => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";

  return (
    <View className="flex flex-col justify-center px-4 py-3">
      <Text
        style={{ textAlign: isRTL ? "right" : "left" }}
        className="text-md text-gray-900 dark:text-gray-100"
      >
        {t("Meals.NO_RECORDS")}
      </Text>
    </View>
  );
};

// Shows count of additional records beyond display limit (navigates to full Day Summary)
export const MoreRecords = ({ count, onPress }: MoreRecordsProps) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";

  if (!Number.isFinite(count) || count <= 0) {
    return null;
  }

  const label = t("Meals.MORE_RECORDS", { count });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="mb-2 flex flex-col justify-center rounded-lg bg-gray-100 px-4 py-3 opacity-60 active:opacity-80 dark:bg-gray-700"
    >
      <Text
        style={{ textAlign: isRTL ? "right" : "left" }}
        className="text-md text-gray-900 dark:text-gray-100"
      >
        {label}
      </Text>
    </Pressable>
  );
};
