export interface ModePalette {
  background: string;
  card: string;
  cardActive: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  warningBg: string;
  warningBorder: string;
  warningText: string;
  chip: string;
}

export function getModePalette(isDark: boolean): ModePalette {
  if (isDark) {
    return {
      background: "#000000",
      card: "#111827",
      cardActive: "#0f2e25",
      border: "#374151",
      text: "#ffffff",
      muted: "#9ca3af",
      accent: "#34d399",
      accentSoft: "#064e3b",
      accentText: "#022c22",
      warningBg: "#3b2f12",
      warningBorder: "#a16207",
      warningText: "#fde68a",
      chip: "#1f2937",
    };
  }
  return {
    background: "#ffffff",
    card: "#f9fafb",
    cardActive: "#ecfdf5",
    border: "#d1d5db",
    text: "#111827",
    muted: "#4b5563",
    accent: "#047857",
    accentSoft: "#d1fae5",
    accentText: "#ffffff",
    warningBg: "#fefce8",
    warningBorder: "#ca8a04",
    warningText: "#713f12",
    chip: "#f3f4f6",
  };
}
