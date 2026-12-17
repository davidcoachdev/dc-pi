import { DatabaseSync } from "node:sqlite";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { getDcStudioDir, getDcSentinelPaths } from "../../../core/dc-paths.ts";
import { cosineSimilarity } from "./dc-sentinel-rrf.ts";
import type {
  MemoryChipItem,
  SentinelActor,
  SentinelEntity,
  SentinelEntityRelation,
  SentinelEntityType,
  SentinelGraphNeighbor,
  SentinelNote,
  SentinelNoteEntityLink,
  SentinelNoteType,
  SentinelProcedure,
  SentinelRelation,
  SentinelStats,
  SmartFrame,
  SENTINEL_TYPE_GLYPHS,
} from "./dc-sentinel-types.ts";

/**
 * Normaliza un texto para cálculo de hash de deduplicación:
 * minúsculas, espacios colapsados y sin puntuación extrema.
 */
export function normalizeTextForHash(text: string): string {
  if (!text) return "";
  const cleaned = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return crypto.createHash("sha256").update(cleaned).digest("hex").slice(0, 32);
}

export function sentinelNoteFingerprint(note: Pick<SentinelNote, "project" | "project_path" | "type" | "title" | "content" | "filesAffected" | "topicKey">): string {
  return crypto.createHash("sha256").update(JSON.stringify([
    note.project, note.project_path, note.type, note.title, note.content,
    note.filesAffected ?? [], note.topicKey ?? null,
  ])).digest("hex");
}

/**
 * Normaliza y formatea una consulta para SQLite FTS5 trigrams.
 * Si contiene múltiples términos, construye una consulta disyuntiva ('term1' OR 'term2')
 * para permitir coincidencia flexible y ordenamiento por BM25, similar al resolver de Memory Cards.
 */
