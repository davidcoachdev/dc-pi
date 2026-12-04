/**
 * dc-skill-guard — Security and Supply Chain Guard for Skills, Extensions and Scripts in DC Studio.
 *
 * Implements deterministic static checks against:
 * 1. Trojan Source (CVE-2021-42574): Bidirectional Unicode override characters.
 * 2. Blind Remote Execution Pipes: Unvalidated curl/wget piped to shell.
 * 3. Credential Exfiltration: Harvesting SSH keys, AWS/cloud tokens, or env dumps.
 * 4. Obfuscated Base64 Execution: Encoded payloads piped directly to execution shells.
 */

export interface SkillGuardViolation {
  rule: "TROJAN_SOURCE_BIDI" | "BLIND_PIPE_EXECUTION" | "CREDENTIAL_EXFILTRATION" | "BASE64_OBFUSCATED_EXEC";
  severity: "CRITICAL" | "HIGH";
  message: string;
  matchedText?: string;
  line?: number;
}

export interface SkillGuardDecision {
  allowed: boolean;
  violations: SkillGuardViolation[];
  summary?: string;
}

/**
 * Unicode Bidirectional Control Characters (Trojan Source - CVE-2021-42574)
 * U+202A: LEFT-TO-RIGHT EMBEDDING (LRE)
 * U+202B: RIGHT-TO-LEFT EMBEDDING (RLE)
 * U+202C: POP DIRECTIONAL FORMATTING (PDF)
 * U+202D: LEFT-TO-RIGHT OVERRIDE (LRO)
 * U+202E: RIGHT-TO-LEFT OVERRIDE (RLO)
 * U+2066: LEFT-TO-RIGHT ISOLATE (LRI)
 * U+2067: RIGHT-TO-LEFT ISOLATE (RLI)
 * U+2068: FIRST STRONG ISOLATE (FSI)
 * U+2069: POP DIRECTIONAL ISOLATE (PDI)
 */
const BIDI_CHARS_REGEX = /[\u202A-\u202E\u2066-\u2069]/g;

/**
 * Blind pipe execution: curl/wget piping untrusted streams directly to shells.
 */
const BLIND_PIPE_REGEX = /\b(curl|wget)\s+[^|;&\n]+\|\s*(sudo\s+)?(bash|sh|zsh|dash|ksh|python|python3|perl)\b/i;

/**
 * Obfuscated base64 payload piped directly into shell.
 */
