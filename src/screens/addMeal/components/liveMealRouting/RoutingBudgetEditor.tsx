import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";

export function RoutingBudgetEditor({
  slotId,
  draftTargetText,
  onChangeText,
  onApply,
}: {
  slotId: string;
  draftTargetText: string;
  onChangeText: (value: string) => void;
  onApply: (slotId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center gap-1">
      <TextInput
        testID={`routing-target-input-${slotId}`}
        value={draftTargetText}
        onChangeText={onChangeText}
        keyboardType="numeric"
        className="w-16 rounded-lg border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-center text-xs text-slate-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-slate-100"
      />
      <Pressable
        testID={`routing-target-apply-${slotId}`}
        accessibilityRole="button"
        onPress={() => onApply(slotId)}
        className="rounded-lg bg-emerald-600 px-2 py-1"
      >
        <Text className="text-[11px] font-bold text-white">
          {t("home.addMeal.routing.APPLY_TARGET")}
        </Text>
      </Pressable>
    </View>
  );
}
