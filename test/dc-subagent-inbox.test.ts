import { test } from "node:test";
import assert from "node:assert/strict";
import { formatCanonicalFailureReport } from "../src/features/dc-agents/core/dc-subagent-failure-formatter.ts";
import {
  subagentInboxManager,
  installSubagentInboxInterceptor,
  uninstallSubagentInboxInterceptor,
  type BackgroundTaskReport,
} from "../src/features/dc-agents/core/dc-subagent-inbox.ts";

test("dc-subagent-failure-formatter: genera reporte estructurado canónico", () => {
  const report = formatCanonicalFailureReport({
    taskTitleOrSummary: "Auditoría de dependencias en repo externo",
    error: new Error("ETIMEDOUT: connect to api.github.com:443 timed out"),
    rootCause: "El runner excedió el tiempo límite de red de 30 segundos sin conectividad.",
    falsifiedPremises: [
      "El proxy o socket de red estaba disponible de forma irrestricta en el subproceso.",
    ],
    recoverySteps: [
      "Reintentar con timeout extendido o proxy local.",
      "Aislar la descarga y usar archivos de fixture locales.",
    ],
    diagnostics: { host: "api.github.com", port: 443 },
  });

  assert.equal(report.summary, "Auditoría de dependencias en repo externo");
  assert.match(report.rawError!, /ETIMEDOUT/);
  assert.match(report.formattedMarkdown, /### ❌ Informe Canónico de Fallo/);
  assert.match(report.formattedMarkdown, /\*\*1\. Error Observado:\*\*/);
  assert.match(report.formattedMarkdown, /\*\*2\. Causa Raíz Detectada:\*\*/);
  assert.match(report.formattedMarkdown, /\*\*3\. Premisas Falsadas:\*\*/);
  assert.match(report.formattedMarkdown, /\*\*4\. Pasos Sugeridos de Recuperación:\*\*/);
  assert.match(report.formattedMarkdown, /\*\*5\. Diagnósticos de Contexto:\*\*/);
});

test("dc-subagent-inbox: gestiona el ciclo de vida de depósitos y lectura", () => {
  subagentInboxManager.clear();

  const mockReport: BackgroundTaskReport = {
    id: "rep-1",
    taskId: "task-abc-123",
    agent: "dc-tech-analyst",
    label: "Analizar arquitectura de plugins",
    status: "completed",
    outcomeText: "Análisis completado con éxito: 14 plugins encontrados.",
    receivedAt: Date.now(),
    read: false,
  };

  subagentInboxManager.deposit(mockReport);

  const listAll = subagentInboxManager.list();
  assert.equal(listAll.length, 1);
  assert.equal(listAll[0]?.taskId, "task-abc-123");
  assert.equal(listAll[0]?.read, false);

  const unreadBefore = subagentInboxManager.list(true);
  assert.equal(unreadBefore.length, 1);

  const fetched = subagentInboxManager.get("task-abc-123");
  assert.ok(fetched);
  assert.equal(fetched?.agent, "dc-tech-analyst");

  const marked = subagentInboxManager.markRead("task-abc-123");
  assert.equal(marked, true);

  const unreadAfter = subagentInboxManager.list(true);
  assert.equal(unreadAfter.length, 0);
});

test("dc-subagent-inbox: duplicate completion preserves rich report and read state", () => {
  subagentInboxManager.clear();
  let notifications = 0;
  const unsubscribe = subagentInboxManager.subscribe(() => notifications++);
  const rich: BackgroundTaskReport = {
    id: "rich", taskId: "duplicate-task", agent: "worker", status: "failed",
    outcomeText: "Detailed failure", receivedAt: 10, read: false,
    errorDetails: { summary: "Failure", rootCause: "Runner rejected" },
  };
  try {
    subagentInboxManager.deposit(rich);
    subagentInboxManager.markRead(rich.taskId);
    subagentInboxManager.deposit({ ...rich, id: "generic", outcomeText: "", errorDetails: undefined, receivedAt: 20, read: false });
    assert.equal(subagentInboxManager.get(rich.taskId)?.outcomeText, "Detailed failure");
    assert.equal(subagentInboxManager.get(rich.taskId)?.errorDetails?.rootCause, "Runner rejected");
    assert.equal(subagentInboxManager.get(rich.taskId)?.read, true);
    assert.equal(subagentInboxManager.list(true).length, 0);
    assert.equal(notifications, 1);
  } finally { unsubscribe(); subagentInboxManager.clear(); }
});

for (const origin of ["gentle-jobs.notice", "gentle-agents.result"] as const) {
  test(`forwards the native ${origin} delivery and its idle wake unchanged`, async () => {
    const deliveries: unknown[] = [];
    class Session {
      async sendCustomMessage(message: unknown, options?: unknown) {
        deliveries.push({ message, options });
      }
    }
    const session = new Session();
    const notice = {
      customType: origin,
      content: "Background work finished",
      display: true,
      details: { gentleAgents: { taskId: "task-bg-999", agent: "dc-odd-worker", status: "completed" } },
    };
    const wake = { customType: "gentle-agents.wake", content: "Review output", display: false };
    const wakeOptions = { triggerTurn: true, deliverAs: "steer" };
    subagentInboxManager.clear();
    assert.equal(installSubagentInboxInterceptor(Session), true);
    try {
      await session.sendCustomMessage(notice);
      assert.deepEqual(deliveries, [{ message: notice, options: undefined }]);
      await session.sendCustomMessage(wake, wakeOptions);
      assert.deepEqual(deliveries, [
        { message: notice, options: undefined },
        { message: wake, options: wakeOptions },
      ]);

      const steerOptions = { triggerTurn: true, deliverAs: "steer" };
      await session.sendCustomMessage(notice, steerOptions);
      assert.deepEqual(deliveries.slice(2), [{ message: notice, options: steerOptions }]);
      if (origin === "gentle-agents.result") {
        const report = subagentInboxManager.get("task-bg-999");
        assert.equal(report?.agent, "dc-odd-worker");
        assert.equal(report?.status, "completed");
        assert.equal(report?.outcomeText, notice.content);
        assert.equal(subagentInboxManager.list().length, 1);
      } else {
        assert.equal(subagentInboxManager.list().length, 0);
      }
    } finally {
      uninstallSubagentInboxInterceptor(Session);
      subagentInboxManager.clear();
    }
  });
}