export function formatFtsQuery(query: string): string {
  if (!query) return "";
  const clean = query.trim();
  const words = clean
    .replace(/[^\w\s.-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  if (words.length <= 1) return clean;
  return words.map((w) => `"${w.replace(/"/g, "")}"`).join(" OR ");
}

/**
 * Resuelve la ruta canónica del archivo SQLite de Sentinel.
 * Aísla por hash de raíz absoluta léxica, incluso bajo `dc-sentinela/.cache/`.
 * Nunca abre automáticamente los nombres históricos sin hash.
 */
export function resolveSentinelDbPath(project?: string, projectRoot?: string): string {
  const root = path.resolve(projectRoot || process.cwd());
  const safeProjectName = (project || path.basename(root) || "default").replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();
  const identity = crypto.createHash("sha256").update(root).digest("hex");
  const filename = `sentinel-${safeProjectName}-${identity}.db`;

  {
    const projectSentinelDir = path.join(root, "dc-sentinela");
    if (fs.existsSync(projectSentinelDir)) {
      const cacheDir = path.join(projectSentinelDir, ".cache");
      fs.mkdirSync(cacheDir, { recursive: true });
      return path.join(cacheDir, filename);
    }
  }

  const sentinelPaths = getDcSentinelPaths();
  const targetDir = sentinelPaths.dir;
  const legacyPath = path.join(getDcStudioDir(), filename);
  const targetPath = path.join(targetDir, filename);

  try {
    if (!fs.existsSync(targetPath) && fs.existsSync(legacyPath)) {
      fs.copyFileSync(legacyPath, targetPath);
    }
  } catch {
    /* best-effort */
  }

  return targetPath;
}

/**
 * Motor local soberano de base de datos de DC Sentinel basado en `node:sqlite`.
 * Cero dependencias externas, WAL mode, FTS5 trigrams y Smart Frames inmutables.
 */
export class SentinelDatabase {
  private db: DatabaseSync;
  private dbPath: string;
  private currentProject: string;

  private projectRoot: string;

  constructor(project?: string, projectRoot?: string, inMemory: boolean = false) {
    this.projectRoot = path.resolve(projectRoot || process.cwd());
    this.currentProject = project || path.basename(this.projectRoot) || "default";
    if (inMemory) {
      this.dbPath = ":memory:";
      this.db = new DatabaseSync(":memory:");
    } else {
      this.dbPath = resolveSentinelDbPath(this.currentProject, this.projectRoot);
      const parentDir = path.dirname(this.dbPath);
      if (!fs.existsSync(parentDir)) {
        fs.mkdirSync(parentDir, { recursive: true });
      }
      this.db = new DatabaseSync(this.dbPath);
    }

    try {
      this.initializeSchema();
    } catch (error) {
      this.close();
      throw error;
    }
  }

  getDbPath(): string {
    return this.dbPath;
  }

  close(): void {
    try {
      this.db.close();
    } catch {
      /* best-effort */
    }
  }

  private initializeSchema(): void {
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS schema_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS frames (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        frame_seq INTEGER,
        session_id TEXT NOT NULL,
        turn_id TEXT NOT NULL,
        actor TEXT NOT NULL,
        event_type TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        metadata_json TEXT,
        checksum TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_frames_session ON frames(session_id);
      CREATE INDEX IF NOT EXISTS idx_frames_turn ON frames(turn_id);
      CREATE INDEX IF NOT EXISTS idx_frames_created ON frames(created_at);

      CREATE TABLE IF NOT EXISTS notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project TEXT NOT NULL,
        scope TEXT NOT NULL DEFAULT 'project',
        type TEXT NOT NULL,
        glyph TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        topic_key TEXT,
        normalized_hash TEXT,
        revision_count INTEGER NOT NULL DEFAULT 1,
        duplicate_count INTEGER NOT NULL DEFAULT 1,
        last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
        concepts_json TEXT,
        files_json TEXT,
        blast_radius_json TEXT,
        proof_count INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'active',
        pinned INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_notes_project ON notes(project);
      CREATE INDEX IF NOT EXISTS idx_notes_type ON notes(type);
      CREATE INDEX IF NOT EXISTS idx_notes_topic ON notes(topic_key, project);
      CREATE INDEX IF NOT EXISTS idx_notes_hash ON notes(normalized_hash, project);
      CREATE INDEX IF NOT EXISTS idx_notes_deleted ON notes(deleted_at);

      CREATE TABLE IF NOT EXISTS procedures (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project TEXT NOT NULL,
        name TEXT NOT NULL,
        title TEXT NOT NULL,
        trigger_pattern TEXT NOT NULL,
        symptoms TEXT,
        preconditions TEXT,
        steps_json TEXT NOT NULL,
        verification_cmd TEXT,
        success_rate REAL NOT NULL DEFAULT 1.0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_proc_project ON procedures(project);
      CREATE INDEX IF NOT EXISTS idx_proc_name ON procedures(name);

      CREATE TABLE IF NOT EXISTS links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_id INTEGER NOT NULL,
        target_id INTEGER NOT NULL,
        relation TEXT NOT NULL DEFAULT 'related_to',
        reason TEXT,
        confidence REAL DEFAULT 1.0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (source_id) REFERENCES notes(id) ON DELETE CASCADE,
        FOREIGN KEY (target_id) REFERENCES notes(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_links_source ON links(source_id);
      CREATE INDEX IF NOT EXISTS idx_links_target ON links(target_id);

      CREATE TABLE IF NOT EXISTS entities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project TEXT NOT NULL,
        project_path TEXT,
        type TEXT NOT NULL,
        canonical_name TEXT NOT NULL,
        display_name TEXT NOT NULL,
        metadata_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(project, type, canonical_name)
      );

      CREATE INDEX IF NOT EXISTS idx_entities_lookup ON entities(project, type, canonical_name);
      CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(canonical_name);

      CREATE TABLE IF NOT EXISTS entity_relations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_entity_id INTEGER NOT NULL,
        target_entity_id INTEGER NOT NULL,
        relation_type TEXT NOT NULL,
        weight REAL NOT NULL DEFAULT 1.0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (source_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (target_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        UNIQUE(source_entity_id, target_entity_id, relation_type)
      );

      CREATE INDEX IF NOT EXISTS idx_entity_rel_source ON entity_relations(source_entity_id);
      CREATE INDEX IF NOT EXISTS idx_entity_rel_target ON entity_relations(target_entity_id);

      CREATE TABLE IF NOT EXISTS note_entity_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        note_id INTEGER NOT NULL,
        entity_id INTEGER NOT NULL,
        role TEXT NOT NULL DEFAULT 'relates_to',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        UNIQUE(note_id, entity_id, role)
      );

      CREATE INDEX IF NOT EXISTS idx_note_entity_note ON note_entity_links(note_id);
      CREATE INDEX IF NOT EXISTS idx_note_entity_entity ON note_entity_links(entity_id);

      CREATE TABLE IF NOT EXISTS note_embeddings (
        note_id INTEGER PRIMARY KEY,
        dimensions INTEGER NOT NULL,
        embedding_json TEXT NOT NULL,
        model_id TEXT NOT NULL DEFAULT 'e5-small-v2',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_note_embeddings_model ON note_embeddings(model_id);
    `);

    // Unknown historical provenance remains NULL; no attribution by current root.
    for (const table of ["frames", "notes", "procedures"]) {
      const columns = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
      if (!columns.some((column) => column.name === "project_path")) {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN project_path TEXT`);
      }
    }

    const noteColumns = this.db.prepare("PRAGMA table_info(notes)").all() as { name: string }[];
    if (!noteColumns.some(c => c.name === "verification_json")) this.db.exec("ALTER TABLE notes ADD COLUMN verification_json TEXT");

    // Inicializar tabla virtual FTS5 trigram con triggers automáticos
    this.db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
        title, content, type, topic_key,
        tokenize='trigram',
        content='notes',
        content_rowid='id'
      );

      CREATE TRIGGER IF NOT EXISTS notes_fts_ai AFTER INSERT ON notes
      WHEN new.deleted_at IS NULL BEGIN
        INSERT INTO notes_fts(rowid, title, content, type, topic_key)
        VALUES (new.id, new.title, new.content, new.type, new.topic_key);
      END;

      CREATE TRIGGER IF NOT EXISTS notes_fts_ad AFTER DELETE ON notes
      WHEN old.deleted_at IS NULL BEGIN
        INSERT INTO notes_fts(notes_fts, rowid, title, content, type, topic_key)
        VALUES ('delete', old.id, old.title, old.content, old.type, old.topic_key);
      END;

      CREATE TRIGGER IF NOT EXISTS notes_fts_au AFTER UPDATE ON notes BEGIN
        INSERT INTO notes_fts(notes_fts, rowid, title, content, type, topic_key)
        SELECT 'delete', old.id, old.title, old.content, old.type, old.topic_key
        WHERE old.deleted_at IS NULL;

        INSERT INTO notes_fts(rowid, title, content, type, topic_key)
        SELECT new.id, new.title, new.content, new.type, new.topic_key
        WHERE new.deleted_at IS NULL;
      END;

      CREATE VIRTUAL TABLE IF NOT EXISTS frames_user_fts USING fts5(
        title, content,
        tokenize='trigram',
        content='frames',
        content_rowid='id'
      );

      CREATE TRIGGER IF NOT EXISTS frames_user_fts_ai AFTER INSERT ON frames
      WHEN new.actor = '[USER]' BEGIN
        INSERT INTO frames_user_fts(rowid, title, content)
        VALUES (new.id, new.title, new.content);
      END;

      CREATE TRIGGER IF NOT EXISTS frames_user_fts_ad AFTER DELETE ON frames
      WHEN old.actor = '[USER]' BEGIN
        INSERT INTO frames_user_fts(frames_user_fts, rowid, title, content)
        VALUES ('delete', old.id, old.title, old.content);
      END;

      CREATE VIRTUAL TABLE IF NOT EXISTS procedures_fts USING fts5(
        title, name, trigger_pattern, symptoms, preconditions,
        tokenize='trigram',
        content='procedures',
        content_rowid='id'
      );

      CREATE TRIGGER IF NOT EXISTS procedures_fts_ai AFTER INSERT ON procedures BEGIN
        INSERT INTO procedures_fts(rowid, title, name, trigger_pattern, symptoms, preconditions)
        VALUES (new.id, new.title, new.name, new.trigger_pattern, new.symptoms, new.preconditions);
      END;

      CREATE TRIGGER IF NOT EXISTS procedures_fts_ad AFTER DELETE ON procedures BEGIN
        INSERT INTO procedures_fts(procedures_fts, rowid, title, name, trigger_pattern, symptoms, preconditions)
        VALUES ('delete', old.id, old.title, old.name, old.trigger_pattern, old.symptoms, old.preconditions);
      END;

      CREATE TRIGGER IF NOT EXISTS procedures_fts_au AFTER UPDATE ON procedures BEGIN
        INSERT INTO procedures_fts(procedures_fts, rowid, title, name, trigger_pattern, symptoms, preconditions)
        VALUES ('delete', old.id, old.title, old.name, old.trigger_pattern, old.symptoms, old.preconditions);

        INSERT INTO procedures_fts(rowid, title, name, trigger_pattern, symptoms, preconditions)
        VALUES (new.id, new.title, new.name, new.trigger_pattern, new.symptoms, new.preconditions);
      END;
    `);
  }

  // ==========================================================================
  // Smart Frames (Memvid Append-Only & Time-Travel)
  // ==========================================================================

  recordFrame(frame: SmartFrame): SmartFrame {
    const rawContent = `${frame.actor}|${frame.title}|${frame.content}`;
    const checksum = crypto.createHash("sha256").update(rawContent).digest("hex").slice(0, 16);
    const metadataStr = frame.metadata ? JSON.stringify(frame.metadata) : null;

    const countRow = this.db.prepare("SELECT COUNT(*) as cnt FROM frames").get() as { cnt: number };
    const nextSeq = (countRow?.cnt ?? 0) + 1;

    const stmt = this.db.prepare(`
      INSERT INTO frames (
        frame_seq, session_id, turn_id, actor, event_type, title, content, metadata_json, checksum, project_path, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `);

    const result = stmt.run(
      nextSeq,
      frame.sessionId,
      frame.turnId,
      frame.actor,
      frame.eventType,
      frame.title,
      frame.content,
      metadataStr,
      checksum,
      frame.project_path ? path.resolve(frame.project_path) : this.projectRoot,
    );

    return {
      ...frame,
      project_path: frame.project_path ? path.resolve(frame.project_path) : this.projectRoot,
      id: Number(result.lastInsertRowid),
      frameSeq: nextSeq,
      checksum,
      createdAt: new Date().toISOString(),
    };
  }

  listFrames(options: { sessionId?: string; limit?: number; offset?: number } = {}): SmartFrame[] {
    const limit = options.limit ?? 50;
    const offset = options.offset ?? 0;

    let rows: any[];
    if (options.sessionId) {
      rows = this.db
        .prepare(`
          SELECT * FROM frames
          WHERE session_id = ?
          ORDER BY frame_seq ASC
          LIMIT ? OFFSET ?
        `)
        .all(options.sessionId, limit, offset);
    } else {
      rows = this.db
        .prepare(`
          SELECT * FROM frames
          ORDER BY frame_seq ASC
          LIMIT ? OFFSET ?
        `)
        .all(limit, offset);
    }

    return rows.map((r) => ({
      id: r.id,
      project_path: r.project_path ?? undefined,
      frameSeq: r.frame_seq,
      sessionId: r.session_id,
      turnId: r.turn_id,
      actor: r.actor as SentinelActor,
      eventType: r.event_type,
      title: r.title,
      content: r.content,
      metadata: r.metadata_json ? JSON.parse(r.metadata_json) : undefined,
      checksum: r.checksum,
      createdAt: r.created_at,
    }));
  }

  searchHistoricalPrompts(
    query: string,
    options: {
      limit?: number;
      projectPath?: string;
    } = {},
  ): SmartFrame[] {
    const limit = options.limit ?? 10;
    const cleanQuery = (query || "").trim();
    if (!cleanQuery) return [];

    try {
      let sql = `
        SELECT f.* FROM frames_user_fts u
        JOIN frames f ON f.id = u.rowid
        WHERE frames_user_fts MATCH ?
      `;
      const params: any[] = [cleanQuery];

      if (options.projectPath) {
        sql += " AND f.project_path = ?";
        params.push(path.resolve(options.projectPath));
      }

      sql += " ORDER BY f.created_at DESC LIMIT ?";
      params.push(limit);

      const rows = this.db.prepare(sql).all(...params) as any[];
      if (rows.length > 0) {
        return rows.map((r) => ({
          id: r.id,
          project_path: r.project_path ?? undefined,
          frameSeq: r.frame_seq,
          sessionId: r.session_id,
          turnId: r.turn_id,
          actor: r.actor as SentinelActor,
          eventType: r.event_type,
          title: r.title,
          content: r.content,
          metadata: r.metadata_json ? JSON.parse(r.metadata_json) : undefined,
          checksum: r.checksum,
          createdAt: r.created_at,
        }));
      }
    } catch {
      /* fallback a LIKE */
    }

    let fallbackSql = `
      SELECT * FROM frames
      WHERE actor = '[USER]' AND (title LIKE ? OR content LIKE ?)
    `;
    const like = `%${cleanQuery}%`;
    const fallbackParams: any[] = [like, like];

    if (options.projectPath) {
      fallbackSql += " AND project_path = ?";
      fallbackParams.push(path.resolve(options.projectPath));
    }

    fallbackSql += " ORDER BY created_at DESC LIMIT ?";
    fallbackParams.push(limit);

    const fallbackRows = this.db.prepare(fallbackSql).all(...fallbackParams) as any[];
    return fallbackRows.map((r) => ({
      id: r.id,
      project_path: r.project_path ?? undefined,
      frameSeq: r.frame_seq,
      sessionId: r.session_id,
      turnId: r.turn_id,
      actor: r.actor as SentinelActor,
      eventType: r.event_type,
      title: r.title,
      content: r.content,
      metadata: r.metadata_json ? JSON.parse(r.metadata_json) : undefined,
      checksum: r.checksum,
      createdAt: r.created_at,
    }));
  }

  // ==========================================================================
  // Notas Atómicas (Zettelkasten + Engram Topic Keys + Deduplicación)
  // ==========================================================================

  saveNote(note: Omit<SentinelNote, "id">): SentinelNote {
    const project = note.project || this.currentProject;
    const normHash = note.normalizedHash || normalizeTextForHash(`${note.title} ${note.content}`);

    const verificationFor = (revision: number) => {
      const evidence = note.verification;
      if (!evidence || (evidence.revision !== 0 && evidence.revision !== revision) ||
          evidence.projectPath !== this.projectRoot || note.project_path !== this.projectRoot ||
          evidence.fingerprint !== sentinelNoteFingerprint(note)) return null;
      return JSON.stringify({ ...evidence, revision });
    };

    const executeSave = (): SentinelNote => {
      // 1. Detección de duplicado exacto por normalized_hash
      const dupStmt = this.db.prepare(`
        SELECT * FROM notes
        WHERE project = ? AND normalized_hash = ? AND deleted_at IS NULL
        LIMIT 1
      `);
      const existingDup = dupStmt.get(project, normHash) as any;

      if (existingDup) {
        const updatedCount = (existingDup.duplicate_count || 1) + 1;
        this.db
          .prepare(`
            UPDATE notes
            SET duplicate_count = ?, proof_count = ?, status = ?, verification_json = ?, last_seen_at = datetime('now')
            WHERE id = ?
          `)
          .run(updatedCount, note.proofCount ?? 0, note.status || "proposal", verificationFor(existingDup.revision_count), existingDup.id);

        return this.mapNoteRow({
          ...existingDup,
          duplicate_count: updatedCount,
          verification_json: verificationFor(existingDup.revision_count),
          proof_count: note.proofCount ?? 0,
          status: note.status || "proposal",
          last_seen_at: new Date().toISOString(),
        });
      }

      // 2. Detección de actualización evolutiva por topic_key
      if (note.topicKey && note.topicKey.trim().length > 0) {
        const topicStmt = this.db.prepare(`
          SELECT * FROM notes
          WHERE project = ? AND topic_key = ? AND deleted_at IS NULL
          LIMIT 1
        `);
        const existingTopic = topicStmt.get(project, note.topicKey.trim()) as any;

        if (existingTopic) {
          const nextRev = (existingTopic.revision_count || 1) + 1;
          const conceptsJson = note.concepts ? JSON.stringify(note.concepts) : existingTopic.concepts_json;
          const filesJson = note.filesAffected ? JSON.stringify(note.filesAffected) : existingTopic.files_json;
          const blastRadiusJson = note.blastRadius ? JSON.stringify(note.blastRadius) : existingTopic.blast_radius_json;

          this.db
            .prepare(`
              UPDATE notes
              SET title = ?, content = ?, type = ?, glyph = ?,
                  revision_count = ?, normalized_hash = ?,
                  concepts_json = ?, files_json = ?, blast_radius_json = ?, proof_count = ?, status = ?, verification_json = ?,
                  updated_at = datetime('now'), last_seen_at = datetime('now')
              WHERE id = ?
            `)
            .run(
              note.title,
              note.content,
              note.type,
              note.glyph,
              nextRev,
              normHash,
              conceptsJson,
              filesJson,
              blastRadiusJson,
              note.proofCount ?? 0,
              note.status || "proposal",
              verificationFor(nextRev),
              existingTopic.id,
            );

          return this.mapNoteRow({
            ...existingTopic,
            title: note.title,
            content: note.content,
            type: note.type,
            glyph: note.glyph,
            revision_count: nextRev,
            verification_json: verificationFor(nextRev),
            normalized_hash: normHash,
            concepts_json: conceptsJson,
            files_json: filesJson,
            blast_radius_json: blastRadiusJson,
            proof_count: note.proofCount ?? 0,
            status: note.status || "proposal",
            updated_at: new Date().toISOString(),
            last_seen_at: new Date().toISOString(),
          });
        }
      }

      // 3. Inserción de nueva nota atómica
      const conceptsJson = note.concepts ? JSON.stringify(note.concepts) : null;
      const filesJson = note.filesAffected ? JSON.stringify(note.filesAffected) : null;
      const blastRadiusJson = note.blastRadius ? JSON.stringify(note.blastRadius) : null;

      const stmt = this.db.prepare(`
        INSERT INTO notes (
          project, project_path, scope, type, glyph, title, content, topic_key, normalized_hash,
          revision_count, duplicate_count, last_seen_at, concepts_json, files_json,
          blast_radius_json, proof_count, status, pinned, expires_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, datetime('now'), ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `);

      const result = stmt.run(
        project,
        note.project_path ? path.resolve(note.project_path) : this.projectRoot,
        note.scope || "project",
        note.type,
        note.glyph,
        note.title,
        note.content,
        note.topicKey || null,
        normHash,
        conceptsJson,
        filesJson,
        blastRadiusJson,
        note.proofCount ?? 1,
        note.status || "active",
        note.pinned ? 1 : 0,
        note.expiresAt || null,
      );

      const insertedId = Number(result.lastInsertRowid);
      this.db.prepare("UPDATE notes SET verification_json = ? WHERE id = ?").run(verificationFor(1), insertedId);
      return this.getNoteById(insertedId)!;
    };

    this.db.exec("BEGIN IMMEDIATE");
    try {
      const saved = executeSave();
      this.db.exec("COMMIT");
      return saved;
    } catch (err) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        /* ignore rollback failure */
      }
      throw err;
    }
  }

  getProjectRoot(): string { return this.projectRoot; }

  getNoteById(id: number): SentinelNote | null {
    const row = this.db.prepare("SELECT * FROM notes WHERE id = ?").get(id) as any;
    if (!row) return null;
    return this.mapNoteRow(row);
  }

  searchNotes(
    query: string,
    options: {
      project?: string;
      type?: SentinelNoteType;
      scope?: string;
      limit?: number;
      includeDeleted?: boolean;
    } = {},
  ): SentinelNote[] {
    const limit = options.limit ?? 20;
    const project = options.project || this.currentProject;

    if (!query || query.trim().length === 0) {
      return this.listNotes({ project, type: options.type, limit, scope: options.scope });
    }

    const cleanQuery = query.trim();
    const ftsQuery = formatFtsQuery(cleanQuery);

    // 1. Intentar con FTS5 trigram
    try {
      let sql = `
        SELECT n.* FROM notes_fts f
        JOIN notes n ON n.id = f.rowid
        WHERE notes_fts MATCH ?
      `;
      const params: any[] = [ftsQuery];

      if (!options.includeDeleted) {
        sql += " AND n.deleted_at IS NULL";
      }

      if (options.scope === "global") sql += " AND n.scope = 'global'";
      else {
        sql += " AND (n.project = ? OR n.scope = 'global')";
        params.push(project);
      }

      if (options.type) {
        sql += " AND n.type = ?";
        params.push(options.type);
      }

      sql += " ORDER BY bm25(notes_fts, 6.0, 1.0, 2.0, 5.0) LIMIT ?";
      params.push(limit);

      const rows = this.db.prepare(sql).all(...params) as any[];
      if (rows.length > 0) {
        return rows.map((r) => this.mapNoteRow(r));
      }
    } catch {
      /* fallback a LIKE */
    }

    // 2. Fallback a LIKE sobre título y contenido
    let fallbackSql = `
      SELECT * FROM notes
      WHERE (title LIKE ? OR content LIKE ? OR topic_key LIKE ?)
    `;
    const likeParam = `%${cleanQuery}%`;
    const fallbackParams: any[] = [likeParam, likeParam, likeParam];

    if (!options.includeDeleted) {
      fallbackSql += " AND deleted_at IS NULL";
    }

    if (options.scope === "global") fallbackSql += " AND scope = 'global'";
    else {
      fallbackSql += " AND (project = ? OR scope = 'global')";
      fallbackParams.push(project);
    }

    if (options.type) {
      fallbackSql += " AND type = ?";
      fallbackParams.push(options.type);
    }

    fallbackSql += " ORDER BY updated_at DESC LIMIT ?";
    fallbackParams.push(limit);

    const fallbackRows = this.db.prepare(fallbackSql).all(...fallbackParams) as any[];
    return fallbackRows.map((r) => this.mapNoteRow(r));
  }

  listNotes(
    options: {
      project?: string;
      type?: SentinelNoteType;
      scope?: string;
      limit?: number;
      offset?: number;
      includeDeleted?: boolean;
    } = {},
  ): SentinelNote[] {
    const limit = options.limit ?? 50;
    const offset = options.offset ?? 0;
    const project = options.project || this.currentProject;

    let sql = "SELECT * FROM notes WHERE 1=1";
    const params: any[] = [];

    if (!options.includeDeleted) {
      sql += " AND deleted_at IS NULL";
    }

    if (options.scope === "global") sql += " AND scope = 'global'";
    else {
      sql += " AND (project = ? OR scope = 'global')";
      params.push(project);
    }

    if (options.type) {
      sql += " AND type = ?";
      params.push(options.type);
    }

    sql += " ORDER BY pinned DESC, updated_at DESC LIMIT ? OFFSET ?";
    params.push(limit, offset);

    const rows = this.db.prepare(sql).all(...params) as any[];
    return rows.map((r) => this.mapNoteRow(r));
  }

  softDeleteNote(id: number): boolean {
    const res = this.db
      .prepare("UPDATE notes SET deleted_at = datetime('now') WHERE id = ? AND deleted_at IS NULL")
      .run(id);
    return res.changes > 0;
  }

  restoreNote(id: number): boolean {
    const res = this.db
      .prepare("UPDATE notes SET deleted_at = NULL, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NOT NULL")
      .run(id);
    return res.changes > 0;
  }

  pinNote(id: number, pinned: boolean): boolean {
    const res = this.db
      .prepare("UPDATE notes SET pinned = ?, updated_at = datetime('now') WHERE id = ?")
      .run(pinned ? 1 : 0, id);
    return res.changes > 0;
  }

  // ==========================================================================
  // Procedimientos / Runbooks Ejecutables (ReMe + Tencent Auto-Skills)
  // ==========================================================================

  saveProcedure(proc: SentinelProcedure): SentinelProcedure {
    const project = proc.project || this.currentProject;
    const stepsJson = JSON.stringify(proc.steps || []);

    const existing = this.db
      .prepare("SELECT * FROM procedures WHERE project = ? AND name = ? LIMIT 1")
      .get(project, proc.name) as any;

    if (existing) {
      this.db
        .prepare(`
          UPDATE procedures
          SET title = ?, trigger_pattern = ?, symptoms = ?, preconditions = ?,
              steps_json = ?, verification_cmd = ?, success_rate = ?, updated_at = datetime('now')
          WHERE id = ?
        `)
        .run(
          proc.title,
          proc.triggerPattern,
          proc.symptoms || null,
          proc.preconditions || null,
          stepsJson,
          proc.verificationCmd || null,
          proc.successRate ?? existing.success_rate ?? 1.0,
          existing.id,
        );

      return {
        ...proc,
        project_path: existing.project_path ?? undefined,
        id: existing.id,
        updatedAt: new Date().toISOString(),
      };
    }

    const stmt = this.db.prepare(`
      INSERT INTO procedures (
        project, project_path, name, title, trigger_pattern, symptoms, preconditions,
        steps_json, verification_cmd, success_rate, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `);

    const result = stmt.run(
      project,
      proc.project_path ? path.resolve(proc.project_path) : this.projectRoot,
      proc.name,
      proc.title,
      proc.triggerPattern,
      proc.symptoms || null,
      proc.preconditions || null,
      stepsJson,
      proc.verificationCmd || null,
      proc.successRate ?? 1.0,
    );

    return {
      ...proc,
      project_path: proc.project_path ? path.resolve(proc.project_path) : this.projectRoot,
      id: Number(result.lastInsertRowid),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  listProcedures(project?: string): SentinelProcedure[] {
    const p = project || this.currentProject;
    const rows = this.db
      .prepare("SELECT * FROM procedures WHERE project = ? ORDER BY updated_at DESC")
      .all(p) as any[];

    return rows.map((r) => ({
      id: r.id,
      project: r.project,
      project_path: r.project_path ?? undefined,
      name: r.name,
      title: r.title,
      triggerPattern: r.trigger_pattern,
      symptoms: r.symptoms || "",
      preconditions: r.preconditions || "",
      steps: r.steps_json ? JSON.parse(r.steps_json) : [],
      verificationCmd: r.verification_cmd || undefined,
      successRate: r.success_rate,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  searchProcedures(
    query: string,
    options: {
      project?: string;
      limit?: number;
    } = {},
  ): SentinelProcedure[] {
    const limit = options.limit ?? 10;
    const project = options.project || this.currentProject;

    if (!query || query.trim().length === 0) {
      return this.listProcedures(project).slice(0, limit);
    }

    const cleanQuery = query.trim();
    const ftsQuery = formatFtsQuery(cleanQuery);

    try {
      const sql = `
        SELECT p.* FROM procedures_fts f
        JOIN procedures p ON p.id = f.rowid
        WHERE procedures_fts MATCH ?
          AND p.project = ?
        ORDER BY bm25(procedures_fts, 6.0, 4.0, 8.0, 2.0, 1.0)
        LIMIT ?
      `;
      const rows = this.db.prepare(sql).all(ftsQuery, project, limit) as any[];
      if (rows.length > 0) {
        return rows.map((r) => ({
          id: r.id,
          project: r.project,
          project_path: r.project_path ?? undefined,
          name: r.name,
          title: r.title,
          triggerPattern: r.trigger_pattern,
          symptoms: r.symptoms || "",
          preconditions: r.preconditions || "",
          steps: r.steps_json ? JSON.parse(r.steps_json) : [],
          verificationCmd: r.verification_cmd || undefined,
          successRate: r.success_rate,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        }));
      }
    } catch {
      /* fallback a LIKE */
    }

    const fallbackSql = `
      SELECT * FROM procedures
      WHERE project = ? AND (title LIKE ? OR trigger_pattern LIKE ? OR name LIKE ?)
      ORDER BY updated_at DESC
      LIMIT ?
    `;
    const likeParam = `%${cleanQuery}%`;
    const rows = this.db.prepare(fallbackSql).all(project, likeParam, likeParam, likeParam, limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      project: r.project,
      project_path: r.project_path ?? undefined,
      name: r.name,
      title: r.title,
      triggerPattern: r.trigger_pattern,
      symptoms: r.symptoms || "",
      preconditions: r.preconditions || "",
      steps: r.steps_json ? JSON.parse(r.steps_json) : [],
      verificationCmd: r.verification_cmd || undefined,
      successRate: r.success_rate,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  // ==========================================================================
  // Enlaces y Relaciones Semánticas
  // ==========================================================================

  saveRelation(relation: SentinelRelation): SentinelRelation {
    const stmt = this.db.prepare(`
      INSERT INTO links (source_id, target_id, relation, reason, confidence, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `);

    const res = stmt.run(
      relation.sourceId,
      relation.targetId,
      relation.relation,
      relation.reason || null,
      relation.confidence ?? 1.0,
    );

    return {
      ...relation,
      id: Number(res.lastInsertRowid),
      createdAt: new Date().toISOString(),
    };
  }

  listRelationsForNote(noteId: number): SentinelRelation[] {
    const rows = this.db
      .prepare(`
        SELECT * FROM links
        WHERE source_id = ? OR target_id = ?
        ORDER BY created_at DESC
      `)
      .all(noteId, noteId) as any[];

    return rows.map((r) => ({
      id: r.id,
      sourceId: r.source_id,
      targetId: r.target_id,
      relation: r.relation,
      reason: r.reason || undefined,
      confidence: r.confidence,
      createdAt: r.created_at,
    }));
  }

  // ==========================================================================
  // Estadísticas del Centinela
  // ==========================================================================

  getStats(project?: string): SentinelStats {
    const p = project || this.currentProject;

    const framesRow = this.db.prepare("SELECT COUNT(*) as cnt FROM frames").get() as { cnt: number };
    const notesRow = this.db
      .prepare("SELECT COUNT(*) as cnt FROM notes WHERE (project = ? OR scope = 'global') AND deleted_at IS NULL")
      .get(p) as { cnt: number };
    const procRow = this.db
      .prepare("SELECT COUNT(*) as cnt FROM procedures WHERE project = ?")
      .get(p) as { cnt: number };
    const linksRow = this.db.prepare("SELECT COUNT(*) as cnt FROM links").get() as { cnt: number };

    const projectsRows = this.db
      .prepare("SELECT DISTINCT project FROM notes WHERE project IS NOT NULL AND deleted_at IS NULL")
      .all() as { project: string }[];

    return {
      framesCount: framesRow?.cnt ?? 0,
      notesCount: notesRow?.cnt ?? 0,
      proceduresCount: procRow?.cnt ?? 0,
      relationsCount: linksRow?.cnt ?? 0,
      activeProjects: projectsRows.map((r) => r.project),
      dbPath: this.dbPath,
    };
  }

  // ==========================================================================
  // Canonical Knowledge Graph Operations (Entities, Relations & Links)
  // ==========================================================================

  upsertEntity(entity: Omit<SentinelEntity, "id">): SentinelEntity {
    const project = entity.project || this.currentProject;
    const projectPath = entity.project_path ? path.resolve(entity.project_path) : this.projectRoot;
    const metadataStr = entity.metadata ? JSON.stringify(entity.metadata) : null;

    const existing = this.getEntity(project, entity.type, entity.canonicalName);
    if (existing && existing.id) {
      this.db
        .prepare(`
          UPDATE entities
          SET display_name = ?, metadata_json = ?, project_path = ?, updated_at = datetime('now')
          WHERE id = ?
        `)
        .run(entity.displayName || existing.displayName, metadataStr, projectPath, existing.id);

      return {
        ...existing,
        displayName: entity.displayName || existing.displayName,
        metadata: entity.metadata ?? existing.metadata,
        project_path: projectPath,
        updatedAt: new Date().toISOString(),
      };
    }

    const stmt = this.db.prepare(`
      INSERT INTO entities (
        project, project_path, type, canonical_name, display_name, metadata_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `);

    const result = stmt.run(
      project,
      projectPath,
      entity.type,
      entity.canonicalName,
      entity.displayName,
      metadataStr,
    );

    return {
      ...entity,
      id: Number(result.lastInsertRowid),
      project,
      project_path: projectPath,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  getEntity(project: string, type: SentinelEntityType, canonicalName: string): SentinelEntity | null {
    const row = this.db
      .prepare(`
        SELECT * FROM entities
        WHERE project = ? AND type = ? AND canonical_name = ?
        LIMIT 1
      `)
      .get(project, type, canonicalName) as any;

    if (!row) return null;
    return this.mapEntityRow(row);
  }

  getEntityById(id: number): SentinelEntity | null {
    const row = this.db.prepare("SELECT * FROM entities WHERE id = ?").get(id) as any;
    if (!row) return null;
    return this.mapEntityRow(row);
  }

  saveEntityRelation(relation: Omit<SentinelEntityRelation, "id">): SentinelEntityRelation {
    const stmt = this.db.prepare(`
      INSERT INTO entity_relations (source_entity_id, target_entity_id, relation_type, weight, created_at)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(source_entity_id, target_entity_id, relation_type) DO UPDATE SET
        weight = excluded.weight
    `);

    const result = stmt.run(
      relation.sourceEntityId,
      relation.targetEntityId,
      relation.relationType,
      relation.weight ?? 1.0,
    );

    return {
      ...relation,
      id: Number(result.lastInsertRowid),
      createdAt: new Date().toISOString(),
    };
  }

  linkNoteToEntity(noteId: number, entityId: number, role: SentinelNoteEntityLink["role"] = "relates_to"): void {
    this.db
      .prepare(`
        INSERT OR IGNORE INTO note_entity_links (note_id, entity_id, role, created_at)
        VALUES (?, ?, ?, datetime('now'))
      `)
      .run(noteId, entityId, role);
  }

  getEntitiesForNote(noteId: number): Array<SentinelEntity & { role: string }> {
    const rows = this.db
      .prepare(`
        SELECT e.*, l.role FROM note_entity_links l
        JOIN entities e ON e.id = l.entity_id
        WHERE l.note_id = ?
        ORDER BY l.created_at ASC
      `)
      .all(noteId) as any[];

    return rows.map((r) => ({
      ...this.mapEntityRow(r),
      role: r.role,
    }));
  }

  getNotesForEntity(entityId: number, limit = 10): SentinelNote[] {
    const rows = this.db
      .prepare(`
        SELECT n.* FROM note_entity_links l
        JOIN notes n ON n.id = l.note_id
        WHERE l.entity_id = ? AND n.deleted_at IS NULL
        ORDER BY n.updated_at DESC
        LIMIT ?
      `)
      .all(entityId, limit) as any[];

    return rows.map((r) => this.mapNoteRow(r));
  }

  traverseEntityGraph(
    startEntityId: number,
    maxHops = 2,
    maxEntities = 20,
  ): SentinelGraphNeighbor[] {
    const visited = new Set<number>([startEntityId]);
    const queue: Array<{ entityId: number; distance: number; relationType?: SentinelEntityRelation["relationType"] }> = [
      { entityId: startEntityId, distance: 0 },
    ];
    const neighbors: SentinelGraphNeighbor[] = [];

    while (queue.length > 0 && neighbors.length < maxEntities) {
      const current = queue.shift()!;

      if (current.distance > 0) {
        const entity = this.getEntityById(current.entityId);
        if (entity) {
          const linkedNotes = this.getNotesForEntity(current.entityId, 5);
          neighbors.push({
            entity,
            distance: current.distance,
            relationType: current.relationType,
            linkedNotes,
          });
        }
      }

      if (current.distance < maxHops) {
        const relationRows = this.db
          .prepare(`
            SELECT target_entity_id as neighbor_id, relation_type FROM entity_relations WHERE source_entity_id = ?
            UNION
            SELECT source_entity_id as neighbor_id, relation_type FROM entity_relations WHERE target_entity_id = ?
          `)
          .all(current.entityId, current.entityId) as Array<{ neighbor_id: number; relation_type: SentinelEntityRelation["relationType"] }>;

        for (const rel of relationRows) {
          if (!visited.has(rel.neighbor_id)) {
            visited.add(rel.neighbor_id);
            queue.push({
              entityId: rel.neighbor_id,
              distance: current.distance + 1,
              relationType: rel.relation_type,
            });
          }
        }
      }
    }

    return neighbors;
  }

  // ==========================================================================
  // Vector Operations (Pure JS Cosine Search & Embedding Persistence)
  // ==========================================================================

  saveNoteEmbedding(noteId: number, embedding: number[], modelId = "e5-small-v2"): void {
    if (!embedding || embedding.length === 0) return;
    this.db
      .prepare(`
        INSERT INTO note_embeddings (note_id, dimensions, embedding_json, model_id, created_at)
        VALUES (?, ?, ?, ?, datetime('now'))
        ON CONFLICT(note_id) DO UPDATE SET
          dimensions = excluded.dimensions,
          embedding_json = excluded.embedding_json,
          model_id = excluded.model_id
      `)
      .run(noteId, embedding.length, JSON.stringify(embedding), modelId);
  }

  getNoteEmbedding(noteId: number): number[] | null {
    const row = this.db.prepare("SELECT embedding_json FROM note_embeddings WHERE note_id = ?").get(noteId) as any;
    if (!row?.embedding_json) return null;
    try {
      return JSON.parse(row.embedding_json);
    } catch {
      return null;
    }
  }

  searchNotesVector(
    queryEmbedding: number[],
    options: {
      limit?: number;
      minSimilarity?: number;
      scope?: string;
      project?: string;
    } = {},
  ): Array<{ note: SentinelNote; similarity: number }> {
    if (!queryEmbedding || queryEmbedding.length === 0) return [];
    const limit = options.limit ?? 20;
    const minSim = options.minSimilarity ?? 0.70;
    const project = options.project || this.currentProject;

    let sql = `
      SELECT n.*, e.embedding_json FROM note_embeddings e
      JOIN notes n ON n.id = e.note_id
      WHERE n.deleted_at IS NULL
    `;
    const params: any[] = [];

    if (options.scope === "global") {
      sql += " AND n.scope = 'global'";
    } else {
      sql += " AND (n.project = ? OR n.scope = 'global')";
      params.push(project);
    }

    const rows = this.db.prepare(sql).all(...params) as any[];
    const scored: Array<{ note: SentinelNote; similarity: number }> = [];

    for (const r of rows) {
      if (!r.embedding_json) continue;
      try {
        const vec = JSON.parse(r.embedding_json);
        const sim = cosineSimilarity(queryEmbedding, vec);
        if (sim >= minSim) {
          scored.push({
            note: this.mapNoteRow(r),
            similarity: sim,
          });
        }
      } catch {
        /* ignore parsing errors */
      }
    }

    scored.sort((a, b) => b.similarity - a.similarity);
    return scored.slice(0, limit);
  }

  private mapEntityRow(r: any): SentinelEntity {
    return {
      id: r.id,
      project: r.project,
      project_path: r.project_path ?? undefined,
      type: r.type as SentinelEntityType,
      canonicalName: r.canonical_name,
      displayName: r.display_name,
      metadata: r.metadata_json ? JSON.parse(r.metadata_json) : undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  private mapNoteRow(r: any): SentinelNote {
    return {
      verification: r.verification_json ? JSON.parse(r.verification_json) : undefined,
      id: r.id,
      project: r.project,
      project_path: r.project_path ?? undefined,
      scope: r.scope,
      type: r.type as SentinelNoteType,
      glyph: r.glyph,
      title: r.title,
      content: r.content,
      topicKey: r.topic_key || undefined,
      normalizedHash: r.normalized_hash || undefined,
      revisionCount: r.revision_count,
      duplicateCount: r.duplicate_count,
      lastSeenAt: r.last_seen_at,
      concepts: r.concepts_json ? JSON.parse(r.concepts_json) : undefined,
      filesAffected: r.files_json ? JSON.parse(r.files_json) : undefined,
      blastRadius: r.blast_radius_json ? JSON.parse(r.blast_radius_json) : undefined,
      proofCount: r.proof_count,
      status: r.status,
      pinned: Boolean(r.pinned),
      expiresAt: r.expires_at || undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      deletedAt: r.deleted_at || null,
    };
  }
}
