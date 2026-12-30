import Ionicons from "@expo/vector-icons/Ionicons";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import type { StartBadgeConfig } from "./helpers";

const resolveActiveIconColor = (
  active: boolean,
  isDark: boolean,
): string => {
  if (active) return "#ffffff";
  return isDark ? "#7dd3fc" : "#0369a1";
};

const resolvePinLabel = (
  isHeroPinned: boolean,
  heroLabel: string,
  t: TFunction,
): string => {
  if (isHeroPinned) {
    return t("home.addWater.customize.unpinA11y", { vessel: heroLabel });
  }
  return t("home.addWater.customize.pinA11y", { vessel: heroLabel });
};

const resolvePinButtonClass = (isHeroPinned: boolean): string => {
  if (isHeroPinned) return "bg-sky-600";
  return "bg-slate-100 dark:bg-zinc-900";
};

const resolveCustomizeButtonClass = (customizeOpen: boolean): string => {
  if (customizeOpen) return "bg-sky-600 dark:bg-sky-500";
  return "bg-slate-100 dark:bg-zinc-900";
};

const resolveCustomizeTextClass = (customizeOpen: boolean): string => {
  if (customizeOpen) return "text-white";
  return "text-slate-700 dark:text-slate-200";
};

function StartBadge({
  config,
  isDark,
}: {
  config: StartBadgeConfig;
  isDark: boolean;
}) {
  return (
    <View
      testID={config.testID}
      accessible
      accessibilityLabel={config.a11y}
      className="flex-row items-center gap-1 rounded-full bg-sky-100/90 px-2 py-0.5 dark:bg-sky-950"
    >
      <Ionicons
        name={config.icon}
        size={11}
        color={resolveActiveIconColor(false, isDark)}
      />
      <Text className="text-[10px] font-bold text-sky-800 dark:text-sky-200">
        {config.text}
      </Text>
    </View>
  );
}

function PinButton({
  heroLabel,
  isHeroPinned,
  isDark,
  onTogglePin,
}: {
  heroLabel: string;
  isHeroPinned: boolean;
  isDark: boolean;
  onTogglePin: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      testID="add-water-pin-preferred-btn"
      accessibilityRole="button"
      accessibilityState={{ selected: isHeroPinned }}
      accessibilityLabel={resolvePinLabel(isHeroPinned, heroLabel, t)}
      onPress={onTogglePin}
      className={`h-8 w-8 items-center justify-center rounded-full active:opacity-80 ${resolvePinButtonClass(isHeroPinned)}`}
    >
      <Ionicons
        name={isHeroPinned ? "pin" : "pin-outline"}
        size={15}
        color={resolveActiveIconColor(isHeroPinned, isDark)}
      />
    </Pressable>
  );
}

function CustomizeButton({
  customizeOpen,
  isDark,
  onOpenCustomize,
}: {
  customizeOpen: boolean;
  isDark: boolean;
  onOpenCustomize: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      testID="add-water-customize-toggle-btn"
      accessibilityRole="button"
      accessibilityState={{ expanded: customizeOpen }}
      accessibilityLabel={t("home.addWater.customize.toggleA11y")}
      onPress={onOpenCustomize}
      className={`flex-row items-center gap-1 rounded-full px-3 py-1.5 active:opacity-80 ${resolveCustomizeButtonClass(customizeOpen)}`}
    >
      <Ionicons
        name="options-outline"
        size={14}
        color={resolveActiveIconColor(customizeOpen, isDark)}
      />
      <Text
        className={`text-[11px] font-bold ${resolveCustomizeTextClass(customizeOpen)}`}
      >
        {t("home.addWater.customize.toggle")}
      </Text>
    </Pressable>
  );
}

export function HeroHeader({
  heroLabel,
  isHeroPinned,
  customizeOpen,
  isDark,
  startBadgeConfig,
  onTogglePin,
  onOpenCustomize,
}: {
  heroLabel: string;
  isHeroPinned: boolean;
  customizeOpen: boolean;
  isDark: boolean;
  startBadgeConfig: StartBadgeConfig | null;
  onTogglePin: () => void;
  onOpenCustomize: () => void;
}) {
  return (
    <View className="w-full flex-row items-center justify-between gap-2 pb-1">
      <View className="flex-row items-center gap-2">
        <Text className="text-base font-extrabold text-slate-900 dark:text-white">
          {heroLabel}
        </Text>
        {startBadgeConfig ? (
          <StartBadge config={startBadgeConfig} isDark={isDark} />
        ) : null}
      </View>
      <View className="flex-row items-center gap-1.5">
        <PinButton
          heroLabel={heroLabel}
          isHeroPinned={isHeroPinned}
          isDark={isDark}
          onTogglePin={onTogglePin}
        />
        <CustomizeButton
          customizeOpen={customizeOpen}
          isDark={isDark}
          onOpenCustomize={onOpenCustomize}
        />
      </View>
    </View>
  );
}
