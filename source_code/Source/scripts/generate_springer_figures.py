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
# FIGURE 1 (Paper 1): Overall System Architecture (2x Scale, Generous Spacing)
# =============================================================================
fig1, ax1 = plt.subplots(figsize=(22.0 * SCALE, 9.2 * SCALE), dpi=300)
ax1.axis('off')
ax1.set_xlim(0.0, 22.0)
ax1.set_ylim(0.0, 9.2)

# Left Container: Offline Data & Indexing Layer
indexing_box = patches.FancyBboxPatch(
    (0.20, 2.90), 4.30, 5.95,
    boxstyle="round,pad=0.08,rounding_size=0.18",
    facecolor="#F8FAFC", edgecolor="#64748B", linewidth=1.8 * SCALE, linestyle="--", zorder=1
)
ax1.add_patch(indexing_box)
ax1.text(2.35, 8.55, "Offline Indexing Layer", color="#334155", weight="bold", fontsize=16 * SCALE, ha="center", va="center", zorder=2)

draw_card(ax1, 0.45, 7.05, 3.80, 1.10, "Multi-Domain Corpus", "618 Papers | 8 Disciplines", C_DATA_BG, C_DATA_BD, title_fs=17, sub_fs=14)
draw_card(ax1, 0.45, 5.20, 3.80, 1.15, "Chunking Pipeline", "512 Chars (50 Overlap)\n144,318 Text Chunks", C_DATA_BG, C_DATA_BD, title_fs=17, sub_fs=13.5)
draw_card(ax1, 0.45, 3.15, 1.75, 1.25, "BM25\nIndex", "Inverted\nSparse", C_RETR_BG, C_RETR_BD, title_fs=16, sub_fs=13)
draw_card(ax1, 2.50, 3.15, 1.75, 1.25, "ChromaDB\nIndex", "BGE-M3\nDense", C_RETR_BG, C_RETR_BD, title_fs=16, sub_fs=13)

draw_ortho(ax1, [(2.35, 7.00), (2.35, 6.40)], color=C_DATA_BD)
draw_ortho(ax1, [(2.35, 5.15), (2.35, 4.78), (1.325, 4.78), (1.325, 4.45)], color=C_DATA_BD)
draw_ortho(ax1, [(2.35, 5.15), (2.35, 4.78), (3.375, 4.78), (3.375, 4.45)], color=C_DATA_BD)

# Input Pill & Query Router
draw_pill(ax1, 0.45, 0.45, 3.10, 1.20, "Scientific Query", "User Input", bg="#E0E7FF", bd="#3730A3", title_fs=17.5, sub_fs=14)
draw_card(ax1, 5.30, 3.30, 2.50, 1.35, "Query Router", "Heuristic Router", C_ORCH_BG, C_ORCH_BD, title_fs=18, sub_fs=14.5)

draw_ortho(ax1, [(3.60, 1.05), (6.55, 1.05), (6.55, 3.25)], color=C_EDGE)

# Strict Top-to-Bottom Tier Hierarchy: Tier 1 -> Tier 2 -> Tier 3 -> Tool Node
draw_card(ax1, 10.30, 7.20, 3.90, 1.30, "Tier 1: Local Hybrid Retrieval", "Weighted RRF (k = 60, top-5)\nBM25 + BGE-M3 Embeddings", C_RETR_BG, C_RETR_BD, title_fs=16.5, sub_fs=13.5)
draw_card(ax1, 10.30, 5.05, 3.90, 1.20, "Tier 2: Web Fallback", "DuckDuckGo Search\n(max_results = 3)", C_TOOL_BG, C_TOOL_BD, title_fs=17, sub_fs=14)
draw_card(ax1, 10.30, 2.90, 3.90, 1.20, "Tier 3: Expert Search", "Tavily Search API (Optional)", C_TOOL_BG, C_TOOL_BD, title_fs=17, sub_fs=14)
draw_card(ax1, 10.30, 0.55, 3.90, 1.20, "Tool Node: Code Execution", "Sandboxed Python REPL", C_TOOL_BG, C_TOOL_BD, title_fs=17, sub_fs=14)

