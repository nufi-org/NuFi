interface ContainerStyleParams {
  isFocused: boolean;
  isDark: boolean;
  isRTL: boolean;
  barMinHeight: number;
}

export const resolveSearchContainerClass = (isFocused: boolean): string =>
  isFocused
    ? "border-emerald-500 bg-white dark:border-emerald-400 dark:bg-gray-900"
    : "border-gray-200 bg-gray-100/90 dark:border-gray-800 dark:bg-gray-900";

export const resolveSearchContainerStyle = (params: ContainerStyleParams) => {
  const { isFocused, isDark, isRTL, barMinHeight } = params;
  return {
    minHeight: barMinHeight,
    direction: isRTL ? "rtl" : "ltr",
    shadowColor: isFocused ? "#10B981" : "#0F172A",
    shadowOffset: { width: 0, height: isFocused ? 4 : 2 },
    shadowOpacity: isDark ? 0.28 : isFocused ? 0.14 : 0.06,
    shadowRadius: isFocused ? 10 : 6,
    elevation: isFocused ? 4 : 2,
  } as const;
};

export const resolveLeadingIconColor = (params: {
  isFocused: boolean;
  hasText: boolean;
  isDark: boolean;
}): string => {
  if (params.isFocused || params.hasText) return "#10B981";
  return params.isDark ? "#9CA3AF" : "#6B7280";
};

export const resolveInputTextStyle = (params: {
  fontSize: number;
  isRTL: boolean;
}) => ({
  minWidth: 0,
  fontSize: params.fontSize,
  textAlign: params.isRTL ? ("right" as const) : ("left" as const),
});
