import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

const NotFoundScreen = () => {
  const { t } = useTranslation();

  return (
    <View className="flex-1 items-center justify-center gap-4 bg-white px-6 dark:bg-black">
      <Text className="text-2xl font-bold text-gray-900 dark:text-white">
        {t("notFound.title")}
      </Text>
      <Text className="text-center text-base text-gray-600 dark:text-gray-400">
        {t("notFound.description")}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("notFound.goHome")}
        onPress={() => router.replace("/")}
        className="rounded-xl bg-emerald-600 px-5 py-3"
      >
        <Text className="font-semibold text-white">
          {t("notFound.goHome")}
        </Text>
      </Pressable>
    </View>
  );
};

export default NotFoundScreen;
