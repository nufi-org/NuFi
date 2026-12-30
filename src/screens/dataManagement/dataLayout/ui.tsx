import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useProportionalScale } from "@/src/utils/scaling";
import { ActionButton } from "./ActionButton";

export function SectionCard({
  title,
  testID,
  children,
}: {
  title: string;
  testID?: string;
  children: ReactNode;
}) {
  return (
    <View
      testID={testID}
      className="gap-2 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900"
    >
      <Text className="text-base font-bold text-zinc-900 dark:text-white">
        {title}
      </Text>
      {children}
    </View>
  );
}

export function CheckboxRow({
  checked,
  label,
  onToggle,
  testID,
  disabled,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : onToggle}
      className="flex-row items-center gap-2 py-1"
    >
      <Ionicons
        name={checked ? "checkbox" : "square-outline"}
        size={20}
        color={checked ? "#059669" : "#71717a"}
      />
      <Text className="flex-1 text-xs text-zinc-800 dark:text-zinc-200">
        {label}
      </Text>
    </Pressable>
  );
}

export function ModalShell({
  testID,
  title,
  children,
  onCancel,
  cancelLabel,
}: {
  testID?: string;
  title: string;
  children: ReactNode;
  onCancel: () => void;
  cancelLabel: string;
}) {
  const { responsiveSize } = useProportionalScale();
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View className="flex-1 items-center justify-center bg-black/50 p-4">
        <View
          testID={testID}
          style={{
            padding: responsiveSize(16, { min: 12, max: 20 }),
            maxHeight: "88%",
          }}
          className="w-full max-w-lg gap-3 rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        >
          <View className="flex-row items-center justify-between gap-2">
            <Text className="flex-1 text-lg font-bold text-zinc-900 dark:text-white">
              {title}
            </Text>
            <Pressable
              testID={testID ? `${testID}-close` : undefined}
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              onPress={onCancel}
              style={{
                minHeight: responsiveSize(38, { min: 36, max: 44 }),
                minWidth: responsiveSize(38, { min: 36, max: 44 }),
              }}
              className="items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800"
            >
              <Ionicons name="close" size={20} color="#71717a" />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerClassName="gap-3 pb-1"
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function ConfirmDialog({
  title,
  body,
  actionLabel,
  cancelLabel,
  onCancel,
  onConfirm,
  busy,
  destructive,
  testID,
  actionTestID,
}: {
  title: string;
  body: string;
  actionLabel: string;
  cancelLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
  destructive?: boolean;
  testID?: string;
  actionTestID?: string;
}) {
  return (
    <ModalShell
      testID={testID}
      title={title}
      onCancel={onCancel}
      cancelLabel={cancelLabel}
    >
      <Text className="text-sm leading-5 text-zinc-700 dark:text-zinc-300">
        {body}
      </Text>
      <View className="flex-row flex-wrap justify-end gap-2">
        <ActionButton
          testID={testID ? `${testID}-cancel` : undefined}
          label={cancelLabel}
          accessibilityLabel={cancelLabel}
          onPress={onCancel}
          disabled={busy}
          variant="neutral"
        />
        <ActionButton
          testID={actionTestID}
          label={actionLabel}
          accessibilityLabel={actionLabel}
          onPress={onConfirm}
          disabled={busy}
          variant={destructive ? "danger" : "primary"}
        />
      </View>
    </ModalShell>
  );
}

export function ModeChip({
  selected,
  label,
  onPress,
  testID,
  disabled,
}: {
  selected: boolean;
  label: string;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      className={`rounded-full border px-3 py-1.5 ${
        selected
          ? "border-emerald-600 bg-emerald-600"
          : "border-zinc-300 bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800"
      }`}
    >
      <Text
        className={`text-xs font-semibold ${
          selected ? "text-white" : "text-zinc-800 dark:text-zinc-100"
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function DateField({
  label,
  value,
  onChange,
  testID,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  testID?: string;
  placeholder: string;
}) {
  return (
    <View className="gap-1">
      <Text className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
        {label}
      </Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#a1a1aa"
        autoCapitalize="none"
        autoCorrect={false}
        className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-600 dark:bg-zinc-800 dark:text-white"
      />
    </View>
  );
}