# Feed Offline Indexes into Tier 1 cleanly along corridor
draw_ortho(ax1, [(3.375, 3.10), (3.375, 2.35), (4.90, 2.35), (4.90, 8.15), (10.25, 8.15)], color=C_RETR_BD, dashed=True, lw=1.8)
draw_ortho(ax1, [(1.325, 3.10), (1.325, 2.35), (3.375, 2.35)], color=C_RETR_BD, dashed=True, lw=1.8, arrow=False)

# Router -> Tier 1 / Tier 3 / REPL
draw_ortho(ax1, [(7.85, 4.30), (9.05, 4.30), (9.05, 7.60), (10.25, 7.60)])
draw_label(ax1, 9.05, 6.20, "Standard", C_RETR_BD, C_RETR_BD, fs=13)

draw_ortho(ax1, [(7.85, 3.975), (9.05, 3.975), (9.05, 3.50), (10.25, 3.50)])
draw_label(ax1, 9.05, 3.85, "Comparison", C_TOOL_BD, C_TOOL_BD, fs=13)

draw_ortho(ax1, [(7.85, 3.65), (9.05, 3.65), (9.05, 1.15), (10.25, 1.15)])
draw_label(ax1, 9.05, 2.25, "Calc / Code", C_TOOL_BD, C_TOOL_BD, fs=13)

# Relevance Gate & Tier 2 Fail
draw_card(ax1, 15.50, 7.20, 2.75, 1.30, "Relevance Gate", "Lexical Overlap ≥ 0.25", C_ORCH_BG, C_ORCH_BD, title_fs=17, sub_fs=14)
draw_ortho(ax1, [(14.25, 7.85), (15.45, 7.85)])

draw_ortho(ax1, [(16.875, 7.15), (16.875, 5.65), (14.25, 5.65)], color=C_WARN, dashed=True)
draw_label(ax1, 15.65, 5.65, "Fail (S_rel < 0.25)", C_WARN, C_WARN, fs=12.5)

# Grounded Generation & Verification
draw_card(ax1, 15.70, 2.65, 3.20, 1.55, "Grounded Generation\n& Verification", "Qwen2.5-7B (max 1 retry)", C_GEN_BG, C_GEN_BD, title_fs=16.5, sub_fs=13.5)

draw_ortho(ax1, [(18.30, 7.85), (18.60, 7.85), (18.60, 4.25)], color=C_PASS)
draw_label(ax1, 18.60, 6.10, "Pass\n(S_rel ≥ 0.25)", C_PASS, C_PASS, fs=12.5)

draw_ortho(ax1, [(14.25, 5.30), (14.95, 5.30), (14.95, 3.85), (15.65, 3.85)])
draw_ortho(ax1, [(14.25, 3.50), (15.65, 3.50)])
draw_ortho(ax1, [(14.25, 1.15), (14.95, 1.15), (14.95, 2.95), (15.65, 2.95)])

draw_ortho(ax1, [(16.60, 2.60), (16.60, 1.50), (18.00, 1.50), (18.00, 2.60)], color=C_WARN, dashed=True)
draw_label(ax1, 17.30, 1.05, "Unsupported (1 retry)", C_WARN, C_WARN, fs=13)

draw_pill(ax1, 19.90, 2.825, 1.75, 1.20, "Grounded\nResponse", "Output", bg="#E0E7FF", bd="#3730A3", title_fs=16.5, sub_fs=13.5)
draw_ortho(ax1, [(18.95, 3.425), (19.85, 3.425)], color=C_PASS)

plt.tight_layout(pad=0.1)
fig1.savefig(os.path.join(P1_FIG_DIR, "fig1_overall_architecture.png"), dpi=300, bbox_inches='tight', pad_inches=0.05)
fig1.savefig(os.path.join(P1_FIG_DIR, "fig1_overall_architecture.pdf"), bbox_inches='tight', pad_inches=0.05)
plt.close(fig1)
print("Saved Figure 1 (2x scale).")


# =============================================================================
# FIGURE 2 (Paper 1): LangGraph State Machine G=(V,E) (2x Scale, Generous Spacing)
# =============================================================================
fig2, ax2 = plt.subplots(figsize=(22.5 * SCALE, 8.4 * SCALE), dpi=300)
ax2.axis('off')
ax2.set_xlim(0.0, 22.5)
ax2.set_ylim(0.0, 8.4)

