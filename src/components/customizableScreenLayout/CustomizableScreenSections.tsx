import Ionicons from "@expo/vector-icons/Ionicons";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { ItemActionsCollapseButton } from "@/src/components/CustomizationToolbarHost";
import { resolveNonDragAlternativesEnabled } from "@/src/modes/safety";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useModalFocusContainment } from "@/src/modes/useModalFocusContainment";
import {
  CustomizationActionHeader,
  CustomizationCustomActions,
  CustomizationHideAction,
  CustomizationMoveActions,
  CustomizationRemoveAction,
  CustomizationResizeActions,
} from "./CustomizableScreenActionBarParts";
import type {
  CustomizationAddPickerModel,
  CustomizationItemActionModel,
} from "./customizableScreenSectionTypes";

const EDIT_FOOTER_CLEARANCE = 280;

export type {
  AddPickerWidgetModel,
  CustomActionModel,
  CustomizationAddPickerModel,
  CustomizationItemActionModel,
  NudgeActionModel,
  ResizeActionModel,
} from "./customizableScreenSectionTypes";

export const CustomizationItemActionBar = ({
  model,
}: {
  model: CustomizationItemActionModel;
}) => {
  const tokens = useModeTokens();
  const nonDragAlternatives = resolveNonDragAlternativesEnabled(tokens);
  return (
    <View
      testID="customization-item-action-bar"
      style={{
        direction: model.isRTL ? "rtl" : "ltr",
        paddingHorizontal: tokens.spacing.md,
        paddingVertical: tokens.spacing.sm,
        marginBottom: tokens.spacing.sm,
        gap: tokens.spacing.xs,
      }}
      className="mx-3 rounded-2xl border border-emerald-500/40 bg-white/95 shadow-xl dark:border-emerald-400/35 dark:bg-zinc-900/95"
    >
      <CustomizationActionHeader
        model={model}
        collapseButton={<ItemActionsCollapseButton />}
      />
      <View
        className="flex-row flex-wrap items-center"
        style={{ gap: tokens.spacing.sm }}
      >
        {model.allowMove && nonDragAlternatives ? (
          <CustomizationMoveActions
            isRTL={model.isRTL}
            dragSelectedLabel={model.dragSelectedLabel}
            nudgeActions={model.nudgeActions}
          />
        ) : null}
        <CustomizationResizeActions actions={model.resizeActions} />
        {model.allowHide ? (
          <CustomizationHideAction
            label={model.hideLabel}
            onPress={model.onHide}
          />
        ) : null}
        {model.allowRemove ? (
          <CustomizationRemoveAction
            label={model.removeLabel}
            onPress={model.onRemove}
          />
        ) : null}
        <CustomizationCustomActions actions={model.customActions} />
      </View>
      {model.allowMove && nonDragAlternatives ? (
        <Text
          testID="customization-move-status"
          accessibilityLiveRegion="polite"
          accessibilityRole="text"
          className="text-[11px] font-medium text-emerald-800 dark:text-emerald-200"
          style={{ textAlign: model.isRTL ? "right" : "left" }}
        >
          {model.moveStatusMessage}
        </Text>
      ) : null}
    </View>
  );
};

export const CustomizationAddPickerModal = ({
  model,
}: {
  model: CustomizationAddPickerModel;
}) => {
  const tokens = useModeTokens();
  useModalFocusContainment(model.visible, "customization-add-picker-sheet", model.onClose);
  const closeSize = Math.max(44, tokens.surfaces.modal.closeSize, tokens.surfaces.modal.minTargetSize);
  return (
    <Modal
      visible={model.visible}
      animationType={tokens.reducedMotion ? "none" : "slide"}
      transparent
      onRequestClose={model.onClose}
    >
      <View className="flex-1 justify-end bg-black/40">
        <Pressable
          testID="customization-add-picker-backdrop"
          accessibilityRole="button"
          accessibilityLabel={model.closeLabel}
          onPress={model.onClose}
          className="flex-1"
        />
        <View
          testID="customization-add-picker-sheet"
          style={{ maxHeight: "75%", padding: tokens.spacing.lg }}
          className="overflow-hidden rounded-t-3xl bg-white dark:bg-zinc-900"
        >
          <View
            className="flex-row items-center justify-between"
            style={{ marginBottom: tokens.spacing.md, gap: tokens.spacing.sm }}
          >
            <Text
              className="font-bold text-zinc-900 dark:text-white"
              style={{ fontSize: Math.max(16, Math.round(18 * tokens.fontScale)) }}
            >
              {model.title}
            </Text>
            <Pressable
              testID="customization-add-picker-close"
              accessibilityRole="button"
              accessibilityLabel={model.closeLabel}
              onPress={model.onClose}
              className="items-center justify-center rounded-full bg-gray-100 dark:bg-zinc-800"
              style={{ width: closeSize, height: closeSize }}
            >
              <Ionicons name="close" size={Math.round(closeSize * 0.42)} color="#71717a" />
            </Pressable>
          </View>
          {model.widgets.length === 0 ? (
            <Text
              className="text-sm text-gray-500 dark:text-gray-400"
              style={{ paddingVertical: tokens.spacing.md }}
            >
              {model.emptyLabel}
            </Text>
          ) : (
            <ScrollView
              testID="customization-add-picker-scroll"
              style={{ flexShrink: 1 }}
              contentContainerStyle={{ paddingBottom: tokens.spacing.lg }}
              showsVerticalScrollIndicator
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
            >
              {model.widgets.map((widget) => (
                <Pressable
                  key={widget.id}
                  testID={`customization-add-${widget.id}`}
                  accessibilityRole="button"
                  onPress={widget.onAdd}
                  style={{
                    minHeight: Math.max(44, tokens.surfaces.modal.minTargetSize),
                    padding: tokens.spacing.md,
                    marginBottom: tokens.spacing.sm,
                    gap: tokens.spacing.sm,
                  }}
                  className="flex-row items-center justify-between rounded-xl border border-gray-200 dark:border-zinc-700"
                >
                  <Text className="flex-1 text-sm font-medium text-zinc-900 dark:text-white">
                    {widget.title}
                  </Text>
                  <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    {model.addLabel}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

export const CustomizationFooterClearance = () => (
  <View
    testID="customization-grid-footer-clearance"
    pointerEvents="none"
    style={{ height: EDIT_FOOTER_CLEARANCE }}
  />
);
