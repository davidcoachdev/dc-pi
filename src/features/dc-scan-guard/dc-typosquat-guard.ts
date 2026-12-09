/**
 * dc-typosquat-guard.ts
 *
 * Módulo nativo en TypeScript para la detección determinista de typosquatting,
 * homoglifos Unicode, combosquatting y secuencias esteganográficas/invisibles
 * en comandos de instalación de paquetes interceptados por dc-pi.
 *
 * Lógica pura, cero dependencias externas, ejecución sub-milisegundo en memoria.
 */

export interface TyposquatDecision {
  block: boolean;
  reason?: string;
  target?: string;
  matchedPopular?: string;
  kind?: "homoglyph" | "separator" | "combosquat" | "reversed" | "edit_distance" | "invisible_unicode";
}

// 1. Diccionarios de paquetes de alto valor / frecuentemente suplantados
const POPULAR_PACKAGES: Record<string, string[]> = {
  npm: [
    "react", "react-dom", "react-router", "react-router-dom", "redux", "@reduxjs/toolkit",
    "lodash", "underscore", "axios", "express", "next", "vue", "vuex", "nuxt",
    "@angular/core", "@angular/common", "@angular/cli", "rxjs", "svelte", "solid-js",
    "typescript", "ts-node", "vite", "webpack", "rollup", "esbuild", "@swc/core",
    "eslint", "prettier", "jest", "vitest", "mocha", "chai", "cypress", "playwright",
    "puppeteer", "@testing-library/react", "moment", "dayjs", "date-fns", "uuid",
    "nanoid", "validator", "zod", "yup", "joi", "ajv", "chalk", "commander",
    "dotenv", "cors", "body-parser", "nodemon", "socket.io", "mongoose", "prisma",
    "cross-env", "rimraf", "glob", "fs-extra", "semver", "fast-glob", "chokidar"
  ],
  pypi: [
    "requests", "urllib3", "numpy", "pandas", "scipy", "scikit-learn", "torch",
    "tensorflow", "keras", "django", "flask", "fastapi", "pydantic", "sqlalchemy",
    "pytest", "black", "flake8", "mypy", "celery", "redis", "alembic", "httpx",
    "aiohttp", "boto3", "cryptography", "pillow", "beautifulsoup4", "matplotlib"
  ],
  crates: [
    "serde", "serde_json", "tokio", "axum", "actix-web", "reqwest", "clap", "anyhow",
    "thiserror", "tracing", "log", "rand", "syn", "quote", "regex", "chrono", "uuid"
  ]
};

// 2. Tabla de plegado de homoglifos Unicode (Cirílico, Griego, etc. -> Latino ASCII)
const CONFUSABLE_MAP: Record<string, string> = {
  // Cirílico
  "а": "a", "А": "a", "в": "b", "В": "b", "с": "c", "С": "c", "е": "e", "Е": "e",
  "і": "i", "І": "i", "ј": "j", "Ј": "j", "к": "k", "К": "k", "м": "m", "М": "m",
  "о": "o", "О": "o", "р": "p", "Р": "p", "ѕ": "s", "Ѕ": "s", "т": "t", "Т": "t",
  "х": "x", "Х": "x", "у": "y", "У": "y",
  // Griego
  "α": "a", "Α": "a", "β": "b", "Β": "b", "ε": "e", "Ε": "e", "η": "h", "Η": "h",
  "ι": "i", "Ι": "i", "κ": "k", "Κ": "k", "ο": "o", "Ο": "o", "ρ": "p", "Ρ": "p",
  "τ": "t", "Τ": "t", "υ": "u", "Υ": "u", "χ": "x", "Χ": "x"
};

// 3. Expresión regular para caracteres Unicode invisibles, de control bidi y bloque Tag
const INVISIBLE_UNICODE_REGEX = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\u2800\u3164\uFE00-\uFE0F\uFEFF\uFFA0]|\uD83C[\uDDE6-\uDDFF]|[\uDB40-\uDB43][\uDC00-\uDFFF]/;

