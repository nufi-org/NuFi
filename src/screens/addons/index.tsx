import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";
import {
  downloadAddon,
  getInstalledAddons,
  removeAddon,
} from "../../utils/addonManager";
import { useTranslation } from "react-i18next";

interface Addon {
  id: string;
  title: string;
  description: string;
  sizeMB: number;
  downloadUrl: string;
}

export default function AddonsStoreScreen() {
  const { t } = useTranslation();
  const [addons, setAddons] = useState<Addon[]>([]);
  const [installed, setInstalled] = useState<
    Record<string, { installed: boolean; localUri: string }>
  >({});
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<{ [key: string]: number }>({});

  const fetchCatalog = async () => {
    try {
      const response = await fetch(
        "https://omarpatef2001-pixel.github.io/nufi-addons-store/catalog.json",
      );
      if (!response.ok) {
        throw new Error("CATALOG_REQUEST_FAILED");
      }
      const data = await response.json();
      if (!Array.isArray(data.addons)) {
        throw new Error("INVALID_ADDONS_CATALOG");
      }
      setAddons(data.addons);
    } catch {
      Alert.alert(
        t("addonsStore.error_title"),
        t("addonsStore.failed_load_store"),
      );
    } finally {
      setLoading(false);
    }
  };

  const loadInstalledStatus = async () => {
    const status = await getInstalledAddons();
    setInstalled(status);
  };

  useEffect(() => {
    // The catalog and installed state are loaded asynchronously on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchCatalog();
    loadInstalledStatus();
    // The loaders are stable for the lifetime of this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDownload = async (item: Addon) => {
    try {
      setProgress(prev => ({ ...prev, [item.id]: 0 }));
      await downloadAddon(
        item.id,
        item.downloadUrl,
        `${item.id}.json`,
        (p) => {
          setProgress(prev => ({ ...prev, [item.id]: p }));
        }
      );
      await loadInstalledStatus();
      Alert.alert(
        t("addonsStore.success_title"),
        `${item.title} ${t("addonsStore.download_success")}`,
      );
    } catch {
      Alert.alert(
        t("addonsStore.error_title"),
        t("addonsStore.download_failed"),
      );
    }
  };

  const handleDelete = async (item: Addon) => {
    if (installed[item.id]) {
      await removeAddon(item.id, installed[item.id].localUri);
      await loadInstalledStatus();
      Alert.alert(
        t("addonsStore.delete_title"),
        t("addonsStore.addon_removed"),
      );
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#4CAF50" />
        <Text style={styles.loadingText}>
          {t("addonsStore.loading_store")}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.headerTitle}>{t("addonsStore.title")}</Text>
      <FlatList
        data={addons}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const isInstalled = installed[item.id]?.installed;
          const currentProgress = progress[item.id];

          return (
            <View style={styles.card}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.desc}>{item.description}</Text>
              <Text style={styles.size}>
                {t("addonsStore.size_display", { size: item.sizeMB })}
              </Text>

              {isInstalled ? (
                <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(item)}>
                  <Text style={styles.btnText}>
                    {t("addonsStore.delete_btn")}
                  </Text>
                </TouchableOpacity>
              ) : currentProgress !== undefined && currentProgress < 100 ? (
                <Text style={styles.progressText}>
                  {t("addonsStore.progress_display", {
                    progress: currentProgress,
                  })}
                </Text>
              ) : (
                <TouchableOpacity style={styles.downloadBtn} onPress={() => handleDownload(item)}>
                  <Text style={styles.btnText}>
                    {t("addonsStore.download_btn")}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#121212', padding: 16 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#121212' },
  loadingText: { color: '#fff', marginTop: 10 },
  headerTitle: { fontSize: 22, fontWeight: 'bold', color: '#fff', marginBottom: 20, textAlign: 'center' },
  card: { backgroundColor: '#1e1e1e', padding: 16, borderRadius: 12, marginBottom: 15 },
  title: { fontSize: 18, fontWeight: 'bold', color: '#fff', marginBottom: 5 },
  desc: { color: '#aaa', fontSize: 14, marginBottom: 10 },
  size: { color: '#888', fontSize: 12, marginBottom: 10 },
  downloadBtn: { backgroundColor: '#4CAF50', padding: 10, borderRadius: 8, alignItems: 'center' },
  deleteBtn: { backgroundColor: '#f44336', padding: 10, borderRadius: 8, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: 'bold' },
  progressText: { color: '#ff9800', textAlign: 'center', fontWeight: 'bold' },
});