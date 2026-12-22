import { memo, useEffect, useRef, useState } from "react";
import {
  Pressable,
  Switch,
  Text,
  TextInput as RNTextInput,
  View,
} from "react-native";
import { useColorScheme } from "nativewind";
import { Ionicons } from "@expo/vector-icons";

export const SectionCard = memo(function SectionCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <View className="gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <View className="gap-0.5">
        <Text className="text-base font-bold text-gray-900 dark:text-white">
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-xs leading-4 text-gray-500 dark:text-gray-400">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
});

export const CollapsibleCard = memo(function CollapsibleCard({
  title,
  subtitle,
  summary,
  testID,
  defaultExpanded = false,
  expandTrigger,
  children,
}: {
  title: string;
  subtitle?: string;
  summary?: string;
  testID?: string;
  defaultExpanded?: boolean;
  expandTrigger?: string | null;
  children: React.ReactNode;
}) {
    const [expanded, setExpanded] = useState(
      defaultExpanded || Boolean(expandTrigger),
    );
    const [lastExpandTrigger, setLastExpandTrigger] = useState<string | null>(
      expandTrigger ?? null,
    );

    if (expandTrigger && expandTrigger !== lastExpandTrigger) {
      setLastExpandTrigger(expandTrigger);
      setExpanded(true);
    }

    return (
      <View className="rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((prev) => !prev)}
          className="flex-row items-center justify-between gap-2"
        >
          <View className="flex-1 gap-0.5">
            <Text className="text-base font-bold text-gray-900 dark:text-white">
              {title}
            </Text>
            {subtitle && expanded ? (
              <Text className="text-xs leading-4 text-gray-500 dark:text-gray-400">
                {subtitle}
              </Text>
            ) : summary && !expanded ? (
              <Text
                numberOfLines={1}
                className="text-xs leading-4 text-gray-500 dark:text-gray-400"
              >
                {summary}
              </Text>
            ) : null}
          </View>
          <Ionicons
            name={expanded ? "chevron-up" : "chevron-down"}
            size={18}
            color="#6B7280"
          />
        </Pressable>
        {expanded ? <View className="mt-3 gap-3">{children}</View> : null}
      </View>
    );
});

export const NoticeBanner = memo(function NoticeBanner({
  tone = "info",
  title,
  body,
}: {
  tone?: "warning" | "info" | "success";
  title?: string;
  body: string;
}) {
    const styles =
      tone === "warning"
        ? {
            container:
              "border-amber-300 bg-amber-50 dark:border-amber-700/60 dark:bg-amber-950/40",
            text: "text-amber-900 dark:text-amber-200",
            icon: "#D97706",
            iconName: "warning-outline" as const,
          }
        : tone === "success"
          ? {
              container:
                "border-emerald-300 bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/40",
              text: "text-emerald-900 dark:text-emerald-200",
              icon: "#059669",
              iconName: "checkmark-circle-outline" as const,
            }
          : {
              container:
                "border-sky-200 bg-sky-50 dark:border-sky-800/60 dark:bg-sky-950/40",
              text: "text-sky-900 dark:text-sky-200",
              icon: "#0284C7",
              iconName: "information-circle-outline" as const,
            };

    return (
      <View
        className={`flex-row items-start gap-2.5 rounded-xl border p-3 ${styles.container}`}
      >
        <View className="mt-0.5">
          <Ionicons name={styles.iconName} size={18} color={styles.icon} />
        </View>
        <View className="flex-1 gap-0.5">
          {title ? (
            <Text className={`text-xs font-bold ${styles.text}`}>{title}</Text>
          ) : null}
          <Text className={`text-xs leading-4 ${styles.text}`}>{body}</Text>
        </View>
      </View>
    );
});

const OptionChipsInner = <T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) => (
  <View className="gap-1.5">
    {label ? (
      <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
        {label}
      </Text>
    ) : null}
    <View className="flex-row flex-wrap gap-2">
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => {
              if (!selected) onChange(opt.value);
            }}
            className={`rounded-xl border px-3 py-2 ${
              selected
                ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
                : "border-gray-300 bg-white dark:border-zinc-700 dark:bg-zinc-800"
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                selected
                  ? "text-white dark:text-black"
                  : "text-gray-800 dark:text-gray-200"
              }`}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  </View>
);

export const OptionChips = memo(OptionChipsInner) as typeof OptionChipsInner;

