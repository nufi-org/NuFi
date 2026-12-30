import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useContext, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { EditModeToolbar } from "./EditModeToolbar";
import {
  ItemActionsCollapseSetterContext,
  useCustomizationToolbarContext,
} from "./toolbarProvider";

export const ItemActionsCollapseButton = () => {
  const collapse = useContext(ItemActionsCollapseSetterContext);
  const { t } = useTranslation();
  return (
    <Pressable
      testID="customization-item-actions-collapse-toggle"
      accessibilityRole="button"
      accessibilityLabel={t("customization.collapseBar")}
      onPress={() => collapse?.()}
      className="h-8 w-8 items-center justify-center rounded-full bg-gray-100 dark:bg-zinc-800"
    >
      <Ionicons name="chevron-up" size={18} color="#71717a" />
    </Pressable>
  );
};

const ItemActionsSlot = ({
  content,
  isRTL,
}: {
  content: ReactNode;
  isRTL: boolean;
}) => {
  const { t } = useTranslation();
  const [isCollapsed, setCollapsed] = useState(false);
  const handleCollapse = useCallback(() => setCollapsed(true), []);

  if (!content) return null;
  if (isCollapsed) {
    return (
      <View
        testID="customization-item-action-bar"
        style={{ direction: isRTL ? "rtl" : "ltr" }}
        className="mx-3 mb-2 self-end"
      >
        <Pressable
          testID="customization-item-actions-collapse-toggle"
          accessibilityRole="button"
          accessibilityLabel={t("customization.expandBar")}
          onPress={() => setCollapsed(false)}
          className="h-9 w-9 items-center justify-center rounded-full border border-emerald-500/40 bg-white/95 shadow-xl dark:border-emerald-400/35 dark:bg-zinc-900/95"
        >
          <Ionicons name="chevron-down" size={18} color="#71717a" />
        </Pressable>
      </View>
    );
  }
  return (
    <ItemActionsCollapseSetterContext.Provider value={handleCollapse}>
      {content}
    </ItemActionsCollapseSetterContext.Provider>
  );
};

export const CustomizationToolbarSlot = () => {
  const context = useCustomizationToolbarContext();
  const { i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  if (!context?.activeToolbar) return null;
  const actions =
    context.activeItemActions?.screenId === context.activeToolbar.screenId
      ? context.activeItemActions.content
      : null;
  return (
    <View
      key={context.activeToolbar.screenId}
      pointerEvents="box-none"
      style={{ direction: isRTL ? "rtl" : "ltr" }}
      className="w-full"
    >
      <ItemActionsSlot content={actions} isRTL={isRTL} />
      <EditModeToolbar {...context.activeToolbar} />
    </View>
  );
};
