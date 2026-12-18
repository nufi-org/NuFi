import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import { FoodItem } from "@/src/utils/voiceMatcher";
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'nativewind';
import { localizeFoodDisplayName } from '@/src/utils/usdaDatabase';

interface VoicePreviewModalProps {
  visible: boolean;
  spokenText: string;
  matchedFood: FoodItem | null;
  onConfirm: (food: FoodItem) => void;
  onCancel: () => void;
  isSaving?: boolean;
}

export const VoicePreviewModal: React.FC<VoicePreviewModalProps> = ({
  visible,
  spokenText,
  matchedFood,
  onConfirm,
  onCancel,
  isSaving = false,
}) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.overlay}>
        <View
          style={[
            styles.container,
            isDark && { backgroundColor: "#18181b", borderColor: "#27272a", borderWidth: 1 },
          ]}
        >
          <Text style={[styles.title, isDark && { color: "#f4f4f5" }]}>
            {t("voice.analysisTitle")}
          </Text>

          <Text style={[styles.label, isDark && { color: "#a1a1aa" }]}>
            {t("voice.whatWeHeard")}
          </Text>
          <Text
            style={[
              styles.spokenText,
              isDark && { backgroundColor: "#27272a", color: "#e4e4e7" },
            ]}
          >
            {spokenText}
          </Text>

          {matchedFood ? (
            <View
              style={[
                styles.foodCard,
                isDark && {
                  backgroundColor: "rgba(6, 78, 59, 0.35)",
                  borderColor: "#065f46",
                },
              ]}
            >
              <Text style={[styles.foodName, isDark && { color: "#6ee7b7" }]}>
                {localizeFoodDisplayName(matchedFood, i18n.language)}
              </Text>
              <Text style={[styles.macros, isDark && { color: "#a7f3d0" }]}>
                {matchedFood.calories} {t("voice.calories")}
              </Text>
              <Text style={[styles.macros, isDark && { color: "#a7f3d0" }]}>
                {matchedFood.protein} {t("voice.protein")}
              </Text>
              <Text style={[styles.macros, isDark && { color: "#a7f3d0" }]}>
                {matchedFood.carbs} {t("voice.carbs")}
              </Text>
            </View>
          ) : (
            <Text style={styles.notFound}>{t("voice.notFound")}</Text>
          )}

          <View style={styles.actions}>
            <TouchableOpacity
              style={[
                styles.cancelBtn,
                isDark && { backgroundColor: "#27272a" },
              ]}
              onPress={onCancel}
              disabled={isSaving}
            >
              <Text style={[styles.btnText, isDark && { color: "#e4e4e7" }]}>
                {t("General.CANCEL")}
              </Text>
            </TouchableOpacity>

            {matchedFood && (
              <TouchableOpacity
                style={[styles.confirmBtn, isSaving && styles.disabledBtn]}
                onPress={() => onConfirm(matchedFood)}
                disabled={isSaving}
              >
                <Text style={styles.confirmText}>
                  {isSaving ? t("voice.saving") : t("General.CONFIRM")}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  container: { width: '85%', backgroundColor: '#fff', borderRadius: 16, padding: 20, elevation: 5 },
  title: { fontSize: 18, fontWeight: 'bold', marginBottom: 15, textAlign: 'center', color: '#1f2937' },
  label: { fontSize: 14, color: '#666', marginBottom: 5 },
  spokenText: { fontSize: 16, fontStyle: 'italic', marginBottom: 15, color: '#333', backgroundColor: '#f5f5f5', padding: 8, borderRadius: 8 },
  foodCard: { backgroundColor: '#f0fdf4', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#bbf7d0', marginBottom: 20 },
  foodName: { fontSize: 16, fontWeight: 'bold', color: '#166534', marginBottom: 5 },
  macros: { fontSize: 13, color: '#15803d' },
  notFound: { color: '#dc2626', textAlign: 'center', marginBottom: 20 },
  actions: { flexDirection: 'row', justifyContent: 'space-between' },
  cancelBtn: { flex: 1, padding: 12, backgroundColor: '#f3f4f6', borderRadius: 8, alignItems: 'center', marginEnd: 8 },
  confirmBtn: { flex: 1, padding: 12, backgroundColor: '#22c55e', borderRadius: 8, alignItems: 'center', marginStart: 8 },
  btnText: { color: '#374151', fontWeight: 'bold' },
  confirmText: { color: '#fff', fontWeight: 'bold' },
  disabledBtn: { opacity: 0.6 },
});