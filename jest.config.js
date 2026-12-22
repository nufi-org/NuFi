module.exports = {
  preset: "jest-expo",
  testPathIgnorePatterns: ["/node_modules/", "\\.node-test\\.ts$"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
    "^react-native-mmkv$": "<rootDir>/__mocks__/react-native-mmkv.js",
  },
};
