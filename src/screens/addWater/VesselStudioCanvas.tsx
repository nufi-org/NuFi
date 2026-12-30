import React from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, Text, View } from "react-native";
import { WaterVesselGlyph } from "./WaterVesselGlyph";
import {
  formatVolumeLabel,
  type WaterDisplayUnit,
  type WaterVesselId,
  type WaterVesselPreset,
  type WaterVesselSilhouette,
} from "./waterLoggingLogic";
import type {
  VesselDragHandleId,
  VesselHandlePoint,
  VesselShapeConfig,
} from "./waterVesselCustomization";
import {
  getDimensionTranslationKey,
  getHandleA11yTranslationKey,
  getThemeColor,
  HANDLE_HIT_SIZE,
  STATIC_PREVIEW_FILL,
} from "./vesselStudioHelpers";

export interface VesselStudioCanvasProps {
  canvasSize: number;
  draftBaseId: WaterVesselSilhouette;
  draftShape: VesselShapeConfig;
  isDark: boolean;
  isRTL: boolean;
  activeHandle: VesselDragHandleId | null;
  activeDimension: VesselHandlePoint["dimension"] | null;
  handles: VesselHandlePoint[];
  beginHandleDrag: (
    handle: VesselHandlePoint,
    clientX: number,
    clientY: number,
  ) => void;
  moveHandleDrag: (clientX: number, clientY: number) => void;
  endHandleDrag: () => void;
  isEditingExistingCustom: boolean;
  draftCapacityMl: number;
  unit: WaterDisplayUnit;
  unitLabel: string;
  isSourcePinned: boolean;
  sourceVessel: WaterVesselPreset;
  baseLabel: string;
  onTogglePinPreferred: (vesselId: WaterVesselId) => void;
  hasCustomShape: boolean;
  onResetShape: () => void;
  translate: ReturnType<typeof useTranslation>["t"];
}


type VesselStudioDragHandleProps = Pick<
  VesselStudioCanvasProps,
  "canvasSize" | "beginHandleDrag" | "moveHandleDrag" | "endHandleDrag" | "translate"
> & {
  handle: VesselHandlePoint;
  isActive: boolean;
};

export const VesselStudioDragHandles: React.FC<Pick<
  VesselStudioCanvasProps,
  "canvasSize" | "activeHandle" | "handles" | "beginHandleDrag" | "moveHandleDrag" | "endHandleDrag" | "translate"
>> = ({ handles, activeHandle, ...dragProps }) => (
  <>
    {handles.map((handle) => (
      <VesselStudioDragHandle
        key={handle.id}
        {...dragProps}
        handle={handle}
        isActive={activeHandle === handle.id}
      />
    ))}
  </>
);

const getPointerPosition = (event: {
  nativeEvent: unknown;
}): { x: number; y: number } => {
  const native = event.nativeEvent as {
    pageX?: number;
    pageY?: number;
    clientX?: number;
    clientY?: number;
  };
  return {
    x: native.clientX ?? native.pageX ?? 0,
    y: native.clientY ?? native.pageY ?? 0,
  };
};

const getWebPointerProps = (
  handle: VesselHandlePoint,
  beginHandleDrag: VesselStudioCanvasProps["beginHandleDrag"],
): object => {
  if (Platform.OS !== "web") return {};
  const beginFromPointer = (event: {
    preventDefault?: () => void;
    stopPropagation?: () => void;
    clientX: number;
    clientY: number;
  }) => {
    event.preventDefault?.();
    event.stopPropagation?.();
    beginHandleDrag(handle, event.clientX, event.clientY);
  };
  return {
    onPointerDown: beginFromPointer,
    onMouseDown: beginFromPointer,
  };
};

const beginHandleDragFromResponder = (
  event: { nativeEvent: unknown },
  handle: VesselHandlePoint,
  beginHandleDrag: VesselStudioCanvasProps["beginHandleDrag"],
): void => {
  const position = getPointerPosition(event);
  beginHandleDrag(handle, position.x, position.y);
};

const moveHandleDragFromResponder = (
  event: { nativeEvent: unknown },
  moveHandleDrag: VesselStudioCanvasProps["moveHandleDrag"],
): void => {
  if (Platform.OS === "web") return;
  const position = getPointerPosition(event);
  moveHandleDrag(position.x, position.y);
};

