import { moderateScale } from "@/src/utils/scaling";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import type { OnboardingSlide } from "../constants";

type OnboardingHeaderBarProps = {
  activeStep: number;
  totalSteps: number;
  isLastSlide: boolean;
  isRTL: boolean;
  isDark: boolean;
  onSkip: () => void;
};

export const OnboardingHeaderBar = ({
  activeStep,
  totalSteps,
  isLastSlide,
  isRTL,
  isDark,
  onSkip,
}: OnboardingHeaderBarProps) => {
  const { t } = useTranslation();
  const skipChevronIcon = isRTL ? "chevron-back" : "chevron-forward";

  return (
    <View className="min-h-[40px] flex-row items-center justify-between px-1">
      <View className="rounded-full bg-gray-100 px-3 py-1.5 dark:bg-gray-800">
        <Text className="text-xs font-semibold text-gray-600 dark:text-gray-300">
          {t("onboarding.stepIndicator", {
            current: activeStep + 1,
            total: totalSteps,
          })}
        </Text>
      </View>

      {!isLastSlide ? (
        <Pressable
          testID="onboarding-skip-btn"
          accessibilityRole="button"
          onPress={onSkip}
          className="flex-row items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-3.5 py-1.5 active:opacity-75 dark:border-gray-700 dark:bg-gray-800"
        >
          <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">
            {t("onboarding.skip")}
          </Text>
          <Ionicons
            name={skipChevronIcon}
            size={14}
            color={isDark ? "#E5E7EB" : "#374151"}
          />
        </Pressable>
      ) : (
        <View className="h-8" />
      )}
    </View>
  );
};

export const OnboardingIntroSlide = ({ slide }: { slide: OnboardingSlide }) => {
  const { t } = useTranslation();

  return (
    <View className="flex-1 items-center justify-between px-2 py-3">
      <View className="w-full flex-1 items-center justify-center" />

      <View className="w-full items-center gap-3 pb-3">
        <View className="rounded-full bg-emerald-100/80 px-3.5 py-1 dark:bg-emerald-950/60">
          <Text
            style={{ fontSize: moderateScale(12) }}
            className="text-center font-semibold text-emerald-700 dark:text-emerald-300"
          >
            {t(slide.subtitleKey)}
          </Text>
        </View>

        <Text
          style={{ fontSize: moderateScale(23) }}
          className="text-center font-bold text-gray-900 dark:text-white"
        >
          {t(slide.titleKey)}
        </Text>

        {slide.descriptionKey ? (
          <Text
            style={{ fontSize: moderateScale(14) }}
            className="max-w-sm px-2 text-center leading-6 text-gray-600 dark:text-gray-300"
          >
            {t(slide.descriptionKey)}
          </Text>
        ) : null}
      </View>
    </View>
  );
};

type OnboardingFooterActionsProps = {
  activeStep: number;
  isLastSlide: boolean;
  isSubmitting: boolean;
  isRTL: boolean;
  isDark: boolean;
  onPrev: () => void;
  onNext: () => void;
  onFinish: () => void;
};

export const OnboardingFooterActions = ({
  activeStep,
  isLastSlide,
  isSubmitting,
  isRTL,
  isDark,
  onPrev,
  onNext,
  onFinish,
}: OnboardingFooterActionsProps) => {
  const { t } = useTranslation();
  const forwardArrowIcon = isRTL ? "arrow-back" : "arrow-forward";
  const backArrowIcon = isRTL ? "arrow-forward" : "arrow-back";

  return (
    <View className="flex-row items-center gap-3 pt-2">
      {activeStep > 0 ? (
        <Pressable
          testID="onboarding-prev-btn"
          accessibilityRole="button"
          onPress={onPrev}
          className="h-14 flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl border border-gray-200 bg-gray-50 px-4 active:bg-gray-100 active:opacity-80 dark:border-gray-700 dark:bg-gray-800 dark:active:bg-gray-700"
        >
          <Ionicons
            name={backArrowIcon}
            size={18}
            color={isDark ? "#E5E7EB" : "#374151"}
          />
          <Text className="text-sm font-semibold text-gray-700 dark:text-gray-200">
            {t("onboarding.previous")}
          </Text>
        </Pressable>
      ) : null}

      {!isLastSlide ? (
        <Pressable
          testID="onboarding-next-btn"
          accessibilityRole="button"
          onPress={onNext}
          className={`h-14 flex-row items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 shadow-sm active:bg-emerald-700 active:opacity-85 dark:bg-emerald-500 dark:active:bg-emerald-600 ${
            activeStep > 0 ? "flex-[1.6]" : "flex-1"
          }`}
        >
          <Text className="text-base font-bold text-white">
            {t("onboarding.next")}
          </Text>
          <Ionicons name={forwardArrowIcon} size={18} color="#FFFFFF" />
        </Pressable>
      ) : (
        <Pressable
          testID="onboarding-finish-btn"
          accessibilityRole="button"
          disabled={isSubmitting}
          onPress={onFinish}
          className={`h-14 flex-[2] flex-row items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 shadow-sm active:bg-emerald-700 active:opacity-85 dark:bg-emerald-500 dark:active:bg-emerald-600 ${
            isSubmitting ? "opacity-60" : ""
          }`}
        >
          <Text className="text-base font-bold text-white">
            {t("onboarding.startButton")}
          </Text>
          <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
        </Pressable>
      )}
    </View>
  );
};
