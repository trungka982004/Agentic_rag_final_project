import os
import matplotlib.pyplot as plt
import matplotlib.patches as patches

# Dedicated output directories per manuscript specification (Option A)
# Paper 1 (Springer Nature) focuses on algorithm & state graph: Fig 1 & Fig 2
# Paper 2 (Elsevier Software Impacts) focuses on software architecture: Fig 3
P1_FIG_DIR = os.path.abspath("manuscripts/paper1_springer_nature/figures")
P2_FIG_DIR = os.path.abspath("manuscripts/paper2_software_impacts/figures")
os.makedirs(P1_FIG_DIR, exist_ok=True)
os.makedirs(P2_FIG_DIR, exist_ok=True)

# Professional font styling
plt.rcParams['font.sans-serif'] = 'DejaVu Sans'
plt.rcParams['font.family'] = 'sans-serif'

# Harmonized Palette
c_input   = '#3B82F6'  # Blue
c_router  = '#4F46E5'  # Indigo
c_tier1   = '#059669'  # Emerald
c_tier2   = '#D97706'  # Amber
c_tier3   = '#7C3AED'  # Purple
c_repl    = '#DB2777'  # Pink
c_grader  = '#EA580C'  # Orange
c_gen     = '#0D9488'  # Teal
c_edge    = '#1E293B'  # Slate

def draw_node(ax, x, y, w, h, title, subtitle="", color="#1E293B", text_color="white", title_fs=13, sub_fs=10.5):
    """Draw a clean rounded card with sharp border and centered two-line text."""
    box = patches.FancyBboxPatch(
        (x, y), w, h,
        boxstyle="round,pad=0.12,rounding_size=0.22",
        facecolor=color, edgecolor="#0F172A", linewidth=2.0, alpha=0.98, zorder=2
    )
    ax.add_patch(box)
    if subtitle:
        ax.text(x + w/2, y + h*0.64, title, color=text_color, weight='bold', fontsize=title_fs, ha='center', va='center', zorder=3)
        ax.text(x + w/2, y + h*0.28, subtitle, color=text_color, fontsize=sub_fs, ha='center', va='center', zorder=3)
    else:
        ax.text(x + w/2, y + h/2, title, color=text_color, weight='bold', fontsize=title_fs, ha='center', va='center', zorder=3)

def draw_badge(ax, x, y, text, text_color, border_color="#CBD5E1", fontsize=11, zorder=5):
    """Draw a prominent white-background note badge with distinct border over an arrow line."""
    ax.text(
        x, y, text,
        fontsize=fontsize, weight='bold', color=text_color,
        ha='center', va='center', zorder=zorder,
        bbox=dict(boxstyle="round,pad=0.42,rounding_size=0.22", facecolor="#FFFFFF", edgecolor=border_color, linewidth=1.6, alpha=1.0)
    )

arrow_main = dict(arrowstyle="-|>", color=c_edge, lw=2.4, mutation_scale=18)
arrow_dash = dict(arrowstyle="-|>", color="#DC2626", lw=2.2, ls="--", mutation_scale=18)

# =============================================================================
# FIGURE 1: Overall System Architecture (Ultra-Wide: 23 x 10.8)
# =============================================================================
fig1, ax1 = plt.subplots(figsize=(23.0, 10.8), dpi=300)
ax1.axis('off')
ax1.set_xlim(0, 23.0)
ax1.set_ylim(0, 10.8)

# Title & Subtitle Header
ax1.text(11.5, 10.35, "Tiered Self-Corrective Agentic RAG: Dual-Mode Architecture Overview", fontsize=16, weight='bold', color='#0F172A', ha='center', va='center')
ax1.text(11.5, 9.85, "Seamless Integration of Single-Tenant Local Inference and Multi-Tier Self-Corrective Knowledge Retrieval", fontsize=11.5, color='#475569', ha='center', va='center')

# 1. Input Node: x: 0.6 -> 2.8 (w=2.2)
draw_node(ax1, 0.6, 4.1, 2.2, 1.6, "User Query (q)", "Raw Query Stream / UI", c_input, title_fs=13.5, sub_fs=11)

