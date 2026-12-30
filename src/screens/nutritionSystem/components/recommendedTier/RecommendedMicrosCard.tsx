import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type { MicronutrientTarget } from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { CollapsibleCard, NoticeBanner } from "../FormControls";

const MicronutrientItemCard = memo(function MicronutrientItemCard({
  item,
}: {
  item: MicronutrientTarget;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-0.5 rounded-xl border border-gray-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-xs font-bold text-gray-900 dark:text-white">
          {t(item.nameKey)}
        </Text>
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-xs font-bold text-emerald-700 dark:text-lime-400"
        >
          {t("nutritionSystem.micros.targetLabel", {
            val: item.adjustedTarget,
            unit: item.unit,
          })}
        </Text>
      </View>
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-[11px] text-gray-500 dark:text-gray-400">
          {t("nutritionSystem.micros.driLabel", {
            type: item.driType,
            val: item.baseDri,
            unit: item.unit,
          })}
        </Text>
        <Text className="text-[11px] text-gray-500 dark:text-gray-400">
          {item.ul !== null
            ? t("nutritionSystem.micros.ulLabel", {
                val: item.ul,
                unit: item.unit,
              })
            : t("nutritionSystem.micros.ulNone")}
        </Text>
      </View>
      {item.bioavailabilityNoteKey ? (
        <Text className="text-[11px] leading-4 text-amber-700 dark:text-amber-300">
          {t(item.bioavailabilityNoteKey)}
        </Text>
      ) : null}
    </View>
  );
});

export const RecommendedMicrosCard = memo(function RecommendedMicrosCard({
  items,
  onOpenHub,
}: {
  items: MicronutrientTarget[];
  onOpenHub: () => void;
}) {
  const { t } = useTranslation();
  const ctaLabel = t("nutritionSystem.micros.hub.openHubCta");

  return (
    <FocusHighlight id="recommended-micros">
      <CollapsibleCard
        title={t("nutritionSystem.recommended.microsTitle", {
          count: items.length,
        })}
        summary={t("nutritionSystem.recommended.microsSummary")}
        defaultExpanded
      >
        <View className="gap-2">
          {items.map((item) => (
            <MicronutrientItemCard key={item.id} item={item} />
          ))}
        </View>
        <NoticeBanner
          tone="warning"
          body={t("nutritionSystem.micros.clinicalLabNotice")}
        />
        <Pressable
          testID="tier2-open-micros-hub"
          accessibilityRole="button"
          accessibilityLabel={ctaLabel}
          onPress={onOpenHub}
          className="flex-row items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 active:opacity-85 dark:border-teal-900/50 dark:bg-teal-950/40"
        >
          <View className="flex-1 flex-row items-center gap-2">
            <Ionicons name="flask-outline" size={16} color="#0F766E" />
            <Text className="flex-1 text-xs font-extrabold text-teal-900 dark:text-teal-200">
              {ctaLabel}
            </Text>
          </View>
          <Ionicons name="open-outline" size={14} color="#0F766E" />
        </Pressable>
      </CollapsibleCard>
    </FocusHighlight>
  );
});
