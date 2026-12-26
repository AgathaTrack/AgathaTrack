---
title: Documentation domain
owner: Documentation Team
audience: agent
status: active
last_updated: 2026-10-07
tags: [documentation, standards]
---

# Documentation standards

How AgathaTrack docs are structured, written, and enforced.

| Document | Purpose |
|----------|---------|
| [standards.md](./standards.md) | Placement rules, feature-doc template, PR linkage |
| [feature-template.md](./feature-template.md) | Copy-paste template for `features/*.md` |
| [documentation-migration-handover.md](./changes/documentation-migration-handover.md) | Active migration plan for `/canonical-docs consolidate` (Wave 0+) |

Validation: `bash scripts/validate_docs.sh` (CI: `--strict` in the `test-suite` Governance job, under `ci-gate / CI passed`; canonical-docs gates run in `docs-gate.yml`, see [standards.md](./standards.md)).
