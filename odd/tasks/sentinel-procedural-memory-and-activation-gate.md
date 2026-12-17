# Sentinel Procedural Memory and Activation Gate

## Specs

S1: Weighted BM25 in FTS5: In `dc-sentinel-db.ts`, FTS5 queries must use column weights prioritizing `title` (6.0) and `topic_key` (4.0) over `content` (1.0).
S2: Activation Evidence Gate: In `dc-sentinel-recall.ts`, calculate intent-token coverage against titles and keywords/topics. If coverage is 0, reject the note as false-positive match (`no_match`). Detect near-ties (<20% score gap with divergent coverage).
S3: Procedural Memory Integration: Connect the existing `procedures` table to a virtual FTS5 table `procedures_fts` in `dc-sentinel-db.ts` with sync triggers. Query procedures in `performLocalRecall` so approved procedural recipes are retrieved and injected with high relevance.
S4: Verification Lifecycle & Status: Update `SentinelNote` status with `verified` / `needs_review` awareness, validating that test pass evidence sets verified status.

## Tasks

- [x] T1 (S1): Add BM25 column weighting to FTS5 query in `dc-sentinel-db.ts`. (commit: 7589f09)
- [x] T2 (S2): Implement Activation Evidence Gate and coverage filtering in `dc-sentinel-recall.ts`. (commit: 7589f09)
- [x] T3 (S3): Create `procedures_fts` with sync triggers and integrate procedures lookup in `dc-sentinel-db.ts` & `dc-sentinel-recall.ts`. (commit: 7589f09)
- [x] T4 (S4): Add comprehensive unit tests in `test/dc-sentinel-activation-gate.test.ts` and verify existing tests pass. (commit: 7589f09)

## Log

L1: "dale implementa las actualizaciones pilas"
L2: Commit 7589f09 created on feat/sentinel-activation-and-procedures with verified unit tests.
