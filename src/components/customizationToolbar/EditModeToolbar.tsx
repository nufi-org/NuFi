import { useColorScheme } from "nativewind";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { EditToolbarConfig } from "./toolbarTypes";
import { ToolbarActionsRow } from "./ToolbarActionsRow";
import {
  CollapsedToolbarBar,
  ToolbarHeaderRow,
} from "./ToolbarHeaderParts";

const styles = StyleSheet.create({
  toolbarCard: {
    zIndex: 100,
    elevation: 16,
  },
});

export const EditModeToolbar = ({
  screenId,
  hasUnsavedChanges,
  canUndo,
  canRedo,
  isSaving,
  onBack,
  onUndo,
  onRedo,
  onSave,
  onCancel,
  onReset,
  onOpenAdd,
}: EditToolbarConfig) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const [isCollapsed, setCollapsed] = useState(false);
  const screenLabel = t(`customization.screenNames.${screenId}`, {
    defaultValue: screenId,
  });
  const secondaryIconColor = isDark ? "#e4e4e7" : "#27272a";

  if (isCollapsed) {
    return (
      <CollapsedToolbarBar
        isRTL={isRTL}
        secondaryIconColor={secondaryIconColor}
        onExpand={() => setCollapsed(false)}
      />
    );
  }

  return (
    <View
      testID="customization-edit-toolbar"
      style={[styles.toolbarCard, { direction: isRTL ? "rtl" : "ltr" }]}
      className="mx-3 mb-2 mt-1 rounded-2xl border border-emerald-500/40 bg-white/95 px-3 py-2.5 shadow-xl dark:border-emerald-400/35 dark:bg-zinc-900/95"
    >
      <ToolbarHeaderRow
        screenLabel={screenLabel}
        isDark={isDark}
        isRTL={isRTL}
        isSaving={isSaving}
        secondaryIconColor={secondaryIconColor}
        canUndo={canUndo}
        canRedo={canRedo}
        hasUnsavedChanges={hasUnsavedChanges}
        onBack={onBack}
        onUndo={onUndo}
        onRedo={onRedo}
        onCollapse={() => setCollapsed(true)}
      />
      <ToolbarActionsRow
        isDark={isDark}
        isSaving={isSaving}
        secondaryIconColor={secondaryIconColor}
        onOpenAdd={onOpenAdd}
        onReset={onReset}
        onCancel={onCancel}
        onSave={onSave}
      />
    </View>
  );
};
