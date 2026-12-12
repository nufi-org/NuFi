import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

export interface EditToolbarConfig {
  screenId: string;
  hasUnsavedChanges: boolean;
  isSaving: boolean;
  onBack: () => void;
  onSave: () => void;
  onCancel: () => void;
  onReset: () => void;
  onOpenAdd: () => void;
}

interface CustomizationToolbarContextValue {
  activeToolbar: EditToolbarConfig | null;
  activeItemActions: { screenId: string; content: ReactNode } | null;
  setActiveToolbar: (
    screenId: string,
    config: EditToolbarConfig | null,
  ) => void;
  setActiveItemActions: (screenId: string, content: ReactNode | null) => void;
}

type SetActiveToolbarFn = (
  screenId: string,
  config: EditToolbarConfig | null,
) => void;

const CustomizationToolbarContext =
  createContext<CustomizationToolbarContextValue | null>(null);
const CustomizationToolbarSetterContext =
  createContext<SetActiveToolbarFn | null>(null);
type SetActiveItemActionsFn = (
  screenId: string,
  content: ReactNode | null,
) => void;
const CustomizationItemActionsSetterContext =
  createContext<SetActiveItemActionsFn | null>(null);

const isSameToolbarConfig = (
  a: EditToolbarConfig | null,
  b: EditToolbarConfig,
) =>
  Boolean(
    a &&
    a.screenId === b.screenId &&
    a.hasUnsavedChanges === b.hasUnsavedChanges &&
    a.isSaving === b.isSaving &&
    a.onBack === b.onBack &&
    a.onSave === b.onSave &&
    a.onCancel === b.onCancel &&
    a.onReset === b.onReset &&
    a.onOpenAdd === b.onOpenAdd,
  );

export const CustomizationToolbarProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const [activeToolbar, setToolbarState] = useState<EditToolbarConfig | null>(
    null,
  );
  const [activeItemActions, setItemActionsState] = useState<{
    screenId: string;
    content: ReactNode;
  } | null>(null);

  const setActiveToolbar = useCallback<SetActiveToolbarFn>(
    (screenId, config) => {
      setToolbarState((current) => {
        if (config === null) {
          return current?.screenId === screenId ? null : current;
        }
        return isSameToolbarConfig(current, config) ? current : config;
      });
    },
    [],
  );

  const setActiveItemActions = useCallback<SetActiveItemActionsFn>(
    (screenId, content) => {
      setItemActionsState((current) => {
        if (content === null) {
          return current?.screenId === screenId ? null : current;
        }
        return current?.screenId === screenId && current.content === content
          ? current
          : { screenId, content };
      });
    },
    [],
  );

  const value = useMemo(
    () => ({
      activeToolbar,
      activeItemActions,
      setActiveToolbar,
      setActiveItemActions,
    }),
    [activeItemActions, activeToolbar, setActiveItemActions, setActiveToolbar],
  );

  return (
    <CustomizationItemActionsSetterContext.Provider
      value={setActiveItemActions}
    >
      <CustomizationToolbarSetterContext.Provider value={setActiveToolbar}>
        <CustomizationToolbarContext.Provider value={value}>
          {children}
        </CustomizationToolbarContext.Provider>
      </CustomizationToolbarSetterContext.Provider>
    </CustomizationItemActionsSetterContext.Provider>
  );
};

export const useCustomizationToolbarContext = () =>
  useContext(CustomizationToolbarContext);

export const useSetCustomizationToolbar = () =>
  useContext(CustomizationToolbarSetterContext);

export const useSetCustomizationItemActions = () =>
  useContext(CustomizationItemActionsSetterContext);

