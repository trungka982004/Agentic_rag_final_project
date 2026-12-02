import os
import matplotlib.pyplot as plt
import matplotlib.patches as patches

# Ensure output directories exist in both manuscript packages
P1_FIG_DIR = os.path.abspath("manuscripts/paper1_springer_nature/figures")
P2_FIG_DIR = os.path.abspath("manuscripts/paper2_software_impacts/figures")
for d in [P1_FIG_DIR, P2_FIG_DIR]:
    os.makedirs(d, exist_ok=True)

# Clean academic sans-serif typography
plt.rcParams['font.sans-serif'] = 'DejaVu Sans'
plt.rcParams['font.family'] = 'sans-serif'

# Publication-grade 3-group pastel palette (high B&W print contrast, black bold text)
C_ORCH_BG   = '#DBEAFE'  # Light Blue: Orchestration / Routing / Gates
C_ORCH_BD   = '#1D4ED8'  # Deep Blue border

C_RETR_BG   = '#DCFCE7'  # Light Green: Primary Local Retrieval
C_RETR_BD   = '#15803D'  # Deep Green border

C_TOOL_BG   = '#F1F5F9'  # Light Slate: External Fallbacks & Tool Execution
C_TOOL_BD   = '#334155'  # Dark Slate border

C_GEN_BG    = '#FEF3C7'  # Light Amber: Generation & Verification
C_GEN_BD    = '#B45309'  # Deep Amber border

C_TEXT      = '#0F172A'  # Near-black crisp text
C_SUBTEXT   = '#334155'  # Dark slate subtitle text
C_EDGE      = '#1E293B'  # Orthogonal connector color
C_WARN      = '#B91C1C'  # Dashed fallback / retry color
C_PASS      = '#15803D'  # Pass / verified color

def draw_card(ax, x, y, w, h, title, subtitle="", bg=C_ORCH_BG, bd=C_ORCH_BD, title_fs=14, sub_fs=11.5, radius=0.14):
    """Draw a high-contrast pastel box with bold black text and dark border."""
    box = patches.FancyBboxPatch(
        (x, y), w, h,
        boxstyle=f"round,pad=0.06,rounding_size={radius}",
        facecolor=bg, edgecolor=bd, linewidth=2.0, zorder=3
    )
    ax.add_patch(box)
    if subtitle:
        ax.text(x + w/2, y + h*0.65, title, color=C_TEXT, weight='bold', fontsize=title_fs, ha='center', va='center', zorder=4)
        ax.text(x + w/2, y + h*0.28, subtitle, color=C_SUBTEXT, fontsize=sub_fs, ha='center', va='center', zorder=4)
    else:
        ax.text(x + w/2, y + h/2, title, color=C_TEXT, weight='bold', fontsize=title_fs, ha='center', va='center', zorder=4)

def draw_ortho(ax, points, color=C_EDGE, dashed=False, lw=2.0, arrow=True):
    """Draw an orthogonal polyline with an optional arrowhead on the final segment."""
    ls = '--' if dashed else '-'
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    if arrow and len(points) >= 2:
        if len(points) > 2:
            ax.plot(xs[:-1], ys[:-1], color=color, lw=lw, ls=ls, solid_capstyle='round', zorder=2)
        ax.annotate(
            "", xy=points[-1], xytext=points[-2],
            arrowprops=dict(arrowstyle="-|>", color=color, lw=lw, ls=ls, mutation_scale=15, shrinkA=0, shrinkB=0),
            zorder=2
        )
    else:
        ax.plot(xs, ys, color=color, lw=lw, ls=ls, zorder=2)

def draw_label(ax, x, y, text, color=C_TEXT, bd="#94A3B8", fs=11):
    """Draw a clean white-backed edge label."""
    ax.text(
        x, y, text, fontsize=fs, weight='bold', color=color,
        ha='center', va='center', zorder=5,
        bbox=dict(boxstyle="round,pad=0.22,rounding_size=0.12", facecolor="#FFFFFF", edgecolor=bd, linewidth=1.1)
    )

