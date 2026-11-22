# 17 - Accessibility Findings

## 1. Observable Practices [CONFIRMED]
| Practice | Implementation Status | Evidence |
| :--- | :--- | :--- |
| **Document Language & Viewport** | `<html lang="en">` and `<meta name="viewport" content="width=device-width, initial-scale=1">` set in root layout | `frontend/src/app/layout.tsx` (lines 12–14) |
| **Focus Indicators** | Global `:focus-visible` rule with `2px solid var(--primary-container)` and `outline-offset: 2px` | `frontend/src/app/globals.css` (lines 113–117) |
| **Form Labels** | Explicit `<label htmlFor="...">` pairings used on `/login`, `/register`, and `/settings/config` toggles | `login/page.tsx` (91), `register/page.tsx` (103), `settings/config/page.tsx` (14) |
| **Keyboard Handling** | `onKeyDown={handleKey}` present in `ChatWindow.tsx` for sending messages | `components/ChatWindow.tsx` (line 562) |

## 2. Accessibility Gaps [CONFIRMED]
| Gap | Details | Evidence |
| :--- | :--- | :--- |
| **Zero ARIA Attributes** | Repo-wide scan of `frontend/src/**/*.tsx` found `0` occurrences of `aria-*`, `role=`, or `tabIndex` | `Select-String` scan on `frontend/src/**/*.tsx` |
| **Modal Accessibility (`ExportModal`)** | No `role="dialog"`, `aria-modal="true"`, Escape-key close handler, or focus trap | `components/studio/ExportModal.tsx` (lines 67–80) |
| **Drag-to-Resize Panels** | Split-pane resizers in `/studio` rely solely on mouse events (`onMouseDown` / `mousemove`); no keyboard resize alternative | `app/studio/page.tsx` (lines 30–64) |
| **Native `alert()` Dialogs** | Error feedback in `ChatWindow.tsx` (line 77) and `ExportModal.tsx` (line 52) uses blocking browser `alert()` instead of accessible live regions | `ChatWindow.tsx`, `ExportModal.tsx` |
| **Contrast Audit** | Automated WCAG contrast ratios not measured from code alone | `[UNKNOWN]` |

