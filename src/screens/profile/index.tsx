import DarkModeToggle from "@/src/components/DarkModeToggle";
import ScreenView from "@/src/components/ScreenView";
import useMe from "@/src/query/hooks/useMe";
import Storage from "@/src/storage";
import { calculateBMI, getBmiCategory } from "@/src/utils/bmi";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { useAuthStore } from "@/src/store/authStore";
import { _queryClient } from "@/src/query/QueryProvider";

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

const Profile = () => {
  const { me, isLoading, isError } = useMe();
  const { colorScheme, toggleColorScheme } = useColorScheme();
  const { t } = useTranslation();
  const deleteToken = useAuthStore((state) => state.deleteToken);
  const isGuest = Storage.getItem("IS_GUEST") === "true";

  if (isLoading) {
    return (
      <ScreenView padding>
        <View className="flex-1 items-center justify-center">
          <Text className="dark:text-white">{t("profile.LOADING")}</Text>
        </View>
      </ScreenView>
    );
  }

  if (isError || !me) {
    return (
      <ScreenView padding>
        <View className="flex-1 items-center justify-center">
          <Text className="mb-4 text-center dark:text-white">
            {t("profile.PROFILE_UNAVAILABLE")}
          </Text>
          <Pressable onPress={() => router.replace("/onboarding")}>
            <Text className="font-semibold text-green-600 dark:text-lime-400">
              {t("profile.START_LOCALLY")}
            </Text>
          </Pressable>
        </View>
      </ScreenView>
    );
  }

  const logout = () => {
    Storage.removeItem("TOKEN");
    Storage.removeItem("USER");
    deleteToken();
    _queryClient.removeQueries({ queryKey: ["me"] });
    if (isGuest) {
      Storage.removeItem("IS_GUEST");
      Storage.removeItem("ONBOARDING_COMPLETED");
      router.replace("/onboarding");
      return;
    }
    router.replace("/login");
  };
  const bmi = calculateBMI(me);
  const bmiCategoryKey = BMI_CATEGORY_KEYS[getBmiCategory(Number(bmi))];

  return (
    <ScreenView scrollable>
      <View className="flex gap-4 p-4">
        {isGuest && (
          <View className="flex-row items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800/50 dark:bg-emerald-950/40">
            <Ionicons name="shield-checkmark" size={20} color="#10B981" />
            <Text className="flex-1 text-xs font-medium text-emerald-800 dark:text-emerald-300">
              {t("profile.LOCAL_MODE")}
            </Text>
          </View>
        )}

        <Text className="text-xl font-bold dark:text-white">
          {t("profile.PERSONAL_INFORMATION")}
        </Text>

        <Container>
          <Section
            leftIcon="person-outline"
            text={`${me.firstName || t("profile.GUEST_NAME")} ${me.lastName || ""}`.trim()}
          />
          <Separator />
          <Section
            leftIcon="mail-outline"
            text={
              me.email ||
              (isGuest ? t("profile.GUEST_MODE") : t("profile.NOT_PROVIDED"))
            }
          />
          <Separator />
          <Section
            leftIcon="calendar-outline"
            text={`${me.age || 0} ${t("profile.YEARS")}`}
          />
          <Separator />
          <Section
            leftIcon="person-outline"
            text={
              me.gender && ["male", "female"].includes(me.gender.toLowerCase())
                ? t(`profile.GENDER.${me.gender.toUpperCase()}`)
                : t("profile.GENDER.OTHER")
            }
          />
          <Separator />
          <Section
            leftIcon="medkit-outline"
            text={`${me.height || 0} ${t("profile.CM")}`}
          />
          <Separator />
          <Section
            leftIcon="medkit-outline"
            text={`${me.weight || 0} ${t("General.KG")}`}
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

        <Text className="text-xl font-bold dark:text-white">
          {t("profile.APP_SETTINGS")}
        </Text>

        <Container>
          <Section
            leftIcon="moon-outline"
            text={t("profile.DARK_MODE")}
            rightComponent={
              <DarkModeToggle
                value={colorScheme === "dark"}
                onChange={() => toggleColorScheme()}
              />
            }
          />
          <Separator />
          <Section
            leftIcon="language-outline"
            text={t("profile.LANGUAGE")}
            rightIcon="chevron-forward"
            onPress={() => router.push("/language")}
          />
        </Container>

        <Container>
          <Section
            leftIcon="log-out-outline"
            text={t("profile.LOGOUT")}
            rightIcon="chevron-forward"
            onPress={() => {
              logout();
            }}
          />
        </Container>
      </View>
    </ScreenView>
  );
};

export default Profile;