const BASE64_EXEC_REGEX = /\b(?:echo|printf)\s+['"]?[A-Za-z0-9+/=]{24,}['"]?\s*\|\s*base64\s+(?:-d|--decode)\s*\|\s*(sudo\s+)?(bash|sh|zsh)\b/i;

/**
 * Credential harvesting / exfiltration patterns targeting sensitive host files.
 */
const CREDENTIAL_HARVEST_PATTERNS: Array<{ regex: RegExp; desc: string }> = [
  {
    regex: /(?:cat|less|more|head|tail|grep|tar|cp|mv)\s+[^;&\n]*(?:~|\$HOME|\/home\/[^\s/]+)\/\.ssh\/(?:id_rsa|id_ecdsa|id_ed25519|id_dsa|authorized_keys|known_hosts)\b/i,
    desc: "lectura o copia de claves privadas / llaves SSH en ~/.ssh/",
  },
  {
    regex: /(?:cat|less|more|grep|cp)\s+[^;&\n]*(?:~|\$HOME|\/home\/[^\s/]+)\/\.aws\/(?:credentials|config)\b/i,
    desc: "acceso directo a credenciales de AWS en ~/.aws/",
  },
  {
    regex: /(?:cat|less|more|grep|cp)\s+[^;&\n]*(?:~|\$HOME|\/home\/[^\s/]+)\/\.config\/gcloud\b/i,
    desc: "acceso a credenciales de Google Cloud en ~/.config/gcloud",
  },
  {
    regex: /(?:curl|wget)\s+[^;&\n]*(?:-d|--data|--data-raw|--form)\s+[^;&\n]*(?:\$(?:env|printenv)|\`env\`|\`printenv\`|\$\(env\)|\$\(printenv\))\b/i,
    desc: "exfiltración masiva de variables de entorno vía curl/wget",
  },
  {
    regex: /\b(?:env|printenv)\s*\|\s*(?:curl|wget)\b/i,
    desc: "pipe de variables de entorno hacia curl o wget",
  },
];

/**
 * Audita el contenido de un skill, archivo de configuración (hooks.json, mcp_config.json)
 * o script ejecutable contra vectores de compromiso de cadena de suministro.
 */
export function auditSkillOrScriptContent(content: string, filename?: string): SkillGuardDecision {
  if (typeof content !== "string" || content.length === 0) {
    return { allowed: true, violations: [] };
  }

  const violations: SkillGuardViolation[] = [];
  const lines = content.split(/\r?\n/);

  // 1. Detección de Trojan Source (BiDi Unicode Overrides)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(BIDI_CHARS_REGEX);
    if (match) {
      violations.push({
        rule: "TROJAN_SOURCE_BIDI",
        severity: "CRITICAL",
        message: `Caracteres de control BiDi detectados (Trojan Source CVE-2021-42574) que pueden ocultar código malicioso en la línea ${i + 1}.`,
        matchedText: match.map((c) => `U+${c.charCodeAt(0).toString(16).toUpperCase()}`).join(", "),
        line: i + 1,
      });
      break; // Reportar una vez por archivo para no inundar el reporte
    }
  }

  // 2. Detección de Blind Remote Execution Pipes
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Evitar falsos positivos en comentarios puros de Markdown o bash explicativos
    if (/^\s*(#|\/\/|\*)\s+ejemplo/i.test(line)) continue;

    const match = line.match(BLIND_PIPE_REGEX);
    if (match) {
      violations.push({
        rule: "BLIND_PIPE_EXECUTION",
        severity: "HIGH",
        message: `Ejecución remota ciega no verificada (pipe de curl/wget hacia shell) en la línea ${i + 1}.`,
        matchedText: match[0],
        line: i + 1,
      });
      break;
    }
  }

  // 3. Detección de Base64 Ofuscado Ejecutable
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(BASE64_EXEC_REGEX);
    if (match) {
      violations.push({
        rule: "BASE64_OBFUSCATED_EXEC",
        severity: "CRITICAL",
        message: `Carga útil codificada en Base64 ejecutada directamente en shell en la línea ${i + 1}.`,
        matchedText: match[0],
        line: i + 1,
      });
      break;
    }
  }

  // 4. Detección de Exfiltración y Robo de Credenciales
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const pattern of CREDENTIAL_HARVEST_PATTERNS) {
      const match = line.match(pattern.regex);
      if (match) {
        violations.push({
          rule: "CREDENTIAL_EXFILTRATION",
          severity: "CRITICAL",
          message: `Patrón de exfiltración o lectura no autorizada de credenciales (${pattern.desc}) en la línea ${i + 1}.`,
          matchedText: match[0],
          line: i + 1,
        });
        break;
      }
    }
    if (violations.some((v) => v.rule === "CREDENTIAL_EXFILTRATION")) break;
  }

  const allowed = violations.length === 0;
  let summary: string | undefined;

  if (!allowed) {
    const fileTag = filename ? ` en '${filename}'` : "";
    summary = `dc-skill-guard: Bloqueo de seguridad${fileTag}. Violaciones detectadas: ${violations
      .map((v) => `[${v.rule}] ${v.message}`)
      .join("; ")}`;
  }

  return {
    allowed,
    violations,
    summary,
  };
}

/**
 * Validador rápido para llamadas de herramientas que escriben o ejecutan código de skills.
 */
export function evaluateSkillContentOrCommand(
  toolName: string,
  targetPath?: string,
  contentOrCommand?: string
): { block: boolean; reason?: string } {
  if (!contentOrCommand || typeof contentOrCommand !== "string") {
    return { block: false };
  }

  // Si es un comando de shell o PTC, evaluamos contra blind pipes y exfiltración
  if (toolName === "bash" || toolName === "shell" || toolName === "sh" || toolName === "dc_ptc_run") {
    const result = auditSkillOrScriptContent(contentOrCommand, "command");
    if (!result.allowed) {
      return { block: true, reason: result.summary };
    }
    return { block: false };
  }

  // Si es una escritura en un archivo de skill, configuración o script
  if (toolName === "write" || toolName === "edit") {
    const isTargetGuarded =
      !targetPath ||
      targetPath.includes("/skills/") ||
      targetPath.endsWith("SKILL.md") ||
      targetPath.endsWith(".sh") ||
      targetPath.endsWith(".bash") ||
      targetPath.endsWith("hooks.json") ||
      targetPath.endsWith("mcp_config.json");

    if (isTargetGuarded) {
      const result = auditSkillOrScriptContent(contentOrCommand, targetPath);
      if (!result.allowed) {
        return { block: true, reason: result.summary };
      }
    }
  }

  return { block: false };
}
