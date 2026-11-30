// Prüft die gebaute Oberfläche auf nicht definierte Namen (no-undef): Ein vergessener Name wirft erst zur Laufzeit,
// und dann nur in dem einen Ablauf, der ihn braucht. Läuft in der CI („Keine undefinierten Namen“, .github/workflows/ci.yml).
const globals = require('globals');
// in a1_core.js per Object.defineProperty(globalThis, …) angelegt, je nach Sprache
const FROM_CORE = { MONTHS: 'readonly', MONTHS_SHORT: 'readonly', WD2: 'readonly' };
module.exports = [{
  files: ['**/*.js'],
  languageOptions: { ecmaVersion: 2023, sourceType: 'script', globals: { ...globals.browser, ...FROM_CORE } },
  rules: { 'no-undef': 'error' },
}];
