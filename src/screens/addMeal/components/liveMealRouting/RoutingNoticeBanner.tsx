import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { RoutingNotice } from "@/src/utils/nutritionSystem";
import { resolveNoticeBannerClass, resolveNoticeTextClass } from "./helpers";

export function RoutingNoticeBanner({
  notice,
  text,
  isRTL,
  onDismiss,
}: {
  notice: RoutingNotice;
  text: string;
  isRTL: boolean;
  onDismiss: (noticeId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      testID="routing-notice-banner"
      className={`mt-1.5 flex-row items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 ${resolveNoticeBannerClass({ severity: notice.severity })}`}
    >
      <Text
        className={`flex-1 text-[11px] font-medium ${resolveNoticeTextClass({ severity: notice.severity })}`}
        style={{ textAlign: isRTL ? "right" : "left" }}
      >
        {text}
      </Text>
      <Pressable
        testID="routing-notice-dismiss-btn"
        accessibilityRole="button"
        accessibilityLabel={t("home.addMeal.routing.DISMISS_NOTICE")}
        onPress={() => onDismiss(notice.id)}
        hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
        style={{ minHeight: 36, minWidth: 44 }}
        className="items-center justify-center rounded-md px-2 py-1"
      >
        <Text className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
          {t("home.addMeal.routing.DISMISS_NOTICE")}
        </Text>
      </Pressable>
    </View>
  );
}
