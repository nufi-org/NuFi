import expoConfig from "eslint-config-expo/flat.js";
import formatjs from "eslint-plugin-formatjs";
import reactCompiler from "eslint-plugin-react-compiler";
import { defineConfig } from "eslint/config";

export default defineConfig([
  expoConfig,
  {
    plugins: {
      formatjs,
      "react-compiler": reactCompiler,
    },
    rules: {
      "formatjs/no-literal-string-in-jsx": "error",
      "react-compiler/react-compiler": "error",
    },
  },
]);