# 2. Router Node: x: 4.4 -> 6.8 (w=2.4)
draw_node(ax1, 4.4, 3.9, 2.4, 2.0, "Router Node (δ_router)", "Heuristic + Qwen-7B\nIntent Classifier", c_router, title_fs=13.5, sub_fs=11)
ax1.annotate("", xy=(4.4, 4.9), xytext=(2.8, 4.9), arrowprops=arrow_main)

# 3. Knowledge Tiers + REPL Sandbox: Column 3 (x: 9.6 -> 13.4, w=3.8)
draw_node(ax1, 9.6, 7.3, 3.8, 1.7, "Tier 1: Local Knowledge Corpus", "ChromaDB (Dense) + BM25 (Sparse)\nWeighted RRF (k=60, w=0.7/0.3)\n618 Papers | 144,380 Chunks", c_tier1, title_fs=13, sub_fs=10.5)
draw_node(ax1, 9.6, 5.1, 3.8, 1.5, "Tier 3: Expert Synthesis", "Tavily Academic Search API\nCross-Paper Synthesis", c_tier3, title_fs=13, sub_fs=11)
draw_node(ax1, 9.6, 2.9, 3.8, 1.5, "Tier 2: Web Search Fallback", "DuckDuckGo Search API\nTriggered on Overlap < 0.25", c_tier2, title_fs=13, sub_fs=11)
draw_node(ax1, 9.6, 0.7, 3.8, 1.5, "Python REPL Sandbox (v_repl)", "Deterministic Math & Code\nProcess-Isolated Execution", c_repl, title_fs=13, sub_fs=11)

# Router outgoing arrows with badges in the 2.8 unit gap
ax1.annotate("", xy=(9.6, 8.15), xytext=(6.8, 5.5), arrowprops=arrow_main)
draw_badge(ax1, 8.1, 7.1, "Local Query", "#047857", "#059669")

ax1.annotate("", xy=(9.6, 5.85), xytext=(6.8, 4.9), arrowprops=arrow_main)
draw_badge(ax1, 8.1, 5.4, "Comparative", "#6D28D9", "#7C3AED")

ax1.annotate("", xy=(9.6, 1.45), xytext=(6.8, 4.1), arrowprops=arrow_main)
draw_badge(ax1, 8.1, 2.5, "Math / Code", "#BE185D", "#DB2777")

# 4. Relevance Grader Node: Column 4 Top (x: 15.8 -> 18.6, w=2.8)
draw_node(ax1, 15.8, 7.3, 2.8, 1.7, "Relevance Grader (δ_grader)", "Token Set Overlap Metric\nThreshold τ ≥ 0.25", c_grader, title_fs=13, sub_fs=11)
ax1.annotate("", xy=(15.8, 8.15), xytext=(13.4, 8.15), arrowprops=arrow_main)

# 5. LLM Generator Node: Column 4 Bottom (x: 15.8 -> 18.6, y: 2.8 -> 5.2, h=2.4)
draw_node(ax1, 15.8, 2.8, 2.8, 2.4, "LLM Generator Node", "Qwen2.5-7B Instruct\nGrounded Synthesis\n(Retry Loop r ≤ 2)", c_gen, title_fs=13.5, sub_fs=11)

# Grader to Generator (Pass)
ax1.annotate("", xy=(17.2, 5.2), xytext=(17.2, 7.3), arrowprops=arrow_main)
draw_badge(ax1, 17.2, 6.25, "Pass (Overlap ≥ 0.25)", "#047857", "#059669")

# Grader to Tier 2 Fallback (Fail)
curve_fallback = patches.FancyArrowPatch(
    (15.8, 7.6), (13.4, 4.0),
    connectionstyle="arc3,rad=-0.18",
    arrowstyle="-|>", color="#DC2626", lw=2.4, ls="--", mutation_scale=18, zorder=3
)
ax1.add_patch(curve_fallback)
draw_badge(ax1, 14.5, 6.4, "Fail -> Fallback (τ < 0.25)", "#C2410C", "#EA580C")

