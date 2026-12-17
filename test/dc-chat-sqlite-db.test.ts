import test from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import * as os from "node:os";
import * as fs from "node:fs";

import {
  DcChatDatabase,
  closeChatDatabase,
  dcChatDatabase,
} from "../src/features/dc-agents/daemon/dc-chat-sqlite-db.ts";

test("DcChatDatabase - Auto-recuperación y reapertura tras cierre (evita ERR_INVALID_STATE)", () => {
  const tmpDbPath = path.join(os.tmpdir(), `test-dc-chat-resilience-${Date.now()}.db`);
  const db = new DcChatDatabase(tmpDbPath);

  // 1. Inserción inicial
  db.upsertThread({
    id: "test-thread-1",
    title: "Test Thread",
    participant: "tester",
    unreadCount: 0,
    updatedAt: Date.now(),
  });

  const threadsBefore = db.listThreads();
  assert.equal(threadsBefore.length, 1);
  assert.equal(threadsBefore[0].id, "test-thread-1");

  // 2. Simular cierre explícito (ej. session_shutdown o reset)
  db.close();

  // 3. Verificar que al consultar de nuevo la misma instancia no crashea con 'database is not open'
  const threadsAfter = db.listThreads();
  assert.equal(threadsAfter.length, 1);
  assert.equal(threadsAfter[0].id, "test-thread-1");

  db.close();
  try {
    fs.unlinkSync(tmpDbPath);
  } catch {}
});

test("dcChatDatabase export - Sobrevive a closeChatDatabase() sin crashear referencias existentes", () => {
  // Asegurar que la instancia global esté inicializada
  dcChatDatabase.upsertThread({
    id: "test-global-thread",
    title: "Global Thread",
    participant: "tester",
    unreadCount: 0,
    updatedAt: Date.now(),
  });

  const initialList = dcChatDatabase.listThreads();
  assert.ok(initialList.some((t) => t.id === "test-global-thread"));

  // Simular session_shutdown cerrando la base de datos
  closeChatDatabase();

  // La referencia importada 'dcChatDatabase' NO debe crashear con 'database is not open'
  assert.doesNotThrow(() => {
    const listAfterClose = dcChatDatabase.listThreads();
    assert.ok(Array.isArray(listAfterClose));
  });
});
