# 16 - Design System Inventory

## 1. Design Tokens (`frontend/src/app/globals.css`) [CONFIRMED]
| Token Category | Defined Values | Evidence |
| :--- | :--- | :--- |
| **Color Palette (Light Mode)** | `--surface: #f7f9fb`, `--surface-container-lowest: #ffffff`, `--on-surface: #191c1e`, `--primary: #003fa3`, `--primary-container: #0055d4`, `--secondary: #565e74`, `--error: #ba1a1a`, `--success: #1b6d3a`, `--warning: #795900` | `globals.css` (lines 8–57) |
| **Typography** | `--font-display: 'Geist', 'Inter'`, `--font-body: 'Inter'`, `--font-serif: 'Source Serif 4'`; base `15px`, `line-height: 1.6` | `globals.css` (lines 2, 68–72, 96–97) |
| **Spacing & Layout** | `--sidebar-width: 260px`, `--topbar-height: 52px`, `--content-max: 1440px`, `--gutter: 24px` | `globals.css` (lines 59–62) |
| **Radii & Elevation** | `--radius-sm: 4px`, `--radius-md: 8px`, `--radius-lg: 12px`, `--radius-xl: 16px`; `--shadow-1`, `--shadow-2`, `--shadow-3` | `globals.css` (lines 63–77) |

## 2. Component Libraries & Reusable Components [CONFIRMED]
- **Styling & Icons**: Tailwind CSS v4 (`@import "tailwindcss";`) + `lucide-react` (`package.json` lines 22, 42) + custom inline SVGs (`settings/layout.tsx`, `ChatWindow.tsx`). No third-party UI kit (no shadcn/MUI/AntD).
- **Shared Components**:
  - Chat: `Sidebar.tsx`, `TopBar.tsx`, `ChatWindow.tsx`, `MessageBubble.tsx`, `AgentThoughtBar.tsx`, `ScientificConsole.tsx`, `MarkdownRenderer.tsx`, `MermaidRenderer.tsx` (`frontend/src/components/`).
  - Studio: `ProjectSidebar.tsx`, `AcademicEditor.tsx`, `SlashMenu.tsx`, `FloatingAIToolbar.tsx`, `Zone3Pane.tsx`, `SplitPDFViewer.tsx`, `ExportModal.tsx` (`frontend/src/components/studio/`).

## 3. Theming & Dark Mode Inconsistency [CONFIRMED]
- **No Theme Switcher**: `globals.css` locks `html { color-scheme: light; }` (line 89). No dark-mode toggle or CSS variable overrides exist.
- **Visual Split**: `/login`, `/register`, `/chat`, and `/settings/*` use the light CSS variables (`var(--surface)`), whereas `/studio` components (`Zone3Pane.tsx`, `ExportModal.tsx`) hardcode dark Tailwind classes (`bg-neutral-900`, `text-neutral-300`, `border-neutral-800`).

