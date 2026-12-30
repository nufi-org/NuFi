import Ionicons from "@expo/vector-icons/Ionicons";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { ItemActionsCollapseButton } from "@/src/components/CustomizationToolbarHost";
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
}) => (
  <View
    testID="customization-item-action-bar"
    style={{ direction: model.isRTL ? "rtl" : "ltr" }}
    className="mx-3 mb-2 rounded-2xl border border-emerald-500/40 bg-white/95 px-3 py-2 shadow-xl dark:border-emerald-400/35 dark:bg-zinc-900/95"
  >
    <CustomizationActionHeader
      model={model}
      collapseButton={<ItemActionsCollapseButton />}
    />
    <View className="flex-row flex-wrap items-center gap-2">
      {model.allowMove ? (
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
  </View>
);

export const CustomizationAddPickerModal = ({
  model,
}: {
  model: CustomizationAddPickerModel;
}) => (
  <Modal
    visible={model.visible}
    animationType="slide"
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
        style={{ maxHeight: "75%" }}
        className="overflow-hidden rounded-t-3xl bg-white p-4 dark:bg-zinc-900"
      >
        <View className="mb-3 flex-row items-center justify-between">
          <Text className="text-lg font-bold text-zinc-900 dark:text-white">
            {model.title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={model.closeLabel}
            onPress={model.onClose}
            className="rounded-full bg-gray-100 p-2 dark:bg-zinc-800"
          >
            <Ionicons name="close" size={20} color="#71717a" />
          </Pressable>
        </View>
        {model.widgets.length === 0 ? (
          <Text className="py-4 text-sm text-gray-500 dark:text-gray-400">
            {model.emptyLabel}
          </Text>
        ) : (
          <ScrollView
            testID="customization-add-picker-scroll"
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ paddingBottom: 16 }}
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
                className="mb-2 flex-row items-center justify-between rounded-xl border border-gray-200 p-3 dark:border-zinc-700"
              >
                <Text className="flex-1 text-sm font-medium text-zinc-900 dark:text-white">
                  {widget.title}
                </Text>
                <Text className="ml-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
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

export const CustomizationFooterClearance = () => (
  <View
    testID="customization-grid-footer-clearance"
    pointerEvents="none"
    style={{ height: EDIT_FOOTER_CLEARANCE }}
  />
);
