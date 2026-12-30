import { Component, type ErrorInfo, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { sanitizeDiagnosticText } from "@/src/utils/nutritionLabel/errors";

interface BoundaryProps {
  children: ReactNode;
  resetKey?: string | number | null;
  onReset?: () => void;
  onBack?: () => void;
  testID?: string;
  onError?: (error: Error, info: ErrorInfo) => void;
}

interface InnerProps extends BoundaryProps {
  title: string;
  body: string;
  retryLabel: string;
  backLabel: string;
}

interface InnerState {
  hasError: boolean;
  lastResetKey: string | number | null;
}

class NutritionLabelLabErrorBoundaryInner extends Component<
  InnerProps,
  InnerState
> {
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
    if (__DEV__) {
      console.warn("Nutrition-label lab surface failed.", {
        name: error.name,
        stack: sanitizeDiagnosticText(info.componentStack ?? ""),
      });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    const testID = this.props.testID ?? "nutrition-label-error-boundary";
    return (
      <View
        testID={testID}
        accessibilityRole="alert"
        className="flex-1 justify-center gap-3 bg-white p-6 dark:bg-gray-900"
      >
        <Text className="text-lg font-bold text-black dark:text-white">
          {this.props.title}
        </Text>
        <Text className="text-sm leading-5 text-gray-700 dark:text-gray-300">
          {this.props.body}
        </Text>
        <Pressable
          testID={`${testID}-retry`}
          accessibilityRole="button"
          accessibilityLabel={this.props.retryLabel}
          onPress={this.handleRetry}
          className="items-center rounded-xl bg-green-500 px-4 py-3"
        >
          <Text className="font-semibold text-white">
            {this.props.retryLabel}
          </Text>
        </Pressable>
        {this.props.onBack ? (
          <Pressable
            testID={`${testID}-back`}
            accessibilityRole="button"
            accessibilityLabel={this.props.backLabel}
            onPress={this.props.onBack}
            className="items-center rounded-xl border border-gray-300 px-4 py-3 dark:border-gray-700"
          >
            <Text className="font-semibold text-black dark:text-white">
              {this.props.backLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
}

export function NutritionLabelLabErrorBoundary(props: BoundaryProps) {
  const { t } = useTranslation();
  return (
    <NutritionLabelLabErrorBoundaryInner
      {...props}
      title={t("nutritionLabelLab.errorBoundary.title")}
      body={t("nutritionLabelLab.errorBoundary.body")}
      retryLabel={t("nutritionLabelLab.errorBoundary.retry")}
      backLabel={t("General.BACK")}
    />
  );
}