export const MultiSelectChips = memo(function MultiSelectChips({
  label,
  options,
  selectedValues,
  onToggle,
}: {
  label: string;
  options: { value: string; label: string }[];
  selectedValues: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <View className="gap-1.5">
      <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
        {label}
      </Text>
      <View className="flex-row flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = selectedValues.includes(opt.value);
          return (
            <Pressable
              key={opt.value}
              onPress={() => onToggle(opt.value)}
              className={`rounded-lg border px-2.5 py-1.5 ${
                active
                  ? "border-emerald-600 bg-emerald-50 dark:border-lime-400 dark:bg-emerald-950/50"
                  : "border-gray-300 bg-white dark:border-zinc-700 dark:bg-zinc-800"
              }`}
            >
              <Text
                className={`text-xs font-medium ${
                  active
                    ? "text-emerald-800 dark:text-lime-300"
                    : "text-gray-700 dark:text-gray-300"
                }`}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

export const NumericField = memo(function NumericField({
  label,
  value,
  onChangeNumber,
  decimal = true,
  placeholder,
  min,
  max,
  compact = false,
  debounceMs = 160,
}: {
  label?: string;
  value: number | null | undefined;
  onChangeNumber: (next: number | null) => void;
  decimal?: boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  compact?: boolean;
  debounceMs?: number;
}) {
    const { colorScheme } = useColorScheme();
    const [isFocused, setIsFocused] = useState(false);
    const [draftText, setDraftText] = useState("");
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingRef = useRef<{
      value: number | null;
      commit: (next: number | null) => void;
    } | null>(null);

    const formattedValue =
      typeof value === "number" && Number.isFinite(value) ? String(value) : "";

    useEffect(
      () => () => {
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        if (pendingRef.current) {
          const pending = pendingRef.current;
          pendingRef.current = null;
          pending.commit(pending.value);
        }
      },
      [],
    );

    const handleFocus = () => {
      setDraftText(formattedValue);
      setIsFocused(true);
    };

    const handleBlur = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (pendingRef.current) {
        const pending = pendingRef.current;
        pendingRef.current = null;
        pending.commit(pending.value);
      }
      setIsFocused(false);
    };

    const handleChange = (raw: string) => {
      const normalized = raw.replace(",", ".");
      setDraftText(normalized);

      let nextVal: number | null | undefined;
      if (normalized.trim() === "") {
        nextVal = null;
      } else {
        const parsed = Number(normalized);
        if (Number.isFinite(parsed)) {
          let clamped = parsed;
          if (typeof min === "number" && clamped < min) clamped = min;
          if (typeof max === "number" && clamped > max) clamped = max;
          nextVal = decimal ? clamped : Math.round(clamped);
        }
      }

      if (nextVal === undefined) return;

      if (debounceMs <= 0) {
        onChangeNumber(nextVal);
        return;
      }

      pendingRef.current = { value: nextVal, commit: onChangeNumber };
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        const pending = pendingRef.current;
        pendingRef.current = null;
        timerRef.current = null;
        if (pending) pending.commit(pending.value);
      }, debounceMs);
    };

    return (
      <View className={compact ? "flex-1 gap-1" : "gap-1"}>
        {label ? (
          <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            {label}
          </Text>
        ) : null}
        <RNTextInput
          value={isFocused ? draftText : formattedValue}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onChangeText={handleChange}
          placeholder={placeholder}
          placeholderTextColor={colorScheme === "dark" ? "#71717A" : "#9CA3AF"}
          keyboardType={decimal ? "decimal-pad" : "numeric"}
          className={`rounded-xl border border-gray-300 bg-white px-3 text-sm text-gray-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white ${
            compact ? "py-2 text-center" : "py-2.5"
          }`}
        />
      </View>
    );
});

export const TextField = memo(function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  debounceMs = 200,
  commitOnBlurOrSubmit = false,
}: {
  label: string;
  value: string;
  onChangeText: (next: string) => void;
  placeholder?: string;
  multiline?: boolean;
  debounceMs?: number;
  commitOnBlurOrSubmit?: boolean;
}) {
    const { colorScheme } = useColorScheme();
    const [isFocused, setIsFocused] = useState(false);
    const [draftText, setDraftText] = useState("");
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingRef = useRef<{
      value: string;
      commit: (next: string) => void;
    } | null>(null);

    const flushPending = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (pendingRef.current) {
        const pending = pendingRef.current;
        pendingRef.current = null;
        pending.commit(pending.value);
      }
    };

    useEffect(() => () => flushPending(), []);

    const handleFocus = () => {
      setDraftText(value);
      setIsFocused(true);
    };

    const handleBlur = () => {
      flushPending();
      setIsFocused(false);
    };

    const handleSubmit = () => {
      flushPending();
    };

    const handleChange = (next: string) => {
      setDraftText(next);
      if (commitOnBlurOrSubmit) {
        pendingRef.current = { value: next, commit: onChangeText };
        return;
      }
      if (debounceMs <= 0) {
        onChangeText(next);
        return;
      }
      pendingRef.current = { value: next, commit: onChangeText };
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        const pending = pendingRef.current;
        pendingRef.current = null;
        timerRef.current = null;
        if (pending) pending.commit(pending.value);
      }, debounceMs);
    };

    return (
      <View className="gap-1">
        <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
          {label}
        </Text>
        <RNTextInput
          value={isFocused ? draftText : value}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onSubmitEditing={handleSubmit}
          onChangeText={handleChange}
          placeholder={placeholder}
          placeholderTextColor={colorScheme === "dark" ? "#71717A" : "#9CA3AF"}
          multiline={multiline}
          returnKeyType={multiline ? "default" : "done"}
          className="rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
        />
      </View>
    );
});

export const SwitchRow = memo(function SwitchRow({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  return (
    <View className="flex-row items-center justify-between gap-3 py-1">
      <Text className="flex-1 text-xs font-semibold text-gray-800 dark:text-gray-200">
        {label}
      </Text>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: "#D1D5DB", true: "#10B981" }}
      />
    </View>
  );
});

export const MetricRow = memo(function MetricRow({
  label,
  value,
  highlight = false,
  isLast = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  isLast?: boolean;
}) {
  return (
    <View
      className={`flex-row items-center justify-between py-1.5 ${
        isLast ? "" : "border-b border-gray-200/70 dark:border-zinc-800"
      }`}
    >
      <Text className="flex-1 text-xs text-gray-600 dark:text-gray-300">
        {label}
      </Text>
      <Text
        className={`text-xs font-bold ${
          highlight
            ? "text-emerald-700 dark:text-lime-400"
            : "text-gray-900 dark:text-white"
        }`}
      >
        {value}
      </Text>
    </View>
  );
});
