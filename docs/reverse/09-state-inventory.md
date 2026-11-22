# 09 - State Inventory

| Screen | Empty State | Loading State | Error State | Disabled / Offline State | Missing States | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/login` | Default empty inputs | `loading` disables submit / shows spinner | Inline `error` banner (`Incorrect email or password.`) | Submit disabled while `loading` | Rate-limit / lockout feedback | `app/login/page.tsx` (lines 13–29, 89–150) `[CONFIRMED]` |
| `/register` | Default empty inputs | `loading` state on submit | Password mismatch, `< 6` chars, duplicate email error | Submit disabled while `loading` | Email verification pending state | `app/register/page.tsx` (lines 15–41) `[CONFIRMED]` |
| `/chat` | Orb + "Select or create a conversation" + 4 feature cards | `ChatLayout` full-screen `Loading...` spinner | 401 handled by axios interceptor redirect | N/A | Explicit error banner if `apiListSessions` fails with 500 | `app/chat/page.tsx`, `app/chat/layout.tsx` `[CONFIRMED]` |
| `/chat/[session_id]` | `SUGGESTIONS` prompt cards when `messages.length === 0` | `isThinking` + `AgentThoughtBar` node milestones | WS `type: "error"` message handling | Input/send behavior tied to `isConnected` | Reconnecting banner / retry button on WS drop | `app/chat/[session_id]/page.tsx`, `ChatWindow.tsx` `[CONFIRMED]` |
| `/studio` | Auto-creates starter project if `projects.length === 0` | `loading` spinner (`StudioPage`) + `isSaving` indicator | `saveError` in `AcademicEditor` + `alert()` in `ExportModal` | Falls back to mock `demo-proj-001` on backend error | Empty project state without auto-seeding; permission-denied UI | `app/studio/page.tsx` (lines 23, 67–90), `AcademicEditor.tsx` `[CONFIRMED]` |
| `/settings` | "No exported reports yet" when `exports.length === 0` | `loading` in `ChatExportsPanel` | Silent `catch` in `ChatExportsPanel` | N/A | Error UI if `/api/chat-exports` fails | `app/settings/page.tsx` (lines 69–110) `[CONFIRMED]` |
| `/settings/library` | Empty search/filter state in table | Upload/analyzing status (`Analyzing...`) | Toast/alert on upload/delete errors | Bulk delete disabled when none selected | Progress bar for background Chroma ingestion | `app/settings/library/page.tsx` `[CONFIRMED]` |
| `/settings/snippets`, `citations`, `academic`, `config`, `support` | Empty filter state (`No data to export`) | Fake `isSaving` / `isProcessing` timers | None (mocked local state) | Toggle switches | Real API error/loading/persistence states | `app/settings/{snippets,citations,academic,config,support}/page.tsx` `[CONFIRMED]` |