# Tiers to Generator arrows
ax1.annotate("", xy=(15.8, 4.3), xytext=(13.4, 5.85), arrowprops=arrow_main)
ax1.annotate("", xy=(15.8, 3.65), xytext=(13.4, 3.65), arrowprops=arrow_main)
ax1.annotate("", xy=(15.8, 3.0), xytext=(13.4, 1.45), arrowprops=arrow_main)

# Self-Correction Loop on Generator
curve_retry = patches.FancyArrowPatch(
    (18.6, 4.8), (18.6, 3.2),
    connectionstyle="arc3,rad=-1.1",
    arrowstyle="-|>", color="#DC2626", lw=2.4, mutation_scale=18, zorder=3
)
ax1.add_patch(curve_retry)
draw_badge(ax1, 19.9, 4.0, "Hallucination Retry\n(r ≤ 2)", "#B91C1C", "#EF4444")

# Output Stream Box: Column 5 (x: 21.2)
ax1.annotate("", xy=(21.1, 4.0), xytext=(18.6, 4.0), arrowprops=arrow_main)
draw_node(ax1, 21.2, 3.4, 0.45, 1.2, "", "", "#047857")
ax1.text(21.85, 4.0, "Grounded Output\n(WebSocket Stream)", fontsize=11.5, weight='bold', color="#065F46", ha='left', va='center')

plt.tight_layout()
fig1.savefig(os.path.join(P1_FIG_DIR, "fig1_overall_architecture.png"), dpi=300, bbox_inches='tight')
fig1.savefig(os.path.join(P1_FIG_DIR, "fig1_overall_architecture.pdf"), bbox_inches='tight')
plt.close(fig1)
print("Saved Figure 1 to Paper 1 successfully.")


# =============================================================================
# FIGURE 2: LangGraph State Machine Graph (Spacious 26.0 x 11.2)
# Zero overlap: wide column channels, dedicated non-intersecting corridors
# =============================================================================
fig2, ax2 = plt.subplots(figsize=(26.0, 11.2), dpi=300)
ax2.axis('off')
ax2.set_xlim(0, 26.0)
ax2.set_ylim(0, 11.2)

# Title & Subtitle Header
ax2.text(13.0, 10.7, "LangGraph State Machine for Tiered Self-Corrective RAG", fontsize=16, weight='bold', color='#0F172A', ha='center', va='center')
ax2.text(13.0, 10.25, "Autonomous Multi-Route Orchestration, Relevance Filtering, and Iterative Grounding Verification Loop", fontsize=11.5, color='#475569', ha='center', va='center')

# Col 1: START Node (x: 0.8 -> 2.2, w=1.4)
draw_node(ax2, 0.8, 4.35, 1.4, 1.3, "START", "", "#1E293B", title_fs=13)

# Col 2: Query Router (x: 3.6 -> 6.4, w=2.8)
draw_node(ax2, 3.6, 4.1, 2.8, 1.8, "v_router", "Query Intent Router", "#4F46E5", title_fs=13.5, sub_fs=11.5)
ax2.annotate("", xy=(3.6, 5.0), xytext=(2.2, 5.0), arrowprops=arrow_main)

# Col 3: v_retrieve (y=7.6), v_expert (y=3.2), v_repl (y=0.8) (x: 9.0 -> 12.2, w=3.2)
draw_node(ax2, 9.0, 7.6, 3.2, 1.6, "v_retrieve", "Retrieve Local (RRF)", "#059669", title_fs=13, sub_fs=11)
draw_node(ax2, 9.0, 3.2, 3.2, 1.6, "v_expert", "Expert Consult (Tavily)", "#7C3AED", title_fs=13, sub_fs=11)
draw_node(ax2, 9.0, 0.8, 3.2, 1.6, "v_repl", "Python REPL Sandbox", "#DB2777", title_fs=13, sub_fs=11)

