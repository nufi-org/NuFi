const preset = require("jest-expo/jest-preset");

module.exports = {
  preset: "jest-expo",
  setupFiles: ["<rootDir>/jest.setup.js"],
  testPathIgnorePatterns: ["/node_modules/", "\\.node-test\\.ts$"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
    "^react-native-mmkv$": "<rootDir>/__mocks__/react-native-mmkv.js",
  },
  transform: {
    ...preset.transform,
    "^.+\\.mjs$": preset.transform["\\.[jt]sx?$"],
  },
};
