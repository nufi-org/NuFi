import { useTranslation } from "react-i18next";
import { Text } from "react-native";

export function HeroReadout({
  formattedCurrentAmount,
  fillPercent,
  heroCapacityLabel,
}: {
  formattedCurrentAmount: string;
  fillPercent: number;
  heroCapacityLabel: string;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Text
        style={{ fontVariant: ["tabular-nums"] }}
        className="mt-1.5 w-full text-center text-3xl font-black tracking-tight text-slate-900 dark:text-white"
      >
        {formattedCurrentAmount}
      </Text>
      <Text
        style={{ fontVariant: ["tabular-nums"] }}
        className="mt-0.5 w-full text-center text-xs font-semibold text-sky-700 dark:text-sky-300"
      >
        {t("home.addWater.labels.heroMeta", {
          percent: fillPercent,
          capacity: heroCapacityLabel,
        })}
      </Text>
      <Text className="mt-0.5 w-full text-center text-[11px] font-medium text-slate-400 dark:text-slate-500">
        {t("home.addWater.labels.dragHint")}
      </Text>
    </>
  );
}
