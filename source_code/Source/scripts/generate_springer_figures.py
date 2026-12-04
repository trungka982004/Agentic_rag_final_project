import os
import matplotlib.pyplot as plt
import matplotlib.patches as patches

# Ensure output directories exist in both manuscript packages
P1_FIG_DIR = os.path.abspath("manuscripts/paper1_springer_nature/figures")
P2_FIG_DIR = os.path.abspath("manuscripts/paper2_software_impacts/figures")
for d in [P1_FIG_DIR, P2_FIG_DIR]:
    os.makedirs(d, exist_ok=True)

# Embed TrueType fonts cleanly in PDF (fixes missing >= or = in PDF text extraction)
plt.rcParams['pdf.fonttype'] = 42
plt.rcParams['ps.fonttype'] = 42
plt.rcParams['font.sans-serif'] = 'DejaVu Sans'
plt.rcParams['font.family'] = 'sans-serif'

# 2x Global Scale Multiplier for figure dimensions, fonts, and strokes
SCALE = 2.0

# Publication-grade 3-group pastel palette (high B&W print contrast, black bold text)
C_DATA_BG   = '#F8FAFC'  # Very light slate: Offline Data & Indexing Layer
C_DATA_BD   = '#475569'  # Slate border

C_ORCH_BG   = '#DBEAFE'  # Light Blue: Orchestration / Routing / Gates
C_ORCH_BD   = '#1D4ED8'  # Deep Blue border

C_RETR_BG   = '#DCFCE7'  # Light Green: Primary Local Retrieval (Tier 1)
C_RETR_BD   = '#15803D'  # Deep Green border

C_TOOL_BG   = '#F1F5F9'  # Light Slate: External Fallbacks (Tier 2/3) & Tools
C_TOOL_BD   = '#334155'  # Dark Slate border

C_GEN_BG    = '#FEF3C7'  # Light Amber: Generation & Verification
C_GEN_BD    = '#B45309'  # Deep Amber border

C_TEXT      = '#0F172A'  # Near-black crisp text
C_SUBTEXT   = '#334155'  # Dark slate subtitle text
C_EDGE      = '#1E293B'  # Orthogonal connector color
C_WARN      = '#B91C1C'  # Dashed fallback / retry color
C_PASS      = '#15803D'  # Pass / verified color

def draw_card(ax, x, y, w, h, title, subtitle="", bg=C_ORCH_BG, bd=C_ORCH_BD, title_fs=13, sub_fs=10.5, radius=0.14, lw=2.0):
    """Draw a high-contrast pastel box with bold black text and dark border."""
    box = patches.FancyBboxPatch(
        (x, y), w, h,
        boxstyle=f"round,pad=0.05,rounding_size={radius}",
        facecolor=bg, edgecolor=bd, linewidth=lw * SCALE, zorder=3
    )
    ax.add_patch(box)
    if subtitle:
        ax.text(x + w/2, y + h*0.66, title, color=C_TEXT, weight='bold', fontsize=title_fs * SCALE, ha='center', va='center', zorder=4)
        ax.text(x + w/2, y + h*0.28, subtitle, color=C_SUBTEXT, fontsize=sub_fs * SCALE, ha='center', va='center', zorder=4)
    else:
        ax.text(x + w/2, y + h/2, title, color=C_TEXT, weight='bold', fontsize=title_fs * SCALE, ha='center', va='center', zorder=4)

def draw_pill(ax, x, y, w, h, title, subtitle="", bg="#E0E7FF", bd="#3730A3", title_fs=13, sub_fs=10):
    """Draw a pill-shaped Input/Output terminal block distinct from processing rectangles."""
    draw_card(ax, x, y, w, h, title, subtitle, bg=bg, bd=bd, title_fs=title_fs, sub_fs=sub_fs, radius=min(w, h)*0.45, lw=2.2)

def draw_ortho(ax, points, color=C_EDGE, dashed=False, lw=2.0, arrow=True):
    """Draw an orthogonal polyline with an optional arrowhead on the final segment."""
    ls = '--' if dashed else '-'
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    if arrow and len(points) >= 2:
        if len(points) > 2:
            ax.plot(xs[:-1], ys[:-1], color=color, lw=lw * SCALE, ls=ls, solid_capstyle='round', zorder=2)
        ax.annotate(
            "", xy=points[-1], xytext=points[-2],
            arrowprops=dict(arrowstyle="-|>", color=color, lw=lw * SCALE, ls=ls, mutation_scale=15 * SCALE, shrinkA=0, shrinkB=0),
            zorder=2
        )
    else:
        ax.plot(xs, ys, color=color, lw=lw * SCALE, ls=ls, zorder=2)