# =============================================================================
# FIGURE 1: Overall System Architecture (Compact, Zero-Title, Pastel, Ortho)
# =============================================================================
fig1, ax1 = plt.subplots(figsize=(13.2, 6.2), dpi=300)
ax1.axis('off')
ax1.set_xlim(0.0, 13.2)
ax1.set_ylim(0.0, 6.2)

# Group 1: Input & Router
draw_card(ax1, 0.2, 2.55, 1.55, 1.0, "User Query", "Scientific Inquiry", C_ORCH_BG, C_ORCH_BD, title_fs=13.5, sub_fs=11)
draw_card(ax1, 2.25, 2.55, 1.85, 1.0, "Query Router", "Intent Classifier", C_ORCH_BG, C_ORCH_BD, title_fs=13.5, sub_fs=11)

# Group 2: Tiers & Execution Tools (aligned vertical column x=5.3..8.3)
draw_card(ax1, 5.3, 4.9, 3.1, 1.05, "Tier 1: Local Hybrid Retrieval", "BM25 + BGE-M3 Weighted RRF (k=60)\n618 Papers | 144,318 Chunks", C_RETR_BG, C_RETR_BD, title_fs=13, sub_fs=10.5)
draw_card(ax1, 5.3, 3.35, 3.1, 0.95, "Tier 3: Expert Search", "Tavily API (Optional)", C_TOOL_BG, C_TOOL_BD, title_fs=13, sub_fs=11)
draw_card(ax1, 5.3, 1.85, 3.1, 0.95, "Tier 2: Web Fallback", "DuckDuckGo Search", C_TOOL_BG, C_TOOL_BD, title_fs=13, sub_fs=11)
draw_card(ax1, 5.3, 0.35, 3.1, 0.95, "Code Execution", "Sandboxed Python REPL", C_TOOL_BG, C_TOOL_BD, title_fs=13, sub_fs=11)

# Relevance Gate & Generation & Output
draw_card(ax1, 9.2, 4.9, 2.2, 1.05, "Relevance Gate", "Token Overlap >= 0.25", C_ORCH_BG, C_ORCH_BD, title_fs=13, sub_fs=11)
draw_card(ax1, 9.2, 2.35, 2.2, 1.35, "Grounded Generation", "Qwen2.5-7B + Self-Check\n(Max Retry iter < 2)", C_GEN_BG, C_GEN_BD, title_fs=13, sub_fs=10.8)
draw_card(ax1, 11.85, 2.55, 1.2, 0.95, "Final\nAnswer", "", C_ORCH_BG, C_ORCH_BD, title_fs=13)

# Orthogonal connectors
draw_ortho(ax1, [(1.81, 3.05), (2.19, 3.05)])

# Router -> Tier 1 / Tier 3 / REPL
draw_ortho(ax1, [(4.16, 3.30), (4.65, 3.30), (4.65, 5.42), (5.24, 5.42)])
draw_label(ax1, 4.65, 4.65, "Standard", C_RETR_BD, C_RETR_BD, fs=10.5)

draw_ortho(ax1, [(4.16, 3.05), (4.65, 3.05), (4.65, 3.82), (5.24, 3.82)])
draw_label(ax1, 4.65, 3.45, "Compare", C_TOOL_BD, C_TOOL_BD, fs=10.5)

draw_ortho(ax1, [(4.16, 2.80), (4.65, 2.80), (4.65, 0.82), (5.24, 0.82)])
draw_label(ax1, 4.65, 1.65, "Math/Code", C_TOOL_BD, C_TOOL_BD, fs=10.5)

# Tier 1 -> Relevance Gate
draw_ortho(ax1, [(8.46, 5.42), (9.14, 5.42)])

