import ScreenView from "@/src/components/ScreenView";
import useMe from "@/src/query/hooks/useMe";
import type { User } from "@/src/query/hooks/useMe";
import Storage from "@/src/storage";
import { calculateBMI, getBmiCategory } from "@/src/utils/bmi";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const BMI_CATEGORY_KEYS: Record<string, string> = {
  Underweight: "UNDERWEIGHT",
  Normal: "NORMAL",
  Overweight: "OVERWEIGHT",
  "Obesity Class I": "OBESITY_CLASS_I",
  "Obesity Class II": "OBESITY_CLASS_II",
  "Extreme Obesity": "EXTREME_OBESITY",
};

const Container = ({ children }: { children: React.ReactNode }) => {
  return (
    <View className="gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
      {children}
    </View>
  );
};

const Separator = () => {
  return (
    <View
      className="mx-2 border border-gray-200 dark:border-gray-600"
      style={{ borderWidth: 0.5 }}
    />
  );
};

const Section = ({
  leftIcon,
  text,
  rightIcon,
  rightComponent,
  onPress,
}: {
  leftIcon?: keyof typeof Ionicons.glyphMap;
  text: string | undefined;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  rightComponent?: React.ReactNode;
  onPress?: () => void;
}) => {
  const { colorScheme } = useColorScheme();

  return (
    <Pressable
      onPress={onPress}
      className="flex flex-row items-center justify-between py-1"
    >
      <View className="flex flex-row items-center gap-4">
        {leftIcon && (
          <Ionicons
            name={leftIcon}
            size={20}
            color={colorScheme === "dark" ? "white" : "black"}
          />
        )}

        <Text className="text-md dark:text-white">{text}</Text>
      </View>
      {rightIcon && (
        <Ionicons
          name={rightIcon}
          size={20}
          color={colorScheme === "dark" ? "white" : "black"}
        />
      )}
      {rightComponent && (
        <View className="absolute right-0">{rightComponent}</View>
      )}
    </Pressable>
  );
};

const PersonalDetailsScreen = () => {
  const { me } = useMe();
  const { t } = useTranslation();
  const isGuest = Storage.getItem("IS_GUEST") === "true";
  const profile: User = me ?? {
    email: "",
    height: Number(Storage.getItem("USER_HEIGHT") ?? 0),
    weight: Number(Storage.getItem("USER_WEIGHT") ?? 0),
    gender: Storage.getItem("USER_GENDER") ?? "",
    age: Number(Storage.getItem("USER_AGE") ?? 0),
    firstName: "",
    lastName: "",
    nutritionalNeed: { calories: 0, carbs: 0, protein: 0, fat: 0 },
    weightHistory: [],
  };

  const bmi = calculateBMI(profile);
  const bmiCategoryKey = BMI_CATEGORY_KEYS[getBmiCategory(Number(bmi))];

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-white dark:bg-black">
      <ScreenView scrollable>
        <View className="flex gap-4 p-4">
          <Text className="text-xl font-bold dark:text-white">
            {t("profile.PERSONAL_INFORMATION")}
          </Text>
          <Container>
            <Section
              leftIcon="person-outline"
              text={`${profile.firstName || t("profile.GUEST_NAME")} ${profile.lastName || ""}`.trim()}
            />
            <Separator />
            <Section
              leftIcon="mail-outline"
              text={
                profile.email ||
                (isGuest ? t("profile.GUEST_MODE") : t("profile.NOT_PROVIDED"))
              }
            />
            <Separator />
            <Section
              leftIcon="calendar-outline"
              text={`${profile.age || 0} ${t("profile.YEARS")}`}
            />
            <Separator />
            <Section
              leftIcon="person-outline"
              text={
                profile.gender &&
                ["male", "female"].includes(profile.gender.toLowerCase())
                  ? t(`profile.GENDER.${profile.gender.toUpperCase()}`)
                  : t("profile.GENDER.OTHER")
              }
            />
            <Separator />
            <Section
              leftIcon="medkit-outline"
              text={`${profile.height || 0} ${t("profile.CM")}`}
            />
            <Separator />
            <Section
              leftIcon="medkit-outline"
              text={`${profile.weight || 0} ${t("General.KG")}`}
            />
            <Separator />
            <Section
              leftIcon="man-outline"
              text={
                bmiCategoryKey
                  ? `${t("profile.BMI")}: ${bmi} - ${t(`profile.BMI_CATEGORIES.${bmiCategoryKey}`)}`
                  : t("profile.BMI_UNAVAILABLE")
              }
            />
            <Separator />
            <Section
              leftIcon="person-outline"
              text={t("profile.UPDATE_PROFILE")}
              rightIcon="chevron-forward"
              onPress={() => router.push("/update")}
            />
            <Separator />
            <Section
              leftIcon="bar-chart-outline"
              text={t("profile.WEIGHT_HISTORY")}
              rightIcon="chevron-forward"
              onPress={() => router.push("/weight")}
            />
          </Container>
        </View>
      </ScreenView>
    </SafeAreaView>
  );
};

export default PersonalDetailsScreen;