def draw_label(ax, x, y, text, color=C_TEXT, bd="#94A3B8", fs=10.5):
    """Draw a clean white-backed edge label."""
    ax.text(
        x, y, text, fontsize=fs * SCALE, weight='bold', color=color,
        ha='center', va='center', zorder=5,
        bbox=dict(boxstyle="round,pad=0.22,rounding_size=0.12", facecolor="#FFFFFF", edgecolor=bd, linewidth=1.1 * SCALE)
    )

# =============================================================================
# FIGURE 1 (Paper 1): Overall System Architecture (2x Scale)
# =============================================================================
fig1, ax1 = plt.subplots(figsize=(15.4 * SCALE, 6.8 * SCALE), dpi=300)
ax1.axis('off')
ax1.set_xlim(0.0, 15.4)
ax1.set_ylim(0.0, 6.8)

# Left Container: Offline Data & Indexing Layer
indexing_box = patches.FancyBboxPatch(
    (0.15, 2.35), 3.35, 4.25,
    boxstyle="round,pad=0.08,rounding_size=0.18",
    facecolor="#F8FAFC", edgecolor="#64748B", linewidth=1.6 * SCALE, linestyle="--", zorder=1
)
ax1.add_patch(indexing_box)
ax1.text(1.825, 6.40, "Offline Indexing Layer", color="#334155", weight="bold", fontsize=12 * SCALE, ha="center", va="center", zorder=2)

draw_card(ax1, 0.35, 5.25, 2.95, 0.85, "Multi-Domain Corpus", "618 Papers | 8 Disciplines", C_DATA_BG, C_DATA_BD, title_fs=12.5, sub_fs=10.5)
draw_card(ax1, 0.35, 4.00, 2.95, 0.85, "Chunking Pipeline", "1,000 Chars (200 Overlap)\n144,318 Text Chunks", C_DATA_BG, C_DATA_BD, title_fs=12.5, sub_fs=10.0)
draw_card(ax1, 0.35, 2.55, 1.40, 0.95, "BM25\nIndex", "Inverted\nSparse", C_RETR_BG, C_RETR_BD, title_fs=11.5, sub_fs=9.5)
draw_card(ax1, 1.90, 2.55, 1.40, 0.95, "ChromaDB\nIndex", "BGE-M3\nDense", C_RETR_BG, C_RETR_BD, title_fs=11.5, sub_fs=9.5)

draw_ortho(ax1, [(1.825, 5.20), (1.825, 4.90)], color=C_DATA_BD)
draw_ortho(ax1, [(1.825, 3.95), (1.825, 3.72), (1.05, 3.72), (1.05, 3.55)], color=C_DATA_BD)
draw_ortho(ax1, [(1.825, 3.95), (1.825, 3.72), (2.60, 3.72), (2.60, 3.55)], color=C_DATA_BD)

# Input Pill & Query Router
draw_pill(ax1, 0.35, 0.60, 2.25, 0.95, "Scientific Query", "User Input", bg="#E0E7FF", bd="#3730A3", title_fs=13, sub_fs=10.5)
draw_card(ax1, 3.95, 2.75, 1.85, 1.05, "Query Router", "Intent Classifier", C_ORCH_BG, C_ORCH_BD, title_fs=13.5, sub_fs=11)

draw_ortho(ax1, [(2.65, 1.075), (4.875, 1.075), (4.875, 2.70)], color=C_EDGE)