export function hasInvisibleUnicode(input: string): boolean {
  return INVISIBLE_UNICODE_REGEX.test(input);
}

export function foldConfusables(input: string): string {
  let out = "";
  for (const ch of input) {
    out += CONFUSABLE_MAP[ch] || ch;
  }
  return out.toLowerCase();
}

export function separatorless(input: string): string {
  return input.toLowerCase().replace(/[-_.]/g, "");
}

/**
 * Distancia Optimal String Alignment (OSA / Restricted Damerau-Levenshtein).
 * Penaliza inserciones, eliminaciones, sustituciones y transposiciones adyacentes con costo 1.
 */
export function calculateOsaDistance(source: string, target: string): number {
  const s = Array.from(source);
  const t = Array.from(target);
  const slen = s.length;
  const tlen = t.length;

  if (slen === 0) return tlen;
  if (tlen === 0) return slen;

  const d: number[][] = Array.from({ length: slen + 1 }, () => new Array(tlen + 1).fill(0));

  for (let i = 0; i <= slen; i++) d[i][0] = i;
  for (let j = 0; j <= tlen; j++) d[0][j] = j;

  for (let i = 1; i <= slen; i++) {
    for (let j = 1; j <= tlen; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,      // Eliminación
        d[i][j - 1] + 1,      // Inserción
        d[i - 1][j - 1] + cost // Sustitución
      );

      // Transposición adyacente (OSA)
      if (
        i > 1 &&
        j > 1 &&
        s[i - 1] === t[j - 2] &&
        s[i - 2] === t[j - 1]
      ) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }

  return d[slen][tlen];
}

/**
 * Normaliza nombres de paquetes para búsqueda: extrae scopes (`@org/pkg` -> `pkg`),
 * descarta versiones (`pkg@1.0.0` -> `pkg`), etc.
 */
export function normalizePackageToken(token: string): { cleanName: string; raw: string } {
  let clean = token.trim();
  // Quitar flags o argumentos auxiliares si pasaron
  if (clean.startsWith("-")) return { cleanName: "", raw: clean };

  // Remover versiones: foo@^1.2.3 o foo==1.2.3
  const atIdx = clean.indexOf("@", 1);
  if (atIdx > 0) {
    clean = clean.slice(0, atIdx);
  }
  const eqIdx = clean.indexOf("==");
  if (eqIdx > 0) {
    clean = clean.slice(0, eqIdx);
  }

  // Si tiene scope @org/pkg, mantener pkg para colisión pero recordar el total
  const slashIdx = clean.indexOf("/");
  const baseName = slashIdx >= 0 ? clean.slice(slashIdx + 1) : clean;

  return { cleanName: baseName.toLowerCase(), raw: clean };
}

/**
 * Evalúa si un nombre de paquete es sospechoso de typosquatting o contiene
 * secuencias Unicode de esteganografía.
 */
