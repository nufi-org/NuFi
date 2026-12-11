import AddonErrorBoundary from "@/src/components/AddonErrorBoundary";
import { useAddonTranslator } from "@/src/i18n/addonTranslations";
import {
  checkAddonNetworkAvailability,
  removeStandaloneAddonFromScreen,
  type InstalledStandaloneWidget,
} from "@/src/utils/addonManager";
import {
  readVaultFields,
  type VaultField,
} from "@/src/storage/secureUserVault";
import { router } from "expo-router";
import type { Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { WidgetSize } from "@/src/store/customizationStore";
import { useProportionalScale } from "@/src/utils/scaling";

interface DynamicAddonRendererProps {
  widget: InstalledStandaloneWidget;
  instanceId?: string;
  size?: WidgetSize;
  screenId?: string;
  onHide: () => void;
}

const DATA_SOURCE_FIELDS: Record<string, VaultField> = {
  "user.age": "USER_AGE",
  "user.gender": "USER_GENDER",
  "user.height": "USER_HEIGHT",
  "user.weight": "USER_WEIGHT",
  "user.goal": "USER_TARGET_GOAL",
  "nutrition.bmr": "LOCAL_BMR",
  "nutrition.tdee": "LOCAL_TDEE",
  "nutrition.body_fat": "USER_BODY_FAT",
};

const DynamicAddonContent = ({
  widget,
  size,
}: Pick<DynamicAddonRendererProps, "widget" | "size">) => {
  const { responsiveSize } = useProportionalScale();
  const { t: translateAddon } = useAddonTranslator(widget.id);
  const { t } = useTranslation();
  const [networkAvailable, setNetworkAvailable] = useState<boolean | undefined>(
    widget.requiresNetwork ? undefined : true,
  );
  const [dataSourceState, setDataSourceState] = useState<{
    sourceKey: string;
    values: string[];
    failed: boolean;
  }>();
  const config = widget.config;
  const renderKind = widget.renderKind ?? "static_widget";
  const title =
    translateAddon("title") ||
    (typeof config.title === "string" ? config.title : widget.id);
  const description =
    translateAddon("description") ||
    (typeof config.description === "string" ? config.description : "");
  const actionLabel = useMemo(
    () =>
      widget.actions?.map(
        (action) =>
          action.label ??
          (action.type === "open_store"
            ? t("addonsStore.title")
            : (action.screen ?? t("customization.openScreen"))),
      ) ?? [],
    [t, widget.actions],
  );

  useEffect(() => {
    if (!widget.requiresNetwork) return;

    let active = true;
    void checkAddonNetworkAvailability().then((available) => {
      if (active) setNetworkAvailable(available);
    });
    return () => {
      active = false;
    };
  }, [widget.requiresNetwork]);

  useEffect(() => {
    const sources = widget.dataSources ?? [];
    const sourceKey = `${widget.id}:${sources.join("|")}`;
    const fields = sources
      .map((source) => DATA_SOURCE_FIELDS[source])
      .filter((field): field is VaultField => field !== undefined);
    if (fields.length === 0) return;

    let active = true;
    void readVaultFields(fields)
      .then((values) => {
        if (!active) return;
        setDataSourceState({
          sourceKey,
          values: sources.flatMap((source) => {
            const field = DATA_SOURCE_FIELDS[source];
            const value = field ? values[field] : undefined;
            return value === undefined
              ? []
              : [t("customization.dataSourceValue", { source, value })];
          }),
          failed: false,
        });
      })
      .catch(() => {
        if (active) {
          setDataSourceState({ sourceKey, values: [], failed: true });
        }
      });
    return () => {
      active = false;
    };
  }, [t, widget.dataSources, widget.id]);
  const sourceKey = `${widget.id}:${(widget.dataSources ?? []).join("|")}`;
  const activeDataSourceState =
    dataSourceState?.sourceKey === sourceKey ? dataSourceState : undefined;
  const dataSourceValues = activeDataSourceState?.values ?? [];

  const invokeAction = (index: number) => {
    const action = widget.actions?.[index];
    if (!action) return;
    if (action.type === "open_store") {
      router.push("/addonsStore");
    } else if (action.type === "navigate") {
      const routes: Record<string, string> = {
        home: "/(auth)/(tabs)/(home)",
        foods: "/(auth)/(tabs)/(foods)",
        transformation: "/(auth)/(tabs)/(transformation)",
        achivements: "/(auth)/(tabs)/(achievements)",
        achievements: "/(auth)/(tabs)/(achievements)",
        profile: "/(auth)/(tabs)/(profile)",
      };
      const route = action.screen ? routes[action.screen] : undefined;
      if (route) router.push(route as Href);
    }
  };

  const body =
    renderKind === "action_button" ? (
      <View className="gap-2">
        {actionLabel.map((label, index) => (
          <Pressable
            key={`${widget.id}-action-${index}`}
            accessibilityRole="button"
            onPress={() => invokeAction(index)}
            className="rounded-lg bg-emerald-600 px-4 py-3"
          >
            <Text className="text-center font-semibold text-white">
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    ) : (
      <>
        {description ? (
          <Text className="text-sm text-gray-600 dark:text-gray-300">
            {description}
          </Text>
        ) : null}
        {dataSourceValues.map((value) => (
          <Text
            key={`${widget.id}-${value}`}
            className="mt-2 text-xs text-gray-500 dark:text-gray-400"
          >
            {value}
          </Text>
        ))}
        {activeDataSourceState?.failed ? (
          <Text className="mt-2 text-xs text-amber-700 dark:text-amber-300">
            {t("customization.dataSourceError")}
          </Text>
        ) : null}
        {widget.actions?.length ? (
          <View className="mt-3 gap-2">
            {actionLabel.map((label, index) => (
              <Pressable
                key={`${widget.id}-action-${index}`}
                accessibilityRole="button"
                onPress={() => invokeAction(index)}
                className="rounded-lg border border-emerald-600 px-3 py-2"
              >
                <Text className="text-center font-medium text-emerald-700 dark:text-lime-400">
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </>
    );

  return (
    <View
      style={{
        marginBottom: responsiveSize(12, { min: 8, max: 16 }),
        padding: responsiveSize(
          size === "compact" ? 8 : 16,
          { min: size === "compact" ? 6 : 12, max: size === "compact" ? 12 : 20 },
        ),
        ...(size === "compact"
          ? {
              maxHeight: responsiveSize(128, { min: 112, max: 160 }),
              overflow: "hidden" as const,
            }
          : {}),
      }}
      className="rounded-xl bg-white shadow-sm dark:bg-zinc-800"
    >
      <Text className="mb-1 text-base font-semibold text-black dark:text-white">
        {title}
      </Text>
      {widget.requiresNetwork && networkAvailable !== true ? (
        <View className="mb-2 flex-row items-center gap-2">
          {networkAvailable === undefined ? (
            <ActivityIndicator size="small" />
          ) : null}
          <Text className="text-xs text-amber-700 dark:text-amber-300">
            {networkAvailable === undefined
              ? t("customization.checkingConnection")
              : t("addonsStore.requires_network")}
          </Text>
        </View>
      ) : null}
      {renderKind === "dynamic_widget" ||
      renderKind === "interactive_screen" ||
      renderKind === "static_widget" ||
      renderKind === "action_button"
        ? body
        : null}
    </View>
  );
};

const DynamicAddonRenderer = ({
  widget,
  instanceId,
  size,
  screenId,
  onHide,
}: DynamicAddonRendererProps) => {
  const { t } = useTranslation();
  const [hideFailed, setHideFailed] = useState(false);

  const handleHide = async () => {
    try {
      if (screenId) {
        await removeStandaloneAddonFromScreen(widget.id, screenId, instanceId);
      }
      onHide();
      setHideFailed(false);
    } catch {
      setHideFailed(true);
    }
  };

  return (
    <>
      <AddonErrorBoundary
        addonId={widget.id}
        fallbackMessage={t("addonsStore.render_error", {
          defaultValue: "This add-on could not be displayed.",
        })}
        retryLabel={t("addonsStore.retry", { defaultValue: "Retry" })}
        hideLabel={t("addonsStore.hide", { defaultValue: "Hide" })}
        removeLabel={t("addonsStore.delete_btn")}
        onHide={() => void handleHide()}
      >
        <DynamicAddonContent widget={widget} size={size} />
      </AddonErrorBoundary>
      {hideFailed ? (
        <Text className="mb-3 text-xs text-amber-700 dark:text-amber-300">
          {t("customization.placementError")}
        </Text>
      ) : null}
    </>
  );
};

export default DynamicAddonRenderer;