draw_pill(ax2, 0.20, 3.45, 1.25, 1.00, "START", "", bg=C_ORCH_BG, bd=C_ORCH_BD, title_fs=17.5)
draw_card(ax2, 2.30, 3.30, 2.55, 1.30, "Query Router", "Vertex: v_router", C_ORCH_BG, C_ORCH_BD, title_fs=18, sub_fs=14.5)

draw_card(ax2, 7.45, 6.50, 3.20, 1.25, "Local Retrieval", "v_retrieve (Weighted RRF)", C_RETR_BG, C_RETR_BD, title_fs=17.5, sub_fs=14)
draw_card(ax2, 7.45, 3.325, 3.20, 1.25, "Expert Search", "v_expert (Tavily API)", C_TOOL_BG, C_TOOL_BD, title_fs=17.5, sub_fs=14)
draw_card(ax2, 7.45, 0.35, 3.20, 1.25, "Code Execution", "v_repl (Python REPL)", C_TOOL_BG, C_TOOL_BD, title_fs=17.5, sub_fs=14)

draw_card(ax2, 11.95, 6.50, 3.00, 1.25, "Relevance Gate", "v_grade (S_rel ≥ 0.25)", C_ORCH_BG, C_ORCH_BD, title_fs=17.5, sub_fs=14)
draw_card(ax2, 11.95, 3.95, 3.00, 1.25, "Web Fallback", "v_web (DuckDuckGo)", C_TOOL_BG, C_TOOL_BD, title_fs=17.5, sub_fs=14)

draw_card(ax2, 16.35, 3.15, 3.20, 1.55, "Grounded Generation", "v_generate (Qwen2.5-7B)", C_GEN_BG, C_GEN_BD, title_fs=16.5, sub_fs=13.5)
draw_pill(ax2, 21.15, 3.425, 1.10, 1.00, "END", "", bg=C_ORCH_BG, bd=C_ORCH_BD, title_fs=17.5)

draw_ortho(ax2, [(1.50, 3.95), (2.25, 3.95)])

draw_ortho(ax2, [(4.90, 4.25), (6.15, 4.25), (6.15, 7.125), (7.40, 7.125)])
draw_label(ax2, 6.15, 5.85, "Standard", C_RETR_BD, C_RETR_BD, fs=13.5)

draw_ortho(ax2, [(4.90, 3.95), (7.40, 3.95)])
draw_label(ax2, 6.15, 3.95, "Comparison", C_TOOL_BD, C_TOOL_BD, fs=13.5)

draw_ortho(ax2, [(4.90, 3.65), (6.15, 3.65), (6.15, 0.975), (7.40, 0.975)])
draw_label(ax2, 6.15, 2.20, "Calc / Code", C_TOOL_BD, C_TOOL_BD, fs=13.5)

draw_ortho(ax2, [(10.70, 7.125), (11.90, 7.125)])

draw_ortho(ax2, [(13.45, 6.45), (13.45, 5.25)], color=C_WARN, dashed=True)
draw_label(ax2, 13.45, 5.85, "S_rel < 0.25", C_WARN, C_WARN, fs=13)

draw_ortho(ax2, [(15.00, 7.125), (17.95, 7.125), (17.95, 4.75)], color=C_PASS)
draw_label(ax2, 16.50, 7.125, "S_rel ≥ 0.25", C_PASS, C_PASS, fs=13.5)

draw_ortho(ax2, [(15.00, 4.575), (15.65, 4.575), (15.65, 4.30), (16.30, 4.30)])
draw_ortho(ax2, [(10.70, 3.95), (11.20, 3.95), (11.20, 2.75), (15.65, 2.75), (15.65, 3.85), (16.30, 3.85)])
draw_ortho(ax2, [(10.70, 0.975), (15.85, 0.975), (15.85, 3.45), (16.30, 3.45)])

draw_ortho(ax2, [(17.15, 3.10), (17.15, 1.85), (18.75, 1.85), (18.75, 3.10)], color=C_WARN, dashed=True)
draw_label(ax2, 17.95, 1.35, "not supported (r=1)", C_WARN, C_WARN, fs=13.5)

