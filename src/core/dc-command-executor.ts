import { dcNotifier } from "../integrations/dc-notify/dc-notifier.ts";

export const G_INTERACTIVE = Symbol.for("dc.interactive-mode");
const INTERCEPTED = Symbol.for("dc.command-executor.intercepted");

export interface CommandExtensionContext {
  extensionRunner?: any;
  session?: any;
  ui?: any;
  [key: string]: any;
}

// Capturar de forma limpia la instancia activa de InteractiveMode si existe en runtime
try {
  const ctor = (globalThis as any).InteractiveMode;
  const proto = ctor?.prototype;
  if (proto && !proto[INTERCEPTED]) {
    proto[INTERCEPTED] = true;

    const origSetWidget = proto.setExtensionWidget;
    if (typeof origSetWidget === "function") {
      proto.setExtensionWidget = function (key: string, content: any, options: any) {
        (globalThis as any)[G_INTERACTIVE] = this;
        return origSetWidget.call(this, key, content, options);
      };
    }

    const origSetupShortcuts = proto.setupExtensionShortcuts;
    if (typeof origSetupShortcuts === "function") {
      proto.setupExtensionShortcuts = function (runner: any) {
        (globalThis as any)[G_INTERACTIVE] = this;
        return origSetupShortcuts.call(this, runner);
      };
    }
  }
} catch {
  /* noop */
}

/**
 * Ejecuta un comando slash de Pi (/mcp, /gentle:agents, /gentle:profiles, etc.)
 * utilizando el mecanismo oficial de prompt del AgentSession o el handler de comando registrado.
 */
export async function executeSlashCommand(
  ctx: CommandExtensionContext | undefined,
  commandWithSlash: string,
  title: string,
): Promise<boolean> {
  const cleanCmd = commandWithSlash.trim();
  const cmdName = cleanCmd.startsWith("/") ? cleanCmd.slice(1).split(/\s+/)[0]! : cleanCmd.split(/\s+/)[0]!;
  const cmdArgs = cleanCmd.includes(" ") ? cleanCmd.slice(cleanCmd.indexOf(" ") + 1) : "";

  const im = (globalThis as any)[G_INTERACTIVE];

  // 1. Prioridad: Buscar el comando registrado en el extensionRunner activo
  try {
    const runner = (ctx as any)?.extensionRunner || im?.session?.extensionRunner || (ctx as any)?.session?.extensionRunner;
    if (runner) {
      const command = runner.getCommand?.(cmdName) || runner.getCommands?.()?.get?.(cmdName);
      if (command && typeof command.handler === "function") {
        const cmdCtx = runner.createCommandContext ? runner.createCommandContext() : ctx;
        await command.handler(cmdArgs, cmdCtx);
        return true;
      }
    }
  } catch (e: any) {
    if (ctx) {
      dcNotifier.notify(ctx as any, title, `Error al ejecutar ${commandWithSlash}: ${e?.message ?? e}`, "error");
    }
    return false;
  }

  // 2. Si no es un comando de extensión registrado, intentar mediante la sesión activa de Pi (session.prompt("/command"))
  try {
    const session = im?.session || (ctx as any)?.session;
    if (session && typeof session.prompt === "function") {
      await session.prompt(cleanCmd.startsWith("/") ? cleanCmd : `/${cleanCmd}`);
      return true;
    }
  } catch (e: any) {
    if (ctx) {
      dcNotifier.notify(ctx as any, title, `Error al ejecutar ${commandWithSlash}: ${e?.message ?? e}`, "error");
    }
    return false;
  }

  // 3. Si no se pudo ejecutar, notificar claramente el error
  if (ctx) {
    dcNotifier.notify(
      ctx as any,
      title,
      `No se pudo abrir ${commandWithSlash}. El comando no está disponible en esta sesión.`,
      "error",
    );
  }
  return false;
}
