import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { resolveModeTextClass, resolveModeToggleClass } from "./helpers";

export function RoutingModeSwitches({
  offDayMode,
  strictNoOverflow,
  flexibilityMarginKcal,
  onToggleOffDay,
  onToggleStrictNoOverflow,
}: {
  offDayMode: boolean;
  strictNoOverflow: boolean;
  flexibilityMarginKcal: number;
  onToggleOffDay: () => void;
  onToggleStrictNoOverflow: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap items-center gap-1.5">
      <Pressable
        testID="routing-off-day-toggle"
        accessibilityRole="switch"
        accessibilityState={{ checked: offDayMode }}
        onPress={onToggleOffDay}
        className={`rounded-full border px-2.5 py-1 ${resolveModeToggleClass({ active: offDayMode, activeClass: "border-indigo-500 bg-indigo-600" })}`}
      >
        <Text
          className={`text-[11px] font-semibold ${resolveModeTextClass({ active: offDayMode })}`}
        >
          {t("home.addMeal.routing.OFF_DAY_LABEL")}
        </Text>
      </Pressable>
      <Pressable
        testID="routing-strict-overflow-toggle"
        accessibilityRole="switch"
        accessibilityState={{ checked: strictNoOverflow }}
        onPress={onToggleStrictNoOverflow}
        className={`rounded-full border px-2.5 py-1 ${resolveModeToggleClass({ active: strictNoOverflow, activeClass: "border-emerald-600 bg-emerald-600" })}`}
      >
        <Text
          className={`text-[11px] font-semibold ${resolveModeTextClass({ active: strictNoOverflow })}`}
        >
          {t("home.addMeal.routing.STRICT_NO_OVERFLOW")}
        </Text>
      </Pressable>
      <View className="rounded-full bg-white px-2.5 py-1 dark:bg-zinc-800">
        <Text className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
          {t("home.addMeal.routing.FLEX_MARGIN_LABEL", {
            kcal: flexibilityMarginKcal,
          })}
        </Text>
      </View>
    </View>
  );
}