# Strict Top-to-Bottom Tier Hierarchy: Tier 1 -> Tier 2 -> Tier 3 -> Tool Node
draw_card(ax1, 7.15, 5.35, 3.15, 1.05, "Tier 1: Local Hybrid Retrieval", "Weighted RRF (k = 60, top-5)\nBM25 + BGE-M3 Embeddings", C_RETR_BG, C_RETR_BD, title_fs=12.5, sub_fs=10.5)
draw_card(ax1, 7.15, 3.75, 3.15, 0.95, "Tier 2: Web Fallback", "DuckDuckGo Search\n(max_results = 3)", C_TOOL_BG, C_TOOL_BD, title_fs=12.5, sub_fs=10.5)
draw_card(ax1, 7.15, 2.20, 3.15, 0.95, "Tier 3: Expert Search", "Tavily Search API (Optional)", C_TOOL_BG, C_TOOL_BD, title_fs=12.5, sub_fs=10.5)
draw_card(ax1, 7.15, 0.60, 3.15, 0.95, "Tool Node: Code Execution", "Sandboxed Python REPL", C_TOOL_BG, C_TOOL_BD, title_fs=12.5, sub_fs=10.5)

# Feed Offline Indexes into Tier 1 cleanly along top corridor
draw_ortho(ax1, [(2.60, 2.50), (2.60, 2.15), (3.70, 2.15), (3.70, 6.15), (7.10, 6.15)], color=C_RETR_BD, dashed=True, lw=1.6)
draw_ortho(ax1, [(1.05, 2.50), (1.05, 2.15), (2.60, 2.15)], color=C_RETR_BD, dashed=True, lw=1.6, arrow=False)

# Router -> Tier 1 / Tier 3 / REPL
draw_ortho(ax1, [(5.85, 3.50), (6.35, 3.50), (6.35, 5.75), (7.10, 5.75)])
draw_label(ax1, 6.35, 4.90, "Standard", C_RETR_BD, C_RETR_BD, fs=10)

draw_ortho(ax1, [(5.85, 3.25), (6.35, 3.25), (6.35, 2.675), (7.10, 2.675)])
draw_label(ax1, 6.35, 2.95, "Comparison", C_TOOL_BD, C_TOOL_BD, fs=10)

draw_ortho(ax1, [(5.85, 3.00), (6.35, 3.00), (6.35, 1.075), (7.10, 1.075)])
draw_label(ax1, 6.35, 1.85, "Calc / Code", C_TOOL_BD, C_TOOL_BD, fs=10)

# Relevance Gate & Tier 2 Fail
draw_card(ax1, 10.95, 5.35, 2.15, 1.05, "Relevance Gate", "Lexical Overlap ≥ 0.25", C_ORCH_BG, C_ORCH_BD, title_fs=12.5, sub_fs=10.5)
draw_ortho(ax1, [(10.35, 5.875), (10.90, 5.875)])

draw_ortho(ax1, [(12.025, 5.30), (12.025, 4.225), (10.35, 4.225)], color=C_WARN, dashed=True)
draw_label(ax1, 11.20, 4.225, "Fail (S_rel < 0.25)", C_WARN, C_WARN, fs=10)

# Grounded Generation & Verification
draw_card(ax1, 11.15, 2.15, 2.35, 1.25, "Grounded Generation\n& Verification", "Qwen2.5-7B (iter < 2)", C_GEN_BG, C_GEN_BD, title_fs=12.5, sub_fs=10.5)

draw_ortho(ax1, [(13.15, 5.875), (13.35, 5.875), (13.35, 3.45)], color=C_PASS)
draw_label(ax1, 13.35, 4.75, "Pass\n(S_rel ≥ 0.25)", C_PASS, C_PASS, fs=10)

draw_ortho(ax1, [(10.35, 3.95), (10.75, 3.95), (10.75, 3.05), (11.10, 3.05)])
draw_ortho(ax1, [(10.35, 2.675), (11.10, 2.675)])
draw_ortho(ax1, [(10.35, 1.075), (10.75, 1.075), (10.75, 2.35), (11.10, 2.35)])

draw_ortho(ax1, [(11.75, 2.10), (11.75, 1.35), (12.90, 1.35), (12.90, 2.10)], color=C_WARN, dashed=True)
draw_label(ax1, 12.325, 1.05, "Unsupported & iter < 2", C_WARN, C_WARN, fs=10)

draw_pill(ax1, 13.90, 2.30, 1.35, 0.95, "Grounded\nResponse", "Output", bg="#E0E7FF", bd="#3730A3", title_fs=12.5, sub_fs=10)
draw_ortho(ax1, [(13.55, 2.775), (13.85, 2.775)], color=C_PASS)

