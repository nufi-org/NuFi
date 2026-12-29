import { View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  ToolbarActionButton,
  type ToolbarActionButtonProps,
} from "./ToolbarButtons";

const buildToolbarActions = ({
  isDark,
  isSaving,
  secondaryIconColor,
  onOpenAdd,
  onReset,
  onCancel,
  onSave,
  t,
}: {
  isDark: boolean;
  isSaving: boolean;
  secondaryIconColor: string;
  onOpenAdd: () => void;
  onReset: () => void;
  onCancel: () => void;
  onSave: () => void;
  t: (key: string) => string;
}): ToolbarActionButtonProps[] => [
  {
    testID: "customization-toolbar-add",
    accessibilityLabel: t("customization.toolbarAdd"),
    onPress: onOpenAdd,
    className:
      "min-w-[72px] flex-1 flex-row items-center justify-center gap-1 rounded-xl border border-emerald-600/35 bg-emerald-50 px-2.5 py-2 dark:border-emerald-400/30 dark:bg-emerald-950/50",
    iconName: "add-circle-outline",
    iconSize: 16,
    iconColor: isDark ? "#34d399" : "#059669",
    textClassName:
      "text-xs font-semibold text-emerald-700 dark:text-emerald-300",
    label: t("customization.toolbarAdd"),
  },
  {
    testID: "customization-toolbar-reset",
    accessibilityLabel: t("customization.reset"),
    onPress: onReset,
    className:
      "min-w-[68px] flex-1 flex-row items-center justify-center gap-1 rounded-xl border border-gray-300 bg-gray-100 px-2.5 py-2 dark:border-zinc-700 dark:bg-zinc-800",
    iconName: "refresh-outline",
    iconColor: secondaryIconColor,
    textClassName: "text-xs font-semibold text-zinc-800 dark:text-zinc-200",
    label: t("customization.toolbarReset"),
  },
  {
    testID: "customization-toolbar-cancel",
    accessibilityLabel: t("customization.discardChanges"),
    onPress: onCancel,
    className:
      "min-w-[68px] flex-1 flex-row items-center justify-center gap-1 rounded-xl border border-red-300 bg-red-50 px-2.5 py-2 dark:border-red-800/60 dark:bg-red-950/40",
    iconName: "close-circle-outline",
    iconColor: isDark ? "#f87171" : "#dc2626",
    textClassName: "text-xs font-semibold text-red-700 dark:text-red-300",
    label: t("customization.toolbarCancel"),
  },
  {
    testID: "customization-toolbar-save",
    accessibilityLabel: t("customization.save"),
    onPress: onSave,
    className:
      "min-w-[72px] flex-1 flex-row items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 dark:bg-emerald-500",
    iconName: "checkmark-circle-outline",
    iconSize: 16,
    iconColor: "#ffffff",
    textClassName: "text-xs font-bold text-white",
    label: isSaving
      ? t("customization.saving")
      : t("customization.toolbarSave"),
  },
];

export const ToolbarActionsRow = ({
  isDark,
  isSaving,
  secondaryIconColor,
  onOpenAdd,
  onReset,
  onCancel,
  onSave,
}: {
  isDark: boolean;
  isSaving: boolean;
  secondaryIconColor: string;
  onOpenAdd: () => void;
  onReset: () => void;
  onCancel: () => void;
  onSave: () => void;
}) => {
  const { t } = useTranslation();
  const actions = buildToolbarActions({
    isDark,
    isSaving,
    secondaryIconColor,
    onOpenAdd,
    onReset,
    onCancel,
    onSave,
    t,
  });
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-1.5">
      {actions.map((action) => (
        <ToolbarActionButton key={action.testID} {...action} disabled={isSaving} />
      ))}
    </View>
  );
};
