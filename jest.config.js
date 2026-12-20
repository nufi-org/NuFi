module.exports = {
  preset: "jest-expo",
  testPathIgnorePatterns: ["/node_modules/", "\\.node-test\\.ts$"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
  },
};
