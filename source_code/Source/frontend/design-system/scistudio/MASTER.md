# SciStudio Design System — Swiss Modernism 2.0 (MASTER)

- **Product**: SciStudio — AI Academic Research Workspace IDE
- **Style**: Swiss Modernism 2.0 (Light & Dark supported)
- **Dials**: Variance 4/10 (Balanced / Modern) · Motion 3/10 (Subtle) · Density 7/10 (Standard)

## Typography (`next/font/google`)
- **UI / Sans**: `Inter` (`--font-sans`)
- **Academic Reading / Headings**: `Source Serif 4` (`--font-serif`)
- **Code / LaTeX / Metrics**: `JetBrains Mono` (`--font-mono`)

## Semantic Color Tokens (WCAG >= 4.5:1 in Light & Dark)

| Token | Light (`:root` / `[data-theme="light"]`) | Dark (`[data-theme="dark"]`) |
| --- | --- | --- |
| `--bg-canvas` | `#F8FAFC` | `#0B1120` |
| `--bg-surface` | `#FFFFFF` | `#111827` |
| `--bg-subtle` | `#EEF2F6` | `#1E293B` |
| `--text-primary` | `#0F172A` | `#F1F5F9` |
| `--text-secondary` | `#475569` | `#94A3B8` |
| `--border-default` | `#CBD5E1` | `#334155` |
| `--primary` | `#1E3A5F` | `#3B82F6` |
| `--secondary` | `#2563EB` | `#60A5FA` |
| `--accent-citation` | `#A16207` | `#F59E0B` |
| `--status-success` | `#15803D` | `#22C55E` |
| `--status-warning` | `#B45309` | `#FBBF24` |
| `--status-danger` | `#DC2626` | `#EF4444` |

## Iconography & Accessibility
- 100% `lucide-react` (`strokeWidth={1.75}`), `aria-hidden="true"` on decorative icons.
- Visible `:focus-visible` ring (`--ring-focus`).
- `prefers-reduced-motion: reduce` respected globally.
- Responsive breakpoints: `375px`, `768px`, `1024px`, `1440px`.
