# 22 - Documents & Decisions Requiring Human Input

These product, business, and design artifacts cannot be derived from source code (`[UNKNOWN]`). Each category lists 3–5 concrete questions informed by what the codebase revealed.

## 1. Product Vision and Success Metrics `[UNKNOWN]`
1. Is the primary product identity an Academic Writing IDE (`/studio`) with RAG Chat (`/chat`) as a supporting tool, or a Research Chat with Studio as an export surface?
2. Should `/studio` auto-create a starter project and fall back to a mock `demo-proj-001` when unauthenticated, or require login like `/chat`?
3. What quantitative success metrics define product adoption (e.g., papers compiled per week, citation verification rate, fallback-to-web ratio)?
4. Is the platform intended for single-researcher local desktop deployment (via Docker) or a multi-tenant hosted SaaS?

## 2. Real User Personas and Interview Research `[UNKNOWN]`
1. Who are the primary target personas (e.g., undergraduate thesis students, PhD researchers, lab PIs, or industry R&D engineers)?
2. Are multi-user collaboration roles (Co-author, Advisor, Peer Reviewer / Commenter) needed, given that `User` and `Project` currently have no sharing or role model?
3. How do real users expect to switch between literature discovery (`/chat` and `/settings/library`) and drafting (`/studio`) without losing context?

## 3. Competitive Analysis `[UNKNOWN]`
1. How should SciStudio differentiate its 3-zone UX from Overleaf, Cursor/VS Code LaTeX, Elicit, and SciSpace?
2. Which features in `/settings/academic` (Zotero, Mendeley, Google Scholar, ORCID) are actual competitive differentiators vs. placeholders to cut?
3. Is Google Docs/Sheets export from `/chat` still a core differentiator alongside Overleaf ZIP export from `/studio`?

## 4. MVP Scope and Feature Prioritization `[UNKNOWN]`
1. Five `/settings/*` pages (`academic`, `snippets`, `citations`, `config`, `support`) are currently hardcoded mock UIs. Which ones should be wired to real backend APIs for MVP, and which should be removed from navigation?
2. `AcademicEditor.tsx` uses a plain `<textarea>` while `@tiptap/react` is installed in `package.json`. Should MVP invest in full Tiptap WYSIWYG or standardize on a Markdown/LaTeX code editor?
3. `backend/main.py` has a schema mismatch on `DocumentSpan` (`doc_name` vs `document_name`). Is click-to-verify PDF bounding-box highlighting an MVP blocker?
4. Should `System Config` (`/settings/config`) actually allow switching LLMs (GPT-4o Mini, Gemini, Llama 3.1 70B) or stay locked to local Ollama `qwen2.5:7b`?

## 5. Legal and Venue-Specific Policy Decisions `[UNKNOWN]`
1. Should sending user queries to external APIs (DuckDuckGo, Tavily, Google Docs) require an explicit per-query consent toggle or "Strict Offline Mode" switch in the UI?
2. `export_service.py` hardcodes an IEEE conference LaTeX template (`IEEEtran`) even though `Project.template_type` exists and manuscripts in the repo target Springer Nature (`sn-jnl`) and Elsevier (`elsarticle`). Which journal templates must be officially supported?
3. What is the enforced maximum PDF upload size (`50MB` is claimed in `/settings/support` FAQ, but `0` limit is enforced in backend)?
4. Given that `PythonREPL` runs in-process without container isolation, what execution policy or sandboxing is required before multi-user deployment?

## 6. Design Principles and Brand `[UNKNOWN]`
1. Why does `/chat` & `/settings` use light-mode CSS tokens (`globals.css`, `#003fa3` blue) while `/studio` uses hardcoded dark Tailwind classes (`bg-neutral-900`)? Should the unified brand be Light, Dark, or Theme-switchable?
2. What is the official product name across wireframes: `"SciStudio"`, `"Intelligent Research Agent"`, or `"Scholar Intelligence System"`?
3. What WCAG accessibility level (e.g., AA) is required for modals (`ExportModal`), split-pane resizers, and PDF bounding-box overlays?

