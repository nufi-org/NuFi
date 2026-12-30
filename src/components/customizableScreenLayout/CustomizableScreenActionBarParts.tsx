import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";
import type {
  CustomActionModel,
  CustomizationItemActionModel,
  NudgeActionModel,
  ResizeActionModel,
} from "./customizableScreenSectionTypes";

const ACTION_BUTTON_CLASS =
  "flex-row items-center justify-center gap-1.5 rounded-xl border px-3 py-2";

export function CustomizationActionHeader(props: {
  model: CustomizationItemActionModel;
  collapseButton: React.ReactNode;
}) {
  const { model, collapseButton } = props;
  return (
    <View className="mb-2 flex-row items-center justify-between gap-2">
      <Text
        numberOfLines={1}
        className="flex-1 text-sm font-bold text-zinc-900 dark:text-zinc-100"
      >
        {model.title}
      </Text>
      <View className="flex-row items-center gap-1.5">
        {collapseButton}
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
  );
}

export function CustomizationMoveActions(props: {
  isRTL: boolean;
  dragSelectedLabel: string;
  nudgeActions: NudgeActionModel[];
}) {
  return (
    <>
      <View
        testID="customization-drag-selected"
        accessibilityRole="text"
        className="flex-row items-center gap-1 rounded-xl bg-emerald-50 px-3 py-2 dark:bg-emerald-950/50"
      >
        <Ionicons name="move-outline" size={16} color="#059669" />
        <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          {props.dragSelectedLabel}
        </Text>
      </View>
      {props.nudgeActions.map((nudge) => (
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
            color={props.isRTL ? "#34d399" : "#059669"}
          />
        </Pressable>
      ))}
    </>
  );
}

export function CustomizationResizeActions(props: {
  actions: ResizeActionModel[];
}) {
  return (
    <>
      {props.actions.map((resize) => (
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
    </>
  );
}

export function CustomizationHideAction(props: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID="customization-hide-selected"
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      className={`${ACTION_BUTTON_CLASS} border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40`}
    >
      <Ionicons name="eye-off-outline" size={16} color="#b45309" />
      <Text className="text-xs font-semibold text-amber-800 dark:text-amber-200">
        {props.label}
      </Text>
    </Pressable>
  );
}

export function CustomizationRemoveAction(props: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID="customization-remove-selected"
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      className={`${ACTION_BUTTON_CLASS} border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40`}
    >
      <Ionicons name="trash-outline" size={16} color="#dc2626" />
      <Text className="text-xs font-semibold text-red-700 dark:text-red-300">
        {props.label}
      </Text>
    </Pressable>
  );
}

export function CustomizationCustomActions(props: {
  actions: CustomActionModel[];
}) {
  return (
    <>
      {props.actions.map((action) => (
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
    </>
  );
}
