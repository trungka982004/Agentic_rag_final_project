# 07 - Sitemap & Routes

## 1. Route Tree [CONFIRMED]
```text
/ (RootPage -> redirects to /chat)
├── /login (LoginPage)
├── /register (RegisterPage)
├── /chat (ChatLayout -> ChatIndexPage)
│   └── /chat/[session_id] (SessionPage)
├── /studio (StudioPage)
└── /settings (SettingsLayout -> GeneralSettingsPage)
    ├── /settings/profile (ProfilePage)
    ├── /settings/academic (AcademicIntegrationPage - Mock UI)
    ├── /settings/library (DocumentLibraryPage)
    ├── /settings/snippets (SavedSnippetsPage - Mock UI)
    ├── /settings/citations (ScientificCitationsPage - Mock UI)
    ├── /settings/config (SystemConfigPage - Mock UI)
    └── /settings/support (SupportPage - Mock UI)
```

## 2. Route Inventory & API Mapping [CONFIRMED]
| Route | Parent Layout | Key Components | API / WebSocket Calls | Auth Guard | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/` | `RootLayout` | `RootPage` (redirect) | None | None (redirects `/chat`) | `app/page.tsx` |
| `/login` | `RootLayout` | `LoginPage` | `POST /api/auth/login` | Public | `app/login/page.tsx` |
| `/register` | `RootLayout` | `RegisterPage` | `POST /api/auth/register`, `POST /api/auth/login` | Public | `app/register/page.tsx` |
| `/chat` | `ChatLayout` | `Sidebar`, `TopBar`, `ChatIndexPage` | `GET /api/auth/me`, `GET /api/sessions`, `POST /api/sessions`, `DELETE /api/sessions/{id}` | Redirects `/login` if `!user` | `app/chat/layout.tsx`, `app/chat/page.tsx` |
| `/chat/[session_id]` | `ChatLayout` | `ChatWindow`, `MessageBubble`, `AgentThoughtBar`, `ScientificConsole`, `MarkdownRenderer`, `MermaidRenderer` | `GET /api/sessions/{id}`, `WS /api/ws/chat/{id}?token=...`, `POST /api/documents/upload` | Redirects `/login` via `ChatLayout` | `app/chat/[session_id]/page.tsx`, `components/ChatWindow.tsx` |
| `/studio` | `RootLayout` | `ProjectSidebar`, `AcademicEditor`, `SlashMenu`, `FloatingAIToolbar`, `Zone3Pane`, `SplitPDFViewer`, `ExportModal` | `GET /api/projects`, `POST /api/projects`, `GET /api/projects/{id}`, `PUT /api/projects/{id}/sections/{sid}`, `POST /api/projects/{id}/compile`, `GET /api/projects/{id}/export/*`, `GET /api/documents/{domain}/{name}/pdf`, `GET /api/documents/{domain}/{name}/spans`, `WS /api/ws/studio/{id}` | Soft fallback to local mock `demo-proj-001` on error | `app/studio/page.tsx`, `ExportModal.tsx` |
| `/settings` | `SettingsLayout` | `SummaryCard`, `ChatExportsPanel` | `GET /api/auth/me`, `GET /api/chat-exports` (polled every 30s) | Redirects `/login` if `!user` | `app/settings/layout.tsx`, `app/settings/page.tsx` |
| `/settings/profile` | `SettingsLayout` | Profile form, avatar upload | `PUT /api/profile`, `POST /api/profile/avatar` | Redirects `/login` | `app/settings/profile/page.tsx` |
| `/settings/library` | `SettingsLayout` | Domain cards, upload dropzone, table, bulk actions | `GET /api/documents`, `POST /api/documents/upload`, `DELETE /api/documents/bulk`, `POST /api/documents/reassign` | Redirects `/login` | `app/settings/library/page.tsx` |
| `/settings/academic` | `SettingsLayout` | `ServiceCard` (Zotero, Mendeley, Scholar, ORCID) | None (client-side `setTimeout` mock) | Redirects `/login` | `app/settings/academic/page.tsx` |
| `/settings/snippets` | `SettingsLayout` | Search, filter chips, `SAMPLE_SNIPPETS` cards | None (hardcoded array) | Redirects `/login` | `app/settings/snippets/page.tsx` |
| `/settings/citations` | `SettingsLayout` | `CITATIONS` table, format selector, Blob export | None (hardcoded array) | Redirects `/login` | `app/settings/citations/page.tsx` |
| `/settings/config` | `SettingsLayout` | LLM model/temp/tokens, toggles | None (`setTimeout` mock) | Redirects `/login` | `app/settings/config/page.tsx` |
| `/settings/support` | `SettingsLayout` | FAQ accordion, docs list, ticket form | None (`setTimeout` mock) | Redirects `/login` | `app/settings/support/page.tsx` |

