import React from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";
import {
  CUSTOM_CAPACITY_MAX_ML,
  CUSTOM_CAPACITY_MIN_ML,
  SHAPE_BOUNDS,
  type VesselHandleSide,
  type VesselShapeConfig,
} from "./waterVesselCustomization";
import { getCapacityPersistenceColor } from "./vesselStudioHelpers";

type Translate = ReturnType<typeof useTranslation>["t"];

const VesselShapeStepper: React.FC<{
  label: string;
  shapeKey: "topWidthPct" | "waistWidthPct" | "baseWidthPct" | "heightPct";
  value: number;
  isDark: boolean;
  translate: Translate;
  onChange: (patch: Partial<VesselShapeConfig>) => void;
  step?: number;
}> = ({ label, shapeKey, value, isDark, translate, onChange, step = 6 }) => {
  const bounds = SHAPE_BOUNDS[shapeKey];
  return (
    <View
      key={shapeKey}
      className="flex-row items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 dark:bg-zinc-950"
    >
      <Text className="flex-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
        {label}
      </Text>
      <View className="flex-row items-center gap-2">
        <Pressable
          testID={`add-water-shape-${shapeKey}-dec`}
          accessibilityRole="button"
          accessibilityLabel={`${label} -`}
          onPress={() =>
            onChange({ [shapeKey]: Math.max(bounds.min, value - step) })
          }
          className="h-8 w-8 items-center justify-center rounded-full bg-slate-100 active:opacity-75 dark:bg-zinc-800"
        >
          <Ionicons
            name="remove"
            size={15}
            color={isDark ? "#e2e8f0" : "#334155"}
          />
        </Pressable>
        <Text
          testID={`add-water-shape-${shapeKey}-val`}
          style={{ fontVariant: ["tabular-nums"], minWidth: 38 }}
          className="text-center text-xs font-bold text-sky-700 dark:text-sky-300"
        >
          {translate("home.addWater.customize.percent", { value })}
        </Text>
        <Pressable
          testID={`add-water-shape-${shapeKey}-inc`}
          accessibilityRole="button"
          accessibilityLabel={`${label} +`}
          onPress={() =>
            onChange({ [shapeKey]: Math.min(bounds.max, value + step) })
          }
          className="h-8 w-8 items-center justify-center rounded-full bg-slate-100 active:opacity-75 dark:bg-zinc-800"
        >
          <Ionicons
            name="add"
            size={15}
            color={isDark ? "#e2e8f0" : "#334155"}
          />
        </Pressable>
      </View>
    </View>
  );
};

function VesselNameField({
  draftName,
  setDraftName,
  isDark,
  translate,
}: {
  draftName: string;
  setDraftName: (value: string) => void;
  isDark: boolean;
  translate: Translate;
}) {
  return (
    <View className="gap-1.5 border-t border-slate-200/80 pt-3 dark:border-zinc-800">
      <Text className="text-xs font-bold text-slate-800 dark:text-slate-100">
        {translate("home.addWater.customize.customNameLabel")}
      </Text>
      <TextInput
        testID="add-water-custom-name-input"
        accessibilityLabel={translate("home.addWater.customize.customNameLabel")}
        value={draftName}
        onChangeText={setDraftName}
        maxLength={28}
        placeholder={translate("home.addWater.customize.customNamePlaceholder")}
        placeholderTextColor={isDark ? "#64748b" : "#94a3b8"}
        style={{ minWidth: 0 }}
        className="h-10 rounded-xl bg-white px-3 text-sm font-semibold text-slate-900 dark:bg-zinc-950 dark:text-white"
      />
    </View>
  );
}

