import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateOsaDistance,
  foldConfusables,
  hasInvisibleUnicode,
  checkPackageCandidate,
  extractInstallPackages,
  evaluateCommandForTyposquatting
} from "../src/features/dc-scan-guard/dc-typosquat-guard.ts";

test("calculateOsaDistance calculates restricted Damerau-Levenshtein correctly", () => {
  // Coincidencias exactas
  assert.equal(calculateOsaDistance("lodash", "lodash"), 0);

  // Sustitución simple
  assert.equal(calculateOsaDistance("lodash", "lodaeh"), 1);

  // Transposición adyacente (OSA)
  assert.equal(calculateOsaDistance("lodahs", "lodash"), 1);
  assert.equal(calculateOsaDistance("reavt", "react"), 1);

  // Inserción y eliminación
  assert.equal(calculateOsaDistance("lodaash", "lodash"), 1);
  assert.equal(calculateOsaDistance("lodsh", "lodash"), 1);
});

test("foldConfusables folds Cyrillic homoglyphs to ASCII Latin", () => {
  // 'а' cirílico (U+0430) vs 'a' latino
  const cyrillicA = "\u0430";
  assert.equal(foldConfusables(`re${cyrillicA}ct`), "react");

  // 'о' cirílico (U+043E) vs 'o' latino
  const cyrillicO = "\u043E";
  assert.equal(foldConfusables(`l${cyrillicO}dash`), "lodash");
});

test("hasInvisibleUnicode detects zero-width and bidi characters", () => {
  assert.equal(hasInvisibleUnicode("npm install lodash"), false);
  // Zero-width space (\u200B)
  assert.equal(hasInvisibleUnicode("npm install lod\u200Bash"), true);
  // Unicode Tag Block (\uE0001)
  assert.equal(hasInvisibleUnicode("npm i \uDB40\uDC01lodash"), true);
});

test("checkPackageCandidate blocks typosquats and allows legitimate packages", () => {
  // Legítimo
  assert.equal(checkPackageCandidate("lodash", "npm").block, false);
  assert.equal(checkPackageCandidate("react", "npm").block, false);
  assert.equal(checkPackageCandidate("express", "npm").block, false);

  // Typosquatting por transposición (lodahs -> lodash)
  const lodahs = checkPackageCandidate("lodahs", "npm");
  assert.equal(lodahs.block, true);
  assert.equal(lodahs.kind, "edit_distance");
  assert.equal(lodahs.matchedPopular, "lodash");

  // Homoglifo cirílico
  const homoglyph = checkPackageCandidate("re\u0430ct", "npm");
  assert.equal(homoglyph.block, true);
  assert.equal(homoglyph.kind, "homoglyph");

  // Combosquatting
  const combo = checkPackageCandidate("react-security-patch", "npm");
  assert.equal(combo.block, true);
  assert.equal(combo.kind, "combosquat");

  // Separatorless (react_router vs react-router)
  const sep = checkPackageCandidate("react_router", "npm");
  assert.equal(sep.block, true);
  assert.equal(sep.kind, "separator");
});

test("extractInstallPackages extracts targets across ecosystem syntaxes", () => {
  const cmd = "npm i lodahs; pip install reqeusts && cargo add tokioo";
  const packages = extractInstallPackages(cmd);

  assert.deepEqual(packages, [
    { ecosystem: "npm", package: "lodahs" },
    { ecosystem: "pypi", package: "reqeusts" },
    { ecosystem: "crates", package: "tokioo" }
  ]);
});

test("evaluateCommandForTyposquatting blocks suspicious shell commands", () => {
  // Comando benigno
  const clean = evaluateCommandForTyposquatting("npm install lodash express");
  assert.equal(clean.block, false);

  // Comando con typosquat
  const malicious = evaluateCommandForTyposquatting("npm install lodahs");
  assert.equal(malicious.block, true);
  assert.match(malicious.reason || "", /typosquatting detectado/);

  // Comando con subshell
  const subshell = evaluateCommandForTyposquatting("echo $(npm i lodahs)");
  assert.equal(subshell.block, true);

  // Comando con caracteres invisibles
  const invisible = evaluateCommandForTyposquatting("npm i lod\u200Bsh");
  assert.equal(invisible.block, true);
  assert.equal(invisible.kind, "invisible_unicode");
});
