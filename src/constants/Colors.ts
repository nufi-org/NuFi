import { DefaultTheme, Theme } from "expo-router";

const MAIN_COLORS = {
  PRIMARY: "#059669",
  SECONDARY: "#F59E0B",
  TERTIARY: "#10B981",
  QUATERNARY: "#0284C7",
  QUINARY: "#0F172A",
};

const TEXT_COLORS = {
  PRIMARY: "#059669",
  SECONDARY: "#0F172A",
  TERTIARY: "#334155",
  QUATERNARY: "#64748B",
};

const BACKGROUND_COLORS = {
  PRIMARY: "#FFFFFF",
  SECONDARY: "#F8FAFC",
  TERTIARY: "#E2E8F0",
  QUATERNARY: "#CBD5E1",
};

const STATUS_COLORS = {
  SUCCESS: "#059669",
  ERROR: "#D97706",
  WARNING: "#F59E0B",
  INFO: "#0284C7",
};

const COLORS = {
  main: MAIN_COLORS,
  text: TEXT_COLORS,
  background: BACKGROUND_COLORS,
  status: STATUS_COLORS,
};

export const LightTheme: Theme = {
  dark: false,
  colors: {
    primary: "#059669",
    background: "rgb(255, 255, 255)",
    card: "rgb(255, 255, 255)",
    text: "rgb(15, 23, 42)",
    border: "rgb(226, 232, 240)",
    notification: "#D97706",
  },
  fonts: DefaultTheme.fonts,
};

export const DarkTheme: Theme = {
  dark: true,
  colors: {
    primary: "#10B981",
    background: "rgb(9, 9, 11)",
    card: "rgb(24, 24, 27)",
    text: "rgb(244, 244, 245)",
    border: "rgb(39, 39, 42)",
    notification: "#FBBF24",
  },
  fonts: DefaultTheme.fonts,
};

export const IconColors = {
  energy: "#D97706",
  protein: "#0284C7",
  carbohydrate: "#059669",
  fat: "#EA580C",
} as const;

export default COLORS;
