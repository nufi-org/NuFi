import { translateText } from "@/src/i18n";
import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Storage from "@/src/storage";

interface AIActivityAnalyzerModalProps {
  visible: boolean;
  onClose: () => void;
  onApply: (resultData: {
    routineDescription: string;
    calculatedMultiplier: number;
    targetGoal: string;
    bodyType: string;
    estimatedBodyFat: number | null;
    gender: "male" | "female";
  }) => void;
  userWeight: number;
  userHeight: number;
  userAge: number;
}

export default function AIActivityAnalyzerModal({
  visible,
  onClose,
  onApply,
  userWeight = 70,
  userHeight = 175,
  userAge = 20,
}: AIActivityAnalyzerModalProps) {
  // اختيار الجنس مع وضعه كخيار أساسي دقيق
  const [gender, setGender] = useState<"male" | "female">("male");
  const [userDescription, setUserDescription] = useState("");
  const [bodyType, setBodyType] = useState<
    "lean" | "muscular" | "average" | "high_fat"
  >("average");
  const [userGoal, setUserGoal] = useState<"maintain" | "bulk" | "cut">(
    "maintain",
  );

  // قياسات الخصر والرقبة (وللإناث نحتاج محيط الأوراك/الخصر السفلي حسب معادلة البحرية الأمريكية)
  const [waist, setWaist] = useState("");
  const [neck, setNeck] = useState("");
  const [hip, setHip] = useState(""); // خاص بالإناث لدقة معادلة Navy

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<string | null>(null);
  const [finalMultiplier, setFinalMultiplier] = useState<number>(1.2);
  const [calculatedBodyFat, setCalculatedBodyFat] = useState<number | null>(
    null,
  );

  const idealWeight = Math.round(22 * Math.pow(userHeight / 100, 2));

  // المحرك المحلي المتقدم مع الفارق الرياضي الدقيق بين الجنسين
  const handleAdvancedLocalAnalysis = () => {
    setIsAnalyzing(true);
    setAnalysisResult(null);

    setTimeout(() => {
      setIsAnalyzing(false);
      const text = userDescription.toLowerCase();

      // 1. حساب نسبة الدهون بالبحرية الأمريكية مع مراعاة الفارق التام بين الذكور والإناث
      let bodyFat = null;
      if (waist && neck) {
        const w = Number.parseFloat(waist);
        const n = Number.parseFloat(neck);
        const h = hip ? Number.parseFloat(hip) : w + 10; // قيمة تقديرية بديلة إذا لم تتدخل الأنثى بإدخال الورك

        if (gender === "male" && w > n) {
          // معادلة الرجال الدقيقة: 495 / (1.0324 - 0.19077(log10(waist - neck)) + 0.15456(log10(height))) - 450
          bodyFat =
            495 /
              (1.0324 -
                0.19077 * Math.log10(w - n) +
                0.15456 * Math.log10(userHeight)) -
            450;
        } else if (gender === "female" && w + h > n) {
          // معادلة النساء الدقيقة (تأخذ في الاعتبار الخصر + الورك - الرقبة):
          bodyFat =
            495 /
              (1.29579 -
                0.35004 * Math.log10(w + h - n) +
                0.221 * Math.log10(userHeight)) -
            450;
        }

        if (bodyFat && !Number.isNaN(bodyFat)) {
          bodyFat = Math.max(3, Math.min(65, Math.round(bodyFat * 10) / 10));
          setCalculatedBodyFat(bodyFat);
        }
      }

      // 2. حساب BMR باستخدام معادلة Mifflin-St Jeor مع الفارق الثابت بين الجنسين (+5 للذكور، -161 للإناث)
      let bmr = 10 * userWeight + 6.25 * userHeight - 5 * userAge;
      bmr = gender === "male" ? bmr + 5 : bmr - 161;

      // 3. تحليل الروتين والنشاط
      let multiplier = 1.2;
      let activityLabel = "Sedentary (Little or no exercise)";

      const hasGymOrCalisthenics =
        text.includes("gym") ||
        text.includes("calisthenics") ||
        text.includes("weight") ||
        text.includes("تمرين") ||
        text.includes("حديد") ||
        text.includes("كالستنيكس") ||
        text.includes("جيم");
      const hasWalkingOrCommute =
        text.includes("walk") ||
        text.includes("school") ||
        text.includes("work") ||
        text.includes("steps") ||
        text.includes("مشي") ||
        text.includes("مدرسة") ||
        text.includes("عمل");

      if (hasGymOrCalisthenics && hasWalkingOrCommute) {
        multiplier = 1.55;
        activityLabel = "Active (Daily Commute + Regular Workouts)";
      } else if (hasGymOrCalisthenics) {
        multiplier = 1.375;
        activityLabel = "Lightly Active (Workouts 3-4x/week)";
      } else if (hasWalkingOrCommute) {
        multiplier = 1.25;
        activityLabel = "Light Movement (Daily Walking)";
      }

      // منح الأولوية التامة لرأي المستخدم (User Override) لتجنب أخطاء التصنيف
      if (bodyType === "muscular") {
        multiplier += 0.05;
        activityLabel += " [User Override: Muscular Physique]";
      } else if (bodyType === "high_fat") {
        multiplier -= 0.05;
      }

      const calculatedTDEE = Math.round(bmr * multiplier);
      setFinalMultiplier(multiplier);

      setAnalysisResult(
        `Gender: ${gender === "male" ? "Male" : "Female"} | BMR: ${Math.round(bmr)} kcal\n` +
          `TDEE: ${calculatedTDEE} kcal\n` +
          (bodyFat ? `Estimated Body Fat (Navy): ${bodyFat}%\n` : "") +
          `Activity: ${activityLabel}`,
      );

      // حفظ محلياً
      Storage.setItem("USER_GENDER", gender);
      Storage.setItem("LOCAL_BMR", bmr.toString());
      Storage.setItem("LOCAL_TDEE", calculatedTDEE.toString());
      Storage.setItem("USER_BODY_TYPE", bodyType);
      Storage.setItem("USER_TARGET_GOAL", userGoal);
      if (bodyFat) Storage.setItem("USER_BODY_FAT", bodyFat.toString());
    }, 600);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={true}>
      <View className="flex-1 justify-end bg-black/70">
        <View className="max-h-[92%] gap-4 rounded-t-3xl border-t border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
          {/* رأس النافذة */}
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <View className="h-8 w-8 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/60">
                <Ionicons name="options" size={18} color="#10B981" />
              </View>
              <Text className="text-base font-bold dark:text-white">
                {translateText("Advanced Local Precision Engine ")}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} className="p-1">
              <Ionicons name="close" size={22} color="#9ca3af" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} className="gap-3.5">
            {/* 0. اختيار الجنس (لفصل الفارق الرياضي والمعادلات بدقة) */}
            <View className="gap-1.5">
              <Text className="text-xs font-semibold dark:text-gray-200">
                {translateText(
                  "0. Select Gender (Applies precise physiological formulas) ",
                )}
              </Text>
              <View className="flex-row gap-2">
                {[
                  { key: "male", label: "Male" },
                  { key: "female", label: "Female" },
                ].map((item) => (
                  <TouchableOpacity
                    key={item.key}
                    onPress={() =>
                      setGender(item.key as "male" | "female")
                    }
                    className={`flex-1 items-center rounded-xl border py-2.5 ${
                      gender === item.key
                        ? "border-emerald-600 bg-emerald-600"
                        : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                    }`}
                  >
                    <Text
                      className={`text-xs font-bold ${gender === item.key ? "text-white" : "dark:text-gray-200"}`}
                    >
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* 1. تصنيف الجسم (مع منح الأولوية لرأي المستخدم) */}
            <View className="gap-1.5">
              <Text className="text-xs font-semibold dark:text-gray-200">
                {translateText(
                  "1. Body Classification (Your input overrides software estimations) ",
                )}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {[
                  { key: "average", label: "Average" },
                  { key: "muscular", label: "Muscular / Athletic (Override)" },
                  { key: "lean", label: "Lean / Skinny" },
                  { key: "high_fat", label: "Higher Body Fat" },
                ].map((item) => (
                  <TouchableOpacity
                    key={item.key}
                    onPress={() =>
                      setBodyType(
                        item.key as "lean" | "muscular" | "average" | "high_fat",
                      )
                    }
                    className={`rounded-xl border px-3 py-2 ${
                      bodyType === item.key
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                    }`}
                  >
                    <Text
                      className={`text-xs font-medium ${bodyType === item.key ? "text-white" : "dark:text-gray-300"}`}
                    >
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* 2. قياسات محيط الخصر، الرقبة (والأوراك للإناث) لدقة الدهون */}
            <View className="gap-1.5 rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800/40">
              <Text className="text-xs font-semibold dark:text-gray-200">
                {translateText(
                  "2. Body Fat Precision (Optional: Circumference in cm) ",
                )}
              </Text>
              <View className="mt-1 flex-row gap-2">
                <View className="flex-1">
                  <Text className="mb-1 text-[10px] text-gray-500 dark:text-gray-400">
                    {translateText("Waist (الخصر)")}
                  </Text>
                  <TextInput
                    className="rounded-lg border border-gray-300 bg-white p-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                    placeholder="e.g. 80"
                    placeholderTextColor="#9ca3af"
                    keyboardType="numeric"
                    value={waist}
                    onChangeText={setWaist}
                  />
                </View>
                <View className="flex-1">
                  <Text className="mb-1 text-[10px] text-gray-500 dark:text-gray-400">
                    {translateText("Neck (الرقبة)")}
                  </Text>
                  <TextInput
                    className="rounded-lg border border-gray-300 bg-white p-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                    placeholder="e.g. 38"
                    placeholderTextColor="#9ca3af"
                    keyboardType="numeric"
                    value={neck}
                    onChangeText={setNeck}
                  />
                </View>
                {gender === "female" && (
                  <View className="flex-1">
                    <Text className="mb-1 text-[10px] text-gray-500 dark:text-gray-400">
                      {translateText("Hip (الأوراك)")}
                    </Text>
                    <TextInput
                      className="rounded-lg border border-gray-300 bg-white p-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                      placeholder="e.g. 95"
                      placeholderTextColor="#9ca3af"
                      keyboardType="numeric"
                      value={hip}
                      onChangeText={setHip}
                    />
                  </View>
                )}
              </View>
            </View>

            {/* 3. وصف الروتين */}
            <View className="gap-1.5">
              <Text className="text-xs font-semibold dark:text-gray-200">
                {translateText("3. Daily Routine & Workout Description ")}
              </Text>
              <TextInput
                className="h-18 text-top rounded-xl border border-gray-300 bg-gray-50 p-3 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                placeholder="e.g. Walk to school 20 mins daily, calisthenics 4x a week..."
                placeholderTextColor="#9ca3af"
                multiline
                value={userDescription}
                onChangeText={setUserDescription}
              />
            </View>

            {/* 4. الهدف */}
            <View className="gap-1.5">
              <Text className="text-xs font-semibold dark:text-gray-200">
                {translateText("4. Your Goal (Recommended Balanced Weight: ~")}
                {idealWeight}
                {translateText(" kg) ")}
              </Text>
              <View className="flex-row gap-2">
                {[
                  { key: "maintain", label: "Maintain", desc: "Balanced" },
                  { key: "bulk", label: "Muscle Gain", desc: "Surplus" },
                  { key: "cut", label: "Fat Loss", desc: "Deficit" },
                ].map((item) => (
                  <TouchableOpacity
                    key={item.key}
                    onPress={() =>
                      setUserGoal(
                        item.key as "maintain" | "bulk" | "cut",
                      )
                    }
                    className={`flex-1 items-center rounded-xl border p-2.5 ${
                      userGoal === item.key
                        ? "border-emerald-600 bg-emerald-600"
                        : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                    }`}
                  >
                    <Text
                      className={`text-xs font-bold ${userGoal === item.key ? "text-white" : "dark:text-gray-200"}`}
                    >
                      {item.label}
                    </Text>
                    <Text
                      className={`text-[10px] ${userGoal === item.key ? "text-emerald-100" : "text-gray-400"}`}
                    >
                      {item.desc}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* مؤشر التحميل والنتيجة */}
            {isAnalyzing && (
              <View className="flex-row items-center justify-center gap-2 py-1">
                <ActivityIndicator size="small" color="#10B981" />
                <Text className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {translateText("Calculating precision metrics locally... ")}
                </Text>
              </View>
            )}

            {analysisResult && (
              <View className="gap-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800/50 dark:bg-emerald-950/40">
                <Text className="text-center text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {translateText("Calculation Successful! ")}
                </Text>
                <Text className="text-center font-mono text-[11px] leading-relaxed text-emerald-700 dark:text-emerald-400">
                  {analysisResult}
                </Text>
              </View>
            )}
          </ScrollView>

          {/* أزرار الإجراءات */}
          <View className="flex-row gap-3 border-t border-gray-100 pt-2 dark:border-gray-800">
            <TouchableOpacity
              onPress={handleAdvancedLocalAnalysis}
              className="flex-1 items-center justify-center rounded-xl bg-gray-200 py-3 dark:bg-gray-800"
            >
              <Text className="text-xs font-bold text-gray-800 dark:text-gray-200">
                {translateText("Calculate Metrics ")}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                onApply({
                  routineDescription: userDescription,
                  calculatedMultiplier: finalMultiplier,
                  targetGoal: userGoal,
                  bodyType: bodyType,
                  estimatedBodyFat: calculatedBodyFat,
                  gender: gender,
                });
                onClose();
              }}
              className="flex-1 items-center justify-center rounded-xl bg-emerald-600 py-3"
            >
              <Text className="text-xs font-bold text-white">
                {translateText("Save & Apply Locally ")}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
