import expoConfig from "eslint-config-expo/flat.js";
import formatjs from "eslint-plugin-formatjs";
import reactCompiler from "eslint-plugin-react-compiler";
import { defineConfig } from "eslint/config";

export default defineConfig([
  expoConfig,
  {
    ignores: ["dist/**"],
  },
  {
    plugins: {
      formatjs,
      "react-compiler": reactCompiler,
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
      "react-compiler/react-compiler": "error",
    },
  },
]);
