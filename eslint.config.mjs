import expoConfig from "eslint-config-expo/flat.js";
import formatjs from "eslint-plugin-formatjs";
import { defineConfig } from "eslint/config";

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
]);