# Badges in Col 2 -> Col 3 gap (centered at x=7.7)
ax2.annotate("", xy=(9.0, 8.4), xytext=(6.4, 5.5), arrowprops=arrow_main)
draw_badge(ax2, 7.7, 7.3, "route = local", "#065F46", "#059669")

ax2.annotate("", xy=(9.0, 4.0), xytext=(6.4, 5.0), arrowprops=arrow_main)
draw_badge(ax2, 7.7, 4.8, "route = expert", "#6D28D9", "#7C3AED")

ax2.annotate("", xy=(9.0, 1.6), xytext=(6.4, 4.3), arrowprops=arrow_main)
draw_badge(ax2, 7.7, 2.6, "route = code", "#BE185D", "#DB2777")

# Col 4: v_grade (y=7.6), v_web (y=5.3) (x: 14.4 -> 17.4, w=3.0)
draw_node(ax2, 14.4, 7.6, 3.0, 1.6, "v_grade", "Relevance Grader", "#EA580C", title_fs=13, sub_fs=11)
draw_node(ax2, 14.4, 5.3, 3.0, 1.5, "v_web", "Web Search Fallback", "#D97706", title_fs=13, sub_fs=11)

# Retrieve to Grade (straight horizontal line in 2.2 gap)
ax2.annotate("", xy=(14.4, 8.4), xytext=(12.2, 8.4), arrowprops=arrow_main)

# Grade to Web (Fail): Vertical arrow
ax2.annotate("", xy=(15.9, 6.8), xytext=(15.9, 7.6), arrowprops=arrow_main)
draw_badge(ax2, 15.9, 7.2, "grade = fail", "#C2410C", "#EA580C")

# Col 5: v_generate (x: 19.8 -> 22.8, w=3.0, y: 3.8 -> 6.4, h=2.6)
draw_node(ax2, 19.8, 3.8, 3.0, 2.6, "v_generate", "LLM Generate\n(Qwen2.5-7B)", "#0D9488", title_fs=13.5, sub_fs=11.5)

# Grade to Generate (Pass): Smooth arched line going OVER v_web to top of v_generate
curve_grade_pass = patches.FancyArrowPatch(
    (17.4, 8.4), (20.3, 6.4),
    connectionstyle="arc3,rad=-0.16",
    arrowstyle="-|>", color="#059669", lw=2.4, mutation_scale=18, zorder=3
)
ax2.add_patch(curve_grade_pass)
draw_badge(ax2, 18.6, 7.7, "grade = pass", "#047857", "#059669")

# Web to Generate: Straight horizontal into upper flank of v_generate
ax2.annotate("", xy=(19.8, 5.7), xytext=(17.4, 6.0), arrowprops=arrow_main)

# Expert to Generate: Straight / gentle path through empty space below v_web (y=4.0 -> y=4.9)
ax2.annotate("", xy=(19.8, 4.9), xytext=(12.2, 4.0), arrowprops=arrow_main)

# REPL to Generate: Smooth upward curve through empty space below v_web
curve_repl = patches.FancyArrowPatch(
    (12.2, 1.6), (19.8, 4.2),
    connectionstyle="arc3,rad=0.10",
    arrowstyle="-|>", color=c_edge, lw=2.2, mutation_scale=18, zorder=3
)
ax2.add_patch(curve_repl)

# Col 6: END Node (x: 24.5 -> 25.8, w=1.3, y: 4.45 -> 5.75)
draw_node(ax2, 24.5, 4.45, 1.3, 1.3, "END", "", "#1E293B", title_fs=13)
ax2.annotate("", xy=(24.5, 5.1), xytext=(22.8, 5.1), arrowprops=arrow_main)
draw_badge(ax2, 23.65, 5.65, "grounded\n∨ r ≥ 2", "#065F46", "#059669", fontsize=9.5)

# Self-Correction Loop on Generate (Arched loop above v_generate: y: 6.4 -> 6.4)
curve_retry = patches.FancyArrowPatch(
    (22.1, 6.4), (21.0, 6.4),
    connectionstyle="arc3,rad=1.3",
    arrowstyle="-|>", color="#DC2626", lw=2.4, mutation_scale=18, zorder=3
)
ax2.add_patch(curve_retry)
draw_badge(ax2, 21.55, 7.7, "hallucinated ∧ r < 2", "#B91C1C", "#EF4444", fontsize=10)