# Relevance Gate -> Generation (Pass)
draw_ortho(ax1, [(10.3, 4.84), (10.3, 3.76)], color=C_PASS)
draw_label(ax1, 10.3, 4.30, "Pass (>= 0.25)", C_PASS, C_PASS, fs=10.5)

# Relevance Gate -> Tier 2 Fallback (Fail)
draw_ortho(ax1, [(9.14, 5.15), (8.8, 5.15), (8.8, 2.48), (8.46, 2.48)], color=C_WARN, dashed=True)
draw_label(ax1, 8.8, 4.15, "Fail (< 0.25)", C_WARN, C_WARN, fs=10.5)

# Tier 3 / Tier 2 / REPL -> Generation
draw_ortho(ax1, [(8.46, 3.82), (8.9, 3.82), (8.9, 3.35), (9.14, 3.35)])
draw_ortho(ax1, [(8.46, 2.20), (8.9, 2.20), (8.9, 2.95), (9.14, 2.95)])
draw_ortho(ax1, [(8.46, 0.82), (9.0, 0.82), (9.0, 2.60), (9.14, 2.60)])

# Self-Correction Loop below Generation
draw_ortho(ax1, [(9.8, 2.29), (9.8, 1.55), (10.8, 1.55), (10.8, 2.29)], color=C_WARN, dashed=True)
draw_label(ax1, 10.3, 1.25, "Hallucination Check (iter < 2)", C_WARN, C_WARN, fs=10.5)

# Generation -> Final Answer
draw_ortho(ax1, [(11.46, 3.02), (11.79, 3.02)])

plt.tight_layout(pad=0.1)
fig1.savefig(os.path.join(P1_FIG_DIR, "fig1_overall_architecture.png"), dpi=300, bbox_inches='tight', pad_inches=0.05)
fig1.savefig(os.path.join(P1_FIG_DIR, "fig1_overall_architecture.pdf"), bbox_inches='tight', pad_inches=0.05)
plt.close(fig1)
print("Saved Figure 1 (Academic Pastel, Orthogonal, Zero-Title).")


# =============================================================================
# FIGURE 2: LangGraph State Machine (Compact, Zero-Title, Pastel, Ortho)
# =============================================================================
fig2, ax2 = plt.subplots(figsize=(14.4, 5.4), dpi=300)
ax2.axis('off')
ax2.set_xlim(0.0, 14.4)
ax2.set_ylim(0.0, 5.4)

# Col 1: START & Query Router
draw_card(ax2, 0.15, 2.25, 0.95, 0.75, "START", "", C_ORCH_BG, C_ORCH_BD, title_fs=13.5, radius=0.35)
draw_card(ax2, 1.5, 2.15, 1.8, 0.95, "Query Router", "Intent Dispatch", C_ORCH_BG, C_ORCH_BD, title_fs=14, sub_fs=11.5)

# Col 2: Execution Branches (Local Retrieval, Expert Search, Code Execution)
draw_card(ax2, 4.45, 4.15, 2.35, 0.95, "Local Retrieval", "BM25 + BGE-M3 (RRF)", C_RETR_BG, C_RETR_BD, title_fs=14, sub_fs=11.5)
draw_card(ax2, 4.45, 2.15, 2.35, 0.95, "Expert Search", "Tavily API", C_TOOL_BG, C_TOOL_BD, title_fs=14, sub_fs=11.5)
draw_card(ax2, 4.45, 0.25, 2.35, 0.95, "Code Execution", "Python REPL", C_TOOL_BG, C_TOOL_BD, title_fs=14, sub_fs=11.5)

# Col 3: Relevance Gate & Web Fallback
draw_card(ax2, 7.35, 4.15, 2.05, 0.95, "Relevance Gate", "Overlap >= 0.25", C_ORCH_BG, C_ORCH_BD, title_fs=14, sub_fs=11.5)
draw_card(ax2, 7.35, 2.15, 2.05, 0.95, "Web Fallback", "DuckDuckGo", C_TOOL_BG, C_TOOL_BD, title_fs=14, sub_fs=11.5)

