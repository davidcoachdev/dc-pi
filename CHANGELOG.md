# Changelog de dc-pi (Historial de Merges y Commits)

> Registro cronológico estructurado por eventos de **Merge** y **Commits** integrados en la rama principal (`master`), sin agrupación por versiones arbitrarias.

**Total de integraciones en master:** 231

---

## 🔀 [Merge] Merge branch 'feat/shortcut-alt-shift-new-session' into master

- **Fecha:** `2026-12-08`
- **Merge Commit:** `021f976` (`021f976067`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `fac51b9` - **feat(keys): bind alt+shift+n to app.session.new and harden markdown heading fallback** (davidcoachdev, `2026-12-08`)

---

## 🔀 [Merge] merge: feat/native-typosquat-guard into master (native typosquatting and unicode homoglyph protection)

- **Fecha:** `2026-12-08`
- **Merge Commit:** `280796f` (`280796fd6d`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `2f7f9bd` - **feat(scan-guard): add native typosquatting and unicode homoglyph protection** (davidcoachdev, `2026-12-08`)

---

## 🔀 [Merge] Merge branch 'feat/deepseek-vip-taxi' into master

- **Fecha:** `2026-12-06`
- **Merge Commit:** `9487824` (`9487824e46`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `dcd8b34` - **feat(taxis): register deepseek vip taxi unit and model calibration** (davidcoachdev, `2026-12-06`)

---

## 🔀 [Merge] Merge branch 'feat/nvia-vip-taxi-nemotron' into master

- **Fecha:** `2026-12-06`
- **Merge Commit:** `3b8ea54` (`3b8ea5433a`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `77ffe47` - **fix(taxis): purge typo alias nvia keeping only canonical nvidia vip taxi** (davidcoachdev, `2026-12-06`)
- `d589a12` - **feat(taxis): register nvia and nvidia vip taxi units for nemotron reasoning model** (davidcoachdev, `2026-12-06`)
- `1f54552` - **fix(quota): render wallet balance without fake percentages and add mwapi vip taxi tests** (davidcoachdev, `2026-12-04`)
- `dab30c0` - **feat(quota): add mwapi provider balance to dc-quota and register vip taxi** (davidcoachdev, `2026-12-04`)

---

## 🔀 [Merge] Merge branch 'feat/sentinel-graph-and-rrf' into master

- **Fecha:** `2026-12-03`
- **Merge Commit:** `e131c35` (`e131c357fb`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `e33c7b0` - **feat(dc-sentinel): add user prompt FTS5 search and dc_sentinel_recall read-only tool** (davidcoachdev, `2026-12-03`)
- `351aca7` - **feat(dc-sentinel): add pure typescript RRF hybrid search and resilient embedding circuit breaker** (davidcoachdev, `2026-12-03`)
- `0349c0e` - **feat(dc-sentinel): implement canonical knowledge graph and BFS traversal for pre-flight recall** (davidcoachdev, `2026-12-03`)

---

## 🔀 [Merge] Merge branch 'feat/skill-guard' into master

- **Fecha:** `2026-12-03`
- **Merge Commit:** `6195ca0` (`6195ca07b4`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `9832211` - **feat(security): implement dc-skill-guard and harden anti-ssrf redirect validation** (davidcoachdev, `2026-12-03`)

---

## 🔀 [Merge] Merge branch 'fix/cpam-models-and-taxi-account-format' into master

- **Fecha:** `2026-12-02`
- **Merge Commit:** `dbe2eba` (`dbe2ebaf86`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `488f569` - **fix(taxis,models): deduplicate hyphenated CPAM/VIP accounts and purge stale models** (davidcoachdev, `2026-12-02`)

---

## 🔀 [Merge] Merge branch 'fix/headless-taxi-ac-hyphen-and-light-default' into master

- **Fecha:** `2026-12-02`
- **Merge Commit:** `d08210f` (`d08210fb7f`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `455cd99` - **fix(dc-agents): enforce ac-XX priority and lightweight model in headless taxi dispatch** (davidcoachdev, `2026-12-02`)

---

## 🔀 [Merge] Merge branch 'fix/quota-parsing-and-provider'

- **Fecha:** `2026-12-01`
- **Merge Commit:** `5390679` (`5390679292`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `aa8571c` - **fix(quota): handle quota-v1 percent scale, weekly gemini floor, and sidebar family labels** (davidcoachdev, `2026-12-01`)

---

## 🔀 [Merge] Merge branch 'feat/headless-taxi-dispatch' into master

- **Fecha:** `2026-12-01`
- **Merge Commit:** `b1082ca` (`b1082ca3f5`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `6327ea4` - **feat(taxi): support headless taxi dispatch with model validation in dc-agents** (davidcoachdev, `2026-12-01`)

---

## 🔀 [Merge] Merge branch 'feat/update-taxi-model-to-flash-tiered' into master

- **Fecha:** `2026-12-01`
- **Merge Commit:** `3e4191c` (`3e4191c0e4`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `36bfa72` - **feat(agents): update default taxi and ephemeral agent model to gemini-3.8-flash-tiered** (davidcoachdev, `2026-12-01`)

---

## 🔀 [Merge] Merge branch 'feat/reload-cpam-models'

- **Fecha:** `2026-12-01`
- **Merge Commit:** `5aad6ad` (`5aad6ad442`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `642074b` - **feat(models,taxis): reload live cpam catalog, prune stale models and auto-reconcile obsolete fleet taxis** (davidcoachdev, `2026-12-01`)

---

## 🔀 [Merge] Merge branch 'refactor/ola3a-core-decoupling-and-lifecycle'

- **Fecha:** `2026-11-30`
- **Merge Commit:** `c4246ec` (`c4246ec732`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `ddc51ff` - **refactor(core,lifecycle): decouple pi imports in core, isolate sqlite paths and harden timer lifecycle** (davidcoachdev, `2026-11-30`)

---

## 🔀 [Merge] Merge branch 'fix/ola2-tui-memory-and-concurrency'

- **Fecha:** `2026-11-30`
- **Merge Commit:** `81856eb` (`81856eba51`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `1a12b0e` - **fix(tui,concurrency,taxi): harden tui memory leaks, extract dc-process and purge legacy asiento vip taxi** (davidcoachdev, `2026-11-30`)

---

## 🔀 [Merge] Merge branch 'feat/preamble-and-course-curator'

- **Fecha:** `2026-11-29`
- **Merge Commit:** `3662730` (`3662730e99`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `1b12f98` - **feat(dc-preamble,dc-youtube): harden system preamble for google and add course curator with vtt cue segmentation** (davidcoachdev, `2026-11-29`)

---

## 🔀 [Merge] Merge branch 'fix/ola1b-ipc-gateway-and-tools-security'

- **Fecha:** `2026-11-24`
- **Merge Commit:** `24f9918` (`24f9918e66`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `89c03b0` - **fix(security): harden adb escaping, services/engram/mailbox traversal guards, and git ref validation** (davidcoachdev, `2026-11-24`)
- `83839fa` - **fix(security): harden owasp redaction/confinement, audio synthesizer, and browser/youtube SSRF guards** (davidcoachdev, `2026-11-24`)
- `866f88d` - **fix(security): harden supervisor IPC auth/permissions and GitHub webhook HMAC gateway** (davidcoachdev, `2026-11-24`)

---

## 🔀 [Merge] Merge branch 'fix/ola1a-security-and-paths'

- **Fecha:** `2026-11-24`
- **Merge Commit:** `ebbb6e3` (`ebbb6e37a1`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `c316084` - **refactor(dc-paths): extract pure path confinement helper and unify split-brain dc-studio paths** (davidcoachdev, `2026-11-24`)
- `7a1cc47` - **fix(dc-approval): enforce scoped single-use allowed-once grants without permanent SQLite escalation** (davidcoachdev, `2026-11-24`)
- `0fafc1c` - **fix(security): close dc-scan-guard bypasses and harden dc-ptc VM sandbox and symlink confinement** (davidcoachdev, `2026-11-24`)

---

## 🔀 [Merge] Merge branch 'feat/complete-dc-control-super-agents'

- **Fecha:** `2026-11-23`
- **Merge Commit:** `6da8e05` (`6da8e05016`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `592fb23` - **feat(dc-control,sidebar): purge legacy dc-webhook aliases and add interactive agent/config sub-tabs in CTRL card** (davidcoachdev, `2026-11-23`)

---

## 🔀 [Merge] Merge branch 'feat/complete-super-agent-factory-gateway'

- **Fecha:** `2026-11-23`
- **Merge Commit:** `5839084` (`5839084174`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `8bde527` - **feat(dc-agents): complete neutral GitHub ingress gateway, registry trigger routing, createSuperAgent CLI, and federated UI** (davidcoachdev, `2026-11-23`)

---

## 🔀 [Merge] Merge branch 'feat/complete-pr-conflict-resolver-agent99'

- **Fecha:** `2026-11-23`
- **Merge Commit:** `dbe9605` (`dbe96051d3`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `2f0f0a0` - **feat(dc-agents): complete autonomous PR conflict resolver with fleet taxi lease and supervisor verification** (davidcoachdev, `2026-11-23`)

---

## 🔀 [Merge] Merge branch 'chore/reconcile-odd-tasks-status'

- **Fecha:** `2026-11-23`
- **Merge Commit:** `39384ee` (`39384ee473`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `2d03328` - **fix(dc-agents,tests): repair daemon stop, moderation strike ordering, PR inspector tests, and reconcile ODD tasks** (davidcoachdev, `2026-11-23`)

---

## 🔀 [Merge] Merge branch 'feat/asiento-taxi-vip'

- **Fecha:** `2026-11-23`
- **Merge Commit:** `dd71e70` (`dd71e7040a`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `64998b9` - **feat(dc-taxi): agregar soporte para cuentas VIP de tipo asiento** (davidcoachdev, `2026-11-23`)

---

## 🔀 [Merge] merge: feat/dc-comment-moderation-and-strike-system into master

- **Fecha:** `2026-11-23`
- **Merge Commit:** `6921906` (`69219068eb`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `07c54eb` - **feat(dc-moderation): implementar analizador de seguridad, sistema de 3-strikes y gestion de bloqueados en dc-control** (davidcoachdev, `2026-11-23`)

---

## 🔀 [Merge] merge: feat/dc-pr-conflict-resolver-agent99 into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `60c1142` (`60c1142c87`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `ed73cf2` - **feat(dc-agents): implementar resolucion autonoma de conflictos de pr para super-agente 99** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: fix/dc-pr-comment-bot-signature into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `7482bc3` (`7482bc3cb1`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `24927b4` - **fix(dc-agents): dinamizar firma conversacional para super-agente 99 en respuestas de pull requests** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: fix/dc-pr-comment-routing-agent99 into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `d73548f` (`d73548ffdb`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `6c4bbc2` - **fix(dc-agents): derivar comentarios de pull requests a super-agente 99 y reservar issues para agente 86** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: fix/dc-chat-agent99-routing-and-mouse into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `0c1daa1` (`0c1daa167d`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `c8301ba` - **fix(dc-chat): corregir etiqueta visual de remitente para agente 99 y anadir soporte de clic/scroll de mouse** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: feat/dc-super-agent-99-pr-inspector into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `93fa88f` (`93fa88f0c6`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `09c03c7` - **feat(dc-agents): implementar super-agente 99 inspectora de prs y quality gate** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: feat/dc-super-agent-factory-and-gateway into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `c0ad92b` (`c0ad92b643`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `98c9f1b` - **feat(dc-agents): desacoplar gateway ingress e implementar fábrica canónica de super-agentes** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: feat/dc-control-global-chat into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `b18989f` (`b18989f526`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `cf87711` - **feat(dc-control): unificar chat global con soporte para supervisor y super-agentes** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: fix/dc-issue-conversational-agent-scope into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `654d2b3` (`654d2b3812`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `37449c0` - **fix(dc-agents): route all owner conversational questions to intelligent agent instead of static fallback** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: fix/dc-chat-scroll-keybindings into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `4c8d12d` (`4c8d12d139`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `ea17168` - **fix(dc-agents): support full key matching for ctrl+up and ctrl+down chat scrolling** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: feat/dc-chat-markdown-rendering into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `4edc7b1` (`4edc7b1b17`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `fbe1db0` - **feat(dc-agents): render rich markdown in chat messenger messages** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: feat/dc-chat-messenger-modal-redesign into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `e100d85` (`e100d85748`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `90ddd23` - **feat(dc-agents): resize chat modal to 80x80 with dual-panel switching, independent chat scroll and dc-window footer** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: feat/dc-chat-interactive-input-and-button-fixes into master

- **Fecha:** `2026-11-22`
- **Merge Commit:** `bc55b55` (`bc55b55d18`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `f24ce4c` - **feat(dc-agents): direct interactive chat with super-agent and full button handling in chat modal** (davidcoachdev, `2026-11-22`)

---

## 🔀 [Merge] merge: feat/dc-control-chat-messenger-view into master

- **Fecha:** `2026-11-21`
- **Merge Commit:** `db50c9a` (`db50c9afa2`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `621f360` - **feat(dc-agents): sovereign sqlite chat db and dual-panel messenger modal for super-agents** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] merge: feat/dc-super-agent-interactive-messenger into master

- **Fecha:** `2026-11-21`
- **Merge Commit:** `bf109e5` (`bf109e58b1`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `afa229d` - **feat(dc-agents): conversational intelligence and interactive chat approval modal for super-agent 86** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] merge: fix/dc-super-agent-daemon-persistence into master

- **Fecha:** `2026-11-21`
- **Merge Commit:** `25ee8d4` (`25ee8d459c`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `44e2f4d` - **fix(dc-control): inspect OS process table to preserve Super-Agent daemon active status across Pi restarts** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] merge: fix/dc-control-reload-icon-inner-space into master

- **Fecha:** `2026-11-21`
- **Merge Commit:** `65ce216` (`65ce216c33`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `f5b18cc` - **style(dc-control): add symmetric padding inside reload button [ ↻ ]** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] merge: fix/dc-control-card-spacing into master

- **Fecha:** `2026-11-21`
- **Merge Commit:** `52c0186` (`52c018613b`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `1abfbbb` - **style(dc-control): add proper spacing before and after reload button in sidebar card** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] merge: fix/dc-process-scanner-parent-filter into master

- **Fecha:** `2026-11-21`
- **Merge Commit:** `02a7734` (`02a7734112`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `4d6c2fa` - **fix(dc-control): filter out internal child worker processes in process scanner** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] merge: fix/dc-control-reload-and-click-flow into master

- **Fecha:** `2026-11-21`
- **Merge Commit:** `6a379be` (`6a379bee36`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `c105e90` - **fix(dc-control): add trailing space to reload icon and ensure clean tunnel process cleanup on reload** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] merge: fix/dc-control-card-click-and-reload into master

- **Fecha:** `2026-11-21`
- **Merge Commit:** `6324547` (`6324547649`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `eb45ef0` - **fix(sidebar): dispatch mouse events through ScrollView to body components** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] merge: feat/dc-control-realtime-session-sync into master

- **Fecha:** `2026-11-21`
- **Merge Commit:** `9426ed4` (`9426ed4734`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `3fd3526` - **feat(dc-control): realtime session connection events and refresh trigger for sidebar card** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] Merge branch 'feat/dc-control-agent-role-classification'

- **Fecha:** `2026-11-21`
- **Merge Commit:** `c1974f7` (`c1974f73c7`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `e87d074` - **feat(dc-control): classify running pi processes by role (orchestrator vs super-agent 86/99) and state** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] Merge branch 'feat/dc-control-realtime-os-process-discovery'

- **Fecha:** `2026-11-21`
- **Merge Commit:** `4767485` (`4767485782`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `9d198f8` - **feat(dc-control): add live socket sessions query and native os process discovery for active pi labs** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] Merge branch 'fix/dc-control-full-fidelity-and-modal-repair'

- **Fecha:** `2026-11-21`
- **Merge Commit:** `c1662b2` (`c1662b2875`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `420e45f` - **fix(dc-control): resolve launcher ESM dirname error, desmock modal, fix double footer and restore card fidelity** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] Merge branch 'fix/dc-control-card-clarity-and-daemon-status'

- **Fecha:** `2026-11-21`
- **Merge Commit:** `feca508` (`feca508339`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `3483b69` - **fix(dc-control): relocate supervisor daemon paths to canonical dc-paths hierarchy and clean up ctrl card** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] Merge branch 'feat/dc-sidebar-dedicated-taxis-and-control-tabs'

- **Fecha:** `2026-11-21`
- **Merge Commit:** `2c3d114` (`2c3d114bd8`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `558c041` - **feat(dc-sidebar): separate quotas into work tab and dedicate taxis to slot 3 in 8-tab layout** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] Merge branch 'feat/dc-control-sidebar-tab'

- **Fecha:** `2026-11-21`
- **Merge Commit:** `9605626` (`9605626bda`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `6d34e8e` - **feat(dc-sidebar): reorganize tabs to 7 slots, unify dc-control multisession hub in ctrl and update keymap help** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] Merge branch 'feat/dc-control-pi-lifecycle-hooks'

- **Fecha:** `2026-11-21`
- **Merge Commit:** `7148b85` (`7148b85ead`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `fdf35c9` - **feat(dc-control): wire pi session lifecycle hooks to autonomous supervisor** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] Merge branch 'feat/dc-control-supervisor-core'

- **Fecha:** `2026-11-21`
- **Merge Commit:** `5334239` (`5334239f78`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `1ed5fb9` - **feat(dc-control): implement autonomous supervisor daemon hub and ipc channel** (davidcoachdev, `2026-11-21`)

---

## 🔀 [Merge] Merge branch 'feat/dc-cost-ranking-command'

- **Fecha:** `2026-11-19`
- **Merge Commit:** `5931811` (`59318117a1`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `725953a` - **feat(taxis): add /dc-cost command to display account cost rankings and fleet metrics from sqlite ledger** (davidcoachdev, `2026-11-19`)

---

## 🔀 [Merge] Merge branch 'feat/dc-taxis-account-history-view'

- **Fecha:** `2026-11-19`
- **Merge Commit:** `11afef2` (`11afef24bb`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `5e630ab` - **feat(taxis): display individual account history, cost metrics and workshop log in taxis panel** (davidcoachdev, `2026-11-19`)

---

## 🔀 [Merge] Merge branch 'feat/dc-storage-hierarchy-and-taxi-ledger'

- **Fecha:** `2026-11-19`
- **Merge Commit:** `a3cde87` (`a3cde87ff5`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `6b30a47` - **feat(taxis): implement sqlite ledger, subsystem storage hierarchy and canonical tos violation classification** (davidcoachdev, `2026-11-19`)

---

## 🔀 [Merge] Merge branch 'refactor/remove-nan-models-and-taxis'

- **Fecha:** `2026-11-18`
- **Merge Commit:** `b7a4503` (`b7a450314f`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `8c2396c` - **refactor(taxi): remove obsolete nan models, accounts and credentials** (davidcoachdev, `2026-11-18`)

---

## 🔀 [Merge] merge: feat(antigravity) into master

- **Fecha:** `2026-11-18`
- **Merge Commit:** `9d71a12` (`9d71a122a3`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `aba3b0d` - **feat(antigravity): calibrate gemini models, sanitize pi prompt leaks and enforce context window** (davidcoachdev, `2026-11-18`)

---

## 🔀 [Merge] Merge branch 'feat/dc-skill-curator'

- **Fecha:** `2026-11-18`
- **Merge Commit:** `31300be` (`31300be7fe`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `b377aa8` - **feat(skills): implement dc-skill-curator for canonical skill learning from engram** (davidcoachdev, `2026-11-18`)

---

## 🔀 [Merge] Merge branch 'feat/dc-arena-multi-taxi'

- **Fecha:** `2026-11-18`
- **Merge Commit:** `6ef4638` (`6ef46384f0`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `d235eb8` - **feat(arena): implement dc-arena multi-model contest in isolated worktrees** (davidcoachdev, `2026-11-18`)

---

## 🔀 [Merge] Merge branch 'feat/layer0-destructive-and-worktrees'

- **Fecha:** `2026-11-18`
- **Merge Commit:** `be54e7a` (`be54e7a765`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `250ee50` - **feat(security): add layer-0 destructive command filter, semantic account quarantine, and ephemeral worktree isolation** (davidcoachdev, `2026-11-18`)

---

## 🔀 [Merge] Merge branch 'feat/taxi-vip-uc-accounts-and-models'

- **Fecha:** `2026-11-17`
- **Merge Commit:** `de1e698` (`de1e698ed8`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `8a43b52` - **refactor(audit): remediate full dc-pi audit findings across runners, security, tui, and lifecycle** (davidcoachdev, `2026-11-17`)

---

## 🔀 [Merge] Merge branch 'fix/antigravity-default-preamble'

- **Fecha:** `2026-11-16`
- **Merge Commit:** `896e4c5` (`896e4c5684`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `b51161a` - **fix(dc-preamble): use minimal default system preamble** (davidcoachdev, `2026-11-16`)

---

## 🔀 [Merge] merge: normalize structured prompt branding labels

- **Fecha:** `2026-11-16`
- **Merge Commit:** `b8ec0a2` (`b8ec0a23fa`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `ae46343` - **fix(dc-preamble): normalize structured prompt branding labels** (davidcoachdev, `2026-11-16`)

---

## 🔀 [Merge] merge: dc-takeover human intervention modal

- **Fecha:** `2026-11-15`
- **Merge Commit:** `2ccfbd7` (`2ccfbd7fdc`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `1c992da` - **feat(dc-takeover): introduce human takeover modal and dc_takeover_request tool** (davidcoachdev, `2026-11-15`)

---

## 🔀 [Merge] merge: dc-agents grounding ledger

- **Fecha:** `2026-11-15`
- **Merge Commit:** `ce60f8b` (`ce60f8b2c6`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `b8da52b` - **feat(dc-agents): introduce grounding ledger and ungrounded report auditing** (davidcoachdev, `2026-11-15`)

---

## 🔀 [Merge] Merge branch 'fix/dc-mobile-viewer-dim-ref-error'

- **Fecha:** `2026-11-15`
- **Merge Commit:** `d6728af` (`d6728aff32`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `517dbc6` - **fix(dc-mobile): declare missing DIM ANSI constant in viewer script** (davidcoachdev, `2026-11-15`)

---

## 🔀 [Merge] Merge branch 'fix/dc-mobile-viewer-close-keys'

- **Fecha:** `2026-11-15`
- **Merge Commit:** `8f3a210` (`8f3a210616`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `cea2531` - **fix(dc-mobile): allow closing viewer via window decorations and q/Esc** (davidcoachdev, `2026-11-15`)

---

## 🔀 [Merge] Merge branch 'fix/dc-mobile-viewer-icat-stdin-no'

- **Fecha:** `2026-11-15`
- **Merge Commit:** `fbb12a8` (`fbb12a8aad`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `20931e4` - **fix(dc-mobile): pass --stdin no to kitten icat to prevent phantom second image** (davidcoachdev, `2026-11-15`)

---

## 🔀 [Merge] Merge branch 'fix/dc-mobile-viewer-live-frames'

- **Fecha:** `2026-11-15`
- **Merge Commit:** `fdf351a` (`fdf351adbf`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `88303e9` - **fix(dc-mobile): give the viewer frames to show** (davidcoachdev, `2026-11-15`)

---

## 🔀 [Merge] Merge branch 'feat/dc-preamble-replace'

- **Fecha:** `2026-11-15`
- **Merge Commit:** `402dd10` (`402dd10381`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `3a0ee48` - **feat(dc-preamble): replace the system preamble natively** (davidcoachdev, `2026-11-15`)

---

## 🔀 [Merge] Merge branch 'feat/dc-mobile-sidebar-tab'

- **Fecha:** `2026-11-15`
- **Merge Commit:** `a6170fe` (`a6170febe9`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `0759643` - **docs(dc-mobile): document the seven sidebar tabs** (davidcoachdev, `2026-11-15`)
- `e94cc59` - **feat(dc-mobile): add the [4] MOBILE supervisor card to the sidebar** (davidcoachdev, `2026-11-15`)
- `fd2dc95` - **feat(dc-mobile): add the activity log bus for the sidebar card** (davidcoachdev, `2026-11-15`)
- `2f1856b` - **feat(dc-sidebar): reserve sidebar tab 4 for MOBILE** (davidcoachdev, `2026-11-15`)

---

## 🔀 [Merge] merge: dc-mobile manual Wi-Fi port entry

- **Fecha:** `2026-11-15`
- **Merge Commit:** `8b10a67` (`8b10a674f3`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `d6a025b` - **revert(dc-mobile): drop phone-UI port discovery for a prefilled host** (davidcoachdev, `2026-11-15`)

---

## 🔀 [Merge] merge: dc-mobile port discovery from the phone UI

- **Fecha:** `2026-11-14`
- **Merge Commit:** `a0249d8` (`a0249d8758`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `03e7180` - **feat(dc-mobile): discover the wireless debugging port from the phone UI** (davidcoachdev, `2026-11-14`)

---

## 🔀 [Merge] merge: dc-mobile skill evidence and mobile-controller brick

- **Fecha:** `2026-11-14`
- **Merge Commit:** `0c31d75` (`0c31d75aa0`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `1271ccb` - **docs(dc-mobile): record verified adb workflows and complete the mobile-controller brick** (davidcoachdev, `2026-11-14`)

---

## 🔀 [Merge] merge: dc-mobile pairing loop fix

- **Fecha:** `2026-11-14`
- **Merge Commit:** `256f2c0` (`256f2c09ec`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `20a9799` - **fix(dc-mobile): stop asking to pair again after a successful pairing** (davidcoachdev, `2026-11-14`)

---

## 🔀 [Merge] merge: dc-mobile single Wi-Fi path with progress screen

- **Fecha:** `2026-11-14`
- **Merge Commit:** `c88936c` (`c88936cfd9`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `cd99570` - **feat(dc-mobile): single Wi-Fi path with a live progress screen** (davidcoachdev, `2026-11-14`)

---

## 🔀 [Merge] merge: dc-mobile Wi-Fi wizard pairing flow

- **Fecha:** `2026-11-14`
- **Merge Commit:** `a57f248` (`a57f2483e2`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `f75dc4e` - **fix(dc-mobile): pair from a refused connect and ask the main address after pairing** (davidcoachdev, `2026-11-14`)

---

## 🔀 [Merge] merge: mDNS connect after Wi-Fi pairing

- **Fecha:** `2026-11-14`
- **Merge Commit:** `39f360a` (`39f360a705`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `030b709` - **fix(dc-mobile): connect to the mDNS port after pairing** (davidcoachdev, `2026-11-14`)

---

## 🔀 [Merge] merge: Alt+Shift+M hotkey for dc-mobile

- **Fecha:** `2026-11-14`
- **Merge Commit:** `32775e7` (`32775e7e07`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `9843b8c` - **feat(dc-mobile): bind Alt+Shift+M to the Android connection panel** (davidcoachdev, `2026-11-14`)

---

## 🔀 [Merge] merge: feat/dc-mobile into master

- **Fecha:** `2026-11-14`
- **Merge Commit:** `121295a` (`121295a6d0`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `4b071c5` - **feat(dc-mobile): tools, command, skill and extension registration** (davidcoachdev, `2026-11-14`)
- `1ff1f27` - **feat(dc-mobile): connection supervisor with USB auto-attach and mDNS** (davidcoachdev, `2026-11-14`)
- `50b6c6c` - **feat(dc-mobile): connection model, USB permissions and Wi-Fi pairing** (davidcoachdev, `2026-11-14`)
- `903e6d1` - **feat(dc-mobile): adb driver, hierarchy parser and live viewer** (davidcoachdev, `2026-11-14`)

---

## 🔀 [Merge] merge: feat/super-agent-factory-resilience into master

- **Fecha:** `2026-11-14`
- **Merge Commit:** `7ca2aaa` (`7ca2aaaff9`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `e9083f7` - **feat(dc-agents): implementar resiliencia anti-looping, handoff auditable y matriz de fronteras** (davidcoachdev, `2026-11-09`)

---

## 🔀 [Merge] merge: feat/super-agent-evaluators-and-receipts

- **Fecha:** `2026-11-13`
- **Merge Commit:** `719ea06` (`719ea0629f`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `adc179e` - **feat(super-agent): implement post-verification evaluator, delivery receipt, and untrusted input fence** (davidcoachdev, `2026-11-13`)

---

## 🔀 [Merge] Merge branch 'fix/stale-ctx-after-reload' into master

- **Fecha:** `2026-11-10`
- **Merge Commit:** `023de0c` (`023de0c379`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `49ead22` - **fix(sidebar): cleanup stale extension context on shutdown and re-read fresh ctx** (davidcoachdev, `2026-11-10`)

---

## 🔀 [Merge] Merge branch 'fix/tunnel-crash-rootcause' into master

- **Fecha:** `2026-11-10`
- **Merge Commit:** `2b475ce` (`2b475cec09`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `5f1887b` - **fix(control): purge orphaned gh tunnel processes and remote hooks on stop** (davidcoachdev, `2026-11-10`)

---

## 🔀 [Merge] Merge branch 'fix/check-issues-tunnel-keepalive' into master

- **Fecha:** `2026-11-10`
- **Merge Commit:** `e4ab53d` (`e4ab53d3ee`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `2a2734e` - **fix(control): decouple check issues click from tui render loop to keep tunnel alive** (davidcoachdev, `2026-11-10`)

---

## 🔀 [Merge] Merge branch 'feat/sidebar-check-issues-button' into master

- **Fecha:** `2026-11-10`
- **Merge Commit:** `7a505a1` (`7a505a1f2d`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `880f0d4` - **feat(sidebar): gate check-issues button behind active github tunnel** (davidcoachdev, `2026-11-10`)

---

## 🔀 [Merge] Merge branch 'fix/dc-control-sidebar-redesign' into master

- **Fecha:** `2026-11-10`
- **Merge Commit:** `bf04922` (`bf0492255f`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `ddb6504` - **fix(sidebar): redesign super-agents dc-control card with interactive subtabs** (davidcoachdev, `2026-11-10`)

---

## 🔀 [Merge] Merge branch 'feat/dc-control-super-agents' into master

- **Fecha:** `2026-11-10`
- **Merge Commit:** `d814f5f` (`d814f5fe3e`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `307777f` - **feat(control): replace dc-webhook with dc-control and add super-agents sidebar tab** (davidcoachdev, `2026-11-10`)

---

## 🔀 [Merge] Merge branch 'feat/dc-adversarial-testing-engine' into master

- **Fecha:** `2026-11-10`
- **Merge Commit:** `8c1c558` (`8c1c558ac7`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `f6ab521` - **feat(testing): implement native zero-dependency adversarial testing engine and skill** (davidcoachdev, `2026-11-10`)

---

## 🔀 [Merge] Merge branch 'feat/compact-taxi-tabs' into master

- **Fecha:** `2026-11-09`
- **Merge Commit:** `28b69a7` (`28b69a7373`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `58effa8` - **feat(sidebar): compact inactive taxi tabs with icon and count** (davidcoachdev, `2026-11-09`)

---

## 🔀 [Merge] Merge branch 'feat/sidebar-taxi-workshop-tab' into master

- **Fecha:** `2026-11-09`
- **Merge Commit:** `c8e52dd` (`c8e52ddf27`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `e6ad2bd` - **feat(sidebar): add workshop tab to taxi fleet card** (davidcoachdev, `2026-11-09`)

---

## 🔀 [Merge] Merge branch 'feat/taxi-cycle-and-nan-vip' into master

- **Fecha:** `2026-11-09`
- **Merge Commit:** `6c17e48` (`6c17e4821f`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `680d181` - **feat(taxis): implement non-repeating cycle rotation and nan vip accounts** (davidcoachdev, `2026-11-09`)

---

## 🔀 [Merge] Merge branch 'feat/dc-super-agent-86-lifecycle' into master

- **Fecha:** `2026-11-08`
- **Merge Commit:** `3bd29e1` (`3bd29e1a31`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `67af9cc` - **feat(agents): rename to dc-super-agente-86 and add continuous issue pr lifecycle** (davidcoachdev, `2026-11-08`)

---

## 🔀 [Merge] Merge branch 'feat/dc-super-agent-git-flow-and-pr-template' into master

- **Fecha:** `2026-11-08`
- **Merge Commit:** `00829b8` (`00829b863c`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `51d8b36` - **feat(agents): add git flow conflict sync, rich pr template and github issue templates** (davidcoachdev, `2026-11-08`)

---

## 🔀 [Merge] merge: feat/dc-ice-idsd (Intent-Driven Software Development & Agent Harness enhancements)

- **Fecha:** `2026-11-06`
- **Merge Commit:** `934db3b` (`934db3b573`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `da28c23` - **feat(dc-ice): add context split meter and cognitive load limiter** (davidcoachdev, `2026-11-06`)
- `c6c6492` - **feat(dc-ice): add carry debt auditor against speculative bloat and premature abstractions** (davidcoachdev, `2026-11-06`)
- `32c333d` - **feat(dc-ice): add double-blind execution pack and anti-reward-hacking evaluator** (davidcoachdev, `2026-11-06`)
- `f2b0bfd` - **feat(dc-ice): implement intent-driven software development (IDSD) pre-flight gate** (davidcoachdev, `2026-11-06`)

---

## 🔀 [Merge] Merge branch 'fix/dc-super-agent-comment-worktree-resolution' into master

- **Fecha:** `2026-11-05`
- **Merge Commit:** `82f18fb` (`82f18fbbb3`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `45917f7` - **fix(runner): instruct autonomous worker to self-implement without blocking on external verifiers** (davidcoachdev, `2026-11-05`)

---

## 🔀 [Merge] Merge branch 'feat/dc-super-agent-issue-comment-duplex-communication' into master

- **Fecha:** `2026-11-05`
- **Merge Commit:** `fe77402` (`fe77402e63`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `801317c` - **feat(daemon): implement full-duplex issue comment router with owner permission filter** (davidcoachdev, `2026-11-05`)

---

## 🔀 [Merge] Merge branch 'feat/dc-control-center-central-redesign-and-live-notifications' into master

- **Fecha:** `2026-11-05`
- **Merge Commit:** `8680a58` (`8680a58da0`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `2f4b40d` - **feat(control-center): redesign central terminal ui and add per-file live progress notifications** (davidcoachdev, `2026-11-05`)

---

## 🔀 [Merge] Merge branch 'feat/dc-super-agent-live-coding-progress' into master

- **Fecha:** `2026-11-05`
- **Merge Commit:** `dc6e4d2` (`dc6e4d2316`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `12331a3` - **feat(daemon): publish branch to origin on creation and add live coding progress watcher** (davidcoachdev, `2026-11-05`)

---

## 🔀 [Merge] Merge branch 'fix/dc-super-agent-headless-exit-resilience' into master

- **Fecha:** `2026-11-05`
- **Merge Commit:** `fb0627d` (`fb0627d066`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `dec4a91` - **fix(runner): decouple verification gate from CLI terminal title exits when code is modified** (davidcoachdev, `2026-11-05`)

---

## 🔀 [Merge] Merge branch 'fix/dc-super-agent-daemon-lifecycle-and-issue-sync' into master

- **Fecha:** `2026-11-05`
- **Merge Commit:** `e17c544` (`e17c54429c`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `efbe709` - **feat(daemon): add continuous issue lifecycle sync, owner protection guard, and collaborator management** (davidcoachdev, `2026-11-05`)

---

## 🔀 [Merge] Merge branch 'feat/dc-super-agent-pending-issues' into master

- **Fecha:** `2026-11-04`
- **Merge Commit:** `1895e66` (`1895e6603e`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `02530b5` - **feat(agents): add manual issue check and selection to webhook daemon** (davidcoachdev, `2026-11-04`)

---

## 🔀 [Merge] merge: integrate dc-super-agent hardening

- **Fecha:** `2026-11-04`
- **Merge Commit:** `41c3c8b` (`41c3c8bdf7`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `531dbd1` - **fix(agents): harden autonomous execution and verification** (davidcoachdev, `2026-11-04`)

---

## 📌 [Commit Directo] fix(runner): allow automatic model resolution and proper space-separated --model flag

- **Fecha:** `2026-11-04`
- **Commit:** `c01a6c6`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] fix(runner): close child stdin in runInWorktree to avoid non-TTY hang in pi -p

- **Fecha:** `2026-11-04`
- **Commit:** `106cd29`
- **Autor:** davidcoachdev

---

## 🔀 [Merge] merge: feat/dc-super-agent-interactive-questions-and-engine into master

- **Fecha:** `2026-11-04`
- **Merge Commit:** `2c4b64e` (`2c4b64e1c6`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `d418374` - **feat(daemon): remote question IPC channel, contextual modal, and autonomous pi -p LLM execution** (davidcoachdev, `2026-11-04`)

---

## 📌 [Commit Directo] feat(daemon): reload-surviving daemon, allowed edit surfaces contract, and central-style mission control UI

- **Fecha:** `2026-11-04`
- **Commit:** `73d56c8`
- **Autor:** davidcoachdev

---

## 🔀 [Merge] merge: feat/dc-super-agent-llm-engine into master

- **Fecha:** `2026-11-04`
- **Merge Commit:** `0268d8f` (`0268d8fbb8`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `6c31e00` - **feat(daemon): bind ephemeral agent taxi lease and subagent runner to dc-super-agente** (davidcoachdev, `2026-11-04`)

---

## 🔀 [Merge] merge: feat/dc-super-agent-execution-and-pr-delivery into master

- **Fecha:** `2026-11-04`
- **Merge Commit:** `25ab773` (`25ab773e04`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `3936b80` - **feat(daemon): autonomous super-agent runner, live ODD roadmap, and PR delivery pipeline** (davidcoachdev, `2026-11-04`)

---

## 🔀 [Merge] merge: fix/control-center-fixed-sentinel-dimensions into master

- **Fecha:** `2026-11-04`
- **Merge Commit:** `138edd2` (`138edd22df`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `a7d631e` - **fix(ui): enforce constant fixed height (40 rows) for control center matching Sentinel** (davidcoachdev, `2026-11-04`)

---

## 🔀 [Merge] merge: feat/control-center-dimensions-and-nav into master

- **Fecha:** `2026-11-04`
- **Merge Commit:** `ef1042c` (`ef1042c86e`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `6e137ff` - **feat(ui): match control center dimensions with Alt+S and add arrow/ctrl-arrow navigation** (davidcoachdev, `2026-11-04`)

---

## 🔀 [Merge] merge: feat/control-center-fixed-size into master

- **Fecha:** `2026-11-04`
- **Merge Commit:** `93cfae2` (`93cfae279d`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `82c28de` - **fix(ui): set fixed dimensions (82x24) for control center modal window** (davidcoachdev, `2026-11-04`)

---

## 🔀 [Merge] merge: feat/dc-collaborators-security-and-control-center into master

- **Fecha:** `2026-11-04`
- **Merge Commit:** `ab13756` (`ab13756439`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `acaaae4` - **feat(security): sovereign collaborators sqlite db, double validation gate, and control center modal** (davidcoachdev, `2026-11-04`)

---

## 🔀 [Merge] merge: feat/dc-github-webhook-autonomous-daemon into master

- **Fecha:** `2026-11-03`
- **Merge Commit:** `f491dfb` (`f491dfb7aa`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `f9f8ba5` - **feat(daemon): dynamic github webhook issue daemon with worktree dispatch and conflict guard** (davidcoachdev, `2026-11-03`)

---

## 🔀 [Merge] merge: fix/window-footer-theming into master

- **Fecha:** `2026-11-03`
- **Merge Commit:** `c78c0c3` (`c78c0c359f`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `3780a5f` - **fix(ui): apply theme accent and dim colors to unstyled window footers** (davidcoachdev, `2026-11-03`)

---

## 🔀 [Merge] merge: feat/window-homogeneity-and-loading into master

- **Fecha:** `2026-11-03`
- **Merge Commit:** `d9fc25f` (`d9fc25f9c5`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `8a29a6d` - **feat(ui): unify window homogeneity and integrate native loading reload animation** (davidcoachdev, `2026-11-03`)

---

## 🔀 [Merge] merge: docs/comprehensive-audit-and-updates into master (auditoria exhaustiva y documentacion completa de tools y comandos)

- **Fecha:** `2026-11-03`
- **Merge Commit:** `324afe5` (`324afe59ac`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `9fca7dc` - **docs: documentar herramientas PTC, Lazyweb, Inbox, Swarm y comandos faltantes** (davidcoachdev, `2026-11-03`)

---

## 🔀 [Merge] merge: docs/update-dc-pi-documentation into master (actualizacion de catalogos, atajos y seguridad)

- **Fecha:** `2026-11-03`
- **Merge Commit:** `c3b7449` (`c3b7449872`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `cd4e39e` - **docs: actualizar catalogos de comandos, scan-guard y anti-SSRF en README y guias tecnicas** (davidcoachdev, `2026-11-03`)

---

## 🔀 [Merge] merge: feat/ui-lifecycle-and-drag-hardening into master (estabilizacion de tests, scan-guard/anti-SSRF y ciclo de vida UI)

- **Fecha:** `2026-11-03`
- **Merge Commit:** `84668f5` (`84668f5938`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `8a3978b` - **fix(ui): asegurar desecho de timers en anim-picker y proteccion defensiva en dc-modal** (davidcoachdev, `2026-11-03`)
- `f2a0f36` - **feat(security): endurecer reglas de scan-guard y añadir soporte anti-SSRF en dc-fetch** (davidcoachdev, `2026-11-03`)
- `0d2973c` - **fix(tests): estabilizar autoscroll en dc-keys y ciclo de vida de captura en dc-sentinel** (davidcoachdev, `2026-11-03`)

---

## 🔀 [Merge] merge: fix/sentinel-live-adopt-git-graph-engine into master (Sentinel Live tamaño fijo sin jitter, clic directo y navegacion ctrl+flechas)

- **Fecha:** `2026-11-03`
- **Merge Commit:** `51c8054` (`51c8054afb`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `b940628` - **fix(sentinel-live): tamaño fijo sin jitter, seleccion directa por clic y navegacion ctrl+flechas** (davidcoachdev, `2026-11-03`)

---

## 🔀 [Merge] merge: fix/sentinel-live-window-size-and-shortcut into master (ajuste de dimensiones a 86%x80% y atajo unico Alt+S)

- **Fecha:** `2026-11-03`
- **Merge Commit:** `2c731fc` (`2c731fc366`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `e34c843` - **fix(sentinel): unificar tamaño con ventana de subagentes (86% x 80%) y dejar atajo unico Alt+S** (davidcoachdev, `2026-11-03`)

---

## 🔀 [Merge] merge: feat/dc-model-surface-testing into master (Sentinel Live, Worktrees, Protocolo de Silencio y Superficie de Modelos)

- **Fecha:** `2026-11-03`
- **Merge Commit:** `e0221dd` (`e0221dd2b6`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `37372af` - **feat(keys): asignar atajo Alt+Shift+A y registrar comando en keymap para Sentinel Live** (davidcoachdev, `2026-11-03`)
- `f21e09f` - **feat(skills): formalizar protocolo de silencio cognitivo, anti-loop y evidencia visual** (davidcoachdev, `2026-11-03`)
- `c89d49b` - **test(ci): auditoria de superficie de modelos, presupuesto de tokens e integridad documental** (davidcoachdev, `2026-11-03`)
- `fc69bb9` - **feat(sentinel): monitor interactivo multi-worktree con sliding tabs, diffs y soporte de mouse** (davidcoachdev, `2026-11-03`)
- `a2ec486` - **feat(worktrees): gestor de aislamiento de tareas con git worktrees y symlinks node_modules** (davidcoachdev, `2026-11-03`)

---

## 🔀 [Merge] Merge branch 'fix/security-audit-patches' into master

- **Fecha:** `2026-11-03`
- **Merge Commit:** `04338f0` (`04338f0256`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `6712feb` - **fix(security): blindar anti-SSRF con DNS pinning y cubrir flags de scan-guard y symlinks OWASP** (davidcoachdev, `2026-11-03`)

---

## 🔀 [Merge] merge: feat/dc-anti-loop-guard into master

- **Fecha:** `2026-11-03`
- **Merge Commit:** `e2fcefd` (`e2fcefd8b1`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `8197ebe` - **feat(scan-guard): implementar DcAntiLoopGuard para detectar y cortar bucles infinitos de herramientas** (davidcoachdev, `2026-11-03`)

---

## 🔀 [Merge] merge: feat/dc-telemetry-spill-protection into master

- **Fecha:** `2026-11-02`
- **Merge Commit:** `cf5f441` (`cf5f441c24`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `9a8e143` - **feat(security): suprimir telemetria de DeepSeek Harness y agregar guardOutputSpill para proteger ventana de contexto** (davidcoachdev, `2026-11-02`)

---

## 🔀 [Merge] merge: feat/dc-approval-modal into master

- **Fecha:** `2026-11-02`
- **Merge Commit:** `44c1dee` (`44c1dee9e1`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `38a7a58` - **feat(approval): implementar modal TUI retro Allowed-Once con DcWindow para elevacion unitaria de privilegios** (davidcoachdev, `2026-11-02`)

---

## 🔀 [Merge] merge: feat/dc-memory-pressure-benchmark into master

- **Fecha:** `2026-11-02`
- **Merge Commit:** `a1ab142` (`a1ab142f81`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `d2ef89a` - **feat(benchmarks): agregar auditoria y benchmark de presion de memoria inspirado en DeepSeek** (davidcoachdev, `2026-11-02`)

---

## 🔀 [Merge] Merge branch 'fix/dc-quota-values' into master

- **Fecha:** `2026-11-02`
- **Merge Commit:** `0f454d1` (`0f454d1d1f`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `d320a70` - **fix(quota): restaurar auth_index y habilitar fallback directo de CLIProxy en modal y sidebar** (davidcoachdev, `2026-11-02`)

---

## 🔀 [Merge] merge: feat/dc-scan-guard-credential-protection into master

- **Fecha:** `2026-11-02`
- **Merge Commit:** `13044dd` (`13044dd8b2`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `cee8c7d` - **feat(scan-guard): bloquear acceso y exfiltración de credenciales sensibles ~/.ssh ~/.aws e historiales en bash y read** (davidcoachdev, `2026-11-02`)

---

## 🔀 [Merge] merge: feat/dc-ptc-runner into master

- **Fecha:** `2026-11-02`
- **Merge Commit:** `3bd1968` (`3bd196882c`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `fcb6ccf` - **feat(ptc): implementar motor de Programmatic Tool Calling dc_ptc_run con bindings aislados pi.fs y pi.bash** (davidcoachdev, `2026-11-02`)

---

## 🔀 [Merge] merge: feat/deepseek-prompt-directives into master

- **Fecha:** `2026-11-02`
- **Merge Commit:** `552aa1f` (`552aa1f1cb`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `5b5419c` - **feat(directives): integrar directivas de exit code, pre-read y barrera anti-prompt injection inspiradas en DeepSeek Harness** (davidcoachdev, `2026-11-02`)

---

## 🔀 [Merge] Merge branch 'fix/dc-keys-autoscroll' into master

- **Fecha:** `2026-11-02`
- **Merge Commit:** `7f45972` (`7f459724c7`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `872458e` - **fix(dc-keys): agregar autoscroll viewport y scrollbar retro en visor de atajos** (davidcoachdev, `2026-11-02`)

---

## 🔀 [Merge] Merge branch 'feat/sidebar-tab-shortcuts' into master

- **Fecha:** `2026-11-02`
- **Merge Commit:** `fb17312` (`fb173126a3`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `03bb157` - **feat(sidebar): atajos Alt+1..9 y comando unificado para navegacion directa de pestanas** (davidcoachdev, `2026-11-02`)

---

## 🔀 [Merge] Merge branch 'feat/sidebar-sentinel-tabs' into master

- **Fecha:** `2026-11-02`
- **Merge Commit:** `dfa20a4` (`dfa20a4e4d`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `fd09bb3` - **feat(sidebar): add sentinel 5-tab system, hierarchical tree explorer and guard preview context** (davidcoachdev, `2026-11-02`)

---

## 🔀 [Merge] Merge branch 'feat/taxis-sidebar-tabs' into master

- **Fecha:** `2026-11-02`
- **Merge Commit:** `53a9c55` (`53a9c55fde`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `0b000d0` - **feat(sidebar): add AC/VIP tabs, sort fleet and format plate without brackets** (davidcoachdev, `2026-11-02`)

---

## 🔀 [Merge] Merge branch 'feat/unify-models-quota-sync' into master

- **Fecha:** `2026-11-01`
- **Merge Commit:** `afa1e76` (`afa1e76ffc`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `1a1a460` - **fix(dc-taxis): expand taxi fleet discovery to 50 units (ac01..ac50)** (davidcoachdev, `2026-11-01`)
- `b0bdd8e` - **feat(models,quota): unify CPAM catalog sync and eliminate N+1 queries with account coordinator** (davidcoachdev, `2026-11-01`)

---

## 🔀 [Merge] merge: fix/sentinel-project-isolation (project isolation, memory defense & cross-project recall)

- **Fecha:** `2026-11-01`
- **Merge Commit:** `375f665` (`375f665049`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `44e6be9` - **feat(dc-sentinel): isolate project databases, harden defense and enable verified cross-project recall** (davidcoachdev, `2026-11-01`)

---

## 🔀 [Merge] merge: fix/audit-p1-stabilization (taxis concurrency & parallel executor stabilization)

- **Fecha:** `2026-10-30`
- **Merge Commit:** `0ea0903` (`0ea09034c6`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `212dee2` - **fix(dc-agents): stabilize parallel executor, admission gate, and swarm concurrency** (davidcoachdev, `2026-10-30`)
- `199e94d` - **fix(dc-taxis): harden quota handover, coordinator lifecycle, and fault recovery** (davidcoachdev, `2026-10-30`)
- `d03f506` - **fix(dc-prompt): dispose animation picker on modal close** (davidcoachdev, `2026-10-29`)

---

## 🔀 [Merge] merge: fix/quality-ratchet-inbox-notify (route inbox command notifications through dcNotifier)

- **Fecha:** `2026-10-27`
- **Merge Commit:** `bf96128` (`bf961282ed`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `220531e` - **fix(dc-agents): route inbox command notifications through unified dcNotifier** (davidcoachdev, `2026-10-27`)

---

## 🔀 [Merge] merge: feat/alt-q-exit-shortcut (bind Alt+Q for clean shutdown and free dequeue)

- **Fecha:** `2026-10-27`
- **Merge Commit:** `27f7ed9` (`27f7ed9942`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `435b432` - **fix(dc-exit): bind Alt+Q directly via onTerminalInput for guaranteed capture** (davidcoachdev, `2026-10-27`)
- `0f5716e` - **feat(dc-keys): register Alt+Q shortcut for clean shutdown and free dequeue binding** (davidcoachdev, `2026-10-27`)

---

## 🔀 [Merge] merge: fix/dc-taxi-vip-explicit-selection (enforce explicit manual selection for VIP units and isolate startup allocation)

- **Fecha:** `2026-10-27`
- **Merge Commit:** `4ed1c59` (`4ed1c59438`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `d2f590d` - **fix(dc-taxis): enforce explicit manual selection for VIP units and isolate startup allocation** (davidcoachdev, `2026-10-27`)

---

## 🔀 [Merge] merge: fix/sentinel-safe-chronicle-reads (bound chronicle reads to 256KiB and display editor guidance)

- **Fecha:** `2026-10-27`
- **Merge Commit:** `ef909aa` (`ef909aa207`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `e26296b` - **fix(dc-sentinel): bound chronicle reads to 256KiB and display editor guidance for oversized files** (davidcoachdev, `2026-10-27`)

---

## 🔀 [Merge] merge: feat/subagents-background-inbox-and-handshake (passive inbox, wake interceptor, and VIP tier)

- **Fecha:** `2026-10-27`
- **Merge Commit:** `16f3b00` (`16f3b00a0f`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `ebcd6a9` - **feat(dc-taxis): implement VIP taxi tier for cc accounts with strict orchestrator isolation** (davidcoachdev, `2026-10-26`)
- `506be75` - **fix(dc-agents): point workshop recovery audit to cliproxy management api and restore 28 healthy units** (davidcoachdev, `2026-10-25`)
- `8214b3a` - **feat(dc-agents): implement passive subagent inbox, non-invasive wake and autonomous handshake** (davidcoachdev, `2026-10-25`)
- `7302939` - **wip(dc-agents): snapshot taxi lifecycle recovery, ownership guards and test suites** (davidcoachdev, `2026-10-25`)

---

## 🔀 [Merge] merge: fix/taxi-state-validation-and-quota-sync (uniform load balancing and multi-model quota sync)

- **Fecha:** `2026-10-27`
- **Merge Commit:** `f192c37` (`f192c37b41`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `6c94491` - **feat(dc-taxis): implement uniform load balancing across all 44 fleet units to prevent account contention** (davidcoachdev, `2026-10-24`)
- `a167eb5` - **fix(dc-agents): implement orchestrator auto-failover on workshop breakdown and sync 44 cpam accounts** (davidcoachdev, `2026-10-24`)
- `0cfeb2d` - **fix(dc-taxis): validate fleet states using effective multi-model quota and background sync** (davidcoachdev, `2026-10-24`)

---

## 🔀 [Merge] merge: feat/orchestrator-supervisor-audit-and-model-fix (multi-model quota detection, model preservation across handover, and gemini fallback)

- **Fecha:** `2026-10-21`
- **Merge Commit:** `ab5f0d0` (`ab5f0d0581`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `17f6c17` - **feat(dc-taxis): multi-model quota detection, model preservation across handover, and gemini fallback** (davidcoachdev, `2026-10-21`)

---

## 🔀 [Merge] merge: feat/orchestrator-active-supervisor (pre-flight orchestrator quota gate before_agent_start)

- **Fecha:** `2026-10-21`
- **Merge Commit:** `dd9fbe6` (`dd9fbe600d`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `003e02e` - **feat(dc-taxis): implement pre-flight orchestrator quota gate before_agent_start** (davidcoachdev, `2026-10-21`)

---

## 🔀 [Merge] merge: fix/taximeter-token-format (stream live subagent tokens/cost to taximeter and clean display)

- **Fecha:** `2026-10-21`
- **Merge Commit:** `6c083aa` (`6c083aaa31`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `fdd97b2` - **feat(dc-taxis): stream live subagent tokens and cost to taximeter and clean format** (davidcoachdev, `2026-10-21`)

---

## 🔀 [Merge] merge: feat/taxi-orchestrator-immunity-and-supervisor (concise workshop reasons, real taximeter metrics, and orchestrator quota handover)

- **Fecha:** `2026-10-21`
- **Merge Commit:** `2780413` (`2780413be3`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `8944c84` - **feat(dc-taxis): add concise workshop reasons, real taximeter metrics, and orchestrator quota handover** (davidcoachdev, `2026-10-21`)

---

## 🔀 [Merge] merge: feat/ephemeral-recipe-guards (DC-* plates, taximeter metrics, and ephemeral recipe guards)

- **Fecha:** `2026-10-21`
- **Merge Commit:** `bfd6dad` (`bfd6daddf4`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `9ff9e34` - **feat(dc-taxis): implement DC-* vehicular plates, split taximeter metrics, and update labels** (davidcoachdev, `2026-10-21`)
- `0cc9a57` - **feat(dc-agents): add recipe admission guard and register dc-tech-analyst archetype** (davidcoachdev, `2026-10-21`)

---

## 🔀 [Merge] Merge branch 'feat/error-classifier-resilience' into master

- **Fecha:** `2026-10-20`
- **Merge Commit:** `54966cc` (`54966ccfee`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `2ec3828` - **feat(resilience): add ErrorClassifier, QuotaManager, and SubagentPool core modules with tests** (davidcoachdev, `2026-10-20`)

---

## 🔀 [Merge] merge: feat/scrub-edge-memory-compaction into master

- **Fecha:** `2026-10-19`
- **Merge Commit:** `02a2e6c` (`02a2e6cb69`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `2449e9e` - **feat(sentinel): implement Artemis scrub edge and depth-1 turn compaction** (davidcoachdev, `2026-10-19`)

---

## 🔀 [Merge] merge: feat/artemis-patterns-quality-and-e2e into master

- **Fecha:** `2026-10-19`
- **Merge Commit:** `ac44c68` (`ac44c68eaf`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `8559db5` - **feat(quality): add architecture quality ratchet and mobile testing mindset** (davidcoachdev, `2026-10-19`)

---

## 🔀 [Merge] Merge branch 'feat/harness2-defense-tripwires-and-blind-eval' into master

- **Fecha:** `2026-10-19`
- **Merge Commit:** `6706d84` (`6706d84a1d`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `469e5a4` - **feat(sentinel,agents): integrate evaluation anti-leakage tripwire and syntax-preflight lego brick from harness2** (davidcoachdev, `2026-10-19`)

---

## 📌 [Commit Directo] fix(dc-core): consolidate pending fixes in tts winhost, notify, quota provider, and exit lifecycle

- **Fecha:** `2026-10-19`
- **Commit:** `5d9a20f`
- **Autor:** davidcoachdev

---

## 🔀 [Merge] Merge branch 'feat/delegation-admission-gates-and-verifier-shield'

- **Fecha:** `2026-10-19`
- **Merge Commit:** `f1cf8d0` (`f1cf8d00b4`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `64c7b0c` - **feat(dc-agents): implement bounded writer admission gate, verifier effort shield, and dc-lens-* review archetypes** (davidcoachdev, `2026-10-19`)
- `a48c864` - **feat(dc-guards): implement dual-encoding destructive rm blocker and bounded two-pass contract** (davidcoachdev, `2026-10-15`)
- `da67d67` - **feat(dc-sentinel): implement grounding freshness gate and hard token budget in pre-flight recall** (davidcoachdev, `2026-10-15`)
- `5c8d5cc` - **feat(dc-directives): integrate evidence classification, circuit breaker box, and 2-strike pivot** (davidcoachdev, `2026-10-15`)

---

## 🔀 [Merge] Merge branch 'fix/tts-stop-talking-animation'

- **Fecha:** `2026-10-13`
- **Merge Commit:** `d89c79b` (`d89c79bc5c`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `a155479` - **fix(dc-face): return immediately to default face when TTS stops speaking** (davidcoachdev, `2026-10-13`)

---

## 🔀 [Merge] Merge branch 'feat/dc-tts-integration'

- **Fecha:** `2026-10-13`
- **Merge Commit:** `f17da59` (`f17da5997f`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `5a04a1a` - **style(dc-face): refine dcdev BIG_TALK eye and mouth frames** (davidcoachdev, `2026-10-13`)
- `a174e97` - **feat(dc-face): sync talking animation cadence with TTS reading rate** (davidcoachdev, `2026-10-13`)
- `fd058e1` - **fix(dc-tts): read ask_user_question items one by one via QuestionQueueStepper** (davidcoachdev, `2026-10-13`)
- `2aff1e1` - **fix(dc-tts): enqueue all remaining paragraphs on read/nav and remove Alt+Arrow labels** (davidcoachdev, `2026-10-12`)
- `ee232cd` - **feat(dc-tts): integrate Go TTS/STT tunnel and TUI voice assistant into dc-pi** (davidcoachdev, `2026-10-12`)

---

## 🔀 [Merge] Merge branch 'feat/dc-lazyweb-brick' into master

- **Fecha:** `2026-10-12`
- **Merge Commit:** `4999719` (`4999719296`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `e0ef246` - **feat(lazyweb): auto-refresh expired bearer token and retry once on HTTP 401** (davidcoachdev, `2026-10-12`)
- `a9c3cac` - **feat(lazyweb): add stateless lazyweb lego brick, isolated tool, and routing skill** (davidcoachdev, `2026-10-12`)

---

## 🔀 [Merge] Merge branch 'feat/dc-body-and-toolbox-polish'

- **Fecha:** `2026-10-12`
- **Merge Commit:** `1c37f8d` (`1c37f8dcdf`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `2a01fe7` - **fix(ui): eliminate nested code boxes for markdown, add dash to footer, and activate kitty graphics** (davidcoachdev, `2026-10-12`)

---

## 🔀 [Merge] Merge branch 'refactor/command-namespaces'

- **Fecha:** `2026-10-11`
- **Merge Commit:** `72aa062` (`72aa0622a6`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `b90af34` - **docs: add evolution architecture specification and ignore sentinel flight logs** (davidcoachdev, `2026-10-11`)
- `5653ac4` - **fix(dialogs): add defensive fallback to native selectors, constrain text render filter, and harden error box** (davidcoachdev, `2026-10-11`)
- `a0d9e6f` - **refactor(commands): enforce strict dc- prefix across all studio commands (/dc-plan, /dc-body, /dc-agents, /dc-owasp)** (davidcoachdev, `2026-10-11`)

---

## 🔀 [Merge] Merge branch 'fix/phase-1-skills-and-primitives'

- **Fecha:** `2026-10-11`
- **Merge Commit:** `84d74ad` (`84d74addb8`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `7dac4ae` - **fix(core): sanitize bundled skills sync, migrate changes shortcut to alt+shift+f and fix DcText width calculation** (davidcoachdev, `2026-10-11`)

---

## 🔀 [Merge] Merge branch 'feat/standalone-dc-sidebar'

- **Fecha:** `2026-10-11`
- **Merge Commit:** `ad7f651` (`ad7f651330`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `f024e81` - **feat(sidebar): decouple dc-sidebar into autonomous standalone layout** (davidcoachdev, `2026-10-11`)

---

## 🔀 [Merge] Merge branch 'feat/dc-api-secrets-redaction' into master

- **Fecha:** `2026-10-11`
- **Merge Commit:** `068d81f` (`068d81f3cf`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `ec09d60` - **feat(api): sanitize sensitive response headers and mask credentials in error messages** (davidcoachdev, `2026-10-11`)

---

## 🔀 [Merge] Merge branch 'feat/dc-lego-tool-guidelines' into master

- **Fecha:** `2026-10-11`
- **Merge Commit:** `aa36fd5` (`aa36fd59c9`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `0edefb2` - **feat(agents): associate concise operational guidelines directly to tool bricks** (davidcoachdev, `2026-10-11`)

---

## 🔀 [Merge] Merge branch 'feat/dc-model-context-and-thinking-calibration' into master

- **Fecha:** `2026-10-11`
- **Merge Commit:** `4029844` (`4029844fc9`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `34b6cb8` - **feat(models): implement defensive context window caps and safe output token limits** (davidcoachdev, `2026-10-11`)

---

## 🔀 [Merge] Merge branch 'feat/dc-ephemeral-batch-run' into master

- **Fecha:** `2026-10-11`
- **Merge Commit:** `a0bb00c` (`a0bb00ce10`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `1701cee` - **feat(agents): implement dc_ephemeral_batch_run for true parallel fan-out subagent execution** (davidcoachdev, `2026-10-11`)

---

## 🔀 [Merge] Merge branch 'refactor/dc-taxi-and-agents-hardening' into master

- **Fecha:** `2026-10-11`
- **Merge Commit:** `061efb9` (`061efb96bf`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `da4e875` - **refactor(agents): harden taxi heartbeats with locks, cleanup timers in finally and sync tool enums dynamically** (davidcoachdev, `2026-10-11`)

---

## 🔀 [Merge] Merge branch 'feat/dc-semantic-subagent-names' into master

- **Fecha:** `2026-10-11`
- **Merge Commit:** `4fcd90b` (`4fcd90bc3e`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `5f049b9` - **feat(agents): derive human-friendly semantic names for ephemeral subagents** (davidcoachdev, `2026-10-11`)

---

## 🔀 [Merge] Merge branch 'feat/dc-scientific-directives-and-circuit-breaker' into master

- **Fecha:** `2026-10-10`
- **Merge Commit:** `209ccd2` (`209ccd2c92`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `cad5459` - **feat(directives): enforce zero sycophancy and strict professional sobriety** (davidcoachdev, `2026-10-10`)
- `c9b9a30` - **feat(directives): enforce package manager lockfile, commit control and configuration lock** (davidcoachdev, `2026-10-10`)
- `9faa992` - **feat(ephemeral): add api and security tool bricks with canonical archetypes** (davidcoachdev, `2026-10-10`)
- `189facb` - **feat(directives): add scientific critical thinking and circuit breaker to dc universal directives** (davidcoachdev, `2026-10-10`)

---

## 🔀 [Merge] Merge branch 'feat/resolve-real-subagent-child-pid' into master

- **Fecha:** `2026-10-10`
- **Merge Commit:** `fb0fc2b` (`fb0fc2bb45`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `8b33a74` - **feat(taxi): bind real OS child process PID to ephemeral subagents dynamically** (davidcoachdev, `2026-10-10`)

---

## 🔀 [Merge] Merge branch 'feat/taxis-panel-child-pid-clarity' into master

- **Fecha:** `2026-10-10`
- **Merge Commit:** `8321699` (`8321699252`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `37a1b3a` - **feat(taxis-panel): clarify subagent parallel worker relationship in PID and passenger labels** (davidcoachdev, `2026-10-10`)

---

## 🔀 [Merge] Merge branch 'fix/orchestrator-ttl-immunity' into master

- **Fecha:** `2026-10-10`
- **Merge Commit:** `0711a0b` (`0711a0b958`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `e300085` - **fix(taxi): grant live orchestrator sessions immunity from idle lease TTL eviction** (davidcoachdev, `2026-10-10`)

---

## 🔀 [Merge] Merge branch 'fix/strict-tui-orchestrator-guard' into master

- **Fecha:** `2026-10-10`
- **Merge Commit:** `7380cad` (`7380cadd93`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `de51dad` - **fix(agents): require strict ctx.mode === 'tui' for orchestrator taxi acquisition** (davidcoachdev, `2026-10-10`)

---

## 🔀 [Merge] Merge branch 'fix/cqs-read-only-fleet-summary' into master

- **Fecha:** `2026-10-10`
- **Merge Commit:** `4c9d2c0` (`4c9d2c0ed8`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `42873ba` - **refactor(taxi): make getFleetStatusSummary strictly read-only and remove proc scan side-effects** (davidcoachdev, `2026-10-10`)

---

## 🔀 [Merge] Merge branch 'fix/taxi-fleet-hardening' into master

- **Fecha:** `2026-10-10`
- **Merge Commit:** `f12b74a` (`f12b74a8c5`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `5fe6d78` - **fix(taxi): eliminate ghost orchestrators, detect zombies, add background reaper and quota prioritization** (davidcoachdev, `2026-10-10`)

---

## 🔀 [Merge] Merge branch 'feat/add-mit-license' into master

- **Fecha:** `2026-10-10`
- **Merge Commit:** `3afef71` (`3afef71a37`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `e2f2369` - **feat: add MIT license and update package.json** (davidcoachdev, `2026-10-10`)

---

## 📌 [Commit Directo] docs(chronicle): update sentinel log prior to push

- **Fecha:** `2026-10-09`
- **Commit:** `bea9442`
- **Autor:** davidcoachdev

---

## 🔀 [Merge] Merge branch 'feat/dc-frontier-directives'

- **Fecha:** `2026-10-09`
- **Merge Commit:** `ef7eb96` (`ef7eb96093`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `46b1c25` - **feat(dc-date): unify appendDcSystemPromptOnce with universal directives and Gemini 3.x frontier protocol** (davidcoachdev, `2026-10-09`)

---

## 📌 [Commit Directo] docs(chronicle): update sentinel log prior to push

- **Fecha:** `2026-10-08`
- **Commit:** `0f32ad4`
- **Autor:** davidcoachdev

---

## 🔀 [Merge] merge: fix/dc-scan-guard-native-tools-and-subagents into master (research swarm, ghost taxi fix, root scan guard)

- **Fecha:** `2026-10-08`
- **Merge Commit:** `10b1d1f` (`10b1d1f304`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `a2e402a` - **docs(chronicle): update sentinel log prior to merge** (davidcoachdev, `2026-10-08`)
- `c3ac9e1` - **docs(chronicle): record sentinel session audit logs** (davidcoachdev, `2026-10-08`)
- `95824f2` - **fix(dc-agents): run proactive orphan cleanup in prepareEphemeralAgent and update panel docs** (davidcoachdev, `2026-10-08`)
- `7b141d4` - **fix(dc-scan-guard,dc-agents): block dangerous root filesystem scans in native grep/find tools and enforce scoped-search brick** (davidcoachdev, `2026-10-07`)
- `1b71043` - **fix(dc-agents): guard session_start to prevent subagent child processes from acquiring orchestrator taxis** (davidcoachdev, `2026-10-07`)
- `068c4aa` - **fix(dc-models,dc-reload): refresh model registry on selector open and session reload** (davidcoachdev, `2026-10-07`)
- `c594965` - **feat(dc-agents): implement dc_research_swarm parallel ephemeral research orchestrator** (davidcoachdev, `2026-10-07`)

---

## 🔀 [Merge] merge: feat/dc-ephemeral-subagents-migration into master (ephemeral archetypes with strict dc- prefix and skill updates)

- **Fecha:** `2026-10-07`
- **Merge Commit:** `f29f5a6` (`f29f5a6249`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `60fa9ec` - **feat(dc-agents): migrate DC subagents to ephemeral archetypes with strict dc- prefix** (davidcoachdev, `2026-10-07`)
- `1bfa68a` - **refactor(skills): point pr-review-triage and ui-visual-inspector to dc-* subagents** (davidcoachdev, `2026-10-07`)

---

## 🔀 [Merge] merge: feat/sentinel-engram-fixed-height-clean-scroll into master (fixed height, formatted engram markdown and clean scroll)

- **Fecha:** `2026-10-06`
- **Merge Commit:** `6d003fd` (`6d003fd223`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `ccc4a8d` - **feat(dc-sentinel,dc-engram): enforce fixed modal height, format engram markdown and hide visual scrollbars** (davidcoachdev, `2026-10-06`)

---

## 🔀 [Merge] merge: feat/sentinel-scientific-extraction into master (scientific notes, recipes, metro lines and isolated engram tab)

- **Fecha:** `2026-10-06`
- **Merge Commit:** `df22e9a` (`df22e9a367`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `3dd4916` - **feat(dc-sentinel): implement scientific note/procedure extraction, metro lines, transfers and isolated engram tab** (davidcoachdev, `2026-10-06`)

---

## 🔀 [Merge] merge: docs/complete-dc-pi-documentation into master (complete dc-pi documentation suite)

- **Fecha:** `2026-10-06`
- **Merge Commit:** `bfb4490` (`bfb4490a42`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `8687f55` - **docs: add complete technical documentation for architecture, extensions, agents, taxis and skills** (davidcoachdev, `2026-10-06`)

---

## 📌 [Commit Directo] docs(sentinel): update 08-dc-sentinel-autonomous-guardian to v2.0 sovereign architecture

- **Fecha:** `2026-10-06`
- **Commit:** `21ecfd4`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(sentinel): enrich deterministic notes extraction for features and discoveries

- **Fecha:** `2026-10-06`
- **Commit:** `f7f2c2e`
- **Autor:** davidcoachdev

---

## 🔀 [Merge] merge: feat/dc-sentinela-v2 into master (sovereign sentinel v2 engine, memory defense, metro view and sidebar integration)

- **Fecha:** `2026-10-06`
- **Merge Commit:** `2c22018` (`2c220189d1`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `499a7d8` - **feat(sentinel): add metro lines, procedures view and status card integration** (davidcoachdev, `2026-10-06`)
- `4b2e192` - **feat(sentinel): implement sovereign local engine with node:sqlite, memory defense and deterministic extractor** (davidcoachdev, `2026-10-06`)
- `e07c950` - **docs(memory): add 24 architectural references and master manifesto for sentinel v2** (davidcoachdev, `2026-10-06`)

---

## 🔀 [Merge] merge: fix/dc-body-frame-and-user-prompt into master (preserve body frame and clean user prompt box)

- **Fecha:** `2026-10-06`
- **Merge Commit:** `4523a2a` (`4523a2a28d`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `3fea228` - **docs(chronicle): update sentinel flight log** (davidcoachdev, `2026-10-06`)
- `6c48b3c` - **fix(dc-body,dc-user-box): preserve body frame during agent work and trim empty prompt box padding** (davidcoachdev, `2026-10-06`)

---

## 🔀 [Merge] merge: fix/audit-remediations into master (remediate notifications, modal lifecycle and style dc-changes)

- **Fecha:** `2026-10-05`
- **Merge Commit:** `465d3db` (`465d3db257`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `9e42519` - **docs(chronicle): update sentinel flight log** (davidcoachdev, `2026-10-05`)
- `bdab6ce` - **fix(audit): remediate notification crashes, modal lifecycle and style dc-changes with dc-code format** (davidcoachdev, `2026-10-05`)
- `01035c8` - **fix(dc-face): eliminate layoutRoot.invalidate in sleep animation to prevent V8 OOM** (davidcoachdev, `2026-10-05`)

---

## 🔀 [Merge] merge: feat/dc-e2e-testing-skill into master (recursive skills sync and dc-e2e-testing skill)

- **Fecha:** `2026-10-05`
- **Merge Commit:** `ec95349` (`ec953493bf`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `c8af0e8` - **feat(skills): add dc-e2e-testing skill for terminal-first e2e testing without MCP** (davidcoachdev, `2026-10-05`)
- `6bad49c` - **fix(dc-skills): sync bundled skills recursively to support subdirectories and references** (davidcoachdev, `2026-10-05`)

---

## 🔀 [Merge] merge: feat/dc-owasp-security into master (OWASP security explorer, diff audit, tools and mouse support)

- **Fecha:** `2026-10-05`
- **Merge Commit:** `026756b` (`026756b715`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `4181f7c` - **feat(dc-owasp): add full mouse support for sheet selection and markdown scrolling** (davidcoachdev, `2026-10-05`)
- `e9c102c` - **fix(dc-owasp): fix modal panel layout and eliminate terminal overflow** (davidcoachdev, `2026-10-05`)
- `6cedd4c` - **feat(dc-owasp): bind Alt+O shortcut to OWASP explorer modal** (davidcoachdev, `2026-10-05`)
- `a94570d` - **feat(dc-owasp): add OWASP security explorer, LLM tools, and diff audit engine** (davidcoachdev, `2026-10-05`)

---

## 🔀 [Merge] Merge branch 'feat/dc-taxis-hardening-and-concurrency'

- **Fecha:** `2026-10-03`
- **Merge Commit:** `220309b` (`220309b228`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `118e368` - **docs(agents): update tasks checklist with replication test evidence** (davidcoachdev, `2026-10-03`)
- `37413cd` - **test(agents): add replication stress tests for all 5 audit scenarios** (davidcoachdev, `2026-10-03`)
- `c9eac30` - **feat(agents): harden taxi fleet concurrency, atomic history, quota cooling, and background isolation** (davidcoachdev, `2026-10-03`)

---

## 🔀 [Merge] Merge branch 'feat/dc-sidebar-taxis-section'

- **Fecha:** `2026-10-03`
- **Merge Commit:** `b8fc31c` (`b8fc31c8c6`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `1cfcd78` - **feat(sidebar): add interactive taxi fleet section to status card** (davidcoachdev, `2026-10-03`)

---

## 🔀 [Merge] Merge branch 'feat/dc-face-agent-state-and-zero-idle'

- **Fecha:** `2026-10-03`
- **Merge Commit:** `a906e06` (`a906e06668`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `adc75e8` - **refactor(dc-face): active sleep animation, cached prefs, ANSI chunking and unified state mapping** (davidcoachdev, `2026-10-03`)
- `d5bc8b3` - **feat(dc-face): bind agent state reactivity and eliminate idle polling leaks** (davidcoachdev, `2026-10-03`)

---

## 🔀 [Merge] Merge branch 'feat/clean-codegraph-and-complete-bricks'

- **Fecha:** `2026-10-02`
- **Merge Commit:** `7a0e02f` (`7a0e02f94e`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `e850205` - **docs(chronicle): update sentinel log for codegraph cleanup** (davidcoachdev, `2026-10-02`)
- `c44d2d8` - **feat(agents): complete tool bricks and isolate codegraph from orchestrator prompt** (davidcoachdev, `2026-10-02`)

---

## 📌 [Commit Directo] docs(chronicle): record ambient sentinel turn logs

- **Fecha:** `2026-10-02`
- **Commit:** `4d4b6a2`
- **Autor:** davidcoachdev

---

## 🔀 [Merge] Merge branch 'fix/status-alerts-extension-diagnostics'

- **Fecha:** `2026-10-02`
- **Merge Commit:** `7ca8099` (`7ca8099eef`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `0a31e43` - **docs(chronicle): update sentinel log for status alerts extension diagnostics** (davidcoachdev, `2026-10-02`)
- `d553b30` - **fix(notify): route extension diagnostics and warnings to status alerts tab instead of body** (davidcoachdev, `2026-10-02`)

---

## 🔀 [Merge] Merge branch 'feat/dc-ephemeral-lego-catalog' into master

- **Fecha:** `2026-10-02`
- **Merge Commit:** `6cd23f4` (`6cd23f4a1f`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `ac7eab6` - **docs(chronicle): update sentinel turn log with live archetype test and tasks completion** (davidcoachdev, `2026-10-02`)
- `be55cdc` - **test(agents): verify unit tests and full suite for lego catalog and bricks** (davidcoachdev, `2026-10-02`)
- `4f641c3` - **feat(agents): update dc_ephemeral_agent_run tool schema with archetypes and lego bricks** (davidcoachdev, `2026-10-02`)
- `3337945` - **feat(agents): implement lego assembler engine and surgical prompt generation** (davidcoachdev, `2026-10-02`)
- `ce1d599` - **feat(agents): add tool bricks, behavior bricks, and canonical archetypes catalog contracts** (davidcoachdev, `2026-10-02`)
- `639c76e` - **feat(agents): harden Gemini-exclusive policy and high effort default for reasoning models** (davidcoachdev, `2026-10-02`)

---

## 🔀 [Merge] Merge branch 'feat/dc-ephemeral-agents'

- **Fecha:** `2026-10-02`
- **Merge Commit:** `0251e94` (`0251e94b60`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `58786ed` - **docs(chronicle): update sentinel turn log with parallel ephemeral agents test** (davidcoachdev, `2026-10-02`)
- `ef60d10` - **docs(chronicle): update sentinel turn log with uncaughtException crash triage and resolution** (davidcoachdev, `2026-10-02`)
- `77e7513` - **fix(agents): unwrap NestedToolOutcome in dc_ephemeral_agent_run and shield updateResult against undefined content** (davidcoachdev, `2026-10-02`)
- `9ffa69e` - **feat(agents): atomic ephemeral execution via ctx.executeTool and orchestrator prompt tool isolation** (davidcoachdev, `2026-10-02`)
- `7df64b5` - **chore(sentinel): save milestone checkpoint before atomic subagent execution and tool isolation** (davidcoachdev, `2026-10-02`)
- `e748208` - **feat(taxis): add unit telemetry detail view on Enter/Click and agent demand ranking with failure rates** (davidcoachdev, `2026-10-02`)
- `cc66a83` - **fix(taxis): return boolean from handleInput to prevent DcWindow from closing modal on search clear** (davidcoachdev, `2026-10-02`)
- `3f32d9f` - **fix(taxis): make escape key clear search input first and preserve modal until search is empty** (davidcoachdev, `2026-10-02`)
- `8c7a64c` - **feat(taxis): implement active OS process scanner to discover live Pi sessions automatically** (davidcoachdev, `2026-10-02`)
- `eb3f779` - **chore(sentinel): update ambient session audit chronicle** (davidcoachdev, `2026-10-02`)
- `1b3f6b4` - **fix(taxis): auto-bind free CPAM taxi on startup when no default or external model is loaded** (davidcoachdev, `2026-10-02`)
- `c74d1f0` - **feat(taxis): auto-reassign free taxi on session startup to prevent multi-terminal collisions** (davidcoachdev, `2026-10-02`)
- `8634323` - **fix(taxis): remove redundant in-body footer lines to leave modal footer clean** (davidcoachdev, `2026-10-02`)
- `eb2fae3` - **chore(sentinel): update audit chronicle before removing redundant body footer** (davidcoachdev, `2026-10-02`)
- `f45ddad` - **fix(agents): enhance taxi fleet with quota tracking, recharging state, and search** (davidcoachdev, `2026-10-02`)
- `8fbe7aa` - **feat(agents): implement ephemeral subagents and inter-session taxi fleet manager** (davidcoachdev, `2026-10-02`)

---

## 🔀 [Merge] Merge branch 'perf/memoize-binary-checks'

- **Fecha:** `2026-10-01`
- **Merge Commit:** `ad88077` (`ad8807761c`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `24a0d21` - **chore(sentinel): update ambient session audit chronicle** (davidcoachdev, `2026-10-01`)
- `2fa5331` - **perf(core): memoize system binary checks for yt-dlp and audio TTS engines** (davidcoachdev, `2026-10-01`)

---

## 🔀 [Merge] Merge branch 'perf/erradicar-polling-ui'

- **Fecha:** `2026-10-01`
- **Merge Commit:** `139ac31` (`139ac319ab`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `ee13e9b` - **perf(tui): eliminate blind polling timers in dc-body and dc-sidebar** (davidcoachdev, `2026-10-01`)

---

## 📌 [Commit Directo] chore(sentinel): record audit log entries

- **Fecha:** `2026-10-01`
- **Commit:** `61c3a0a`
- **Autor:** davidcoachdev

---

## 🔀 [Merge] Merge branch 'feat/dc-status-changelog-tab'

- **Fecha:** `2026-10-01`
- **Merge Commit:** `bddf649` (`bddf64940b`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `d0d9bd9` - **chore(sentinel): update ambient session audit chronicle** (davidcoachdev, `2026-10-01`)
- `a722144` - **feat(dc-status): redirect Pi update notice to dedicated Changelog tab** (davidcoachdev, `2026-10-01`)

---

## 🔀 [Merge] Merge branch 'feat/dc-sentinel-guardian'

- **Fecha:** `2026-10-01`
- **Merge Commit:** `d657b71` (`d657b7145f`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `7859949` - **feat(sentinel): implement autonomous ambient guardian, pre-flight recall and TUI viewer** (davidcoachdev, `2026-10-01`)

---

## 🔀 [Merge] Merge branch 'feat/dc-status-info-gentle-pi-version'

- **Fecha:** `2026-10-01`
- **Merge Commit:** `500d460` (`500d4609a4`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `9b58100` - **feat(dc-status): add gentle-pi version and rename view to information** (davidcoachdev, `2026-10-01`)

---

## 🔀 [Merge] Merge branch 'fix/tool-box-inner-border-collision'

- **Fecha:** `2026-09-29`
- **Merge Commit:** `60d76b5` (`60d76b56df`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `f2d509a` - **fix(tool-box): unwrap nested quiet-tools card frames to eliminate double bottom border line** (davidcoachdev, `2026-09-29`)

---

## 🔀 [Merge] Merge branch 'fix/engram-shortcut-conflict'

- **Fecha:** `2026-09-29`
- **Merge Commit:** `986df6f` (`986df6f752`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `ae01bdd` - **fix(engram): resolve alt+g shortcut conflict with gentle-shell by keeping canonical alt+shift+g** (davidcoachdev, `2026-09-29`)

---

## 🔀 [Merge] Merge branch 'fix/sidebar-engram-memory-manager'

- **Fecha:** `2026-09-29`
- **Merge Commit:** `431f818` (`431f818e35`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `21b62cb` - **feat(engram): register Alt+G and Alt+Shift+G shortcuts, wire copy and browser keys, and document in dc-keys** (davidcoachdev, `2026-09-29`)
- `282993d` - **feat(engram): add live search input in header and dedicated vertical scrollbar in left panel** (davidcoachdev, `2026-09-29`)
- `2abb7be` - **fix(engram): simplify panel layout to standard two-column modal pattern matching dc-changes** (davidcoachdev, `2026-09-29`)
- `63e2ee0` - **fix(preview): invoke engram tui directly without shell argument truncation in tmux and herdr** (davidcoachdev, `2026-09-29`)
- `3426daf` - **feat(engram): query live Engram daemon HTTP API directly and add native engram tui split pane support** (davidcoachdev, `2026-09-29`)
- `7c23062` - **fix(engram): fix modal viewport height and pass responsive maxRows to EngramPanel** (davidcoachdev, `2026-09-29`)
- `82fcb1d` - **fix(engram): resolve canonical project identity and wire interactive memory manager in sidebar** (davidcoachdev, `2026-09-29`)

---

## 🔀 [Merge] Merge branch 'feat/git-graph-search-commit'

- **Fecha:** `2026-09-29`
- **Merge Commit:** `bb044e5` (`bb044e51b2`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `8bf2221` - **style(git-graph): align commit detail title left and search input right in header** (davidcoachdev, `2026-09-29`)
- `75140c3` - **feat(git-graph): add interactive commit search input in upper right header** (davidcoachdev, `2026-09-28`)

---

## 🔀 [Merge] Merge branch 'feat/git-graph-commit-type-colors'

- **Fecha:** `2026-09-29`
- **Merge Commit:** `9edf5d0` (`9edf5d03b3`)
- **Integrado por:** davidcoachdev

### Commits integrados:

- `7b55188` - **fix(git-graph): refine semantic commit prefix coloring, left panel scroll, files divider, and tabs click** (davidcoachdev, `2026-09-28`)
- `a46fcc7` - **feat(git-graph): add semantic color coding for Conventional Commit types on tree nodes and subjects** (davidcoachdev, `2026-09-28`)

---

## 🔀 [Merge] Merge pull request #6 from davidcoachdev/fix/sidebar-dynamic-branch-and-changes

- **Fecha:** `2026-09-28`
- **Merge Commit:** `a22d77d` (`a22d77d50b`)
- **Integrado por:** David H. Caycedo Blum.

### Commits integrados:

- `8648e09` - **fix(sidebar): make Branch, Project, and Changes rows reactive to live git branch and status changes** (davidcoachdev, `2026-09-28`)

---

## 🔀 [Merge] Merge pull request #5 from davidcoachdev/feat/git-graph-header-wrap-and-height

- **Fecha:** `2026-09-28`
- **Merge Commit:** `fc8e9df` (`fc8e9dff26`)
- **Integrado por:** David H. Caycedo Blum.

### Commits integrados:

- `11c8cb5` - **feat(git-graph): add horizontal sliding window for file tabs with active tab tracking** (davidcoachdev, `2026-09-28`)
- `97d1a26` - **feat(git-graph): wordwrap commit subjects and descriptions in header and expand modal height by 25%** (davidcoachdev, `2026-09-28`)

---

## 🔀 [Merge] Merge pull request #4 from davidcoachdev/feat/git-graph-redesign-2-3-layout

- **Fecha:** `2026-09-28`
- **Merge Commit:** `13ac5bf` (`13ac5bf786`)
- **Integrado por:** David H. Caycedo Blum.

### Commits integrados:

- `f6c928f` - **fix(git-graph): measure gutter width dynamically to prevent 1-cell border overflow** (davidcoachdev, `2026-09-28`)
- `1609596` - **feat(git-graph): clean file tabs to only show file names and display footer summary with lines and insertions/deletions** (davidcoachdev, `2026-09-28`)
- `5c0cdf3` - **fix(git-graph): fix box border closing and prevent line truncation from breaking right border** (davidcoachdev, `2026-09-28`)
- `7f223eb` - **feat(git-graph): register global alt+h shortcut and update clean modal footer controls** (davidcoachdev, `2026-09-28`)
- `3653fd9` - **style(git-graph): remove redundant panel summary line and display real controls in modal footer** (davidcoachdev, `2026-09-28`)
- `7de1dd9` - **fix(git-graph): eliminate empty padding in dc-code box and add Ctrl+Arrow navigation** (davidcoachdev, `2026-09-28`)
- `0b93636` - **feat(git-graph): add file tabs and authentic dc-code rounded box with green/red diff shading** (davidcoachdev, `2026-09-28`)
- `84ea56e` - **feat(git-graph): redesign modal with 1/3 tree, 2/3 friendly detail card, and green/red shaded diff** (davidcoachdev, `2026-09-28`)

---

## 📌 [Commit Directo] fix(git-graph): prioritize merge commit kind so M glyph renders for merge commits on HEAD

- **Fecha:** `2026-09-28`
- **Commit:** `7869e27`
- **Autor:** davidcoachdev

---

## 🔀 [Merge] Merge pull request #3 from davidcoachdev/feat/git-graph-visual-enhancements

- **Fecha:** `2026-09-28`
- **Merge Commit:** `32d0374` (`32d0374136`)
- **Integrado por:** David H. Caycedo Blum.

### Commits integrados:

- `7979d1f` - **feat(git-graph): use smooth unicode connectors and continuous tree lines** (davidcoachdev, `2026-09-28`)
- `021eeeb` - **feat(git-graph): enhance graph illustration with enriched status header, node glyphs, hash format, and bottom stats** (davidcoachdev, `2026-09-28`)

---

## 📌 [Commit Directo] feat(models): add viewport autoscroll, retro scrollbar, and extended key navigation for long model lists

- **Fecha:** `2026-09-28`
- **Commit:** `d6fab40`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(sidebar): wire interactive Project and Branch rows and live quota list in Status card

- **Fecha:** `2026-09-28`
- **Commit:** `e91abcb`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(git-graph): add two-pane read-only git history inspector

- **Fecha:** `2026-09-28`
- **Commit:** `d86e40b`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(preview): allow direct orientation selection for fixed tool launchers

- **Fecha:** `2026-09-28`
- **Commit:** `7a37cca`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(sidebar, quota): reactive quota refresh with concise percentage formatting

- **Fecha:** `2026-09-28`
- **Commit:** `500beea`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(models, quota, status): support prefix-less model providers in selector and panels

- **Fecha:** `2026-09-28`
- **Commit:** `d533fa8`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] chore(git): ignore .codegraph and local .pi runtime directories

- **Fecha:** `2026-09-28`
- **Commit:** `eada521`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(sidebar, todo, agents): reactive auto-hiding cards, tree-phases view, and status cleanup

- **Fecha:** `2026-09-27`
- **Commit:** `c77f769`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(agents, skills, ecosystem): integrate bundled subagents, skills, auto-sync and modular features

- **Fecha:** `2026-09-24`
- **Commit:** `61c7ac9`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(prompt): add Alt+I shortcut for prompt animation picker modal

- **Fecha:** `2026-09-21`
- **Commit:** `b5c0d7b`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(prompt): add interactive animation picker modal with live preview

- **Fecha:** `2026-09-21`
- **Commit:** `daabe5d`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(prompt): add Pacman animation to modular prompt animations

- **Fecha:** `2026-09-21`
- **Commit:** `c465dce`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(storage, prompt): isolate persistent storage in dc-studio/ and modularize prompt animations

- **Fecha:** `2026-09-21`
- **Commit:** `0c6ce04`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] fix(bottom-bar, banner): exact 4-box layout parity, gentle shell header suppression, and clean empty banner dismissal

- **Fecha:** `2026-09-21`
- **Commit:** `7947c5b`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(dc-face): modular art architecture, responsive height and notification deduplication

- **Fecha:** `2026-09-21`
- **Commit:** `5579daf`
- **Autor:** davidcoachdev

---

## 📌 [Commit Directo] feat(core): initial modular migration of dc-pi ecosystem

- **Fecha:** `2026-09-20`
- **Commit:** `5185fe4`
- **Autor:** davidcoachdev

---