plt.tight_layout()
fig2.savefig(os.path.join(P1_FIG_DIR, "fig2_langgraph_state_machine.png"), dpi=300, bbox_inches='tight')
fig2.savefig(os.path.join(P1_FIG_DIR, "fig2_langgraph_state_machine.pdf"), bbox_inches='tight')
plt.close(fig2)
print("Saved Ultra-Wide Figure 2 to Paper 1 with ZERO overlap.")


# =============================================================================
# FIGURE 3: SciStudio Multi-Tier Architecture (Generous Swimlane Spacing)
# =============================================================================
fig3, ax3 = plt.subplots(figsize=(16.0, 10.8), dpi=300)
ax3.axis('off')
ax3.set_xlim(0, 16.0)
ax3.set_ylim(0, 10.8)

# Title & Subtitle Header
ax3.text(8.0, 10.35, "SciStudio: Four-Layer Architecture for Grounded Academic IDE", fontsize=15, weight='bold', color='#0F172A', ha='center', va='center')
ax3.text(8.0, 9.9, "Single-Tenant Client SPA, FastAPI Real-Time Gateway, LangGraph RAG Core, and Disk-Cached Storage", fontsize=10.5, color='#475569', ha='center', va='center')

# 4 Horizontal Tiers with wide separation (gap = 0.6)
draw_node(ax3, 0.6, 7.3, 14.8, 1.6, "Presentation Layer (Vue.js 3 + Vite SPA)", "Monaco Editor | PyMuPDF Canvas Viewer | Click-to-Verify Bounding Box Engine | WebSocket Stream Client", "#1E40AF", title_fs=13.5, sub_fs=11.5)
draw_node(ax3, 0.6, 5.0, 14.8, 1.6, "API Gateway & Services (FastAPI)", "REST Endpoints (/api/projects, /api/papers) | WebSocket Gateway (/ws/chat) | JWT Bearer Auth | Citation Linker", "#4338CA", title_fs=13.5, sub_fs=11.5)
draw_node(ax3, 0.6, 2.7, 14.8, 1.6, "Core Agentic Engine (LangGraph State Graph)", "Intent Classifier Router | Weighted RRF Hybrid Retriever | Relevance Fallback | Local LLM Generator", "#047857", title_fs=13.5, sub_fs=11.5)
draw_node(ax3, 0.6, 0.4, 14.8, 1.6, "Storage & Persistence Layer", "ChromaDB Vector Store (144k Embeddings) | BM25 Pickle Cache (0.84s init) | SQLite DB | Isolated REPL Jail", "#B45309", title_fs=13.5, sub_fs=11.5)

# Downward flow arrows between tiers with prominent white badges
ax3.annotate("", xy=(8.0, 6.6), xytext=(8.0, 7.3), arrowprops=arrow_main)
draw_badge(ax3, 8.0, 6.95, "User Events & Streaming State", "#334155", "#CBD5E1")

ax3.annotate("", xy=(8.0, 4.3), xytext=(8.0, 5.0), arrowprops=arrow_main)
draw_badge(ax3, 8.0, 4.65, "REST API & LangGraph Workflow Invocations", "#334155", "#CBD5E1")

ax3.annotate("", xy=(8.0, 2.0), xytext=(8.0, 2.7), arrowprops=arrow_main)
draw_badge(ax3, 8.0, 2.35, "Chroma Vector & BM25 Cache Lookups", "#334155", "#CBD5E1")

plt.tight_layout()
fig3.savefig(os.path.join(P2_FIG_DIR, "fig3_scistudio_software_architecture.png"), dpi=300, bbox_inches='tight')
fig3.savefig(os.path.join(P2_FIG_DIR, "fig3_scistudio_software_architecture.pdf"), bbox_inches='tight')
plt.close(fig3)
print("Saved Figure 3 to Paper 2 with spacious swimlanes.")
