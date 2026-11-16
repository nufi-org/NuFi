import ScreenView from "@/src/components/ScreenView";
import Stepper from "@/src/components/Stepper";
import { Image, Text, TouchableOpacity, View, TextInput, Alert } from "react-native";
import PagerView from "react-native-pager-view";
import Button from "@/src/components/Button";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { ONBOARDING_SLIDES } from "./constants";
import { SafeAreaView } from "react-native-safe-area-context";
import React from "react";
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
  const [sportsHabit, setSportsHabit] = useState("");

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
    if (!weight || !height || !age) {
      Alert.alert("Required", "Please enter your weight, height, and age to calculate your daily goals.");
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
        <View className="flex-row justify-between items-center mb-2 px-2">
          <Stepper
            steps={ONBOARDING_SLIDES.map((_, index) => (index + 1).toString())}
            activeStep={activeStep}
          />
          {!isLastSlide ? (
            <TouchableOpacity 
              onPress={handleSkip}
              className="py-1 px-3 rounded-full bg-gray-100 dark:bg-gray-800"
            >
              <Text className="text-sm font-medium text-gray-600 dark:text-gray-300">
                {t("common.SKIP") || "SKIP"}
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
                <View key={index} className="flex-1 items-center justify-center gap-4 px-4">
                  <Text style={{ fontSize: moderateScale(22) }} className="font-bold dark:text-gray-200 text-center">
                    {slide.title}
                  </Text>
                  <Image source={slide.image} style={{ width: scale(260), height: verticalScale(220) }} resizeMode="contain" />
                  <Text style={{ fontSize: moderateScale(15) }} className="font-semibold text-emerald-500 text-center">
                    {slide.subtitle}
                  </Text>
                  <Text style={{ fontSize: moderateScale(13) }} className="text-center dark:text-gray-400 leading-relaxed px-2">
                    {slide.description}
                  </Text>
                </View>
              );
            }

            // الشريحة الأخيرة: القياسات الأساسية + الخيار المتقدم الاختياري للأنشطة والذكاء الاصطناعي المحلي
            return (
              <View key={index} className="flex-1 justify-center px-2 gap-2">
                <Text style={{ fontSize: moderateScale(18) }} className="font-bold dark:text-white text-center">
                  Your Body Measurements
                </Text>
                <Text className="text-xs text-gray-500 dark:text-gray-400 text-center">
                  Stored 100% securely and privately on your device.
                </Text>

                {/* حقول الإدخال الأساسية */}
                <View className="gap-2 my-1">
                  <View className="flex-row gap-2">
                    <View className="flex-1">
                      <Text className="text-xs font-medium dark:text-gray-300 mb-1">Weight (kg)</Text>
                      <TextInput
                        className="border border-gray-300 dark:border-gray-700 rounded-xl p-2.5 dark:text-white bg-gray-50 dark:bg-gray-800 text-xs"
                        placeholder="70"
                        placeholderTextColor="#9ca3af"
                        keyboardType="numeric"
                        value={weight}
                        onChangeText={setWeight}
                      />
                    </View>
                    <View className="flex-1">
                      <Text className="text-xs font-medium dark:text-gray-300 mb-1">Height (cm)</Text>
                      <TextInput
                        className="border border-gray-300 dark:border-gray-700 rounded-xl p-2.5 dark:text-white bg-gray-50 dark:bg-gray-800 text-xs"
                        placeholder="175"
                        placeholderTextColor="#9ca3af"
                        keyboardType="numeric"
                        value={height}
                        onChangeText={setHeight}
                      />
                    </View>
                    <View className="w-16">
                      <Text className="text-xs font-medium dark:text-gray-300 mb-1">Age</Text>
                      <TextInput
                        className="border border-gray-300 dark:border-gray-700 rounded-xl p-2.5 dark:text-white bg-gray-50 dark:bg-gray-800 text-xs"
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
                    className="flex-row items-center justify-between p-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
                  >
                    <View className="flex-row items-center gap-1.5">
                      <Ionicons name="options-outline" size={16} color="#10B981" />
                      <Text className="text-xs font-semibold dark:text-gray-200">
                        Advanced Routine & Activity (Optional)
                      </Text>
                    </View>
                    <Ionicons 
                      name={showAdvanced ? "chevron-up" : "chevron-down"} 
                      size={14} 
                      color="#9ca3af" 
                    />
                  </TouchableOpacity>

                  {showAdvanced && (
                    <View className="mt-2 p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 gap-2">
                      <View className="gap-0.5">
                        <Text className="text-[11px] font-medium dark:text-gray-300">
                          Fixed Daily Routines & Workouts
                        </Text>
                        <TextInput
                          className="border border-gray-300 dark:border-gray-700 rounded-lg p-2 dark:text-white bg-white dark:bg-gray-900 text-xs"
                          placeholder="e.g. Walk to school 20 mins, Calisthenics 4x"
                          placeholderTextColor="#9ca3af"
                          value={fixedActivity}
                          onChangeText={setFixedActivity}
                        />
                      </View>

                      {/* زر فتح نافذة المحرك المحلي المتقدم لتحليل الروتين بدقة */}
                      <TouchableOpacity 
                        onPress={() => setIsAnalyzerModalVisible(true)}
                        className="bg-emerald-600 py-2 px-2.5 rounded-lg items-center flex-row justify-center gap-1.5 mt-1"
                      >
                        <Ionicons name="shield-checkmark" size={14} color="white" />
                        <Text className="text-white font-semibold text-xs">
                          Open Advanced Local Precision Analyzer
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
          <View className="flex-row justify-between items-center px-4 py-2">
            {activeStep > 0 ? (
              <TouchableOpacity onPress={handlePrev} className="py-2 px-3">
                <Text className="text-gray-500 dark:text-gray-400 font-medium text-sm">Previous</Text>
              </TouchableOpacity>
            ) : (
              <View />
            )}
            <TouchableOpacity onPress={handleNext} className="bg-emerald-600 px-5 py-2.5 rounded-xl">
              <Text className="text-white font-bold text-sm">Next</Text>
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