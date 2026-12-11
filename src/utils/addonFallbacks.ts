import type {
  AddonCatalogEntry,
  AddonDefinition,
  LoadedAddonCatalog,
} from "./addonManager";

export const FALLBACK_ADDON_CATALOG_ENTRIES: AddonCatalogEntry[] = [
  {
    id: "nutrition.keto",
    file: "addons/nutrition.keto.json",
    version: "1.0.0",
    deliveryTarget: "embedded_data",
    category: "nutrition",
    icon: "restaurant-outline",
    requiresNetwork: false,
  },
  {
    id: "daily_quote.offline",
    file: "addons/daily_quote.offline.json",
    version: "1.0.0",
    deliveryTarget: "standalone_widget",
    category: "wellness",
    icon: "chatbox-ellipses-outline",
    requiresNetwork: false,
  },
  {
    id: "weather.current",
    file: "addons/weather.current.json",
    version: "1.0.0",
    deliveryTarget: "standalone_widget",
    category: "utilities",
    icon: "partly-sunny-outline",
    requiresNetwork: true,
  },
];

export const FALLBACK_ADDON_DEFINITIONS: Record<string, AddonDefinition> = {
  "nutrition.keto": {
    schemaVersion: 1,
    id: "nutrition.keto",
    version: "1.0.0",
    category: "nutrition",
    domain: "nutrition",
    icon: "restaurant-outline",
    type: "data_pack",
    deliveryTarget: "embedded_data",
    requiresNetwork: false,
    targetScreens: ["nutrition"],
    translations: {
      en: {
        nutrition_keto: {
          title: "Keto Meal Pack",
          description:
            "A collection of {{count}} locally bundled keto meal ideas available offline.",
          mealCount: "{{count}} keto meals",
          meals: {
            avocado_egg_bowl: {
              name: "Avocado and egg bowl",
              serving: "2 eggs with 1/2 avocado",
            },
            chicken_caesar_salad: {
              name: "Chicken Caesar salad",
              serving: "120 g chicken with romaine and parmesan",
            },
            salmon_asparagus: {
              name: "Salmon with asparagus",
              serving: "150 g salmon with 100 g asparagus",
            },
            beef_zucchini_skillet: {
              name: "Beef and zucchini skillet",
              serving: "120 g beef with 150 g zucchini",
            },
            spinach_feta_omelet: {
              name: "Spinach and feta omelet",
              serving: "3 eggs with spinach and 30 g feta",
            },
            shrimp_cauliflower_rice: {
              name: "Shrimp with cauliflower rice",
              serving: "150 g shrimp with 150 g cauliflower rice",
            },
            turkey_lettuce_wraps: {
              name: "Turkey lettuce wraps",
              serving: "120 g turkey with 3 lettuce leaves",
            },
            lamb_chop_green_beans: {
              name: "Lamb chop with green beans",
              serving: "150 g lamb chop with 100 g green beans",
            },
            halloumi_greek_salad: {
              name: "Halloumi Greek salad",
              serving: "80 g halloumi with cucumber and olives",
            },
            chicken_coconut_curry: {
              name: "Coconut chicken curry",
              serving: "120 g chicken with coconut milk and cauliflower rice",
            },
          },
        },
      } as never,
      ar: {
        nutrition_keto: {
          title: "حزمة وجبات الكيتو",
          description:
            "مجموعة تضم {{count}} فكرة لوجبات كيتو محفوظة محليًا ومتاحة دون اتصال.",
          mealCount: "{{count}} وجبات كيتو",
          meals: {
            avocado_egg_bowl: {
              name: "وعاء الأفوكادو والبيض",
              serving: "بيضتان مع نصف حبة أفوكادو",
            },
            chicken_caesar_salad: {
              name: "سلطة سيزر بالدجاج",
              serving: "١٢٠ غ دجاج مع خس روماني وجبن بارميزان",
            },
            salmon_asparagus: {
              name: "سلمون مع الهليون",
              serving: "١٥٠ غ سلمون مع ١٠٠ غ هليون",
            },
            beef_zucchini_skillet: {
              name: "لحم بقري مع الكوسا",
              serving: "١٢٠ غ لحم بقري مع ١٥٠ غ كوسا",
            },
            spinach_feta_omelet: {
              name: "عجة السبانخ والفيتا",
              serving: "٣ بيضات مع السبانخ و٣٠ غ جبن فيتا",
            },
            shrimp_cauliflower_rice: {
              name: "روبيان مع أرز القرنبيط",
              serving: "١٥٠ غ روبيان مع ١٥٠ غ أرز القرنبيط",
            },
            turkey_lettuce_wraps: {
              name: "لفائف الديك الرومي بالخس",
              serving: "١٢٠ غ ديك رومي مع ٣ أوراق خس",
            },
            lamb_chop_green_beans: {
              name: "ريش لحم الضأن مع الفاصوليا الخضراء",
              serving: "١٥٠ غ ريش لحم ضأن مع ١٠٠ غ فاصوليا خضراء",
            },
            halloumi_greek_salad: {
              name: "سلطة يونانية بالحلوم",
              serving: "٨٠ غ جبن حلوم مع الخيار والزيتون",
            },
            chicken_coconut_curry: {
              name: "كاري الدجاج بحليب جوز الهند",
              serving: "١٢٠ غ دجاج مع حليب جوز الهند وأرز القرنبيط",
            },
          },
        },
      } as never,
    },
    config: {
      meals: [
        {
          id: "avocado_egg_bowl",
          translationKey: "nutrition_keto.meals.avocado_egg_bowl",
          calories: 420,
          protein: 19,
          carbs: 9,
          fat: 35,
        },
        {
          id: "chicken_caesar_salad",
          translationKey: "nutrition_keto.meals.chicken_caesar_salad",
          calories: 480,
          protein: 38,
          carbs: 8,
          fat: 32,
        },
        {
          id: "salmon_asparagus",
          translationKey: "nutrition_keto.meals.salmon_asparagus",
          calories: 430,
          protein: 35,
          carbs: 7,
          fat: 29,
        },
        {
          id: "beef_zucchini_skillet",
          translationKey: "nutrition_keto.meals.beef_zucchini_skillet",
          calories: 510,
          protein: 32,
          carbs: 10,
          fat: 38,
        },
        {
          id: "spinach_feta_omelet",
          translationKey: "nutrition_keto.meals.spinach_feta_omelet",
          calories: 390,
          protein: 24,
          carbs: 6,
          fat: 30,
        },
        {
          id: "shrimp_cauliflower_rice",
          translationKey: "nutrition_keto.meals.shrimp_cauliflower_rice",
          calories: 360,
          protein: 34,
          carbs: 12,
          fat: 19,
        },
        {
          id: "turkey_lettuce_wraps",
          translationKey: "nutrition_keto.meals.turkey_lettuce_wraps",
          calories: 330,
          protein: 31,
          carbs: 5,
          fat: 20,
        },
        {
          id: "lamb_chop_green_beans",
          translationKey: "nutrition_keto.meals.lamb_chop_green_beans",
          calories: 470,
          protein: 36,
          carbs: 9,
          fat: 32,
        },
        {
          id: "halloumi_greek_salad",
          translationKey: "nutrition_keto.meals.halloumi_greek_salad",
          calories: 410,
          protein: 22,
          carbs: 11,
          fat: 31,
        },
        {
          id: "chicken_coconut_curry",
          translationKey: "nutrition_keto.meals.chicken_coconut_curry",
          calories: 520,
          protein: 37,
          carbs: 10,
          fat: 37,
        },
      ],
    },
  },
  "daily_quote.offline": {
    schemaVersion: 1,
    id: "daily_quote.offline",
    version: "1.0.0",
    category: "wellness",
    icon: "chatbox-ellipses-outline",
    type: "builtin_component",
    deliveryTarget: "standalone_widget",
    requiresNetwork: false,
    targetScreens: ["home"],
    defaultScreen: "home",
    defaultSize: "compact",
    supportedSizes: ["compact", "half"],
    translations: {
      en: {
        daily_quote_offline: {
          title: "Quote of the Day",
          description:
            "A daily thought from a collection of {{count}} quotes bundled for offline use.",
          quotes: {
            small_steps: {
              text: "Small steps still move you forward.",
              author: "NuFi",
            },
            make_room: {
              text: "Make room for what helps you grow.",
              author: "NuFi",
            },
            begin_again: {
              text: "A fresh start can begin with one kind choice.",
              author: "NuFi",
            },
            steady_care: {
              text: "Steady care is a quiet form of strength.",
              author: "NuFi",
            },
            listen_first: {
              text: "Listen closely; good ideas often arrive softly.",
              author: "NuFi",
            },
            patience_progress: {
              text: "Patience gives progress room to take root.",
              author: "NuFi",
            },
            share_light: {
              text: "Share a little light, and the path feels brighter.",
              author: "NuFi",
            },
            choose_presence: {
              text: "Be present for the good already here.",
              author: "NuFi",
            },
            learn_gently: {
              text: "You can learn something without being hard on yourself.",
              author: "NuFi",
            },
            rest_matters: {
              text: "Rest is part of the work, too.",
              author: "NuFi",
            },
          },
        },
      } as never,
      ar: {
        daily_quote_offline: {
          title: "اقتباس اليوم",
          description:
            "فكرة يومية من مجموعة تضم {{count}} اقتباسًا محفوظة للاستخدام دون اتصال.",
          quotes: {
            small_steps: {
              text: "حتى الخطوات الصغيرة تمضي بك إلى الأمام.",
              author: "NuFi",
            },
            make_room: {
              text: "اترك مساحة لما يساعدك على النمو.",
              author: "NuFi",
            },
            begin_again: {
              text: "قد تبدأ بداية جديدة باختيار لطيف واحد.",
              author: "NuFi",
            },
            steady_care: {
              text: "الاهتمام المستمر شكل هادئ من القوة.",
              author: "NuFi",
            },
            listen_first: {
              text: "أصغِ جيدًا؛ فكثيرًا ما تأتي الأفكار الجيدة بهدوء.",
              author: "NuFi",
            },
            patience_progress: {
              text: "يمنح الصبر التقدم فرصةً كي يترسخ.",
              author: "NuFi",
            },
            share_light: {
              text: "شارك شيئًا من النور، فيزداد الطريق إشراقًا.",
              author: "NuFi",
            },
            choose_presence: {
              text: "كن حاضرًا للخير الموجود حولك.",
              author: "NuFi",
            },
            learn_gently: {
              text: "يمكنك التعلم دون أن تقسو على نفسك.",
              author: "NuFi",
            },
            rest_matters: {
              text: "الراحة جزء من العمل أيضًا.",
              author: "NuFi",
            },
          },
        },
      } as never,
    },
    config: {
      contentSource: "bundled",
      quotes: [
        {
          id: "small_steps",
          translationKey: "daily_quote_offline.quotes.small_steps",
        },
        {
          id: "make_room",
          translationKey: "daily_quote_offline.quotes.make_room",
        },
        {
          id: "begin_again",
          translationKey: "daily_quote_offline.quotes.begin_again",
        },
        {
          id: "steady_care",
          translationKey: "daily_quote_offline.quotes.steady_care",
        },
        {
          id: "listen_first",
          translationKey: "daily_quote_offline.quotes.listen_first",
        },
        {
          id: "patience_progress",
          translationKey: "daily_quote_offline.quotes.patience_progress",
        },
        {
          id: "share_light",
          translationKey: "daily_quote_offline.quotes.share_light",
        },
        {
          id: "choose_presence",
          translationKey: "daily_quote_offline.quotes.choose_presence",
        },
        {
          id: "learn_gently",
          translationKey: "daily_quote_offline.quotes.learn_gently",
        },
        {
          id: "rest_matters",
          translationKey: "daily_quote_offline.quotes.rest_matters",
        },
      ],
    },
  },
  "weather.current": {
    schemaVersion: 1,
    id: "weather.current",
    version: "1.0.0",
    category: "utilities",
    icon: "partly-sunny-outline",
    type: "dynamic_card",
    deliveryTarget: "standalone_widget",
    requiresNetwork: true,
    targetScreens: ["home"],
    defaultScreen: "home",
    defaultSize: "half",
    supportedSizes: ["compact", "half", "full"],
    translations: {
      en: {
        weather_current: {
          title: "Current Weather",
          description: "Current conditions for {{city}}.",
          temperature: "Temperature",
          humidity: "Humidity",
          windSpeed: "Wind speed",
          refreshing: "Refreshing weather…",
          internetRequired: "An internet connection is required.",
        },
      } as never,
      ar: {
        weather_current: {
          title: "الطقس الحالي",
          description: "حالة الطقس الحالية في {{city}}.",
          temperature: "درجة الحرارة",
          humidity: "الرطوبة",
          windSpeed: "سرعة الرياح",
          refreshing: "جارٍ تحديث الطقس…",
          internetRequired: "يتطلب اتصالاً بالإنترنت.",
        },
      } as never,
    },
    config: {
      endpoint: "https://api.open-meteo.com/v1/forecast",
      city: "Cairo",
      latitude: 30.0444,
      longitude: 31.2357,
      unit: "celsius",
      refreshIntervalMinutes: 30,
      queryParams: {
        latitude: 30.0444,
        longitude: 31.2357,
        current: "temperature_2m,relative_humidity_2m,wind_speed_10m",
        temperature_unit: "celsius",
        wind_speed_unit: "kmh",
      },
    },
  },
};

export const getFallbackAddonCatalog = (): LoadedAddonCatalog => ({
  entries: FALLBACK_ADDON_CATALOG_ENTRIES.map((entry) => ({ ...entry })),
  source: "cache",
  cachedAt: 0,
});

export const getFallbackAddonDefinition = (
  addonId: string,
): AddonDefinition | undefined => FALLBACK_ADDON_DEFINITIONS[addonId];
