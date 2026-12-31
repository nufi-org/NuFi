import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";
import { useModeTokens } from "@/src/modes/useModeTokens";
import type {
  CustomActionModel,
  CustomizationItemActionModel,
  NudgeActionModel,
  ResizeActionModel,
} from "./customizableScreenSectionTypes";

const ACTION_BUTTON_CLASS =
  "flex-row items-center justify-center rounded-xl border";

export function CustomizationActionHeader(props: {
  model: CustomizationItemActionModel;
  collapseButton: React.ReactNode;
}) {
  const { model, collapseButton } = props;
  const tokens = useModeTokens();
  const deselectSize = Math.max(44, tokens.surfaces.modal.minTargetSize);
  return (
    <View
      className="flex-row items-center justify-between"
      style={{ marginBottom: tokens.spacing.sm, gap: tokens.spacing.sm }}
    >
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
          className="items-center justify-center rounded-full bg-gray-100 dark:bg-zinc-800"
          style={{ width: deselectSize, height: deselectSize }}
        >
          <Ionicons name="close" size={Math.round(deselectSize * 0.42)} color="#71717a" />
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
  const tokens = useModeTokens();
  const buttonSize = Math.max(44, tokens.surfaces.modal.minTargetSize);
  return (
    <>
      <View
        testID="customization-drag-selected"
        accessibilityRole="text"
        className="flex-row items-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50"
        style={{
          gap: tokens.spacing.xs,
          paddingHorizontal: tokens.spacing.sm,
          paddingVertical: tokens.spacing.xs,
        }}
      >
        <Ionicons name="move-outline" size={16} color="#059669" />
        <Text className="shrink text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          {props.dragSelectedLabel}
        </Text>
      </View>
      {props.nudgeActions.map((nudge) => (
        <Pressable
          key={nudge.direction}
          testID={`customization-nudge-${nudge.direction}`}
          accessibilityRole="button"
          accessibilityLabel={nudge.label}
          accessibilityState={{ disabled: nudge.disabled }}
          disabled={nudge.disabled}
          onPress={nudge.onPress}
          style={{
            width: buttonSize,
            height: buttonSize,
            opacity: nudge.disabled ? 0.35 : 1,
          }}
          className="items-center justify-center rounded-xl border border-emerald-600/35 bg-emerald-50 dark:border-emerald-400/30 dark:bg-emerald-950/50"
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
  const tokens = useModeTokens();
  const minHeight = Math.max(44, tokens.surfaces.modal.minTargetSize);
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
          style={{
            minHeight,
            gap: tokens.spacing.xs,
            paddingHorizontal: tokens.spacing.md,
            paddingVertical: tokens.spacing.sm,
          }}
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
  const tokens = useModeTokens();
  const minHeight = Math.max(44, tokens.surfaces.modal.minTargetSize);
  return (
    <Pressable
      testID="customization-hide-selected"
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={{
        minHeight,
        gap: tokens.spacing.xs,
        paddingHorizontal: tokens.spacing.md,
        paddingVertical: tokens.spacing.sm,
      }}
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
  const tokens = useModeTokens();
  const minHeight = Math.max(44, tokens.surfaces.modal.minTargetSize);
  return (
    <Pressable
      testID="customization-remove-selected"
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={{
        minHeight,
        gap: tokens.spacing.xs,
        paddingHorizontal: tokens.spacing.md,
        paddingVertical: tokens.spacing.sm,
      }}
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
  const tokens = useModeTokens();
  const minHeight = Math.max(44, tokens.surfaces.modal.minTargetSize);
  return (
    <>
      {props.actions.map((action) => (
        <Pressable
          key={action.key}
          accessibilityRole="button"
          onPress={action.onPress}
          style={{
            minHeight,
            gap: tokens.spacing.xs,
            paddingHorizontal: tokens.spacing.md,
            paddingVertical: tokens.spacing.sm,
          }}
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