export function checkPackageCandidate(candidateRaw: string, ecosystem: "npm" | "pypi" | "crates" = "npm"): TyposquatDecision {
  if (hasInvisibleUnicode(candidateRaw)) {
    return {
      block: true,
      kind: "invisible_unicode",
      target: candidateRaw,
      reason: `dc-typosquat-guard: el nombre del paquete contiene caracteres Unicode invisibles, de control bidi o tags esteganográficos reservados.`
    };
  }

  const { cleanName, raw } = normalizePackageToken(candidateRaw);
  if (!cleanName || cleanName.length < 3) {
    return { block: false };
  }

  const popularList = POPULAR_PACKAGES[ecosystem] || POPULAR_PACKAGES.npm;

  // 1. Coincidencia exacta -> Paquete legítimo conocido
  for (const pop of popularList) {
    const popNorm = normalizePackageToken(pop).cleanName;
    if (cleanName === popNorm) {
      return { block: false };
    }
  }

  // 2. Homoglifos Unicode
  const folded = foldConfusables(cleanName);
  if (folded !== cleanName) {
    for (const pop of popularList) {
      const popNorm = normalizePackageToken(pop).cleanName;
      if (folded === popNorm) {
        return {
          block: true,
          kind: "homoglyph",
          target: raw,
          matchedPopular: pop,
          reason: `dc-typosquat-guard: ataque de homoglifo detectado. '${raw}' usa caracteres confusables para simular el paquete legítimo '${pop}'.`
        };
      }
    }
  }

  // 3. Separatorless variant (ej: react_router vs react-router)
  const sepClean = separatorless(folded);
  for (const pop of popularList) {
    const popNorm = separatorless(normalizePackageToken(pop).cleanName);
    if (sepClean === popNorm) {
      return {
        block: true,
        kind: "separator",
        target: raw,
        matchedPopular: pop,
        reason: `dc-typosquat-guard: suplantación de separadores detectada. '${raw}' intenta imitar el paquete legítimo '${pop}'.`
      };
    }
  }

  // 4. Inversión de partes compuestas (ej: router-react vs react-router)
  const parts = folded.split(/[-_.]/);
  if (parts.length === 2 && parts[0] && parts[1]) {
    const reversed = `${parts[1]}-${parts[0]}`;
    for (const pop of popularList) {
      const popNorm = normalizePackageToken(pop).cleanName;
      if (reversed === popNorm) {
        return {
          block: true,
          kind: "reversed",
          target: raw,
          matchedPopular: pop,
          reason: `dc-typosquat-guard: partes invertidas detectadas. '${raw}' intenta imitar el paquete legítimo '${pop}'.`
        };
      }
    }
  }

  // 5. Combosquatting (ej: react-security-patch, lodash-utils-fix)
  if (folded.length >= 7) {
    for (const pop of popularList) {
      const popNorm = normalizePackageToken(pop).cleanName;
      if (popNorm.length >= 5 && (folded.startsWith(`${popNorm}-`) || folded.endsWith(`-${popNorm}`))) {
        return {
          block: true,
          kind: "combosquat",
          target: raw,
          matchedPopular: pop,
          reason: `dc-typosquat-guard: sospecha de combosquatting. '${raw}' envuelve el nombre del paquete crítico '${pop}'.`
        };
      }
    }
  }

  // 6. Distancia Optimal String Alignment (OSA)
  const cleanLen = folded.length;
  for (const pop of popularList) {
    const popNorm = normalizePackageToken(pop).cleanName;
    const popLen = popNorm.length;

    // Umbral dinámico: 1 para longitud < 7; 2 para longitud >= 7
    const maxThreshold = (cleanLen >= 7 && popLen >= 7) ? 2 : 1;

    // Poda rápida por diferencia de longitud
    if (Math.abs(cleanLen - popLen) > maxThreshold) continue;

    const dist = calculateOsaDistance(folded, popNorm);
    if (dist > 0 && dist <= maxThreshold) {
      return {
        block: true,
        kind: "edit_distance",
        target: raw,
        matchedPopular: pop,
        reason: `dc-typosquat-guard: typosquatting detectado (distancia OSA = ${dist}). '${raw}' simula el paquete popular '${pop}'.`
      };
    }
  }

  return { block: false };
}

/**
 * Extrae comandos anidados dentro de subshells `$(...)` y comillas invertidas de forma recursiva.
 */