export const VesselStudioDragHandle: React.FC<VesselStudioDragHandleProps> = ({
  canvasSize,
  beginHandleDrag,
  moveHandleDrag,
  endHandleDrag,
  translate: t,
  handle,
  isActive,
}) => {
  const left = (handle.x / 100) * canvasSize - HANDLE_HIT_SIZE / 2;
  const top = (handle.y / 100) * canvasSize - HANDLE_HIT_SIZE / 2;
  const isVertical = handle.axis === "vertical";
  const webPointerProps = getWebPointerProps(handle, beginHandleDrag);

  return (
    <View
      testID={`add-water-drag-handle-${handle.id}`}
      accessibilityRole="adjustable"
      accessibilityLabel={t(getHandleA11yTranslationKey(handle.id))}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) =>
        beginHandleDragFromResponder(event, handle, beginHandleDrag)
      }
      onResponderMove={(event) =>
        moveHandleDragFromResponder(event, moveHandleDrag)
      }
      onResponderRelease={endHandleDrag}
      onResponderTerminate={endHandleDrag}
      {...webPointerProps}
      style={[
        {
          position: "absolute",
          left,
          top,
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
            isActive ? "bg-white" : "bg-sky-600 dark:bg-sky-400"
          }`}
          style={{
            width: isVertical ? 12 : 6,
            height: isVertical ? 3 : 6,
          }}
        />
      </View>
    </View>
  );
};

type VesselCanvasVolumeActionsProps = Pick<
  VesselStudioCanvasProps,
  "draftCapacityMl" | "unit" | "unitLabel" | "isRTL" | "isEditingExistingCustom" | "isSourcePinned" | "sourceVessel" | "baseLabel" | "isDark" | "onTogglePinPreferred" | "hasCustomShape" | "onResetShape" | "translate"
>;

export const VesselCanvasVolumeActions: React.FC<VesselCanvasVolumeActionsProps> = ({
  draftCapacityMl,
  unit,
  unitLabel,
  isRTL,
  isEditingExistingCustom,
  isSourcePinned,
  sourceVessel,
  baseLabel,
  isDark,
  onTogglePinPreferred,
  hasCustomShape,
  onResetShape,
  translate: t,
}) => (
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
                              : getThemeColor(isDark, "#0369a1", "#7dd3fc")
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
                        onPress={onResetShape}
                        className="rounded-full bg-amber-100 px-3 py-1 dark:bg-amber-950"
                      >
                        <Text className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
                          {t("home.addWater.customize.resetShape")}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
);

export const VesselCanvasReadout: React.FC<Pick<
  VesselStudioCanvasProps,
  "activeDimension" | "draftShape" | "isRTL" | "draftCapacityMl" | "unit" | "unitLabel" | "isEditingExistingCustom" | "isSourcePinned" | "sourceVessel" | "baseLabel" | "isDark" | "onTogglePinPreferred" | "hasCustomShape" | "onResetShape" | "translate"
>> = ({
  activeDimension,
  draftShape,
  isRTL,
  draftCapacityMl,
  unit,
  unitLabel,
  isEditingExistingCustom,
  isSourcePinned,
  sourceVessel,
  baseLabel,
  isDark,
  onTogglePinPreferred,
  hasCustomShape,
  onResetShape,
  translate: t,
}) => (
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
                        label: t(getDimensionTranslationKey(activeDimension)),
                        value: draftShape[activeDimension],
                      })}
                    </Text>
                  </View>
                ) : (
                  <VesselCanvasVolumeActions
                    draftCapacityMl={draftCapacityMl}
                    unit={unit}
                    unitLabel={unitLabel}
                    isRTL={isRTL}
                    isEditingExistingCustom={isEditingExistingCustom}
                    isSourcePinned={isSourcePinned}
                    sourceVessel={sourceVessel}
                    baseLabel={baseLabel}
                    isDark={isDark}
                    onTogglePinPreferred={onTogglePinPreferred}
                    hasCustomShape={hasCustomShape}
                    onResetShape={onResetShape}
                    translate={t}
                  />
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
);

export const VesselStudioCanvas: React.FC<VesselStudioCanvasProps> = ({
  canvasSize,
  draftBaseId,
  draftShape,
  isDark,
  isRTL,
  activeHandle,
  activeDimension,
  handles,
  beginHandleDrag,
  moveHandleDrag,
  endHandleDrag,
  isEditingExistingCustom,
  draftCapacityMl,
  unit,
  unitLabel,
  isSourcePinned,
  sourceVessel,
  baseLabel,
  onTogglePinPreferred,
  hasCustomShape,
  onResetShape,
  translate: t,
}) => (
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

                <VesselStudioDragHandles
                  canvasSize={canvasSize}
                  activeHandle={activeHandle}
                  handles={handles}
                  beginHandleDrag={beginHandleDrag}
                  moveHandleDrag={moveHandleDrag}
                  endHandleDrag={endHandleDrag}
                  translate={t}
                />
              </View>

              <VesselCanvasReadout
                activeDimension={activeDimension}
                draftShape={draftShape}
                isRTL={isRTL}
                draftCapacityMl={draftCapacityMl}
                unit={unit}
                unitLabel={unitLabel}
                isEditingExistingCustom={isEditingExistingCustom}
                isSourcePinned={isSourcePinned}
                sourceVessel={sourceVessel}
                baseLabel={baseLabel}
                isDark={isDark}
                onTogglePinPreferred={onTogglePinPreferred}
                hasCustomShape={hasCustomShape}
                onResetShape={onResetShape}
                translate={t}
              />
            </View>
);

