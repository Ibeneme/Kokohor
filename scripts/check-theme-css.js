// Fails when a colour in global.css differs from src/theme/tokens.ts. Run: node scripts/check-theme-css.js
const fs = require("fs");
const assert = require("assert");

const tokens = fs.readFileSync("src/theme/tokens.ts", "utf8");
const css = fs.readFileSync("global.css", "utf8");
const provider = fs.readFileSync("src/contexts/ThemeProvider.tsx", "utf8");
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const pairs = (text) =>
  Object.fromEntries([...text.matchAll(/(\w+): "([#r][^"]+)"/g)].map(([, k, v]) => [kebab(k), v]));
const fromTokens = (name) => pairs(tokens.split(`${name}: ThemeColors = {`)[1].split("\n};")[0]);
const fromCss = (block) =>
  Object.fromEntries([...css.split(`\n${block} {`)[1].split("\n}")[0].matchAll(/--color-([\w-]+): ([^;]+);/g)].map(([, k, v]) => [k, v]));

assert.deepStrictEqual(fromCss("@theme"), fromTokens("lightColors"));
assert.deepStrictEqual(fromCss(".theme-dark"), fromTokens("darkColors"));
assert.deepStrictEqual(fromCss(".theme-web"), pairs(provider.match(/THEMES\.light, \{(.*?)\}/)[1]));
console.log("global.css matches the theme tokens");
