import React, { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

interface AddonErrorBoundaryProps {
  addonId: string;
  children: ReactNode;
  fallbackMessage: string;
  retryLabel: string;
  hideLabel: string;
  removeLabel: string;
  onHide: () => void;
  onRemove?: () => void;
}

interface AddonErrorBoundaryState {
  hasError: boolean;
}

export default class AddonErrorBoundary extends Component<
  AddonErrorBoundaryProps,
  AddonErrorBoundaryState
> {
  state: AddonErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AddonErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, _errorInfo: ErrorInfo) {
    console.error(`Addon ${this.props.addonId} failed to render:`, error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <View style={styles.container}>
        <Text style={styles.message}>{this.props.fallbackMessage}</Text>
        <View style={styles.actions}>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => this.setState({ hasError: false })}
          >
            <Text style={styles.action}>{this.props.retryLabel}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={this.props.onHide}
          >
            <Text style={styles.action}>{this.props.hideLabel}</Text>
          </TouchableOpacity>
          {this.props.onRemove ? (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={this.props.onRemove}
            >
              <Text style={styles.removeAction}>{this.props.removeLabel}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#2b1d1d",
    borderRadius: 12,
    marginBottom: 15,
    padding: 16,
  },
  message: { color: "#fff", marginBottom: 12 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  action: { color: "#9ccaff", fontWeight: "600" },
  removeAction: { color: "#ff8a80", fontWeight: "600" },
});
