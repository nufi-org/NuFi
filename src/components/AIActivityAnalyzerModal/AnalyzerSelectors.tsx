import { Text, TouchableOpacity, View } from "react-native";
import { translateText } from "@/src/i18n";
import type {
  AnalyzerBodyType,
  AnalyzerGender,
  AnalyzerGoal,
} from "./activityAnalyzerMath";

const GENDER_OPTIONS: { key: AnalyzerGender; label: string }[] = [
  { key: "male", label: "Male" },
  { key: "female", label: "Female" },
];

const BODY_TYPE_OPTIONS: { key: AnalyzerBodyType; label: string }[] = [
  { key: "average", label: "Average" },
  { key: "muscular", label: "Muscular / Athletic (Override)" },
  { key: "lean", label: "Lean / Skinny" },
  { key: "high_fat", label: "Higher Body Fat" },
];

const GOAL_OPTIONS: { key: AnalyzerGoal; label: string; desc: string }[] = [
  { key: "maintain", label: "Maintain", desc: "Balanced" },
  { key: "bulk", label: "Muscle Gain", desc: "Surplus" },
  { key: "cut", label: "Fat Loss", desc: "Deficit" },
];

export const GenderSelector = ({
  gender,
  onChange,
}: {
  gender: AnalyzerGender;
  onChange: (value: AnalyzerGender) => void;
}) => (
  <View className="gap-1.5">
    <Text className="text-xs font-semibold dark:text-gray-200">
      {translateText(
        "0. Select Gender (Applies precise physiological formulas) ",
      )}
    </Text>
    <View className="flex-row gap-2">
      {GENDER_OPTIONS.map((item) => (
        <TouchableOpacity
          key={item.key}
          onPress={() => onChange(item.key)}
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
);

export const BodyTypeSelector = ({
  bodyType,
  onChange,
}: {
  bodyType: AnalyzerBodyType;
  onChange: (value: AnalyzerBodyType) => void;
}) => (
  <View className="gap-1.5">
    <Text className="text-xs font-semibold dark:text-gray-200">
      {translateText(
        "1. Body Classification (Your input overrides software estimations) ",
      )}
    </Text>
    <View className="flex-row flex-wrap gap-2">
      {BODY_TYPE_OPTIONS.map((item) => (
        <TouchableOpacity
          key={item.key}
          onPress={() => onChange(item.key)}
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
);

export const GoalSelector = ({
  userGoal,
  idealWeight,
  onChange,
}: {
  userGoal: AnalyzerGoal;
  idealWeight: number;
  onChange: (value: AnalyzerGoal) => void;
}) => (
  <View className="gap-1.5">
    <Text className="text-xs font-semibold dark:text-gray-200">
      {translateText("4. Your Goal (Recommended Balanced Weight: ~")}
      {idealWeight}
      {translateText(" kg) ")}
    </Text>
    <View className="flex-row gap-2">
      {GOAL_OPTIONS.map((item) => (
        <TouchableOpacity
          key={item.key}
          onPress={() => onChange(item.key)}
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
);
