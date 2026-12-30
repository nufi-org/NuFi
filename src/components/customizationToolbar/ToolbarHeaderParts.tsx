import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ToolbarIconButton } from "./ToolbarButtons";

const styles = StyleSheet.create({
  toolbarCard: {
    zIndex: 100,
    elevation: 16,
  },
});

const ICON_BUTTON_CLASS =
  "h-8 w-8 items-center justify-center rounded-xl border border-gray-300 bg-gray-100 dark:border-zinc-700 dark:bg-zinc-800";

export const CollapsedToolbarBar = ({
  isRTL,
  secondaryIconColor,
  onExpand,
}: {
  isRTL: boolean;
  secondaryIconColor: string;
  onExpand: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <View
      testID="customization-edit-toolbar"
      style={[styles.toolbarCard, { direction: isRTL ? "rtl" : "ltr" }]}
      className="mx-3 mb-2 mt-1 self-end"
    >
      <ToolbarIconButton
        testID="customization-toolbar-collapse-toggle"
        accessibilityLabel={t("customization.expandBar")}
        onPress={onExpand}
        iconName="chevron-down"
        iconSize={18}
        iconColor={secondaryIconColor}
        className="h-9 w-9 items-center justify-center rounded-full border border-emerald-500/40 bg-white/95 shadow-xl dark:border-emerald-400/35 dark:bg-zinc-900/95"
      />
    </View>
  );
};

const ToolbarHistoryControls = ({
  isRTL,
  isSaving,
  secondaryIconColor,
  canUndo,
  canRedo,
  hasUnsavedChanges,
  onUndo,
  onRedo,
  onCollapse,
}: {
  isRTL: boolean;
  isSaving: boolean;
  secondaryIconColor: string;
  canUndo: boolean;
  canRedo: boolean;
  hasUnsavedChanges: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCollapse: () => void;
}) => {
  const { t } = useTranslation();
  const rtlIconStyle = isRTL
    ? ({ transform: [{ scaleX: -1 }] } as const)
    : undefined;
  return (
    <View className="flex-row items-center gap-1.5">
      {canUndo ? (
        <ToolbarIconButton
          testID="customization-toolbar-undo"
          accessibilityLabel={t("customization.undo")}
          disabled={isSaving}
          onPress={onUndo}
          iconName="arrow-undo-outline"
          iconColor={secondaryIconColor}
          iconStyle={rtlIconStyle}
          className={ICON_BUTTON_CLASS}
        />
      ) : null}
      {canRedo ? (
        <ToolbarIconButton
          testID="customization-toolbar-redo"
          accessibilityLabel={t("customization.redo")}
          disabled={isSaving}
          onPress={onRedo}
          iconName="arrow-redo-outline"
          iconColor={secondaryIconColor}
          iconStyle={rtlIconStyle}
          className={ICON_BUTTON_CLASS}
        />
      ) : null}
      {hasUnsavedChanges ? (
        <View className="h-2 w-2 rounded-full bg-amber-500" />
      ) : null}
      <Pressable
        testID="customization-toolbar-collapse-toggle"
        accessibilityRole="button"
        accessibilityLabel={t("customization.collapseBar")}
        onPress={onCollapse}
        className="h-8 w-8 items-center justify-center rounded-full bg-gray-100 dark:bg-zinc-800"
      >
        <Ionicons name="chevron-up" size={18} color="#71717a" />
      </Pressable>
    </View>
  );
};

export const ToolbarHeaderRow = ({
  screenLabel,
  isDark,
  isRTL,
  isSaving,
  secondaryIconColor,
  canUndo,
  canRedo,
  hasUnsavedChanges,
  onBack,
  onUndo,
  onRedo,
  onCollapse,
}: {
  screenLabel: string;
  isDark: boolean;
  isRTL: boolean;
  isSaving: boolean;
  secondaryIconColor: string;
  canUndo: boolean;
  canRedo: boolean;
  hasUnsavedChanges: boolean;
  onBack: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCollapse: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <View className="mb-2 flex-row items-center justify-between gap-2">
      <View className="flex-1 flex-row items-center gap-2">
        <Pressable
          testID="customization-toolbar-back"
          accessibilityRole="button"
          accessibilityLabel={t("General.BACK")}
          disabled={isSaving}
          onPress={onBack}
          className="flex-row items-center gap-1 rounded-xl border border-gray-300 bg-gray-100 px-2.5 py-1 dark:border-zinc-700 dark:bg-zinc-800"
        >
          <Ionicons
            name={isRTL ? "arrow-forward" : "arrow-back"}
            size={15}
            color={secondaryIconColor}
          />
          <Text className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            {t("General.BACK")}
          </Text>
        </Pressable>
        <View className="flex-1 flex-row items-center gap-1.5">
          <Ionicons
            name="grid-outline"
            size={15}
            color={isDark ? "#34d399" : "#059669"}
          />
          <Text
            numberOfLines={1}
            className="flex-1 text-xs font-bold text-zinc-900 dark:text-zinc-100"
          >
            {t("customization.editingScreen", { screen: screenLabel })}
          </Text>
        </View>
      </View>
      <ToolbarHistoryControls
        isRTL={isRTL}
        isSaving={isSaving}
        secondaryIconColor={secondaryIconColor}
        canUndo={canUndo}
        canRedo={canRedo}
        hasUnsavedChanges={hasUnsavedChanges}
        onUndo={onUndo}
        onRedo={onRedo}
        onCollapse={onCollapse}
      />
    </View>
  );
};