draw_ortho(ax2, [(16.30, 4.45), (15.00, 4.45)], color=C_WARN, dashed=True)
draw_label(ax2, 15.65, 5.05, "not useful", C_WARN, C_WARN, fs=12.5)

draw_ortho(ax2, [(19.60, 3.925), (21.10, 3.925)], color=C_PASS)
draw_label(ax2, 20.35, 4.75, "useful\nOR r ≥ 2", C_PASS, C_PASS, fs=13)

plt.tight_layout(pad=0.1)
fig2.savefig(os.path.join(P1_FIG_DIR, "fig2_langgraph_state_machine.png"), dpi=300, bbox_inches='tight', pad_inches=0.05)
fig2.savefig(os.path.join(P1_FIG_DIR, "fig2_langgraph_state_machine.pdf"), bbox_inches='tight', pad_inches=0.05)
plt.close(fig2)
print("Saved Figure 2 (2x scale).")


# =============================================================================
# FIGURE 3 (Paper 2): SciStudio Four-Layer Architecture (2x Scale, Generous Vertical Spacing)
# =============================================================================
fig3, ax3 = plt.subplots(figsize=(15.0 * SCALE, 9.8 * SCALE), dpi=300)
ax3.axis('off')
ax3.set_xlim(0.0, 15.0)
ax3.set_ylim(0.0, 9.8)

draw_card(ax3, 0.4, 7.9, 14.2, 1.5, "Presentation Layer (Next.js + React SPA)", "3-Zone Academic Workspace | Slash Commands | Split-Screen PDF Verifier | WebSocket Client", C_ORCH_BG, C_ORCH_BD, title_fs=21.0, sub_fs=15.5)
draw_card(ax3, 0.4, 5.4, 14.2, 1.5, "API Gateway & Services (FastAPI)", "REST Endpoints (/api/projects, /api/documents) | WebSocket Gateway (/api/ws/studio) | JWT Auth | Tectonic Export", C_TOOL_BG, C_TOOL_BD, title_fs=21.0, sub_fs=15.5)
draw_card(ax3, 0.4, 2.9, 14.2, 1.5, "Core Agentic Engine (LangGraph Studio Graph)", "Literature Matrix | Citation Suggester | Tone Polisher | Reviewer-2 Auditor | Weighted RRF Retriever", C_RETR_BG, C_RETR_BD, title_fs=21.0, sub_fs=15.5)
draw_card(ax3, 0.4, 0.4, 14.2, 1.5, "Storage & Persistence Layer", "ChromaDB Vector Store (144,318 Chunks) | BM25 Pickle Cache (0.93 s) | PostgreSQL | Sandboxed REPL", C_GEN_BG, C_GEN_BD, title_fs=21.0, sub_fs=15.5)

draw_ortho(ax3, [(7.5, 7.85), (7.5, 6.95)], color=C_EDGE)
draw_label(ax3, 7.5, 7.40, "User Events & Real-Time Streaming State", C_TEXT, C_ORCH_BD, fs=14.5)

draw_ortho(ax3, [(7.5, 5.35), (7.5, 4.45)], color=C_EDGE)
draw_label(ax3, 7.5, 4.90, "REST API & LangGraph Workflow Invocations", C_TEXT, C_TOOL_BD, fs=14.5)

draw_ortho(ax3, [(7.5, 2.85), (7.5, 1.95)], color=C_EDGE)
draw_label(ax3, 7.5, 2.40, "ChromaDB Vector & BM25 Cache Lookups", C_TEXT, C_RETR_BD, fs=14.5)

plt.tight_layout(pad=0.1)
fig3.savefig(os.path.join(P2_FIG_DIR, "fig3_scistudio_software_architecture.png"), dpi=300, bbox_inches='tight', pad_inches=0.05)
fig3.savefig(os.path.join(P2_FIG_DIR, "fig3_scistudio_software_architecture.pdf"), bbox_inches='tight', pad_inches=0.05)
plt.close(fig3)
print("Saved Figure 3 (2x scale).")