# Col 4: Grounded Generation
draw_card(ax2, 9.95, 2.05, 2.15, 1.15, "Grounded\nGeneration", "Qwen2.5-7B + Check", C_GEN_BG, C_GEN_BD, title_fs=13.5, sub_fs=11)

# Col 5: END (wide channel for "Verified / iter >= 2" label)
draw_card(ax2, 13.45, 2.25, 0.8, 0.75, "END", "", C_ORCH_BG, C_ORCH_BD, title_fs=13.5, radius=0.35)

# Orthogonal Edges
draw_ortho(ax2, [(1.16, 2.62), (1.44, 2.62)])

# Router -> Local / Expert / Code
draw_ortho(ax2, [(3.36, 2.85), (3.85, 2.85), (3.85, 4.62), (4.39, 4.62)])
draw_label(ax2, 3.85, 3.85, "local", C_RETR_BD, C_RETR_BD, fs=11)

draw_ortho(ax2, [(3.36, 2.62), (4.39, 2.62)])
draw_label(ax2, 3.85, 2.62, "expert", C_TOOL_BD, C_TOOL_BD, fs=11)

draw_ortho(ax2, [(3.36, 2.38), (3.85, 2.38), (3.85, 0.72), (4.39, 0.72)])
draw_label(ax2, 3.85, 1.45, "code", C_TOOL_BD, C_TOOL_BD, fs=11)

# Local Retrieval -> Relevance Gate
draw_ortho(ax2, [(6.86, 4.62), (7.29, 4.62)])

# Relevance Gate -> Web Fallback (fail) & Generation (pass)
draw_ortho(ax2, [(8.37, 4.09), (8.37, 3.16)], color=C_WARN, dashed=True)
draw_label(ax2, 8.37, 3.63, "fail (< 0.25)", C_WARN, C_WARN, fs=10.5)

draw_ortho(ax2, [(9.46, 4.62), (11.02, 4.62), (11.02, 3.26)], color=C_PASS)
draw_label(ax2, 10.25, 4.62, "pass (>= 0.25)", C_PASS, C_PASS, fs=11)

# Web Fallback -> Generation
draw_ortho(ax2, [(9.46, 2.62), (9.89, 2.62)])

# Expert Search -> Generation (routed cleanly underneath Web Fallback)
draw_ortho(ax2, [(5.62, 2.09), (5.62, 1.55), (9.65, 1.55), (9.65, 2.40), (9.89, 2.40)])

# Code Execution -> Generation
draw_ortho(ax2, [(6.86, 0.72), (9.75, 0.72), (9.75, 2.20), (9.89, 2.20)])

# Self-Correction Loop on Generation (below Generation)
draw_ortho(ax2, [(10.5, 1.99), (10.5, 1.15), (11.55, 1.15), (11.55, 1.99)], color=C_WARN, dashed=True)
draw_label(ax2, 11.02, 0.82, "Hallucination Check (iter < 2)", C_WARN, C_WARN, fs=10.5)

# Generation -> END
draw_ortho(ax2, [(12.16, 2.62), (13.39, 2.62)], color=C_PASS)
draw_label(ax2, 12.78, 3.05, "Verified\n(iter >= 2)", C_PASS, C_PASS, fs=10.5)

plt.tight_layout(pad=0.1)
fig2.savefig(os.path.join(P1_FIG_DIR, "fig2_langgraph_state_machine.png"), dpi=300, bbox_inches='tight', pad_inches=0.05)
fig2.savefig(os.path.join(P1_FIG_DIR, "fig2_langgraph_state_machine.pdf"), bbox_inches='tight', pad_inches=0.05)
plt.close(fig2)
print("Saved Figure 2 (Academic Pastel, Orthogonal, Zero-Title).")
