/** @type {import('jest').Config} */
module.exports = {
  displayName: "adr-fitness",
  rootDir: __dirname,
  testEnvironment: "node",
  extensionsToTreatAsEsm: [".ts"],
  transform: {
    "^.+\\.ts$": [
      "ts-jest",
      {
        useESM: true,
        tsconfig: `${__dirname}/tsconfig.spec.json`,
      },
    ],
  },
  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },
  modulePathIgnorePatterns: ["<rootDir>/fixtures"],
};