function VesselCapacitySection({
  capacityDraft,
  setCapacityDraft,
  hasCustomCapacity,
  handleApplyCapacity,
  handleResetCapacity,
  persistCapacity,
  setPersistCapacity,
  isDark,
  translate,
}: {
  capacityDraft: string;
  setCapacityDraft: (value: string) => void;
  hasCustomCapacity: boolean;
  handleApplyCapacity: () => void;
  handleResetCapacity: () => void;
  persistCapacity: boolean;
  setPersistCapacity: React.Dispatch<React.SetStateAction<boolean>>;
  isDark: boolean;
  translate: Translate;
}) {
  return (
    <View className="gap-2 border-t border-slate-200/80 pt-3 dark:border-zinc-800">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-xs font-bold text-slate-800 dark:text-slate-100">
          {translate("home.addWater.customize.capacityTitle")}
        </Text>
        {hasCustomCapacity ? (
          <Pressable
            testID="add-water-capacity-reset-btn"
            accessibilityRole="button"
            onPress={handleResetCapacity}
            className="rounded-full bg-amber-100 px-2.5 py-0.5 dark:bg-amber-950"
          >
            <Text className="text-[10px] font-bold text-amber-800 dark:text-amber-200">
              {translate("home.addWater.customize.resetCapacity")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View className="flex-row items-center gap-2">
        <TextInput
          testID="add-water-capacity-input"
          accessibilityLabel={translate("home.addWater.labels.capacityHint", {
            min: CUSTOM_CAPACITY_MIN_ML,
            max: CUSTOM_CAPACITY_MAX_ML,
          })}
          keyboardType="number-pad"
          value={capacityDraft}
          onChangeText={setCapacityDraft}
          style={{ minWidth: 0 }}
          className="h-10 flex-1 rounded-xl bg-white px-3 text-sm font-bold text-slate-900 dark:bg-zinc-950 dark:text-white"
        />
        <Pressable
          testID="add-water-capacity-apply-btn"
          accessibilityRole="button"
          onPress={handleApplyCapacity}
          className="h-10 items-center justify-center rounded-xl bg-sky-600 px-4 active:opacity-85"
        >
          <Text className="text-xs font-bold text-white">
            {translate("home.addWater.labels.apply")}
          </Text>
        </Pressable>
      </View>
      <Pressable
        testID="add-water-capacity-persist-toggle"
        accessibilityRole="checkbox"
        accessibilityState={{ checked: persistCapacity }}
        onPress={() => setPersistCapacity((previous) => !previous)}
        className="flex-row items-center gap-1.5"
      >
        <Ionicons
          name={persistCapacity ? "checkbox" : "square-outline"}
          size={16}
          color={getCapacityPersistenceColor(persistCapacity, isDark)}
        />
        <Text className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
          {translate(
            persistCapacity
              ? "home.addWater.customize.saveLocally"
              : "home.addWater.customize.sessionOnly",
          )}
        </Text>
      </Pressable>
    </View>
  );
}

function VesselShapeSection({
  draftShape,
  applyShapePatch,
  isDark,
  translate,
}: {
  draftShape: VesselShapeConfig;
  applyShapePatch: (patch: Partial<VesselShapeConfig>) => void;
  isDark: boolean;
  translate: Translate;
}) {
  return (
    <View className="gap-1.5 border-t border-slate-200/80 pt-3 dark:border-zinc-800">
      <Text className="text-xs font-bold text-slate-800 dark:text-slate-100">
        {translate("home.addWater.customize.shapeTitle")}
      </Text>
      <VesselShapeStepper
        label={translate("home.addWater.customize.topWidth")}
        shapeKey="topWidthPct"
        value={draftShape.topWidthPct}
        isDark={isDark}
        translate={translate}
        onChange={applyShapePatch}
      />
      <VesselShapeStepper
        label={translate("home.addWater.customize.waistWidth")}
        shapeKey="waistWidthPct"
        value={draftShape.waistWidthPct}
        isDark={isDark}
        translate={translate}
        onChange={applyShapePatch}
      />
      <VesselShapeStepper
        label={translate("home.addWater.customize.baseWidth")}
        shapeKey="baseWidthPct"
        value={draftShape.baseWidthPct}
        isDark={isDark}
        translate={translate}
        onChange={applyShapePatch}
      />
      <VesselShapeStepper
        label={translate("home.addWater.customize.height")}
        shapeKey="heightPct"
        value={draftShape.heightPct}
        isDark={isDark}
        translate={translate}
        onChange={applyShapePatch}
      />
    </View>
  );
}

function VesselHandleSelector({
  draftShape,
  applyShapePatch,
  translate,
}: {
  draftShape: VesselShapeConfig;
  applyShapePatch: (patch: Partial<VesselShapeConfig>) => void;
  translate: Translate;
}) {
  return (
    <View className="flex-row items-center justify-between gap-2 pt-1">
      <Text className="text-xs font-semibold text-slate-700 dark:text-slate-200">
        {translate("home.addWater.customize.handleLabel")}
      </Text>
      <View className="flex-row gap-1.5">
        {(["none", "start", "end"] as VesselHandleSide[]).map((side) => {
          const active = draftShape.handleSide === side;
          return (
            <Pressable
              key={side}
              testID={`add-water-handle-${side}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => applyShapePatch({ handleSide: side })}
              className={`rounded-full px-3 py-1 ${
                active ? "bg-sky-600" : "bg-white dark:bg-zinc-950"
              }`}
            >
              <Text
                className={`text-[10px] font-bold ${
                  active ? "text-white" : "text-slate-700 dark:text-slate-200"
                }`}
              >
                {translate(`home.addWater.customize.handle_${side}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function VesselAccentControls({
  draftShape,
  applyShapePatch,
  translate,
}: {
  draftShape: VesselShapeConfig;
  applyShapePatch: (patch: Partial<VesselShapeConfig>) => void;
  translate: Translate;
}) {
  return (
    <View className="flex-row flex-wrap gap-1.5 pt-1">
      {(
        [
          ["hasLid", "lid"],
          ["hasStraw", "straw"],
          ["hasSpout", "spout"],
        ] as const
      ).map(([field, labelSuffix]) => {
        const active = draftShape[field];
        return (
          <Pressable
            key={field}
            testID={`add-water-accent-${labelSuffix}`}
            accessibilityRole="switch"
            accessibilityState={{ checked: active }}
            onPress={() => applyShapePatch({ [field]: !active })}
            className={`rounded-full px-3.5 py-1.5 ${
              active ? "bg-sky-600" : "bg-white dark:bg-zinc-950"
            }`}
          >
            <Text
              className={`text-[11px] font-bold ${
                active ? "text-white" : "text-slate-700 dark:text-slate-200"
              }`}
            >
              {translate(`home.addWater.customize.${labelSuffix}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function VesselDeleteButton({
  isDark,
  translate,
  onDelete,
}: {
  isDark: boolean;
  translate: Translate;
  onDelete: () => void;
}) {
  return (
    <Pressable
      testID="add-water-studio-delete-btn"
      accessibilityRole="button"
      onPress={onDelete}
      className="mt-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-red-50 py-2.5 active:opacity-80 dark:bg-red-950/60"
    >
      <Ionicons
        name="trash-outline"
        size={15}
        color={isDark ? "#fca5a5" : "#dc2626"}
      />
      <Text className="text-xs font-bold text-red-700 dark:text-red-300">
        {translate("home.addWater.customize.deleteCustomBtn")}
      </Text>
    </Pressable>
  );
}

export interface VesselManualControlsProps {
  draftName: string;
  setDraftName: (value: string) => void;
  draftShape: VesselShapeConfig;
  applyShapePatch: (patch: Partial<VesselShapeConfig>) => void;
  capacityDraft: string;
  setCapacityDraft: (value: string) => void;
  hasCustomCapacity: boolean;
  handleApplyCapacity: () => void;
  handleResetCapacity: () => void;
  persistCapacity: boolean;
  setPersistCapacity: React.Dispatch<React.SetStateAction<boolean>>;
  isEditingExistingCustom: boolean;
  handleDeleteCustom: () => void;
  isDark: boolean;
  translate: Translate;
}

export function VesselManualControls(props: VesselManualControlsProps) {
  const { draftShape, applyShapePatch, isDark, translate } = props;
  return (
    <View
      testID="add-water-customize-panel"
      className="mt-4 gap-3 rounded-3xl bg-slate-100/90 p-4 dark:bg-zinc-900"
    >
      <Text className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
        {translate("home.addWater.customize.manualSectionTitle")}
      </Text>
      <VesselNameField
        draftName={props.draftName}
        setDraftName={props.setDraftName}
        isDark={isDark}
        translate={translate}
      />
      <VesselCapacitySection
        capacityDraft={props.capacityDraft}
        setCapacityDraft={props.setCapacityDraft}
        hasCustomCapacity={props.hasCustomCapacity}
        handleApplyCapacity={props.handleApplyCapacity}
        handleResetCapacity={props.handleResetCapacity}
        persistCapacity={props.persistCapacity}
        setPersistCapacity={props.setPersistCapacity}
        isDark={isDark}
        translate={translate}
      />
      <VesselShapeSection
        draftShape={draftShape}
        applyShapePatch={applyShapePatch}
        isDark={isDark}
        translate={translate}
      />
      <VesselHandleSelector
        draftShape={draftShape}
        applyShapePatch={applyShapePatch}
        translate={translate}
      />
      <VesselAccentControls
        draftShape={draftShape}
        applyShapePatch={applyShapePatch}
        translate={translate}
      />
      {props.isEditingExistingCustom ? (
        <VesselDeleteButton
          isDark={isDark}
          translate={translate}
          onDelete={props.handleDeleteCustom}
        />
      ) : null}
    </View>
  );
}
