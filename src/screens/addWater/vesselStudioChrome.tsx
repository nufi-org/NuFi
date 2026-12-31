import React from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { WaterVesselGlyph } from "./WaterVesselGlyph";
import { DEFAULT_WATER_VESSELS, type WaterVesselPreset, type WaterVesselSilhouette } from "./waterLoggingLogic";
import { getDefaultVesselShape } from "./waterVesselCustomization";
import { getThemeColor, STATIC_PREVIEW_FILL } from "./vesselStudioHelpers";
import { useModeTokens } from "@/src/modes/useModeTokens";

export const VesselStudioFooter: React.FC<{
  isEditingExistingCustom: boolean;
  onSaveAsNew: () => void;
  onSaveChanges: () => void;
  translate: ReturnType<typeof useTranslation>["t"];
}> = ({ isEditingExistingCustom, onSaveAsNew, onSaveChanges, translate }) => {
  const tokens = useModeTokens();
  const buttonHeight = Math.max(48, tokens.targetSize);
  return (
  <View className="flex-row items-center gap-2 border-t border-slate-200/80 bg-white px-4 pb-4 pt-3 dark:border-zinc-800 dark:bg-zinc-950">
    {isEditingExistingCustom ? (
      <>
        <Pressable
          testID="add-water-studio-save-new-btn"
          accessibilityRole="button"
          onPress={onSaveAsNew}
          style={{ minHeight: buttonHeight }}
          className="items-center justify-center rounded-full bg-sky-100 px-4 active:opacity-85 dark:bg-sky-950"
        >
          <Text className="text-xs font-bold text-sky-800 dark:text-sky-200">
            {translate("home.addWater.customize.saveCopyBtn")}
          </Text>
        </Pressable>
        <Pressable
          testID="add-water-customize-done-btn"
          accessibilityRole="button"
          onPress={onSaveChanges}
          style={{ minHeight: buttonHeight }}
          className="flex-1 items-center justify-center rounded-full bg-sky-600 active:bg-sky-500"
        >
          <Text className="text-sm font-extrabold text-white">
            {translate("home.addWater.customize.saveChangesBtn")}
          </Text>
        </Pressable>
      </>
    ) : (
      <Pressable
        testID="add-water-studio-save-new-btn"
        accessibilityRole="button"
        onPress={onSaveAsNew}
        style={{ minHeight: buttonHeight }}
        className="flex-1 items-center justify-center rounded-full bg-sky-600 active:bg-sky-500"
      >
        <Text className="text-sm font-extrabold text-white">
          {translate("home.addWater.customize.saveAsNewBtn")}
        </Text>
      </Pressable>
    )}
  </View>
  );
};

export const VesselTemplatePicker: React.FC<{
  isOpen: boolean;
  selectedTemplateId: WaterVesselSilhouette;
  isDark: boolean;
  isRTL: boolean;
  onSelect: (preset: WaterVesselPreset) => void;
  translate: ReturnType<typeof useTranslation>["t"];
}> = ({
  isOpen,
  selectedTemplateId,
  isDark,
  isRTL,
  onSelect,
  translate,
}) => {
  const tokens = useModeTokens();
  if (!isOpen) return null;
  return (
    <View
      testID="add-water-template-picker"
      className="z-20 border-b border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <Text className="mb-2 text-center text-xs font-bold text-slate-700 dark:text-slate-200">
        {translate("home.addWater.customize.switchTemplateTitle")}
      </Text>
      <View className="flex-row flex-wrap justify-center gap-1.5">
        {DEFAULT_WATER_VESSELS.map((preset) => {
          const active = preset.id === selectedTemplateId;
          return (
            <Pressable
              key={preset.id}
              testID={`add-water-template-${preset.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(preset)}
              className={`items-center justify-center rounded-2xl border px-2 py-1.5 ${
                active
                  ? "border-sky-500 bg-sky-50 dark:border-sky-400 dark:bg-sky-950"
                  : "border-transparent bg-white dark:bg-zinc-950"
              }`}
              style={{
                width: 76,
                minHeight: Math.max(44, tokens.targetSize),
              }}
            >
              <WaterVesselGlyph
                idSuffix={`tpl-${preset.id}`}
                silhouette={preset.silhouette}
                shape={getDefaultVesselShape(preset.silhouette)}
                fillRatio={STATIC_PREVIEW_FILL}
                size={30}
                isDark={isDark}
                isRTL={isRTL}
              />
              <Text
                numberOfLines={1}
                className={`mt-0.5 text-[10px] font-bold ${
                  active
                    ? "text-sky-800 dark:text-sky-200"
                    : "text-slate-700 dark:text-slate-200"
                }`}
              >
                {translate(preset.labelKey)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

export const VesselStudioHeader: React.FC<{
  isRTL: boolean;
  isDark: boolean;
  isEditingExistingCustom: boolean;
  templateMenuOpen: boolean;
  baseLabel: string;
  onClose: () => void;
  onToggleTemplateMenu: () => void;
  translate: ReturnType<typeof useTranslation>["t"];
}> = ({
  isRTL,
  isDark,
  isEditingExistingCustom,
  templateMenuOpen,
  baseLabel,
  onClose,
  onToggleTemplateMenu,
  translate,
}) => {
  const tokens = useModeTokens();
  const target = Math.max(44, tokens.targetSize);
  return (
  <View className="z-30 flex-row items-center justify-between gap-2 border-b border-slate-100 px-4 pb-3 pt-3 dark:border-zinc-800">
    <Pressable
      testID="add-water-customize-close-btn"
      accessibilityRole="button"
      accessibilityLabel={translate("home.addWater.customize.closeA11y")}
      onPress={onClose}
      style={{ minWidth: target, minHeight: target }}
      className="items-center justify-center rounded-full bg-slate-100 active:opacity-80 dark:bg-zinc-900"
    >
      <Ionicons
        name={isRTL ? "arrow-forward" : "arrow-back"}
        size={18}
        color={isDark ? "#e2e8f0" : "#0f172a"}
      />
    </Pressable>
    <View className="flex-1 items-center px-2">
      <Text
        numberOfLines={1}
        className="text-center text-sm font-extrabold text-slate-900 dark:text-white"
      >
        {isEditingExistingCustom
          ? translate("home.addWater.customize.editCustomTitle")
          : translate("home.addWater.customize.newCupTitle", {
              template: baseLabel,
            })}
      </Text>
      <Text className="text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
        {translate("home.addWater.customize.studioSubtitle")}
      </Text>
    </View>
    <Pressable
      testID="add-water-template-switcher-btn"
      accessibilityRole="button"
      accessibilityState={{ expanded: templateMenuOpen }}
      accessibilityLabel={translate(
        "home.addWater.customize.switchTemplateA11y",
      )}
      onPress={onToggleTemplateMenu}
      style={{ minHeight: target }}
      className={`flex-row items-center gap-1 rounded-full px-3 py-2 active:opacity-80 ${
        templateMenuOpen
          ? "bg-sky-600"
          : "bg-sky-50 dark:bg-sky-950/70"
      }`}
    >
      <Ionicons
        name="apps-outline"
        size={14}
        color={
          templateMenuOpen
            ? "#ffffff"
            : getThemeColor(isDark, "#0369a1", "#7dd3fc")
        }
      />
      <Text
        className={`text-[11px] font-bold ${
          templateMenuOpen
            ? "text-white"
            : "text-sky-800 dark:text-sky-200"
        }`}
      >
        {translate("home.addWater.customize.switchTemplateBtn")}
      </Text>
    </Pressable>
  </View>
  );
};
