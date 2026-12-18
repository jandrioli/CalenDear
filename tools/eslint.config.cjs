// Checks the built app for undefined names (no-undef): a forgotten name only throws at runtime, and then only in
// the one flow that needs it. Runs in CI ("No undefined names", .github/workflows/ci.yml).
const globals = require('globals');
// created in a1_core.js via Object.defineProperty(globalThis, …), depending on the language
const FROM_CORE = { MONTHS: 'readonly', MONTHS_SHORT: 'readonly', WD2: 'readonly' };
module.exports = [{
  files: ['**/*.js'],
  languageOptions: { ecmaVersion: 2023, sourceType: 'script', globals: { ...globals.browser, ...FROM_CORE } },
  rules: { 'no-undef': 'error' },
}];