plt.tight_layout(pad=0.1)
fig1.savefig(os.path.join(P1_FIG_DIR, "fig1_overall_architecture.png"), dpi=300, bbox_inches='tight', pad_inches=0.05)
fig1.savefig(os.path.join(P1_FIG_DIR, "fig1_overall_architecture.pdf"), bbox_inches='tight', pad_inches=0.05)
plt.close(fig1)
print("Saved Figure 1 (2x scale).")


# =============================================================================
# FIGURE 2 (Paper 1): LangGraph State Machine G=(V,E) (2x Scale)
# =============================================================================
fig2, ax2 = plt.subplots(figsize=(15.2 * SCALE, 5.8 * SCALE), dpi=300)
ax2.axis('off')
ax2.set_xlim(0.0, 15.2)
ax2.set_ylim(0.0, 5.8)

draw_pill(ax2, 0.15, 2.40, 0.95, 0.75, "START", "", bg=C_ORCH_BG, bd=C_ORCH_BD, title_fs=13)
draw_card(ax2, 1.50, 2.30, 1.95, 0.95, "Query Router", "Vertex: v_router", C_ORCH_BG, C_ORCH_BD, title_fs=13.5, sub_fs=11)

draw_card(ax2, 4.65, 4.45, 2.40, 0.95, "Local Retrieval", "v_retrieve (Weighted RRF)", C_RETR_BG, C_RETR_BD, title_fs=13.5, sub_fs=10.8)
draw_card(ax2, 4.65, 2.30, 2.40, 0.95, "Expert Search", "v_expert (Tavily API)", C_TOOL_BG, C_TOOL_BD, title_fs=13.5, sub_fs=10.8)
draw_card(ax2, 4.65, 0.30, 2.40, 0.95, "Code Execution", "v_repl (Python REPL)", C_TOOL_BG, C_TOOL_BD, title_fs=13.5, sub_fs=10.8)

draw_card(ax2, 7.65, 4.45, 2.25, 0.95, "Relevance Gate", "v_grade (S_rel ≥ 0.25)", C_ORCH_BG, C_ORCH_BD, title_fs=13.5, sub_fs=10.8)
draw_card(ax2, 7.65, 2.85, 2.25, 0.90, "Web Fallback", "v_web (DuckDuckGo)", C_TOOL_BG, C_TOOL_BD, title_fs=13.5, sub_fs=10.8)

draw_card(ax2, 10.65, 2.30, 2.45, 1.15, "Grounded Generation", "v_generate (Qwen2.5-7B)", C_GEN_BG, C_GEN_BD, title_fs=13, sub_fs=10.8)
draw_pill(ax2, 14.25, 2.45, 0.80, 0.75, "END", "", bg=C_ORCH_BG, bd=C_ORCH_BD, title_fs=13)

draw_ortho(ax2, [(1.15, 2.775), (1.45, 2.775)])

draw_ortho(ax2, [(3.50, 3.00), (4.05, 3.00), (4.05, 4.925), (4.60, 4.925)])
draw_label(ax2, 4.05, 4.10, "Standard", C_RETR_BD, C_RETR_BD, fs=10.5)

draw_ortho(ax2, [(3.50, 2.775), (4.60, 2.775)])
draw_label(ax2, 4.05, 2.775, "Comparison", C_TOOL_BD, C_TOOL_BD, fs=10.5)

draw_ortho(ax2, [(3.50, 2.55), (4.05, 2.55), (4.05, 0.775), (4.60, 0.775)])
draw_label(ax2, 4.05, 1.55, "Calc / Code", C_TOOL_BD, C_TOOL_BD, fs=10.5)

draw_ortho(ax2, [(7.10, 4.925), (7.60, 4.925)])

draw_ortho(ax2, [(8.775, 4.40), (8.775, 3.80)], color=C_WARN, dashed=True)
draw_label(ax2, 8.775, 4.10, "S_rel < 0.25", C_WARN, C_WARN, fs=10)

draw_ortho(ax2, [(9.95, 4.925), (11.875, 4.925), (11.875, 3.50)], color=C_PASS)
draw_label(ax2, 10.95, 4.925, "S_rel ≥ 0.25", C_PASS, C_PASS, fs=10.5)

