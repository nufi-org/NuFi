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

export default defineConfig([
  expoConfig,
  {
    ignores: ["dist/**", "scripts/**"],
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
      "src/utils/voiceMealParser.ts",
      "src/utils/voiceMealParser/**",
      "src/utils/nutritionSystem/micronutrientsModel/loadScaling.ts",
      "src/utils/nutritionSystem/micronutrientsModel/loadScaling/**",
      "src/utils/__tests__/voiceMealParser.fuzz.test.ts",
      "src/utils/nutritionSystem/__tests__/loadScaling.invariants.test.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: INTERNAL_PARSER_SUBPATHS,
              message:
                "Import voiceMealParser symbols strictly via the public facade (@/src/utils/voiceMealParser).",
            },
            {
              group: INTERNAL_LOAD_SCALING_SUBPATHS,
              message:
                "Import loadScaling symbols strictly via the public facade (micronutrientsModel or micronutrientsModel/loadScaling).",
            },
          ],
        },
      ],
    },
  },
]);
