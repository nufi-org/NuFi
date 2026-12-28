import expoConfig from "eslint-config-expo/flat.js";
import formatjs from "eslint-plugin-formatjs";
import { defineConfig } from "eslint/config";

const INTERNAL_PARSER_SUBPATHS = [
  "**/voiceMealParser/*",
  "**/voiceMealParser/**",
  "@/src/utils/voiceMealParser/*",
  "@/src/utils/voiceMealParser/**",
];

const INTERNAL_LOAD_SCALING_SUBPATHS = [
  "**/micronutrientsModel/loadScaling/*",
  "**/micronutrientsModel/loadScaling/**",
  "@/src/utils/nutritionSystem/micronutrientsModel/loadScaling/*",
  "@/src/utils/nutritionSystem/micronutrientsModel/loadScaling/**",
];

const INTERNAL_NUTRITION_SYSTEM_SUBPATHS = [
  "@/src/screens/nutritionSystem/shared/*",
  "@/src/screens/nutritionSystem/shared/**",
  "@/src/screens/nutritionSystem/components/formControls/*",
  "@/src/screens/nutritionSystem/components/formControls/**",
  "@/src/screens/nutritionSystem/components/schedule/*",
  "@/src/screens/nutritionSystem/components/schedule/**",
  "@/src/screens/nutritionSystem/components/recommendedTier/*",
  "@/src/screens/nutritionSystem/components/recommendedTier/**",
  "@/src/screens/nutritionSystem/components/physiology/*",
  "@/src/screens/nutritionSystem/components/physiology/**",
  "@/src/screens/nutritionSystem/components/screenChrome/*",
  "@/src/screens/nutritionSystem/components/screenChrome/**",
];

const INTERNAL_COMPONENT_SUBPATHS = [
  "@/src/components/DailyTips/*",
  "@/src/components/Overview/*",
  "@/src/components/AIRecommendation/*",
  "@/src/components/FoodListItem/!(macroVisuals)*",
  "@/src/components/VoicePreviewModal/!(VoiceUndoToast)*",
];

const PARSER_RESTRICTED_PATTERN = {
  group: INTERNAL_PARSER_SUBPATHS,
  message:
    "Import voiceMealParser symbols strictly via the public facade (@/src/utils/voiceMealParser).",
};

const LOAD_SCALING_RESTRICTED_PATTERN = {
  group: INTERNAL_LOAD_SCALING_SUBPATHS,
  message:
    "Import loadScaling symbols strictly via the public facade (micronutrientsModel or micronutrientsModel/loadScaling).",
};

const NUTRITION_SYSTEM_RESTRICTED_PATTERN = {
  group: INTERNAL_NUTRITION_SYSTEM_SUBPATHS,
  message:
    "Import nutritionSystem via its public entry (@/src/screens/nutritionSystem) or FormControls facade.",
};

const COMPONENT_RESTRICTED_PATTERN = {
  group: INTERNAL_COMPONENT_SUBPATHS,
  message:
    "Import refactored component modules via their public entry (@/src/components/<Name>) or documented public subpaths (FoodListItem/macroVisuals, VoicePreviewModal/VoiceUndoToast).",
};

const PARSER_ALLOWLIST = [
  "src/utils/voiceMealParser.ts",
  "src/utils/voiceMealParser/**",
  "src/utils/__tests__/voiceMealParser.fuzz.test.ts",
];

const LOAD_SCALING_ALLOWLIST = [
  "src/utils/nutritionSystem/micronutrientsModel/loadScaling.ts",
  "src/utils/nutritionSystem/micronutrientsModel/loadScaling/**",
  "src/utils/nutritionSystem/__tests__/loadScaling.invariants.test.ts",
];

const NUTRITION_SYSTEM_ALLOWLIST = ["src/screens/nutritionSystem/**"];

const COMPONENT_ALLOWLIST = [
  "src/components/DailyTips/**",
  "src/components/VoicePreviewModal/**",
  "src/components/Overview/**",
  "src/components/FoodListItem/**",
  "src/components/AIRecommendation/**",
];

export default defineConfig([
  expoConfig,
  {
    ignores: ["dist/**", "scripts/**", "public/nutrition-ocr/**"],
  },
  {
    files: ["__mocks__/**/*.js"],
    languageOptions: {
      globals: {
        jest: "readonly",
      },
    },
  },
  {
    plugins: {
      formatjs,
    },
    settings: {
      // إعدادات محلل مسارات TypeScript لحل مشكلة الاستيراد الوهمي
      "import/resolver": {
        typescript: {
          alwaysTryTypes: true,
          project: "./tsconfig.json",
        },
        node: {
          extensions: [".js", ".jsx", ".ts", ".tsx"],
        },
      },
    },
    rules: {
      "formatjs/no-literal-string-in-jsx": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      ...PARSER_ALLOWLIST,
      ...LOAD_SCALING_ALLOWLIST,
      ...NUTRITION_SYSTEM_ALLOWLIST,
      ...COMPONENT_ALLOWLIST,
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            PARSER_RESTRICTED_PATTERN,
            LOAD_SCALING_RESTRICTED_PATTERN,
            NUTRITION_SYSTEM_RESTRICTED_PATTERN,
            COMPONENT_RESTRICTED_PATTERN,
          ],
        },
      ],
    },
  },
  {
    files: PARSER_ALLOWLIST,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            LOAD_SCALING_RESTRICTED_PATTERN,
            NUTRITION_SYSTEM_RESTRICTED_PATTERN,
            COMPONENT_RESTRICTED_PATTERN,
          ],
        },
      ],
    },
  },
  {
    files: LOAD_SCALING_ALLOWLIST,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            PARSER_RESTRICTED_PATTERN,
            NUTRITION_SYSTEM_RESTRICTED_PATTERN,
            COMPONENT_RESTRICTED_PATTERN,
          ],
        },
      ],
    },
  },
  {
    files: NUTRITION_SYSTEM_ALLOWLIST,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            PARSER_RESTRICTED_PATTERN,
            LOAD_SCALING_RESTRICTED_PATTERN,
            COMPONENT_RESTRICTED_PATTERN,
          ],
        },
      ],
    },
  },
  {
    files: COMPONENT_ALLOWLIST,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            PARSER_RESTRICTED_PATTERN,
            LOAD_SCALING_RESTRICTED_PATTERN,
            NUTRITION_SYSTEM_RESTRICTED_PATTERN,
          ],
        },
      ],
    },
  },
]);