draw_ortho(ax2, [(9.95, 3.30), (10.30, 3.30), (10.30, 3.05), (10.60, 3.05)])
draw_ortho(ax2, [(7.10, 2.775), (7.35, 2.775), (7.35, 2.10), (10.30, 2.10), (10.30, 2.70), (10.60, 2.70)])
draw_ortho(ax2, [(7.10, 0.775), (10.45, 0.775), (10.45, 2.45), (10.60, 2.45)])

draw_ortho(ax2, [(11.35, 2.25), (11.35, 1.40), (12.40, 1.40), (12.40, 2.25)], color=C_WARN, dashed=True)
draw_label(ax2, 11.875, 1.05, "Unsupported & r < 2", C_WARN, C_WARN, fs=10.5)

draw_ortho(ax2, [(13.15, 2.825), (14.20, 2.825)], color=C_PASS)
draw_label(ax2, 13.68, 3.32, "Verified\nOR r ≥ 2", C_PASS, C_PASS, fs=10)

plt.tight_layout(pad=0.1)
fig2.savefig(os.path.join(P1_FIG_DIR, "fig2_langgraph_state_machine.png"), dpi=300, bbox_inches='tight', pad_inches=0.05)
fig2.savefig(os.path.join(P1_FIG_DIR, "fig2_langgraph_state_machine.pdf"), bbox_inches='tight', pad_inches=0.05)
plt.close(fig2)
print("Saved Figure 2 (2x scale).")


# =============================================================================
# FIGURE 3 (Paper 2): SciStudio Four-Layer Architecture (2x Scale, Pastel, Zero-Title)
# =============================================================================
fig3, ax3 = plt.subplots(figsize=(15.0 * SCALE, 8.6 * SCALE), dpi=300)
ax3.axis('off')
ax3.set_xlim(0.0, 15.0)
ax3.set_ylim(0.0, 8.6)

draw_card(ax3, 0.4, 6.7, 14.2, 1.5, "Presentation Layer (Next.js + React SPA)", "3-Zone Academic Workspace | Slash Commands | Split-Screen PDF Verifier | WebSocket Client", C_ORCH_BG, C_ORCH_BD, title_fs=13.5, sub_fs=11)
draw_card(ax3, 0.4, 4.6, 14.2, 1.5, "API Gateway & Services (FastAPI)", "REST Endpoints (/api/projects, /api/documents) | WebSocket Gateway (/api/ws/studio) | JWT Auth | Tectonic Export", C_TOOL_BG, C_TOOL_BD, title_fs=13.5, sub_fs=11)
draw_card(ax3, 0.4, 2.5, 14.2, 1.5, "Core Agentic Engine (LangGraph Studio Graph)", "Literature Matrix | Citation Suggester | Tone Polisher | Reviewer-2 Auditor | Weighted RRF Retriever", C_RETR_BG, C_RETR_BD, title_fs=13.5, sub_fs=11)
draw_card(ax3, 0.4, 0.4, 14.2, 1.5, "Storage & Persistence Layer", "ChromaDB Vector Store (144,318 Chunks) | BM25 Pickle Cache (0.84 s) | PostgreSQL | Sandboxed REPL", C_GEN_BG, C_GEN_BD, title_fs=13.5, sub_fs=11)

draw_ortho(ax3, [(7.5, 6.65), (7.5, 6.15)], color=C_EDGE)
draw_label(ax3, 7.5, 6.40, "User Events & Real-Time Streaming State", C_TEXT, C_ORCH_BD, fs=11)

draw_ortho(ax3, [(7.5, 4.55), (7.5, 4.05)], color=C_EDGE)
draw_label(ax3, 7.5, 4.30, "REST API & LangGraph Workflow Invocations", C_TEXT, C_TOOL_BD, fs=11)

draw_ortho(ax3, [(7.5, 2.45), (7.5, 1.95)], color=C_EDGE)
draw_label(ax3, 7.5, 2.20, "ChromaDB Vector & BM25 Cache Lookups", C_TEXT, C_RETR_BD, fs=11)

plt.tight_layout(pad=0.1)
fig3.savefig(os.path.join(P2_FIG_DIR, "fig3_scistudio_software_architecture.png"), dpi=300, bbox_inches='tight', pad_inches=0.05)
fig3.savefig(os.path.join(P2_FIG_DIR, "fig3_scistudio_software_architecture.pdf"), bbox_inches='tight', pad_inches=0.05)
plt.close(fig3)
print("Saved Figure 3 (2x scale).")