export const EditModeToolbar = ({
  screenId,
  hasUnsavedChanges,
  isSaving,
  onBack,
  onSave,
  onCancel,
  onReset,
  onOpenAdd,
}: EditToolbarConfig) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";

  const screenLabel = t(`customization.screenNames.${screenId}`, {
    defaultValue: screenId,
  });

  const secondaryIconColor = isDark ? "#e4e4e7" : "#27272a";

  return (
    <View
      testID="customization-edit-toolbar"
      style={[
        styles.toolbarCard,
        {
          direction: isRTL ? "rtl" : "ltr",
        },
      ]}
      className="mx-3 mb-2 mt-1 rounded-2xl border border-emerald-500/40 bg-white/95 px-3 py-2.5 shadow-xl dark:border-emerald-400/35 dark:bg-zinc-900/95"
    >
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
        {hasUnsavedChanges ? (
          <View className="h-2 w-2 rounded-full bg-amber-500" />
        ) : null}
      </View>

      <View className="flex-row flex-wrap items-center justify-between gap-1.5">
        <Pressable
          testID="customization-toolbar-add"
          accessibilityRole="button"
          accessibilityLabel={t("customization.toolbarAdd")}
          disabled={isSaving}
          onPress={onOpenAdd}
          className="min-w-[72px] flex-1 flex-row items-center justify-center gap-1 rounded-xl border border-emerald-600/35 bg-emerald-50 px-2.5 py-2 dark:border-emerald-400/30 dark:bg-emerald-950/50"
        >
          <Ionicons
            name="add-circle-outline"
            size={16}
            color={isDark ? "#34d399" : "#059669"}
          />
          <Text
            numberOfLines={1}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-300"
          >
            {t("customization.toolbarAdd")}
          </Text>
        </Pressable>

        <Pressable
          testID="customization-toolbar-reset"
          accessibilityRole="button"
          accessibilityLabel={t("customization.reset")}
          disabled={isSaving}
          onPress={onReset}
          className="min-w-[68px] flex-1 flex-row items-center justify-center gap-1 rounded-xl border border-gray-300 bg-gray-100 px-2.5 py-2 dark:border-zinc-700 dark:bg-zinc-800"
        >
          <Ionicons
            name="refresh-outline"
            size={15}
            color={secondaryIconColor}
          />
          <Text
            numberOfLines={1}
            className="text-xs font-semibold text-zinc-800 dark:text-zinc-200"
          >
            {t("customization.toolbarReset")}
          </Text>
        </Pressable>

        <Pressable
          testID="customization-toolbar-cancel"
          accessibilityRole="button"
          accessibilityLabel={t("customization.discardChanges")}
          disabled={isSaving}
          onPress={onCancel}
          className="min-w-[68px] flex-1 flex-row items-center justify-center gap-1 rounded-xl border border-red-300 bg-red-50 px-2.5 py-2 dark:border-red-800/60 dark:bg-red-950/40"
        >
          <Ionicons
            name="close-circle-outline"
            size={15}
            color={isDark ? "#f87171" : "#dc2626"}
          />
          <Text
            numberOfLines={1}
            className="text-xs font-semibold text-red-700 dark:text-red-300"
          >
            {t("customization.toolbarCancel")}
          </Text>
        </Pressable>

        <Pressable
          testID="customization-toolbar-save"
          accessibilityRole="button"
          accessibilityLabel={t("customization.save")}
          disabled={isSaving}
          onPress={onSave}
          className="min-w-[72px] flex-1 flex-row items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 dark:bg-emerald-500"
        >
          <Ionicons name="checkmark-circle-outline" size={16} color="#ffffff" />
          <Text numberOfLines={1} className="text-xs font-bold text-white">
            {isSaving
              ? t("customization.saving")
              : t("customization.toolbarSave")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

export const CustomizationToolbarSlot = () => {
  const context = useCustomizationToolbarContext();
  if (!context?.activeToolbar) return null;
  const actions =
    context.activeItemActions?.screenId === context.activeToolbar.screenId
      ? context.activeItemActions.content
      : null;
  return (
    <>
      {actions}
      <EditModeToolbar {...context.activeToolbar} />
    </>
  );
};

const styles = StyleSheet.create({
  toolbarCard: {
    zIndex: 100,
    elevation: 16,
  },
});
