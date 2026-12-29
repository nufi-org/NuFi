export function resolveFoodCardClass(params: {
  isSelected: boolean;
  isHistoryEntry: boolean;
}): string {
  if (params.isSelected) {
    return "border-emerald-500 bg-emerald-50/45 dark:border-emerald-500 dark:bg-emerald-950/30";
  }
  if (params.isHistoryEntry) {
    return "border-emerald-200/90 bg-white dark:border-emerald-900/70 dark:bg-zinc-900";
  }
  return "border-slate-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900";
}

export function resolveFoodCardStyle(params: {
  isSelected: boolean;
  isDark: boolean;
  isRTL: boolean;
}) {
  const { isSelected, isDark, isRTL } = params;
  return {
    direction: isRTL ? ("rtl" as const) : ("ltr" as const),
    shadowColor: isSelected ? "#10B981" : "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0.2 : isSelected ? 0.1 : 0.04,
    shadowRadius: isSelected ? 10 : 8,
    elevation: isSelected ? 2 : 1,
  };
}
