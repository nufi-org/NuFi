const preset = require("jest-expo/jest-preset");

module.exports = {
  preset: "jest-expo",
  setupFiles: ["<rootDir>/jest.setup.js"],
  testPathIgnorePatterns: ["/node_modules/", "\\.node-test\\.ts$", "\\.nodetest\\.mjs$"],
  moduleNameMapper: {
    "^@expo/vector-icons/(Ionicons|MaterialIcons)$":
      "<rootDir>/__mocks__/vector-icons/$1.js",
    "^@/(.*)$": "<rootDir>/$1",
    "^react-native-mmkv$": "<rootDir>/__mocks__/react-native-mmkv.js",
  },
  transform: {
    ...preset.transform,
    "^.+\\.mjs$": preset.transform["\\.[jt]sx?$"],
  },
};
