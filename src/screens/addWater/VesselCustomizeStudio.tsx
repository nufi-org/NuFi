import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import { WaterVesselGlyph } from "./WaterVesselGlyph";
import {
  DEFAULT_WATER_VESSELS,
  formatVolumeLabel,
  getVesselById,
  type WaterDisplayUnit,
  type WaterVesselId,
  type WaterVesselPreset,
  type WaterVesselSilhouette,
} from "./waterLoggingLogic";
import {
  CUSTOM_CAPACITY_MAX_ML,
  CUSTOM_CAPACITY_MIN_ML,
  SHAPE_BOUNDS,
  applyHandleDragToShape,
  clampCustomVesselCapacity,
  clampVesselShape,
  getDefaultVesselShape,
  getVesselHandlePositions,
  isShapeCustomized,
  type VesselDragHandleId,
  type VesselHandlePoint,
  type VesselHandleSide,
  type VesselShapeConfig,
} from "./waterVesselCustomization";

export interface VesselCustomizeStudioProps {
  visible: boolean;
  onClose: () => void;
  /** The active vessel that the user tapped "Customize" on. */
  sourceVessel: WaterVesselPreset;
  sourceShape: VesselShapeConfig;
  unit: WaterDisplayUnit;
  unitLabel: string;
  isDark: boolean;
  isRTL: boolean;
  isSourcePinned: boolean;
  onCreateCustomVessel: (input: {
    baseTemplateId: WaterVesselSilhouette;
    name?: string;
    capacityMl: number;
    shape: VesselShapeConfig;
    persist?: boolean;
    selectAsHero?: boolean;
  }) => void;
  onUpdateCustomVessel: (
    vesselId: WaterVesselId,
    patch: {
      baseTemplateId?: WaterVesselSilhouette;
      name?: string;
      capacityMl?: number;
      shape?: VesselShapeConfig;
      persist?: boolean;
    },
  ) => void;
  onDeleteCustomVessel: (vesselId: WaterVesselId) => void;
  onTogglePinPreferred: (vesselId: WaterVesselId) => void;
}

interface ActiveDragState {
  handleId: VesselDragHandleId;
  startX: number;
  startY: number;
  startShape: VesselShapeConfig;
}

const HANDLE_HIT_SIZE = 38;
const STATIC_PREVIEW_FILL = 0.48;

const useVesselShapeEditor = ({
  canvasSize,
  draftBaseId,
  initialBaseId,
  sourceShape,
}: {
  canvasSize: number;
  draftBaseId: WaterVesselSilhouette;
  initialBaseId: WaterVesselSilhouette;
  sourceShape: VesselShapeConfig;
}) => {
  const [draftShape, setDraftShape] = useState<VesselShapeConfig>(() => ({
    ...sourceShape,
    baseTemplateId: initialBaseId,
  }));
  const [activeHandle, setActiveHandle] = useState<VesselDragHandleId | null>(
    null,
  );
  const [activeDimension, setActiveDimension] = useState<
    VesselHandlePoint["dimension"] | null
  >(null);
  const dragRef = useRef<ActiveDragState | null>(null);
  const cleanupWebDragRef = useRef<(() => void) | null>(null);
  const canvasSizeRef = useRef(canvasSize);
  const baseIdRef = useRef(draftBaseId);

  useEffect(() => {
    canvasSizeRef.current = canvasSize;
  }, [canvasSize]);

  useEffect(() => {
    baseIdRef.current = draftBaseId;
  }, [draftBaseId]);

  useEffect(() => {
    return () => {
      cleanupWebDragRef.current?.();
      cleanupWebDragRef.current = null;
    };
  }, []);

  const handles = useMemo(
    () => getVesselHandlePositions(draftShape),
    [draftShape],
  );

  const applyShapePatch = (patch: Partial<VesselShapeConfig>) => {
    setDraftShape((prev) =>
      clampVesselShape({ ...prev, ...patch }, baseIdRef.current),
    );
  };

  const moveHandleDrag = (clientX: number, clientY: number) => {
    const drag = dragRef.current;
    if (!drag) return;
    const size = Math.max(1, canvasSizeRef.current);
    const dxSvg = ((clientX - drag.startX) / size) * 100;
    const dySvg = ((clientY - drag.startY) / size) * 100;
    const patch = applyHandleDragToShape(
      drag.startShape,
      drag.handleId,
      dxSvg,
      dySvg,
    );
    setDraftShape(
      clampVesselShape({ ...drag.startShape, ...patch }, baseIdRef.current),
    );
  };

  const endHandleDrag = () => {
    cleanupWebDragRef.current?.();
    cleanupWebDragRef.current = null;
    dragRef.current = null;
    setActiveHandle(null);
    setActiveDimension(null);
  };

  const beginHandleDrag = (
    handle: VesselHandlePoint,
    clientX: number,
    clientY: number,
  ) => {
    cleanupWebDragRef.current?.();
    cleanupWebDragRef.current = null;

    dragRef.current = {
      handleId: handle.id,
      startX: clientX,
      startY: clientY,
      startShape: { ...draftShape },
    };
    setActiveHandle(handle.id);
    setActiveDimension(handle.dimension);

    if (Platform.OS === "web" && typeof window !== "undefined") {
      const handleMove = (event: PointerEvent | MouseEvent) => {
        if (!dragRef.current) return;
        moveHandleDrag(event.clientX, event.clientY);
      };

      const cleanup = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        window.removeEventListener("mousemove", handleMove);
        window.removeEventListener("mouseup", handleUp);
      };

      const handleUp = () => {
        cleanup();
        cleanupWebDragRef.current = null;
        dragRef.current = null;
        setActiveHandle(null);
        setActiveDimension(null);
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
      window.addEventListener("mousemove", handleMove);
      window.addEventListener("mouseup", handleUp);
      cleanupWebDragRef.current = cleanup;
    }
  };

  return {
    draftShape,
    setDraftShape,
    activeHandle,
    activeDimension,
    handles,
    applyShapePatch,
    beginHandleDrag,
    moveHandleDrag,
    endHandleDrag,
  };
};

