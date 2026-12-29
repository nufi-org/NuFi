import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem } from "@/src/store/customizationStore";

const WIDGET_ID_TO_COMPONENT: Record<string, string> = {
  "navigation.meal_history": "home.mealHistory",
  "addons_store.shortcut": "home.addonStore",
  "daily_targets.summary": "home.dailyTargets",
  "calendar_selector.slider": "home.dateSelector",
  "calories_summary.overview": "home.overview",
  "nutrition_insights.card": "home.nutritionInsights",
  "meals_tracker.list": "home.meals",
  "water_tracker.overview": "home.water",
  "weight_tracker.selector": "home.weight",
  "daily_tips.cards": "home.tips",
  "voice_input.floating_mic": "home.voiceInput",
  "recommendation.ai": "home.aiRecommendation",
};

export const resolveHomeWidgetComponentKey = (
  item: LayoutItem,
  descriptor?: CustomizableWidget,
): string | undefined =>
  descriptor?.integration?.component ?? WIDGET_ID_TO_COMPONENT[item.widgetId];
