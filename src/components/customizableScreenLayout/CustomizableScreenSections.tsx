import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { ItemActionsCollapseButton } from "@/src/components/CustomizationToolbarHost";
import type { WidgetGridSize } from "@/src/utils/scaling";

const ACTION_BUTTON_CLASS =
  "flex-row items-center justify-center gap-1.5 rounded-xl border px-3 py-2";
const EDIT_FOOTER_CLEARANCE = 280;

export interface NudgeActionModel {
  direction: "up" | "down" | "left" | "right";
  icon: "arrow-up" | "arrow-down" | "arrow-back" | "arrow-forward";
  label: string;
  onPress: () => void;
}

export interface ResizeActionModel {
  size: WidgetGridSize;
  label: string;
  selected: boolean;
  onPress: () => void;
}

export interface CustomActionModel {
  key: string;
  label: string;
  onPress: () => void;
}

export interface CustomizationItemActionModel {
  isRTL: boolean;
  title: string;
  deselectLabel: string;
  onDeselect: () => void;
  allowMove: boolean;
  dragSelectedLabel: string;
  nudgeActions: NudgeActionModel[];
  resizeActions: ResizeActionModel[];
  allowHide: boolean;
  hideLabel: string;
  onHide: () => void;
  allowRemove: boolean;
  removeLabel: string;
  onRemove: () => void;
  customActions: CustomActionModel[];
}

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
    <View className="mb-2 flex-row items-center justify-between gap-2">
      <Text
        numberOfLines={1}
        className="flex-1 text-sm font-bold text-zinc-900 dark:text-zinc-100"
      >
        {model.title}
      </Text>
      <View className="flex-row items-center gap-1.5">
        <ItemActionsCollapseButton />
        <Pressable
          testID="customization-deselect-item"
          accessibilityRole="button"
          accessibilityLabel={model.deselectLabel}
          onPress={model.onDeselect}
          className="h-8 w-8 items-center justify-center rounded-full bg-gray-100 dark:bg-zinc-800"
        >
          <Ionicons name="close" size={18} color="#71717a" />
        </Pressable>
      </View>
    </View>
    <View className="flex-row flex-wrap items-center gap-2">
      {model.allowMove ? (
        <>
          <View
            testID="customization-drag-selected"
            accessibilityRole="text"
            className="flex-row items-center gap-1 rounded-xl bg-emerald-50 px-3 py-2 dark:bg-emerald-950/50"
          >
            <Ionicons name="move-outline" size={16} color="#059669" />
            <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
              {model.dragSelectedLabel}
            </Text>
          </View>
          {model.nudgeActions.map((nudge) => (
            <Pressable
              key={nudge.direction}
              testID={`customization-nudge-${nudge.direction}`}
              accessibilityRole="button"
              accessibilityLabel={nudge.label}
              onPress={nudge.onPress}
              className="h-10 w-10 items-center justify-center rounded-xl border border-emerald-600/35 bg-emerald-50 dark:border-emerald-400/30 dark:bg-emerald-950/50"
            >
              <Ionicons
                name={nudge.icon}
                size={18}
                color={model.isRTL ? "#34d399" : "#059669"}
              />
            </Pressable>
          ))}
        </>
      ) : null}
      {model.resizeActions.map((resize) => (
        <Pressable
          key={resize.size}
          testID={`customization-resize-${resize.size}`}
          accessibilityRole="button"
          accessibilityState={{ selected: resize.selected }}
          disabled={resize.selected}
          onPress={resize.onPress}
          className={`${ACTION_BUTTON_CLASS} ${
            resize.selected
              ? "border-emerald-600 bg-emerald-600"
              : "border-gray-300 bg-gray-50 dark:border-zinc-700 dark:bg-zinc-800"
          }`}
        >
          <Text
            className={`text-xs font-semibold ${
              resize.selected
                ? "text-white"
                : "text-zinc-800 dark:text-zinc-200"
            }`}
          >
            {resize.label}
          </Text>
        </Pressable>
      ))}
      {model.allowHide ? (
        <Pressable
          testID="customization-hide-selected"
          accessibilityRole="button"
          accessibilityLabel={model.hideLabel}
          onPress={model.onHide}
          className={`${ACTION_BUTTON_CLASS} border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40`}
        >
          <Ionicons name="eye-off-outline" size={16} color="#b45309" />
          <Text className="text-xs font-semibold text-amber-800 dark:text-amber-200">
            {model.hideLabel}
          </Text>
        </Pressable>
      ) : null}
      {model.allowRemove ? (
        <Pressable
          testID="customization-remove-selected"
          accessibilityRole="button"
          accessibilityLabel={model.removeLabel}
          onPress={model.onRemove}
          className={`${ACTION_BUTTON_CLASS} border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40`}
        >
          <Ionicons name="trash-outline" size={16} color="#dc2626" />
          <Text className="text-xs font-semibold text-red-700 dark:text-red-300">
            {model.removeLabel}
          </Text>
        </Pressable>
      ) : null}
      {model.customActions.map((action) => (
        <Pressable
          key={action.key}
          accessibilityRole="button"
          onPress={action.onPress}
          className={`${ACTION_BUTTON_CLASS} border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/50`}
        >
          <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            {action.label}
          </Text>
        </Pressable>
      ))}
    </View>
  </View>
);

export interface AddPickerWidgetModel {
  id: string;
  title: string;
  onAdd: () => void;
}

export interface CustomizationAddPickerModel {
  visible: boolean;
  title: string;
  closeLabel: string;
  emptyLabel: string;
  addLabel: string;
  widgets: AddPickerWidgetModel[];
  onClose: () => void;
}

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
