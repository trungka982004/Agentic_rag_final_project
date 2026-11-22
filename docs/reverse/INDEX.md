# Reverse-Engineering Documentation Index

| Document | One-Line Summary | Completeness | Confidence |
| :--- | :--- | :--- | :--- |
| [00-repo-map.md](00-repo-map.md) | Top-level structure, tech stack, Docker/build files, env files, and services | Complete | `[CONFIRMED]` |
| [01-product-brief.md](01-product-brief.md) | System overview from code/README; flags unknown vision and demographics | Partial (Needs human input) | `[CONFIRMED]` / `[UNKNOWN]` |
| [02-feature-inventory.md](02-feature-inventory.md) | Lifecycle-mapped feature inventory distinguishing Exists, Partial, and Planned | Complete | `[CONFIRMED]` |
| [03-implied-personas.md](03-implied-personas.md) | Single-owner user, unauthenticated fallback, and AI copilot persona | Complete | `[CONFIRMED]` |
| [04-functional-requirements.md](04-functional-requirements.md) | 19 verifiable "The system shall..." requirements across auth, library, chat, studio | Complete | `[CONFIRMED]` |
| [05-user-stories.md](05-user-stories.md) | 9 user stories with code-derived acceptance criteria and test references | Complete | `[CONFIRMED]` |
| [06-business-rules.md](06-business-rules.md) | Exact validation rules, chunk sizes, retry limits, and missing rate limits | Complete | `[CONFIRMED]` |
| [07-sitemap-and-routes.md](07-sitemap-and-routes.md) | Next.js route tree, components, API calls, and auth guards | Complete | `[CONFIRMED]` |
| [08-user-flows.md](08-user-flows.md) | End-to-end upload/chat, studio/verify, and compile/export flows with failure paths | Complete | `[CONFIRMED]` |
| [09-state-inventory.md](09-state-inventory.md) | Screen-by-screen empty, loading, error, disabled, and missing states | Complete | `[CONFIRMED]` |
| [10-ui-copy-inventory.md](10-ui-copy-inventory.md) | Hardcoded English UI labels, errors, and i18n absence check | Complete | `[CONFIRMED]` |
| [11-data-model.md](11-data-model.md) | 9 SQLAlchemy entities, Mermaid ER diagram, vector stores, and schema mismatch | Complete | `[CONFIRMED]` |
| [12-architecture.md](12-architecture.md) | Fullstack topology, RAG pipeline, Tectonic/PyMuPDF compiler, and storage | Complete | `[CONFIRMED]` |
| [13-api-contract.md](13-api-contract.md) | Complete REST and WebSocket endpoint contract table | Complete | `[CONFIRMED]` |
| [14-nfr-observed.md](14-nfr-observed.md) | Caching, background tasks, timeouts, polling, and Docker resource limits | Partial (SLA unknown) | `[CONFIRMED]` / `[UNKNOWN]` |
| [15-permissions-matrix.md](15-permissions-matrix.md) | Role x action authorization matrix highlighting unscoped endpoints | Complete | `[CONFIRMED]` |
| [16-design-system-inventory.md](16-design-system-inventory.md) | Stitch v2 light tokens, Tailwind v4, and Studio dark-mode split | Complete | `[CONFIRMED]` |
| [17-accessibility-findings.md](17-accessibility-findings.md) | Accessibility practices and gaps (zero ARIA attributes, modal/resizer gaps) | Partial (Contrast unknown) | `[CONFIRMED]` / `[UNKNOWN]` |
| [18-ai-behavior-spec.md](18-ai-behavior-spec.md) | LangGraph prompts, routing heuristics, graders, and Ollama parameters | Complete | `[CONFIRMED]` |
| [19-compliance-notes.md](19-compliance-notes.md) | Local storage vs. external API transmissions (Ollama, DDG, Tavily, Google) | Complete | `[CONFIRMED]` |
| [20-analytics-and-telemetry.md](20-analytics-and-telemetry.md) | Logging, WS node telemetry, disabled Next telemetry, and absent product analytics | Complete | `[CONFIRMED]` |
| [21-risks-and-tech-debt.md](21-risks-and-tech-debt.md) | Severity-ranked security, ORM mismatch, mock UI, and tech-debt findings | Complete | `[CONFIRMED]` |
| [22-needs-human-input.md](22-needs-human-input.md) | 22 specific questions across 6 domains code cannot answer | Needs human input | `[UNKNOWN]` |
| [23-ui-traceability-matrix.md](23-ui-traceability-matrix.md) | Screen traceability, 5 orphan UI screens, and 5 orphan backend capabilities | Complete | `[CONFIRMED]` |

