const { packageJest } = require("../../jest.preset.cjs");

const config = packageJest("adr-fitness", __dirname);
// Engine must not resolve @example packages.
delete config.moduleNameMapper["^@example/model$"];
module.exports = config;
