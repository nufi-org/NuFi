import { Component, type ErrorInfo, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";

interface SectionErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string | null;
  testID?: string;
  onError?: (error: Error, info: ErrorInfo) => void;
}

interface InnerProps extends SectionErrorBoundaryProps {
  title: string;
  body: string;
  retryLabel: string;
}

interface InnerState {
  hasError: boolean;
  lastResetKey: string | null;
}

class SectionErrorBoundaryInner extends Component<InnerProps, InnerState> {
  state: InnerState = {
    hasError: false,
    lastResetKey: this.props.resetKey ?? null,
  };

  static getDerivedStateFromError(): Partial<InnerState> {
    return { hasError: true };
  }

  static getDerivedStateFromProps(
    nextProps: InnerProps,
    prevState: InnerState,
  ): Partial<InnerState> | null {
    const nextKey = nextProps.resetKey ?? null;
    if (nextKey !== prevState.lastResetKey) {
      return { hasError: false, lastResetKey: nextKey };
    }
    return null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.props.onError?.(error, info);
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View
        testID={this.props.testID ?? "section-error-boundary"}
        accessibilityRole="alert"
        className="gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-700/60 dark:bg-amber-950/40"
      >
        <View className="flex-row items-center gap-2">
          <Ionicons name="warning-outline" size={18} color="#D97706" />
          <Text className="flex-1 text-sm font-bold text-amber-900 dark:text-amber-200">
            {this.props.title}
          </Text>
        </View>
        <Text className="text-xs leading-4 text-amber-900 dark:text-amber-200">
          {this.props.body}
        </Text>
        <Pressable
          testID={`${this.props.testID ?? "section-error-boundary"}-retry`}
          accessibilityRole="button"
          accessibilityLabel={this.props.retryLabel}
          onPress={this.handleRetry}
          className="self-start rounded-xl border border-amber-600 bg-white px-3 py-1.5 dark:border-amber-500 dark:bg-zinc-900"
        >
          <Text className="text-xs font-bold text-amber-800 dark:text-amber-300">
            {this.props.retryLabel}
          </Text>
        </Pressable>
      </View>
    );
  }
}

export function SectionErrorBoundary(props: SectionErrorBoundaryProps) {
  const { t } = useTranslation();
  return (
    <SectionErrorBoundaryInner
      {...props}
      title={t("nutritionSystem.errorBoundary.title")}
      body={t("nutritionSystem.errorBoundary.body")}
      retryLabel={t("nutritionSystem.errorBoundary.retry")}
    />
  );
}
