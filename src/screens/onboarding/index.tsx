import { translateText } from "@/src/i18n";
import ScreenView from "@/src/components/ScreenView";
import Stepper from "@/src/components/Stepper";
import {
  Image,
  Text,
  TouchableOpacity,
  View,
  TextInput,
  Alert,
} from "react-native";
import PagerView from "react-native-pager-view";
import Button from "@/src/components/Button";
import { router } from "expo-router";
import React, { useRef, useState } from "react";
import { ONBOARDING_SLIDES } from "./constants";
import { SafeAreaView } from "react-native-safe-area-context";
import { moderateScale, scale, verticalScale } from "@/src/utils/scaling";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import Storage from "@/src/storage";
import AIActivityAnalyzerModal from "@/src/components/AIActivityAnalyzerModal";

const Onboarding = () => {
  const { t } = useTranslation();
  const [activeStep, setActiveStep] = useState<number>(0);
  const pagerRef = useRef<PagerView>(null);

  // حالات القياسات الأساسية للشريحة الأخيرة
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [age, setAge] = useState("");

  // حالات الخيار المتقدم للأنشطة الثابتة والرياضة
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [fixedActivity, setFixedActivity] = useState("");
  const [sportsHabit] = useState("");

  // حالة التحكم بظهور نافذة التحليل المحلي المتقدمة
  const [isAnalyzerModalVisible, setIsAnalyzerModalVisible] = useState(false);

  const handleSkip = () => {
    pagerRef.current?.setPage(ONBOARDING_SLIDES.length - 1);
  };

  const handleNext = () => {
    if (activeStep < ONBOARDING_SLIDES.length - 1) {
      pagerRef.current?.setPage(activeStep + 1);
    }
  };

  const handlePrev = () => {
    if (activeStep > 0) {
      pagerRef.current?.setPage(activeStep - 1);
    }
  };

  // حفظ القياسات والأنشطة محلياً والانطلاق (Local-First Architecture)
  const handleFinishAndStart = () => {
    const weightValue = Number(weight);
    const heightValue = Number(height);
    const ageValue = Number(age);

    if (!weight || !height || !age) {
      Alert.alert(
        "Required",
        "Please enter your weight, height, and age to calculate your daily goals.",
      );
      return;
    }
    if (
      !Number.isFinite(weightValue) ||
      weightValue < 20 ||
      weightValue > 500
    ) {
      Alert.alert("Invalid weight", "Please enter a weight between 20 and 500 kg.");
      return;
    }
    if (
      !Number.isFinite(heightValue) ||
      heightValue < 50 ||
      heightValue > 300
    ) {
      Alert.alert("Invalid height", "Please enter a height between 50 and 300 cm.");
      return;
    }
    if (
      !Number.isInteger(ageValue) ||
      ageValue < 1 ||
      ageValue > 120
    ) {
      Alert.alert("Invalid age", "Please enter an age between 1 and 120.");
      return;
    }

    // حفظ البيانات حصرياً على الجهاز محلياً وبشكل آمن
    Storage.setItem("USER_WEIGHT", weight);
    Storage.setItem("USER_HEIGHT", height);
    Storage.setItem("USER_AGE", age);
    Storage.setItem("USER_FIXED_ACTIVITY", fixedActivity);
    Storage.setItem("USER_SPORTS_HABIT", sportsHabit);
    Storage.setItem("ONBOARDING_COMPLETED", "true");
    Storage.setItem("IS_GUEST", "true");
    Storage.setItem(
      "USER",
      JSON.stringify({
        email: "",
        firstName: "Guest",
        lastName: "User",
        height: Number(height),
        weight: Number(weight),
        age: Number(age),
        gender: Storage.getItem("USER_GENDER") ?? "other",
        nutritionalNeed: {
          calories: Number(Storage.getItem("LOCAL_TDEE")) || 0,
          carbs: 0,
          protein: 0,
          fat: 0,
        },
        weightHistory: [],
      }),
    );

    // الانتقال للواجهة الرئيسية بسلاسة
    router.replace("/(auth)/(tabs)/(home)");
  };

  const isLastSlide = activeStep === ONBOARDING_SLIDES.length - 1;

  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
      <ScreenView scrollable={false} padding>
        {/* رأس الصفحة: Stepper وزر التخطي */}
        <View className="mb-2 flex-row items-center justify-between px-2">
          <Stepper
            steps={ONBOARDING_SLIDES.map((_, index) => (index + 1).toString())}
            activeStep={activeStep}
          />
          {!isLastSlide ? (
            <TouchableOpacity
              onPress={handleSkip}
              className="rounded-full bg-gray-100 px-3 py-1 dark:bg-gray-800"
            >
              <Text className="text-sm font-medium text-gray-600 dark:text-gray-300">
                {t("common.SKIP") || translateText("SKIP")}
              </Text>
            </TouchableOpacity>
          ) : (
            <View />
          )}
        </View>

        {/* عرض الشرائح */}
        <PagerView
          ref={pagerRef}
          initialPage={0}
          style={{ flex: 1 }}
          onPageSelected={(e) => setActiveStep(e.nativeEvent.position)}
        >
          {ONBOARDING_SLIDES.map((slide, index) => {
            const isLast = index === ONBOARDING_SLIDES.length - 1;

            if (!isLast) {
              return (
                <View
                  key={index}
                  className="flex-1 items-center justify-center gap-4 px-4"
                >
                  <Text
                    style={{ fontSize: moderateScale(22) }}
                    className="text-center font-bold dark:text-gray-200"
                  >
                    {slide.title}
                  </Text>
                  <Image
                    source={slide.image}
                    style={{ width: scale(260), height: verticalScale(220) }}
                    resizeMode="contain"
                  />
                  <Text
                    style={{ fontSize: moderateScale(15) }}
                    className="text-center font-semibold text-emerald-500"
                  >
                    {slide.subtitle}
                  </Text>
                  <Text
                    style={{ fontSize: moderateScale(13) }}
                    className="px-2 text-center leading-relaxed dark:text-gray-400"
                  >
                    {slide.description}
                  </Text>
                </View>
              );
            }

            // الشريحة الأخيرة: القياسات الأساسية + الخيار المتقدم الاختياري للأنشطة والذكاء الاصطناعي المحلي
            return (
              <View key={index} className="flex-1 justify-center gap-2 px-2">
                <Text
                  style={{ fontSize: moderateScale(18) }}
                  className="text-center font-bold dark:text-white"
                >
                  {translateText("Your Body Measurements ")}
                </Text>
                <Text className="text-center text-xs text-gray-500 dark:text-gray-400">
                  {translateText(
                    "Stored 100% securely and privately on your device. ",
                  )}
                </Text>

                {/* حقول الإدخال الأساسية */}
                <View className="my-1 gap-2">
                  <View className="flex-row gap-2">
                    <View className="flex-1">
                      <Text className="mb-1 text-xs font-medium dark:text-gray-300">
                        {translateText("Weight (kg)")}
                      </Text>
                      <TextInput
                        className="rounded-xl border border-gray-300 bg-gray-50 p-2.5 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                        placeholder="70"
                        placeholderTextColor="#9ca3af"
                        keyboardType="numeric"
                        value={weight}
                        onChangeText={setWeight}
                      />
                    </View>
                    <View className="flex-1">
                      <Text className="mb-1 text-xs font-medium dark:text-gray-300">
                        {translateText("Height (cm)")}
                      </Text>
                      <TextInput
                        className="rounded-xl border border-gray-300 bg-gray-50 p-2.5 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                        placeholder="175"
                        placeholderTextColor="#9ca3af"
                        keyboardType="numeric"
                        value={height}
                        onChangeText={setHeight}
                      />
                    </View>
                    <View className="w-16">
                      <Text className="mb-1 text-xs font-medium dark:text-gray-300">
                        {translateText("Age")}
                      </Text>
                      <TextInput
                        className="rounded-xl border border-gray-300 bg-gray-50 p-2.5 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                        placeholder="20"
                        placeholderTextColor="#9ca3af"
                        keyboardType="numeric"
                        value={age}
                        onChangeText={setAge}
                      />
                    </View>
                  </View>
                </View>

                {/* قسم الخيار المتقدم الاختياري للأنشطة الثابتة والرياضة */}
                <View className="my-1">
                  <TouchableOpacity
                    onPress={() => setShowAdvanced(!showAdvanced)}
                    className="flex-row items-center justify-between rounded-xl border border-gray-200 bg-gray-100 p-2.5 dark:border-gray-700 dark:bg-gray-800"
                  >
                    <View className="flex-row items-center gap-1.5">
                      <Ionicons
                        name="options-outline"
                        size={16}
                        color="#10B981"
                      />
                      <Text className="text-xs font-semibold dark:text-gray-200">
                        {translateText(
                          "Advanced Routine & Activity (Optional) ",
                        )}
                      </Text>
                    </View>
                    <Ionicons
                      name={showAdvanced ? "chevron-up" : "chevron-down"}
                      size={14}
                      color="#9ca3af"
                    />
                  </TouchableOpacity>

                  {showAdvanced && (
                    <View className="mt-2 gap-2 rounded-xl border border-gray-200 bg-gray-50 p-2.5 dark:border-gray-700 dark:bg-gray-800/50">
                      <View className="gap-0.5">
                        <Text className="text-[11px] font-medium dark:text-gray-300">
                          {translateText("Fixed Daily Routines & Workouts ")}
                        </Text>
                        <TextInput
                          className="rounded-lg border border-gray-300 bg-white p-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                          placeholder="e.g. Walk to school 20 mins, Calisthenics 4x"
                          placeholderTextColor="#9ca3af"
                          value={fixedActivity}
                          onChangeText={setFixedActivity}
                        />
                      </View>

                      {/* زر فتح نافذة المحرك المحلي المتقدم لتحليل الروتين بدقة */}
                      <TouchableOpacity
                        onPress={() => setIsAnalyzerModalVisible(true)}
                        className="mt-1 flex-row items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-2"
                      >
                        <Ionicons
                          name="shield-checkmark"
                          size={14}
                          color="white"
                        />
                        <Text className="text-xs font-semibold text-white">
                          {translateText(
                            "Open Advanced Local Precision Analyzer ",
                          )}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>

                {/* زر الانطلاق النهائي */}
                <View className="mt-1">
                  <Button
                    label="Get Started Locally"
                    onPress={handleFinishAndStart}
                  />
                </View>
              </View>
            );
          })}
        </PagerView>

        {/* أزرار التنقل السفلية للشرائح */}
        {!isLastSlide && (
          <View className="flex-row items-center justify-between px-4 py-2">
            {activeStep > 0 ? (
              <TouchableOpacity onPress={handlePrev} className="px-3 py-2">
                <Text className="text-sm font-medium text-gray-500 dark:text-gray-400">
                  {translateText("Previous")}
                </Text>
              </TouchableOpacity>
            ) : (
              <View />
            )}
            <TouchableOpacity
              onPress={handleNext}
              className="rounded-xl bg-emerald-600 px-5 py-2.5"
            >
              <Text className="text-sm font-bold text-white">
                {translateText("Next")}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScreenView>

      {/* نافذة المحرك المحلي المتقدم للأنشطة والدهون */}
      <AIActivityAnalyzerModal
        visible={isAnalyzerModalVisible}
        onClose={() => setIsAnalyzerModalVisible(false)}
        userWeight={parseFloat(weight) || 70}
        userHeight={parseFloat(height) || 175}
        userAge={parseInt(age) || 20}
        onApply={(resultData) => {
          setFixedActivity(resultData.routineDescription);
        }}
      />
    </SafeAreaView>
  );
};

export default Onboarding;