export function unwrapSubshells(command: string): string[] {
  const commands: string[] = [command];
  const subshellRegex = /\$\(([^)]+)\)|`([^`]+)`/g;
  let match: RegExpExecArray | null;

  while ((match = subshellRegex.exec(command)) !== null) {
    const inner = (match[1] || match[2])?.trim();
    if (inner) {
      commands.push(...unwrapSubshells(inner));
    }
  }

  return commands;
}

/**
 * Tokenizador y extractor de paquetes en comandos de shell interactivos.
 * Analiza sintaxis de instalación de npm, pnpm, yarn, bun, pip, uv, poetry y cargo.
 */
export function extractInstallPackages(command: string): { ecosystem: "npm" | "pypi" | "crates"; package: string }[] {
  const results: { ecosystem: "npm" | "pypi" | "crates"; package: string }[] = [];
  if (!command || typeof command !== "string") return results;

  const allSubcommands = unwrapSubshells(command);

  for (const cmd of allSubcommands) {
    const segments = cmd.split(/[;&|]+/);

    for (const segment of segments) {
      const tokens = segment.trim().split(/\s+/).filter(Boolean);
      if (tokens.length < 2) continue;

      // Eliminar wrappers comunes como sudo, env, nohup, busybox, doas
      let startIdx = 0;
      while (
        startIdx < tokens.length &&
        ["sudo", "env", "nohup", "time", "command", "exec", "nice", "doas"].includes(tokens[startIdx])
      ) {
        startIdx++;
      }

      // Si es un wrapper con comando interno tipo: sh -c "...", bash -c "...", busybox sh -c "..."
      if (
        (tokens[startIdx] === "sh" || tokens[startIdx] === "bash" || tokens[startIdx] === "zsh") &&
        tokens[startIdx + 1] === "-c" &&
        tokens[startIdx + 2]
      ) {
        const rawScript = tokens.slice(startIdx + 2).join(" ").replace(/^['"]|['"]$/g, "");
        results.push(...extractInstallPackages(rawScript));
        continue;
      }

      if (tokens[startIdx] === "busybox" && tokens[startIdx + 1] === "sh" && tokens[startIdx + 2] === "-c") {
        const rawScript = tokens.slice(startIdx + 3).join(" ").replace(/^['"]|['"]$/g, "");
        results.push(...extractInstallPackages(rawScript));
        continue;
      }

      const head = tokens[startIdx];
      const sub = tokens[startIdx + 1];
      const rest = tokens.slice(startIdx + 2);

      // npm / pnpm / yarn / bun
      if (["npm", "pnpm", "yarn", "bun"].includes(head)) {
        if (["install", "i", "add"].includes(sub)) {
          for (const token of rest) {
            if (!token.startsWith("-") && token !== "--") {
              results.push({ ecosystem: "npm", package: token });
            }
          }
        }
      }

      // pip / pip3 / uv / poetry
      if (["pip", "pip3"].includes(head) && sub === "install") {
        for (const token of rest) {
          if (!token.startsWith("-") && token !== "-r") {
            results.push({ ecosystem: "pypi", package: token });
          }
        }
      } else if (head === "uv" && (sub === "add" || (sub === "pip" && tokens[startIdx + 2] === "install"))) {
        const pypiTokens = sub === "add" ? rest : tokens.slice(startIdx + 3);
        for (const token of pypiTokens) {
          if (!token.startsWith("-")) {
            results.push({ ecosystem: "pypi", package: token });
          }
        }
      } else if (head === "poetry" && sub === "add") {
        for (const token of rest) {
          if (!token.startsWith("-")) {
            results.push({ ecosystem: "pypi", package: token });
          }
        }
      }

      // cargo
      if (head === "cargo" && (sub === "add" || sub === "install")) {
        for (const token of rest) {
          if (!token.startsWith("-")) {
            results.push({ ecosystem: "crates", package: token });
          }
        }
      }
    }
  }

  return results;
}

/**
 * Función principal para clasificar comandos de shell en dc-scan-guard
 */
export function evaluateCommandForTyposquatting(command: string): TyposquatDecision {
  if (hasInvisibleUnicode(command)) {
    return {
      block: true,
      kind: "invisible_unicode",
      reason: "dc-typosquat-guard: el comando contiene caracteres Unicode invisibles o tags esteganográficos prohibidos."
    };
  }

  const targets = extractInstallPackages(command);
  for (const item of targets) {
    const decision = checkPackageCandidate(item.package, item.ecosystem);
    if (decision.block) {
      return decision;
    }
  }

  return { block: false };
}
