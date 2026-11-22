# 10 - UI Copy Inventory

**i18n Status**: No i18n framework or translation keys (`t(...)`, `next-intl`, `i18next`) exist in the frontend; all UI strings are hardcoded in English `[CONFIRMED]`.

| Screen / Component | UI Copy / Labels / Error Messages | Evidence |
| :--- | :--- | :--- |
| **`/login`** | Brand: `"Intelligent Research Agent"`, Heading: `"Sign In"`, Subtitle: `"Sign in to continue research"`, Placeholders: `"you@example.com"`, Error: `"Incorrect email or password."` | `app/login/page.tsx` (lines 25, 73–104) `[CONFIRMED]` |
| **`/register`** | Brand: `"Intelligent Research Agent"`, Heading: `"Create Account"`, Subtitle: `"Begin your research journey"`, Errors: `"Confirm password does not match."`, `"Password must be at least 6 characters."`, `"Registration failed. Email might already be in use."` | `app/register/page.tsx` (lines 22–37, 85–98) `[CONFIRMED]` |
| **`/chat` (Empty)** | Heading: `"Select or create a conversation"`, Cards: `"Local RAG"` (`"Query academic documents"`), `"Web Search"` (`"Fallback when no local data is found"`), `"Python REPL"` (`"Execute code and perform calculations"`), `"Google Export"` (`"Export reports to Docs/Sheets"`) | `app/chat/page.tsx` (lines 43–65) `[CONFIRMED]` |
| **`ChatWindow`** | Suggestions: `"Explain quicksort algorithm"`, `"Compare TCP and UDP"`, `"Draw microservices architecture using Mermaid"`, `"Solve differential equation $\\frac{dy}{dx} = 2x$"`, Error alert: `"Only PDF format files are supported."` | `components/ChatWindow.tsx` (lines 21–26, 77) `[CONFIRMED]` |
| **`/studio` & `Zone3Pane`** | Tabs: `"PDF Verifier"`, `"AI Copilot"`, `"BibTeX"`, Tooltip: `"Close panel"`, Modal title: `"Export & Compile Paper"`, Error alert: `"Could not compile PDF preprint. Check backend connection."` | `Zone3Pane.tsx` (lines 47–76), `ExportModal.tsx` (lines 52, 76) `[CONFIRMED]` |
| **`/settings` Sidebar** | Groups: `"Your Profile"` (`Personal Information`, `Academic Integration`), `"Project Data"` (`Document Library`, `Saved Snippets`, `Scientific Citations`), `"System"` (`General Settings`, `System Config`, `Help & Support`), Brand: `"Intelligent Research Agent / Scholar Intelligence System"` | `app/settings/layout.tsx` (lines 27–51, 114–117) `[CONFIRMED]` |
| **`/settings/library`** | Status badges: `"Analyzed"`, `"Analyzing..."`, `"Pending analysis"`, Domains: `"CS"`, `"Mathematics"`, `"Physics"`, `"Electronics"` | `app/settings/library/page.tsx` (lines 12–23) `[CONFIRMED]` |
| **`/settings/support`** | FAQ copy claims `"We currently support files up to 50MB each"` (not enforced in backend), `"Export to Google Docs"` | `app/settings/support/page.tsx` (lines 11–25) `[CONFIRMED]` |

