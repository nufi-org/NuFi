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
  ADDON_CATALOG_URL,
  downloadAddon,
  fetchAddonDefinition,
  getInstalledAddons,
  parseAddonCatalog,
  removeAddon,
} from "../../utils/addonManager";
import type { AddonDefinition, InstalledAddon } from "../../utils/addonManager";
import { useTranslation } from "react-i18next";

type StoreAddon = AddonDefinition & { file?: string };

const getLocalizedText = (addon: AddonDefinition, language: string) => {
  const translations = addon.translations ?? {};
  const languageCode = language.toLowerCase().split("-")[0];
  const candidates = [
    translations[language],
    translations[languageCode],
    translations.en,
    translations.ar,
    ...Object.values(translations),
  ].filter((translation) => translation !== undefined);

  return {
    title:
      candidates.find((translation) => translation.title)?.title ?? addon.id,
    description:
      candidates.find((translation) => translation.description)?.description ??
      "",
  };
};

export default function AddonsStoreScreen() {
  const { t, i18n } = useTranslation();
  const [addons, setAddons] = useState<StoreAddon[]>([]);
  const [installed, setInstalled] = useState<Record<string, InstalledAddon>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<{ [key: string]: number }>({});

  const fetchCatalog = async () => {
    try {
      const response = await fetch(ADDON_CATALOG_URL);
      if (!response.ok) {
        throw new Error("CATALOG_REQUEST_FAILED");
      }
      const entries = parseAddonCatalog(await response.json());
      const results = await Promise.allSettled(
        entries.map(async (entry) => ({
          ...(await fetchAddonDefinition(entry)),
          file: entry.file,
        })),
      );
      const loadedAddons = results.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );
      setAddons(loadedAddons);

      const failures = results.filter((result) => result.status === "rejected");
      if (failures.length > 0) {
        console.error("Some addon definitions could not be loaded:", failures);
        Alert.alert(
          t("addonsStore.error_title"),
          t("addonsStore.failed_load_addon"),
        );
      }
    } catch (error) {
      console.error("Could not load the addons catalog:", error);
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

  const handleDownload = async (item: StoreAddon) => {
    try {
      if (!item.file) {
        throw new Error("ADDON_FILE_MISSING");
      }
      setProgress((prev) => ({ ...prev, [item.id]: 0 }));
      await downloadAddon(item.id, item.file, (p) => {
        setProgress((prev) => ({ ...prev, [item.id]: p }));
      });
      setProgress((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      await loadInstalledStatus();
      const { title } = getLocalizedText(
        item,
        i18n.resolvedLanguage ?? i18n.language,
      );
      Alert.alert(
        t("addonsStore.success_title"),
        `${title} ${t("addonsStore.download_success")}`,
      );
    } catch (error) {
      setProgress((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      console.error(`Could not install addon ${item.id}:`, error);
      Alert.alert(
        t("addonsStore.error_title"),
        t("addonsStore.download_failed"),
      );
    }
  };

  const handleDelete = async (item: StoreAddon) => {
    if (installed[item.id]) {
      await removeAddon(item.id, installed[item.id].localUri);
      await loadInstalledStatus();
      Alert.alert(
        t("addonsStore.delete_title"),
        t("addonsStore.addon_removed"),
      );
    }
  };

  const visibleAddons: StoreAddon[] = addons.map((item) => {
    const installedAddon = installed[item.id]?.addon;
    return installedAddon ? { ...installedAddon, file: item.file } : item;
  });
  const visibleIds = new Set(visibleAddons.map((item) => item.id));
  Object.entries(installed).forEach(([id, status]) => {
    if (status.installed && status.addon && !visibleIds.has(id)) {
      visibleAddons.push({ ...status.addon, file: status.file });
    }
  });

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
        data={visibleAddons}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const isInstalled = installed[item.id]?.installed;
          const currentProgress = progress[item.id];
          const addonText = getLocalizedText(
            item,
            i18n.resolvedLanguage ?? i18n.language,
          );

          return (
            <View style={styles.card}>
              <Text style={styles.title}>{addonText.title}</Text>
              {addonText.description ? (
                <Text style={styles.desc}>{addonText.description}</Text>
              ) : null}
              <Text style={styles.networkRequirement}>
                {item.requiresNetwork
                  ? t("addonsStore.requires_network")
                  : t("addonsStore.works_offline")}
              </Text>

              {isInstalled ? (
                <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(item)}>
                  <Text style={styles.btnText}>
                    {t("addonsStore.delete_btn")}
                  </Text>
                </TouchableOpacity>
              ) : currentProgress !== undefined ? (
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
  networkRequirement: { color: '#ff9800', fontSize: 12, marginBottom: 10 },
  downloadBtn: { backgroundColor: '#4CAF50', padding: 10, borderRadius: 8, alignItems: 'center' },
  deleteBtn: { backgroundColor: '#f44336', padding: 10, borderRadius: 8, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: 'bold' },
  progressText: { color: '#ff9800', textAlign: 'center', fontWeight: 'bold' },
});