export const VesselCustomizeStudio: React.FC<VesselCustomizeStudioProps> = ({
  visible,
  onClose,
  sourceVessel,
  sourceShape,
  unit,
  unitLabel,
  isDark,
  isRTL,
  isSourcePinned,
  onCreateCustomVessel,
  onUpdateCustomVessel,
  onDeleteCustomVessel,
  onTogglePinPreferred,
}) => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();

  const isEditingExistingCustom = Boolean(sourceVessel.isCustom);
  const initialBaseId: WaterVesselSilhouette =
    sourceVessel.baseTemplateId ?? sourceVessel.silhouette;

  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [draftBaseId, setDraftBaseId] =
    useState<WaterVesselSilhouette>(initialBaseId);
  const [draftName, setDraftName] = useState<string>(
    sourceVessel.customName ?? "",
  );
  const [draftCapacityMl, setDraftCapacityMl] = useState<number>(
    sourceVessel.capacityMl,
  );
  const [capacityDraft, setCapacityDraft] = useState<string>(
    String(sourceVessel.capacityMl),
  );
  const [persistCapacity, setPersistCapacity] = useState(true);
  const canvasSize = responsiveSize(244, { min: 214, max: 280 });
  const {
    draftShape,
    setDraftShape,
    activeHandle,
    activeDimension,
    handles,
    applyShapePatch,
    beginHandleDrag,
    moveHandleDrag,
    endHandleDrag,
  } = useVesselShapeEditor({
    canvasSize,
    draftBaseId,
    initialBaseId,
    sourceShape,
  });

  const basePreset = getVesselById(DEFAULT_WATER_VESSELS, draftBaseId);
  const baseLabel = t(basePreset.labelKey);
  const hasCustomShape = isShapeCustomized(draftShape, draftBaseId);
  const hasCustomCapacity = draftCapacityMl !== basePreset.defaultCapacityMl;

  const getDimensionLabel = (dimension: VesselHandlePoint["dimension"]) => {
    if (dimension === "topWidthPct")
      return t("home.addWater.customize.topWidth");
    if (dimension === "waistWidthPct")
      return t("home.addWater.customize.waistWidth");
    if (dimension === "baseWidthPct")
      return t("home.addWater.customize.baseWidth");
    return t("home.addWater.customize.height");
  };

  const getHandleA11yLabel = (handleId: VesselDragHandleId) => {
    if (handleId === "top_center")
      return t("home.addWater.customize.handleTopCenterA11y");
    if (handleId === "top_left" || handleId === "top_right")
      return t("home.addWater.customize.handleTopEdgeA11y");
    if (handleId === "waist_left" || handleId === "waist_right")
      return t("home.addWater.customize.handleWaistEdgeA11y");
    return t("home.addWater.customize.handleBaseEdgeA11y");
  };

  const handleApplyCapacity = () => {
    const numeric = Number(capacityDraft.trim());
    if (Number.isFinite(numeric) && numeric > 0) {
      const clamped = clampCustomVesselCapacity(
        numeric,
        basePreset.defaultCapacityMl,
      );
      setDraftCapacityMl(clamped);
      setCapacityDraft(String(clamped));
    }
  };

  const handleResetCapacity = () => {
    setDraftCapacityMl(basePreset.defaultCapacityMl);
    setCapacityDraft(String(basePreset.defaultCapacityMl));
  };

  const handleResetShape = () => {
    setDraftShape(getDefaultVesselShape(draftBaseId));
  };

  const handleSwitchTemplate = (preset: WaterVesselPreset) => {
    const templateId = preset.silhouette;
    setDraftBaseId(templateId);
    setDraftCapacityMl(preset.defaultCapacityMl);
    setCapacityDraft(String(preset.defaultCapacityMl));
    setDraftShape(getDefaultVesselShape(templateId));
    setTemplateMenuOpen(false);
  };

  const getResolvedCapacity = (): number => {
    const parsed = Number(capacityDraft.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return clampCustomVesselCapacity(parsed, draftCapacityMl);
    }
    return draftCapacityMl;
  };

  const handleSaveAsNew = () => {
    const finalCapacity = getResolvedCapacity();
    const resolvedName =
      draftName.trim() ||
      t("home.addWater.customize.defaultCustomName", { template: baseLabel });
    onCreateCustomVessel({
      baseTemplateId: draftBaseId,
      name: resolvedName,
      capacityMl: finalCapacity,
      shape: clampVesselShape(draftShape, draftBaseId),
      persist: persistCapacity,
      selectAsHero: true,
    });
    onClose();
  };

  const handleSaveChanges = () => {
    if (!isEditingExistingCustom) {
      handleSaveAsNew();
      return;
    }
    const finalCapacity = getResolvedCapacity();
    const resolvedName =
      draftName.trim() ||
      t("home.addWater.customize.defaultCustomName", { template: baseLabel });
    onUpdateCustomVessel(sourceVessel.id, {
      baseTemplateId: draftBaseId,
      name: resolvedName,
      capacityMl: finalCapacity,
      shape: clampVesselShape(draftShape, draftBaseId),
      persist: persistCapacity,
    });
    onClose();
  };

  const handleDeleteCustom = () => {
    if (!isEditingExistingCustom) return;
    onDeleteCustomVessel(sourceVessel.id);
    onClose();
  };

  const renderShapeStepper = (
    label: string,
    key: "topWidthPct" | "waistWidthPct" | "baseWidthPct" | "heightPct",
    step = 6,
  ) => {
    const value = draftShape[key];
    const bounds = SHAPE_BOUNDS[key];
    return (
      <View
        key={key}
        className="flex-row items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 dark:bg-zinc-950"
      >
        <Text className="flex-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
          {label}
        </Text>
        <View className="flex-row items-center gap-2">
          <Pressable
            testID={`add-water-shape-${key}-dec`}
            accessibilityRole="button"
            accessibilityLabel={`${label} -`}
            onPress={() =>
              applyShapePatch({
                [key]: Math.max(bounds.min, value - step),
              })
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
            testID={`add-water-shape-${key}-val`}
            style={{ fontVariant: ["tabular-nums"], minWidth: 38 }}
            className="text-center text-xs font-bold text-sky-700 dark:text-sky-300"
          >
            {t("home.addWater.customize.percent", { value })}
          </Text>
          <Pressable
            testID={`add-water-shape-${key}-inc`}
            accessibilityRole="button"
            accessibilityLabel={`${label} +`}
            onPress={() =>
              applyShapePatch({
                [key]: Math.min(bounds.max, value + step),
              })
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

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ direction: isRTL ? "rtl" : "ltr" }}
        className="flex-1 bg-white dark:bg-zinc-950"
      >
        <View
          testID="add-water-customize-studio"
          className="flex-1 bg-white dark:bg-zinc-950"
        >
          {/* Clean studio header */}
          <View className="z-30 flex-row items-center justify-between gap-2 border-b border-slate-100 px-4 pb-3 pt-3 dark:border-zinc-800">
            <Pressable
              testID="add-water-customize-close-btn"
              accessibilityRole="button"
              accessibilityLabel={t("home.addWater.customize.closeA11y")}
              onPress={onClose}
              className="h-9 w-9 items-center justify-center rounded-full bg-slate-100 active:opacity-80 dark:bg-zinc-900"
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
                  ? t("home.addWater.customize.editCustomTitle")
                  : t("home.addWater.customize.newCupTitle", {
                      template: baseLabel,
                    })}
              </Text>
              <Text
                numberOfLines={1}
                className="text-center text-[11px] font-medium text-slate-500 dark:text-slate-400"
              >
                {t("home.addWater.customize.studioSubtitle")}
              </Text>
            </View>

            {/* Compact button revealing the other base templates */}
            <Pressable
              testID="add-water-template-switcher-btn"
              accessibilityRole="button"
              accessibilityState={{ expanded: templateMenuOpen }}
              accessibilityLabel={t(
                "home.addWater.customize.switchTemplateA11y",
              )}
              onPress={() => setTemplateMenuOpen((prev) => !prev)}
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
                    : isDark
                      ? "#7dd3fc"
                      : "#0369a1"
                }
              />
              <Text
                className={`text-[11px] font-bold ${
                  templateMenuOpen
                    ? "text-white"
                    : "text-sky-800 dark:text-sky-200"
                }`}
              >
                {t("home.addWater.customize.switchTemplateBtn")}
              </Text>
            </Pressable>
          </View>

          {/* Compact wrapped template picker (all 7 presets visible without horizontal scroll) */}
          {templateMenuOpen ? (
            <View
              testID="add-water-template-picker"
              className="z-20 border-b border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <Text className="mb-2 text-center text-xs font-bold text-slate-700 dark:text-slate-200">
                {t("home.addWater.customize.switchTemplateTitle")}
              </Text>
              <View className="flex-row flex-wrap justify-center gap-1.5">
                {DEFAULT_WATER_VESSELS.map((preset) => {
                  const active = preset.id === draftBaseId;
                  return (
                    <Pressable
                      key={preset.id}
                      testID={`add-water-template-${preset.id}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => handleSwitchTemplate(preset)}
                      className={`items-center justify-center rounded-2xl border px-2 py-1.5 ${
                        active
                          ? "border-sky-500 bg-sky-50 dark:border-sky-400 dark:bg-sky-950"
                          : "border-transparent bg-white dark:bg-zinc-950"
                      }`}
                      style={{ width: 76 }}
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
                        {t(preset.labelKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <ScrollView
            scrollEnabled={!activeHandle}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24 }}
            className="flex-1 px-4 pt-3"
          >
            {/* Interactive Direct-Manipulation Shaping Canvas */}
            <View className="items-center rounded-3xl bg-sky-50/60 px-3 py-3.5 dark:bg-sky-950/25">
              <View
                testID="add-water-customize-canvas"
                style={{
                  width: canvasSize,
                  height: canvasSize,
                  position: "relative",
                }}
              >
                <View
                  pointerEvents="none"
                  className="items-center justify-center"
                  style={{ width: canvasSize, height: canvasSize }}
                >
                  <WaterVesselGlyph
                    idSuffix="studio-hero"
                    silhouette={draftBaseId}
                    shape={draftShape}
                    fillRatio={STATIC_PREVIEW_FILL}
                    size={canvasSize}
                    isDark={isDark}
                    isHero
                    isRTL={isRTL}
                  />
                </View>

                {handles.map((handle) => {
                  const leftPx =
                    (handle.x / 100) * canvasSize - HANDLE_HIT_SIZE / 2;
                  const topPx =
                    (handle.y / 100) * canvasSize - HANDLE_HIT_SIZE / 2;
                  const isActive = activeHandle === handle.id;
                  const isVertical = handle.axis === "vertical";

                  const webPointerProps =
                    Platform.OS === "web"
                      ? ({
                          onPointerDown: (e: {
                            preventDefault?: () => void;
                            stopPropagation?: () => void;
                            clientX: number;
                            clientY: number;
                          }) => {
                            e.preventDefault?.();
                            e.stopPropagation?.();
                            beginHandleDrag(handle, e.clientX, e.clientY);
                          },
                          onMouseDown: (e: {
                            preventDefault?: () => void;
                            stopPropagation?: () => void;
                            clientX: number;
                            clientY: number;
                          }) => {
                            e.preventDefault?.();
                            e.stopPropagation?.();
                            beginHandleDrag(handle, e.clientX, e.clientY);
                          },
                        } as object)
                      : {};

                  return (
                    <View
                      key={handle.id}
                      testID={`add-water-drag-handle-${handle.id}`}
                      accessibilityRole="adjustable"
                      accessibilityLabel={getHandleA11yLabel(handle.id)}
                      onStartShouldSetResponder={() => true}
                      onMoveShouldSetResponder={() => true}
                      onResponderTerminationRequest={() => false}
                      onResponderGrant={(event) => {
                        const native = event.nativeEvent as unknown as {
                          pageX?: number;
                          pageY?: number;
                          clientX?: number;
                          clientY?: number;
                        };
                        beginHandleDrag(
                          handle,
                          native.clientX ?? native.pageX ?? 0,
                          native.clientY ?? native.pageY ?? 0,
                        );
                      }}
                      onResponderMove={(event) => {
                        if (Platform.OS === "web") return;
                        const native = event.nativeEvent as unknown as {
                          pageX?: number;
                          pageY?: number;
                          clientX?: number;
                          clientY?: number;
                        };
                        moveHandleDrag(
                          native.clientX ?? native.pageX ?? 0,
                          native.clientY ?? native.pageY ?? 0,
                        );
                      }}
                      onResponderRelease={endHandleDrag}
                      onResponderTerminate={endHandleDrag}
                      {...webPointerProps}
                      style={[
                        {
                          position: "absolute",
                          left: leftPx,
                          top: topPx,
                          width: HANDLE_HIT_SIZE,
                          height: HANDLE_HIT_SIZE,
                          alignItems: "center",
                          justifyContent: "center",
                        },
                        Platform.OS === "web"
                          ? ({
                              cursor: isVertical ? "ns-resize" : "ew-resize",
                              touchAction: "none",
                              userSelect: "none",
                            } as never)
                          : undefined,
                      ]}
                    >
                      <View
                        className={`items-center justify-center rounded-full border-2 ${
                          isActive
                            ? "border-white bg-sky-600 shadow-md"
                            : "border-sky-600 bg-white dark:border-sky-400 dark:bg-zinc-900"
                        }`}
                        style={{
                          width: isVertical ? 28 : 18,
                          height: isVertical ? 14 : 18,
                        }}
                      >
                        <View
                          className={`rounded-full ${
                            isActive
                              ? "bg-white"
                              : "bg-sky-600 dark:bg-sky-400"
                          }`}
                          style={{
                            width: isVertical ? 12 : 6,
                            height: isVertical ? 3 : 6,
                          }}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>

              {/* Live shaping readout & clear "original preset stays intact" reassurance */}
              <View className="mt-1.5 items-center gap-1.5">
                {activeDimension ? (
                  <View
                    testID="add-water-studio-live-readout"
                    className="rounded-full bg-sky-600 px-3.5 py-1"
                  >
                    <Text
                      style={{ fontVariant: ["tabular-nums"] }}
                      className="text-xs font-extrabold text-white"
                    >
                      {t("home.addWater.customize.dragReadout", {
                        label: getDimensionLabel(activeDimension),
                        value: draftShape[activeDimension],
                      })}
                    </Text>
                  </View>
                ) : (
                  <View className="flex-row flex-wrap items-center justify-center gap-1.5">
                    <Text
                      style={{ fontVariant: ["tabular-nums"] }}
                      className="rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:bg-zinc-900 dark:text-slate-200"
                    >
                      {formatVolumeLabel(
                        draftCapacityMl,
                        unit,
                        unitLabel,
                        isRTL,
                      )}
                    </Text>
                    {isEditingExistingCustom ? (
                      <Pressable
                        testID="add-water-studio-pin-btn"
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSourcePinned }}
                        accessibilityLabel={
                          isSourcePinned
                            ? t("home.addWater.customize.unpinA11y", {
                                vessel: sourceVessel.customName ?? baseLabel,
                              })
                            : t("home.addWater.customize.pinA11y", {
                                vessel: sourceVessel.customName ?? baseLabel,
                              })
                        }
                        onPress={() => onTogglePinPreferred(sourceVessel.id)}
                        className={`flex-row items-center gap-1 rounded-full px-3 py-1 active:opacity-80 ${
                          isSourcePinned
                            ? "bg-sky-600"
                            : "bg-white dark:bg-zinc-900"
                        }`}
                      >
                        <Ionicons
                          name={isSourcePinned ? "pin" : "pin-outline"}
                          size={12}
                          color={
                            isSourcePinned
                              ? "#ffffff"
                              : isDark
                                ? "#7dd3fc"
                                : "#0369a1"
                          }
                        />
                        <Text
                          className={`text-[11px] font-bold ${
                            isSourcePinned
                              ? "text-white"
                              : "text-sky-800 dark:text-sky-200"
                          }`}
                        >
                          {isSourcePinned
                            ? t("home.addWater.customize.pinned")
                            : t("home.addWater.customize.setPreferred")}
                        </Text>
                      </Pressable>
                    ) : null}
                    {hasCustomShape ? (
                      <Pressable
                        testID="add-water-shape-reset-btn"
                        accessibilityRole="button"
                        onPress={handleResetShape}
                        className="rounded-full bg-amber-100 px-3 py-1 dark:bg-amber-950"
                      >
                        <Text className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
                          {t("home.addWater.customize.resetShape")}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                )}
                <Text className="w-full text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t("home.addWater.customize.volumeLockedHint")}
                </Text>
                {!isEditingExistingCustom ? (
                  <Text className="w-full text-center text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                    {t("home.addWater.customize.keepsOriginalHint")}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* Manual fine-tuning controls — exclusively inside this studio screen */}
            <View
              testID="add-water-customize-panel"
              className="mt-4 gap-3 rounded-3xl bg-slate-100/90 p-4 dark:bg-zinc-900"
            >
              <Text className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                {t("home.addWater.customize.manualSectionTitle")}
              </Text>

              {/* Optional custom cup name */}
              <View className="gap-1.5 border-t border-slate-200/80 pt-3 dark:border-zinc-800">
                <Text className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t("home.addWater.customize.customNameLabel")}
                </Text>
                <TextInput
                  testID="add-water-custom-name-input"
                  accessibilityLabel={t(
                    "home.addWater.customize.customNameLabel",
                  )}
                  value={draftName}
                  onChangeText={setDraftName}
                  maxLength={28}
                  placeholder={t(
                    "home.addWater.customize.customNamePlaceholder",
                  )}
                  placeholderTextColor={isDark ? "#64748b" : "#94a3b8"}
                  style={{ minWidth: 0 }}
                  className="h-10 rounded-xl bg-white px-3 text-sm font-semibold text-slate-900 dark:bg-zinc-950 dark:text-white"
                />
              </View>

              {/* Capacity edit & reset */}
              <View className="gap-2 border-t border-slate-200/80 pt-3 dark:border-zinc-800">
                <View className="flex-row items-center justify-between gap-2">
                  <Text className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {t("home.addWater.customize.capacityTitle")}
                  </Text>
                  {hasCustomCapacity ? (
                    <Pressable
                      testID="add-water-capacity-reset-btn"
                      accessibilityRole="button"
                      onPress={handleResetCapacity}
                      className="rounded-full bg-amber-100 px-2.5 py-0.5 dark:bg-amber-950"
                    >
                      <Text className="text-[10px] font-bold text-amber-800 dark:text-amber-200">
                        {t("home.addWater.customize.resetCapacity")}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                <View className="flex-row items-center gap-2">
                  <TextInput
                    testID="add-water-capacity-input"
                    accessibilityLabel={t("home.addWater.labels.capacityHint", {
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
                      {t("home.addWater.labels.apply")}
                    </Text>
                  </Pressable>
                </View>

                <Pressable
                  testID="add-water-capacity-persist-toggle"
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: persistCapacity }}
                  onPress={() => setPersistCapacity((prev) => !prev)}
                  className="flex-row items-center gap-1.5"
                >
                  <Ionicons
                    name={persistCapacity ? "checkbox" : "square-outline"}
                    size={16}
                    color={
                      persistCapacity
                        ? "#0284c7"
                        : isDark
                          ? "#94a3b8"
                          : "#64748b"
                    }
                  />
                  <Text className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {persistCapacity
                      ? t("home.addWater.customize.saveLocally")
                      : t("home.addWater.customize.sessionOnly")}
                  </Text>
                </Pressable>
              </View>

              {/* Manual contour steppers */}
              <View className="gap-1.5 border-t border-slate-200/80 pt-3 dark:border-zinc-800">
                <Text className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t("home.addWater.customize.shapeTitle")}
                </Text>
                {renderShapeStepper(
                  t("home.addWater.customize.topWidth"),
                  "topWidthPct",
                )}
                {renderShapeStepper(
                  t("home.addWater.customize.waistWidth"),
                  "waistWidthPct",
                )}
                {renderShapeStepper(
                  t("home.addWater.customize.baseWidth"),
                  "baseWidthPct",
                )}
                {renderShapeStepper(
                  t("home.addWater.customize.height"),
                  "heightPct",
                )}
              </View>

              {/* Handle side selector */}
              <View className="flex-row items-center justify-between gap-2 pt-1">
                <Text className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t("home.addWater.customize.handleLabel")}
                </Text>
                <View className="flex-row gap-1.5">
                  {(["none", "start", "end"] as VesselHandleSide[]).map(
                    (side) => {
                      const active = draftShape.handleSide === side;
                      return (
                        <Pressable
                          key={side}
                          testID={`add-water-handle-${side}`}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => applyShapePatch({ handleSide: side })}
                          className={`rounded-full px-3 py-1 ${
                            active
                              ? "bg-sky-600"
                              : "bg-white dark:bg-zinc-950"
                          }`}
                        >
                          <Text
                            className={`text-[10px] font-bold ${
                              active
                                ? "text-white"
                                : "text-slate-700 dark:text-slate-200"
                            }`}
                          >
                            {t(`home.addWater.customize.handle_${side}`)}
                          </Text>
                        </Pressable>
                      );
                    },
                  )}
                </View>
              </View>

              {/* Accent toggles */}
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
                      onPress={() =>
                        applyShapePatch({
                          [field]: !active,
                        })
                      }
                      className={`rounded-full px-3.5 py-1.5 ${
                        active
                          ? "bg-sky-600"
                          : "bg-white dark:bg-zinc-950"
                      }`}
                    >
                      <Text
                        className={`text-[11px] font-bold ${
                          active
                            ? "text-white"
                            : "text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {t(`home.addWater.customize.${labelSuffix}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Delete action only for user-created custom cups */}
              {isEditingExistingCustom ? (
                <Pressable
                  testID="add-water-studio-delete-btn"
                  accessibilityRole="button"
                  onPress={handleDeleteCustom}
                  className="mt-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-red-50 py-2.5 active:opacity-80 dark:bg-red-950/60"
                >
                  <Ionicons
                    name="trash-outline"
                    size={15}
                    color={isDark ? "#fca5a5" : "#dc2626"}
                  />
                  <Text className="text-xs font-bold text-red-700 dark:text-red-300">
                    {t("home.addWater.customize.deleteCustomBtn")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </ScrollView>

          {/* Clean footer save actions */}
          <View className="flex-row items-center gap-2 border-t border-slate-200/80 bg-white px-4 pb-4 pt-3 dark:border-zinc-800 dark:bg-zinc-950">
            {isEditingExistingCustom ? (
              <>
                <Pressable
                  testID="add-water-studio-save-new-btn"
                  accessibilityRole="button"
                  onPress={handleSaveAsNew}
                  className="h-12 items-center justify-center rounded-full bg-sky-100 px-4 active:opacity-85 dark:bg-sky-950"
                >
                  <Text className="text-xs font-bold text-sky-800 dark:text-sky-200">
                    {t("home.addWater.customize.saveCopyBtn")}
                  </Text>
                </Pressable>
                <Pressable
                  testID="add-water-customize-done-btn"
                  accessibilityRole="button"
                  onPress={handleSaveChanges}
                  className="h-12 flex-1 items-center justify-center rounded-full bg-sky-600 active:bg-sky-500"
                >
                  <Text className="text-sm font-extrabold text-white">
                    {t("home.addWater.customize.saveChangesBtn")}
                  </Text>
                </Pressable>
              </>
            ) : (
              <Pressable
                testID="add-water-studio-save-new-btn"
                accessibilityRole="button"
                onPress={handleSaveAsNew}
                className="h-12 flex-1 items-center justify-center rounded-full bg-sky-600 active:bg-sky-500"
              >
                <Text className="text-sm font-extrabold text-white">
                  {t("home.addWater.customize.saveAsNewBtn")}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};
