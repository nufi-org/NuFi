import Ionicons from "@expo/vector-icons/Ionicons";
import {
  ActivityIndicator,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { translateText } from "@/src/i18n";

export const AnalyzerHeader = ({ onClose }: { onClose: () => void }) => (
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
);

export const AnalyzerStatusViews = ({
  isAnalyzing,
  analysisResult,
}: {
  isAnalyzing: boolean;
  analysisResult: string | null;
}) => (
  <>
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
  </>
);

export const AnalyzerActionButtons = ({
  onCalculate,
  onSave,
}: {
  onCalculate: () => void;
  onSave: () => void;
}) => (
  <View className="flex-row gap-3 border-t border-gray-100 pt-2 dark:border-gray-800">
    <TouchableOpacity
      onPress={onCalculate}
      className="flex-1 items-center justify-center rounded-xl bg-gray-200 py-3 dark:bg-gray-800"
    >
      <Text className="text-xs font-bold text-gray-800 dark:text-gray-200">
        {translateText("Calculate Metrics ")}
      </Text>
    </TouchableOpacity>
    <TouchableOpacity
      onPress={onSave}
      className="flex-1 items-center justify-center rounded-xl bg-emerald-600 py-3"
    >
      <Text className="text-xs font-bold text-white">
        {translateText("Save & Apply Locally ")}
      </Text>
    </TouchableOpacity>
  </View>
);
