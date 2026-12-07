const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '../../../');
const OUT_DIR = path.join(ROOT, 'docs/software_upgrade_plan/ui_wireframes');
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

// -----------------------------------------------------------------------------
// WIREFRAME 1: Academic Chat Workspace (/chat) — Version 1
// -----------------------------------------------------------------------------
function buildChatWireframeXML() {
  return `<mxGraphModel dx="1600" dy="1100" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1500" pageHeight="1050" background="#FFFFFF" math="0" shadow="0">
  <root>
    <mxCell id="0"/>
    <mxCell id="1" parent="0"/>

    <!-- Master Viewport Container -->
    <mxCell id="vp_chat" value="&lt;b&gt;VIEWPORT: ACADEMIC CHAT WORKSPACE (/chat) — [100vw × 100vh, overflow: hidden]&lt;/b&gt;" style="swimlane;whiteSpace=wrap;html=1;fillColor=#F8FAFC;strokeColor=#475569;strokeWidth=2;startSize=28;fontSize=13;fontFamily=Helvetica;fontColor=#0F172A;" vertex="1" parent="1">
      <mxGeometry x="40" y="30" width="1420" height="980" as="geometry"/>
    </mxCell>

    <!-- TopBar -->
    <mxCell id="bar_top" value="" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#CBD5E1;strokeWidth=1.5;" vertex="1" parent="vp_chat">
      <mxGeometry x="0" y="28" width="1420" height="52" as="geometry"/>
    </mxCell>
    <mxCell id="t_logo" value="&lt;b&gt;☰ SciStudio&lt;/b&gt; &lt;font color=&quot;#64748B&quot;&gt;| Paper Synthesis Session #104&lt;/font&gt;" style="text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;fontSize=13;fontFamily=Helvetica;fontColor=#0F172A;" vertex="1" parent="vp_chat">
      <mxGeometry x="16" y="36" width="360" height="36" as="geometry"/>
    </mxCell>
    <mxCell id="t_mode_pill" value="&lt;b style=&quot;color:#003FA3;&quot;&gt;● Chat Research (v1)&lt;/b&gt;  |  SciStudio IDE (v2)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#EEF2FF;strokeColor=#C7D2FE;strokeWidth=1;fontSize=12;fontFamily=Helvetica;fontColor=#475569;" vertex="1" parent="vp_chat">
      <mxGeometry x="570" y="36" width="280" height="34" as="geometry"/>
    </mxCell>
    <mxCell id="t_telemetry" value="&lt;font color=&quot;#059669&quot;&gt;●&lt;/font&gt; Qwen2.5-7B (8 GPU Layers) | ChromaDB: 144k Ready" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#F1F5F9;strokeColor=#E2E8F0;fontSize=11;fontFamily=Helvetica;fontColor=#334155;" vertex="1" parent="vp_chat">
      <mxGeometry x="1050" y="38" width="350" height="30" as="geometry"/>
    </mxCell>

    <!-- Sidebar -->
    <mxCell id="sb_container" value="&lt;b&gt;SIDEBAR (w: 260px, fixed top: 52px, bottom: 0, z: 10)&lt;/b&gt;" style="swimlane;whiteSpace=wrap;html=1;fillColor=#F1F5F9;strokeColor=#CBD5E1;strokeWidth=1.5;startSize=24;fontSize=11;fontFamily=Helvetica;fontColor=#334155;" vertex="1" parent="vp_chat">
      <mxGeometry x="0" y="80" width="260" height="900" as="geometry"/>
    </mxCell>
    <mxCell id="sb_btn_new" value="+ Cuộc hội thoại mới" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#003FA3;strokeColor=#002D7A;fontSize=13;fontStyle=1;fontColor=#FFFFFF;" vertex="1" parent="sb_container">
      <mxGeometry x="12" y="36" width="236" height="38" as="geometry"/>
    </mxCell>
    <mxCell id="sb_domain_pill" value="📚 Chuyên ngành: All (8 Domains) ▾" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#CBD5E1;fontSize=12;fontColor=#1E293B;" vertex="1" parent="sb_container">
      <mxGeometry x="12" y="86" width="236" height="32" as="geometry"/>
    </mxCell>
    <mxCell id="sb_history_title" value="LỊCH SỬ HỘI THOẠI" style="text;html=1;strokeColor=none;fillColor=none;fontSize=10;fontStyle=1;fontColor=#64748B;" vertex="1" parent="sb_container">
      <mxGeometry x="12" y="130" width="200" height="20" as="geometry"/>
    </mxCell>
    <mxCell id="sb_item_1" value="▎ Weighted RRF Math Check" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#E0E7FF;strokeColor=#818CF8;strokeWidth=1;fontSize=12;fontStyle=1;fontColor=#1E1B4B;align=left;" vertex="1" parent="sb_container">
      <mxGeometry x="8" y="156" width="244" height="34" as="geometry"/>
    </mxCell>
    <mxCell id="sb_item_2" value="  Benchmark 5 Baselines KLTN" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=none;fontSize=12;fontColor=#334155;align=left;" vertex="1" parent="sb_container">
      <mxGeometry x="8" y="196" width="244" height="32" as="geometry"/>
    </mxCell>
    <mxCell id="sb_item_3" value="  Springer sn-jnl Template Format" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=none;fontSize=12;fontColor=#334155;align=left;" vertex="1" parent="sb_container">
      <mxGeometry x="8" y="232" width="244" height="32" as="geometry"/>
    </mxCell>
    <mxCell id="sb_user_footer" value="👤 Phan Thiết Trung (Author) ⚙" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#CBD5E1;fontSize=12;fontStyle=1;fontColor=#1E293B;" vertex="1" parent="sb_container">
      <mxGeometry x="0" y="844" width="260" height="56" as="geometry"/>
    </mxCell>

    <!-- ChatWindow Area -->
    <mxCell id="cw_area" value="&lt;b&gt;CHATWINDOW AREA (flex: 1, margin-left: 260px, overflow-y: auto)&lt;/b&gt;" style="swimlane;whiteSpace=wrap;html=1;fillColor=#F8FAFC;strokeColor=#E2E8F0;strokeWidth=1;startSize=24;fontSize=11;fontFamily=Helvetica;fontColor=#64748B;" vertex="1" parent="vp_chat">
      <mxGeometry x="260" y="80" width="1160" height="900" as="geometry"/>
    </mxCell>

    <!-- Stream Column: max-width: 820px, margin: 0 auto -->
    <mxCell id="cw_stream_box" value="&lt;b&gt;STREAM COLUMN (max-width: 820px, centered, padding-bottom: 180px)&lt;/b&gt;" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#CBD5E1;strokeDashArray=3 3;verticalAlign=top;padding=12;fontSize=11;fontColor=#64748B;" vertex="1" parent="cw_area">
      <mxGeometry x="170" y="35" width="820" height="665" as="geometry"/>
    </mxCell>

    <!-- User Bubble -->
    <mxCell id="bubble_user" value="&lt;b&gt;User:&lt;/b&gt; Hãy giải thích thuật toán Weighted Reciprocal Rank Fusion (Eq. 1) và so sánh ưu thế so với Naive RAG trên kho 618 bài báo." style="rounded=1;whiteSpace=wrap;html=1;fillColor=#DAE2FF;strokeColor=#3B82F6;strokeWidth=1.5;fontSize=13;fontFamily=Helvetica;fontColor=#0F172A;align=left;" vertex="1" parent="cw_stream_box">
      <mxGeometry x="240" y="30" width="550" height="55" as="geometry"/>
    </mxCell>

    <!-- Agent Bubble with AgentThoughtBar -->
    <mxCell id="bubble_agent" value="" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#CBD5E1;strokeWidth=1.5;align=left;verticalAlign=top;" vertex="1" parent="cw_stream_box">
      <mxGeometry x="30" y="105" width="760" height="520" as="geometry"/>
    </mxCell>

    <!-- AgentThoughtBar Inside Agent Bubble -->
    <mxCell id="atb_header" value="&lt;b&gt;🧠 LangGraph Execution Trace (Click to Collapse)&lt;/b&gt; &lt;font color=&quot;#059669&quot;&gt;• Latency: 420ms&lt;/font&gt;" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#F1F5F9;strokeColor=#CBD5E1;fontSize=11;fontColor=#334155;align=left;spacingLeft=12;" vertex="1" parent="bubble_agent">
      <mxGeometry x="15" y="15" width="730" height="34" as="geometry"/>
    </mxCell>
    <mxCell id="atb_stepper" value="[v_router: local] ➔ [v_retrieve: Hybrid RRF k=60] ➔ [v_grade: Overlap 0.78 (Pass)] ➔ [v_generate: Qwen2.5-7B]" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#ECFDF5;strokeColor=#A7F3D0;fontSize=11;fontFamily=monospace;fontColor=#065F46;" vertex="1" parent="bubble_agent">
      <mxGeometry x="15" y="55" width="730" height="32" as="geometry"/>
    </mxCell>

    <!-- Markdown Content inside Bubble -->
    <mxCell id="md_text" value="&lt;b&gt;Thuật toán Weighted Reciprocal Rank Fusion (Weighted RRF)&lt;/b&gt;&lt;br&gt;&lt;br&gt;Công thức kết hợp điểm số của Dense Retriever (BGE-M3) và Sparse Lexical (BM25 Okapi) được biểu diễn qua:&lt;br&gt;&lt;br&gt;&lt;b style=&quot;font-family:monospace; color:#003FA3;&quot;&gt;S_RRF(d) = (0.7 / (60 + rank_dense(d))) + (0.3 / (60 + rank_sparse(d)))&lt;/b&gt;&lt;br&gt;&lt;br&gt;Nhờ đó, hệ thống đồng thời nắm bắt được cả ngữ nghĩa trừu tượng và các từ khóa chuyên ngành chính xác cao &lt;span style=&quot;background:#E0E7FF; color:#3730A3; padding:2px 6px; border-radius:4px; font-weight:bold; font-size:11px;&quot;&gt;[Yan et al., 2024]&lt;/span&gt; &lt;span style=&quot;background:#E0E7FF; color:#3730A3; padding:2px 6px; border-radius:4px; font-weight:bold; font-size:11px;&quot;&gt;[Robertson, 2009]&lt;/span&gt;.&lt;br&gt;&lt;br&gt;Thực nghiệm trên 618 bài báo cho thấy độ chính xác đạt 94.8% vượt trội so với 78.4% của Naive RAG." style="text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=top;fontSize=13;fontFamily=Helvetica;fontColor=#1E293B;" vertex="1" parent="bubble_agent">
      <mxGeometry x="20" y="100" width="720" height="400" as="geometry"/>
    </mxCell>

    <!-- ScientificConsole Dock -->
    <mxCell id="dock_console" value="" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#94A3B8;strokeWidth=1.5;shadow=1;" vertex="1" parent="cw_area">
      <mxGeometry x="170" y="720" width="820" height="150" as="geometry"/>
    </mxCell>
    <mxCell id="dock_title" value="&lt;b&gt;SCIENTIFIC CONSOLE (Sticky bottom: 16px, max-width: 820px, z: 15)&lt;/b&gt;" style="text;html=1;strokeColor=none;fillColor=none;fontSize=10;fontColor=#64748B;fontStyle=1;" vertex="1" parent="dock_console">
      <mxGeometry x="12" y="4" width="400" height="18" as="geometry"/>
    </mxCell>
    <mxCell id="chip_auto" value="● Auto Router" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#003FA3;strokeColor=#002D7A;fontSize=11;fontStyle=1;fontColor=#FFFFFF;" vertex="1" parent="dock_console">
      <mxGeometry x="12" y="24" width="95" height="24" as="geometry"/>
    </mxCell>
    <mxCell id="chip_local" value="Local Corpus" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#F1F5F9;strokeColor=#CBD5E1;fontSize=11;fontColor=#475569;" vertex="1" parent="dock_console">
      <mxGeometry x="115" y="24" width="90" height="24" as="geometry"/>
    </mxCell>
    <mxCell id="chip_expert" value="Tavily Expert" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#F1F5F9;strokeColor=#CBD5E1;fontSize=11;fontColor=#475569;" vertex="1" parent="dock_console">
      <mxGeometry x="212" y="24" width="90" height="24" as="geometry"/>
    </mxCell>
    <mxCell id="chip_repl" value="Python REPL" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#F1F5F9;strokeColor=#CBD5E1;fontSize=11;fontColor=#475569;" vertex="1" parent="dock_console">
      <mxGeometry x="309" y="24" width="90" height="24" as="geometry"/>
    </mxCell>
    <mxCell id="dock_input" value="Đặt câu hỏi nghiên cứu hoặc trích xuất bằng chứng (Enter để gửi, Shift+Enter để xuống dòng)..." style="rounded=1;whiteSpace=wrap;html=1;fillColor=#F8FAFC;strokeColor=#CBD5E1;fontSize=13;fontFamily=Helvetica;fontColor=#94A3B8;align=left;spacingLeft=12;verticalAlign=top;paddingTop=8;" vertex="1" parent="dock_console">
      <mxGeometry x="12" y="56" width="796" height="80" as="geometry"/>
    </mxCell>
    <mxCell id="btn_attach" value="📎 PDF" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#CBD5E1;fontSize=12;fontColor=#334155;" vertex="1" parent="dock_console">
      <mxGeometry x="640" y="96" width="70" height="32" as="geometry"/>
    </mxCell>
    <mxCell id="btn_send" value="Gửi ➤" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#003FA3;strokeColor=#002D7A;fontSize=12;fontStyle=1;fontColor=#FFFFFF;" vertex="1" parent="dock_console">
      <mxGeometry x="720" y="96" width="76" height="32" as="geometry"/>
    </mxCell>

    <!-- INTERACTION FLOW ARROWS WITH WHITE BADGE NOTES -->
    <mxCell id="edge_chat_submit" value="&lt;b&gt;1. Submit Query via WebSocket (/ws/chat)&lt;/b&gt;" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#2563EB;strokeWidth=2;dashed=1;labelBackgroundColor=#FFFFFF;labelBorderColor=#CBD5E1;fontSize=11;fontColor=#1E40AF;" edge="1" parent="cw_area" source="btn_send" target="bubble_user">
      <mxGeometry relative="1" as="geometry">
        <Array as="points">
          <mxPoint x="930" y="770"/>
          <mxPoint x="930" y="58"/>
        </Array>
      </mxGeometry>
    </mxCell>

    <mxCell id="edge_chat_trigger" value="&lt;b&gt;2. Agent Reasoning &amp;amp; Retrieval Pipeline (420ms)&lt;/b&gt;" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#059669;strokeWidth=2;labelBackgroundColor=#FFFFFF;labelBorderColor=#CBD5E1;fontSize=11;fontColor=#065F46;" edge="1" parent="cw_stream_box" source="bubble_user" target="atb_header">
      <mxGeometry relative="1" as="geometry"/>
    </mxCell>

    <mxCell id="edge_chat_stream" value="&lt;b&gt;3. Markdown Stream + Click-to-Verify Citations&lt;/b&gt;" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#7C3AED;strokeWidth=2;labelBackgroundColor=#FFFFFF;labelBorderColor=#CBD5E1;fontSize=11;fontColor=#5B21B6;" edge="1" parent="bubble_agent" source="atb_stepper" target="md_text">
      <mxGeometry relative="1" as="geometry"/>
    </mxCell>

  </root>
</mxGraphModel>`;
}

// -----------------------------------------------------------------------------
// WIREFRAME 2: SciStudio Academic IDE (/studio) — Version 2 (3-Zone Topology)
// -----------------------------------------------------------------------------
function buildStudioWireframeXML() {
  return `<mxGraphModel dx="1800" dy="1200" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1650" pageHeight="1100" background="#FFFFFF" math="0" shadow="0">
  <root>
    <mxCell id="0"/>
    <mxCell id="1" parent="0"/>

    <!-- Master Viewport Container -->
    <mxCell id="vp_studio" value="&lt;b&gt;VIEWPORT: SCISTUDIO ACADEMIC IDE (/studio) — 3-ZONE PERSISTENT TOPOLOGY [100vw × 100vh]&lt;/b&gt;" style="swimlane;whiteSpace=wrap;html=1;fillColor=#0F172A;strokeColor=#1E293B;strokeWidth=2;startSize=28;fontSize=13;fontFamily=Helvetica;fontColor=#F8FAFC;" vertex="1" parent="1">
      <mxGeometry x="40" y="30" width="1560" height="1020" as="geometry"/>
    </mxCell>

    <!-- Studio TopBar -->
    <mxCell id="st_topbar" value="" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#1E293B;strokeColor=#334155;strokeWidth=1;" vertex="1" parent="vp_studio">
      <mxGeometry x="0" y="28" width="1560" height="48" as="geometry"/>
    </mxCell>
    <mxCell id="st_logo" value="&lt;b style=&quot;color:#C084FC;&quot;&gt;⊞ SciStudio v2.0 IDE&lt;/b&gt; &lt;font color=&quot;#64748B&quot;&gt;|&lt;/font&gt; &lt;font color=&quot;#E2E8F0&quot;&gt;Tiered Self-Corrective Agentic RAG (Springer sn-jnl)&lt;/font&gt;" style="text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;fontSize=13;fontColor=#FFFFFF;" vertex="1" parent="vp_studio">
      <mxGeometry x="16" y="34" width="550" height="36" as="geometry"/>
    </mxCell>
    <mxCell id="st_btn_chat" value="Chat View ↗" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#334155;strokeColor=none;fontSize=12;fontColor=#E2E8F0;" vertex="1" parent="vp_studio">
      <mxGeometry x="1320" y="36" width="90" height="32" as="geometry"/>
    </mxCell>
    <mxCell id="st_btn_export" value="Biên dịch &amp; Xuất bản ▾" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#9333EA;strokeColor=#7E22CE;fontSize=12;fontStyle=1;fontColor=#FFFFFF;" vertex="1" parent="vp_studio">
      <mxGeometry x="1420" y="36" width="125" height="32" as="geometry"/>
    </mxCell>

    <!-- ZONE 1: Outline Tree (ProjectSidebar) -->
    <mxCell id="zone1_box" value="&lt;b&gt;ZONE 1: OUTLINE &amp;amp; BIBTEX (w: 240px [200-340px])&lt;/b&gt;" style="swimlane;whiteSpace=wrap;html=1;fillColor=#F8FAFC;strokeColor=#CBD5E1;strokeWidth=1.5;startSize=24;fontSize=11;fontColor=#334155;" vertex="1" parent="vp_studio">
      <mxGeometry x="0" y="76" width="240" height="944" as="geometry"/>
    </mxCell>
    <mxCell id="z1_header" value="📄 Bản thảo KLTN &lt;font color=&quot;#059669&quot;&gt;● Đã lưu&lt;/font&gt;" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#E2E8F0;fontSize=12;fontStyle=1;fontColor=#1E293B;" vertex="1" parent="zone1_box">
      <mxGeometry x="0" y="24" width="240" height="44" as="geometry"/>
    </mxCell>
    <mxCell id="z1_sec_1" value=":: Abstract" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=none;fontSize=12;fontColor=#475569;align=left;spacingLeft=10;" vertex="1" parent="zone1_box">
      <mxGeometry x="8" y="76" width="224" height="30" as="geometry"/>
    </mxCell>
    <mxCell id="z1_sec_2" value=":: 1. Introduction" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=none;fontSize=12;fontColor=#475569;align=left;spacingLeft=10;" vertex="1" parent="zone1_box">
      <mxGeometry x="8" y="110" width="224" height="30" as="geometry"/>
    </mxCell>
    <mxCell id="z1_sec_3" value="▎ 2. Methodology &amp; Architecture" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#F3E8FF;strokeColor=#C084FC;strokeWidth=1;fontSize=12;fontStyle=1;fontColor=#6B21A8;align=left;spacingLeft=10;" vertex="1" parent="zone1_box">
      <mxGeometry x="8" y="144" width="224" height="32" as="geometry"/>
    </mxCell>
    <mxCell id="z1_sec_4" value=":: 3. Experimental Setup" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=none;fontSize=12;fontColor=#475569;align=left;spacingLeft=10;" vertex="1" parent="zone1_box">
      <mxGeometry x="8" y="180" width="224" height="30" as="geometry"/>
    </mxCell>
    <mxCell id="z1_sec_5" value=":: 4. Results &amp; Discussion" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=none;fontSize=12;fontColor=#475569;align=left;spacingLeft=10;" vertex="1" parent="zone1_box">
      <mxGeometry x="8" y="214" width="224" height="30" as="geometry"/>
    </mxCell>
    <mxCell id="z1_sec_6" value=":: 5. Conclusion" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=none;fontSize=12;fontColor=#475569;align=left;spacingLeft=10;" vertex="1" parent="zone1_box">
      <mxGeometry x="8" y="248" width="224" height="30" as="geometry"/>
    </mxCell>
    <mxCell id="z1_word_box" value="Tiến độ số từ: 3,420 / 4,000 từ (85.5%)&lt;br&gt;[█████████████████░░░]" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#E2E8F0;fontSize=11;fontFamily=monospace;fontColor=#334155;" vertex="1" parent="zone1_box">
      <mxGeometry x="8" y="700" width="224" height="48" as="geometry"/>
    </mxCell>
    <mxCell id="z1_bib_vault" value="BibTeX Vault (16 Citations):&lt;br&gt;• vaswani2017attention&lt;br&gt;• karpukhin2020dense&lt;br&gt;• yan2024crag&lt;br&gt;• cormack2009reciprocal" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#F8FAFC;strokeColor=#CBD5E1;fontSize=10;fontFamily=monospace;fontColor=#475569;align=left;spacingLeft=8;" vertex="1" parent="zone1_box">
      <mxGeometry x="8" y="756" width="224" height="110" as="geometry"/>
    </mxCell>
    <mxCell id="z1_btn_export" value="Export LaTeX / PDF ➔" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#7E22CE;strokeColor=#6B21A8;fontSize=12;fontStyle=1;fontColor=#FFFFFF;" vertex="1" parent="zone1_box">
      <mxGeometry x="8" y="874" width="224" height="42" as="geometry"/>
    </mxCell>

    <!-- Resizer 1 -->
    <mxCell id="resizer_1" value="" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#C084FC;strokeColor=#9333EA;strokeWidth=1;cursor=col-resize;" vertex="1" parent="vp_studio">
      <mxGeometry x="240" y="76" width="4" height="944" as="geometry"/>
    </mxCell>

    <!-- ZONE 2: WYSIWYG Canvas (AcademicEditor) -->
    <mxCell id="zone2_box" value="&lt;b&gt;ZONE 2: WYSIWYG ACADEMIC CANVAS (flex: 1, min-w: 340px)&lt;/b&gt;" style="swimlane;whiteSpace=wrap;html=1;fillColor=#F1F5F9;strokeColor=#CBD5E1;strokeWidth=1.5;startSize=24;fontSize=11;fontColor=#334155;" vertex="1" parent="vp_studio">
      <mxGeometry x="244" y="76" width="750" height="944" as="geometry"/>
    </mxCell>

    <!-- Formatting Ribbon -->
    <mxCell id="z2_ribbon" value="[H1] [H2] [H3]  |  [B] [I] [U]  |  [$ Math] [Table]  |  [@ Cite]  |  [Undo ↶] [Redo ↷]" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#E2E8F0;fontSize=11;fontFamily=monospace;fontColor=#334155;align=left;spacingLeft=14;" vertex="1" parent="zone2_box">
      <mxGeometry x="0" y="24" width="750" height="42" as="geometry"/>
    </mxCell>

    <!-- Paper Sheet (Source Serif 4, max-width: 760px) -->
    <mxCell id="z2_paper_sheet" value="" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#CBD5E1;strokeWidth=1;shadow=1;" vertex="1" parent="zone2_box">
      <mxGeometry x="35" y="86" width="680" height="830" as="geometry"/>
    </mxCell>
    <mxCell id="z2_paper_text" value="&lt;h2 style=&quot;font-family:Georgia,serif; font-size:18px; margin:0;&quot;&gt;2. Software Architecture and Key Modules&lt;/h2&gt;&lt;br&gt;&lt;p style=&quot;font-family:Georgia,serif; font-size:14.5px; line-height:1.7;&quot;&gt;To bridge the cognitive gap in academic paper writing, we designed SciStudio with a persistent 3-Zone horizontal topology. The retrieval engine indexes &lt;span style=&quot;background:#FEF3C7; padding:2px 4px;&quot;&gt;618 complete academic papers comprising 144,318 distinct text passages&lt;/span&gt;. By combining dense semantic embeddings with BM25 via Weighted RRF, the system guarantees that all synthetic text passages remain strictly verifiable.&lt;/p&gt;&lt;br&gt;&lt;p style=&quot;font-family:Georgia,serif; font-size:14.5px; line-height:1.7;&quot;&gt;When an author cites &lt;span style=&quot;background:#E9D5FF; color:#6B21A8; font-weight:bold; padding:2px 6px; border-radius:4px; border:1px solid #C084FC;&quot;&gt;@yan2024crag&lt;/span&gt;, Zone 3 immediately streams the source document and displays an amber bounding box over the ground-truth paragraph.&lt;/p&gt;" style="text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=top;padding=24;" vertex="1" parent="z2_paper_sheet">
      <mxGeometry x="20" y="20" width="640" height="300" as="geometry"/>
    </mxCell>

    <!-- FloatingAIToolbar (Popup when selecting text) -->
    <mxCell id="z2_ai_toolbar" value="&lt;b style=&quot;color:#C084FC;&quot;&gt;✨ AI Copilot&lt;/b&gt; | [Polish Tone] | [Ground Evidence] | [Expand Methodology]" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#0F172A;strokeColor=#A855F7;strokeWidth=1.5;fontSize=11;fontColor=#FFFFFF;shadow=1;" vertex="1" parent="zone2_box">
      <mxGeometry x="110" y="190" width="460" height="38" as="geometry"/>
    </mxCell>

    <!-- SlashMenu (Popup when typing '/') -->
    <mxCell id="z2_slash_menu" value="&lt;b&gt;COMMANDS (Gõ '/')&lt;/b&gt;&lt;br&gt;➗ /math : Chèn công thức KaTeX&lt;br&gt;📊 /table : Chèn bảng chuẩn Springer&lt;br&gt;🏷 /cite : Tìm &amp;amp; chèn trích dẫn 618 PDF&lt;br&gt;📑 /matrix : Sinh Literature Matrix" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#9333EA;strokeWidth=1.5;fontSize=11;fontColor=#1E293B;align=left;spacingLeft=10;shadow=1;" vertex="1" parent="zone2_box">
      <mxGeometry x="90" y="440" width="240" height="110" as="geometry"/>
    </mxCell>

    <!-- Resizer 2 -->
    <mxCell id="resizer_2" value="" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#C084FC;strokeColor=#9333EA;strokeWidth=1;cursor=col-resize;" vertex="1" parent="vp_studio">
      <mxGeometry x="994" y="76" width="4" height="944" as="geometry"/>
    </mxCell>

    <!-- ZONE 3: PDF Verifier (Zone3Pane) -->
    <mxCell id="zone3_box" value="&lt;b&gt;ZONE 3: GROUNDED PDF VERIFIER (w: 38% [25%-55%])&lt;/b&gt;" style="swimlane;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#CBD5E1;strokeWidth=1.5;startSize=24;fontSize=11;fontColor=#334155;" vertex="1" parent="vp_studio">
      <mxGeometry x="998" y="76" width="562" height="944" as="geometry"/>
    </mxCell>

    <!-- Zone 3 Tabs -->
    <mxCell id="z3_tabs" value="&lt;b style=&quot;color:#9333EA;&quot;&gt;[● PDF Verifier (Click-to-Verify)]&lt;/b&gt;    |    [AI Chat Copilot]    |    [LaTeX Live Preview]" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#F8FAFC;strokeColor=#E2E8F0;fontSize=11;fontColor=#64748B;align=left;spacingLeft=12;" vertex="1" parent="zone3_box">
      <mxGeometry x="0" y="24" width="562" height="38" as="geometry"/>
    </mxCell>

    <!-- PDF Toolbar -->
    <mxCell id="z3_pdftool" value="📄 Yan2024_CRAG.pdf ▾  |  [-] 100% [+]  |  Trang 4 / 12  |  [Fit Width]" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#E2E8F0;fontSize=11;fontFamily=monospace;fontColor=#334155;align=left;spacingLeft=12;" vertex="1" parent="zone3_box">
      <mxGeometry x="0" y="62" width="562" height="38" as="geometry"/>
    </mxCell>

    <!-- PDF Viewport Background -->
    <mxCell id="z3_pdf_canvas" value="" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#525659;strokeColor=none;" vertex="1" parent="zone3_box">
      <mxGeometry x="0" y="100" width="562" height="844" as="geometry"/>
    </mxCell>

    <!-- Rendered PDF Page -->
    <mxCell id="z3_rendered_page" value="" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#1E293B;strokeWidth=1;shadow=1;" vertex="1" parent="z3_pdf_canvas">
      <mxGeometry x="36" y="25" width="490" height="790" as="geometry"/>
    </mxCell>
    <mxCell id="z3_pdf_header" value="Corrective Retrieval Augmented Generation (CRAG) — ACM Computing Surveys" style="text;html=1;strokeColor=none;fillColor=none;fontSize=9;fontColor=#64748B;fontStyle=2;align=center;" vertex="1" parent="z3_rendered_page">
      <mxGeometry x="20" y="15" width="450" height="20" as="geometry"/>
    </mxCell>
    <mxCell id="z3_pdf_lines" value="Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur." style="text;html=1;strokeColor=none;fillColor=none;fontSize=10;fontColor=#94A3B8;align=left;verticalAlign=top;" vertex="1" parent="z3_rendered_page">
      <mxGeometry x="25" y="50" width="440" height="110" as="geometry"/>
    </mxCell>

    <!-- BoundingBoxHighlighter (OVERLAY) -->
    <mxCell id="z3_bbox" value="" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FEF3C7;fillOpacity=40;strokeColor=#F59E0B;strokeWidth=2.5;dashed=0;" vertex="1" parent="z3_rendered_page">
      <mxGeometry x="25" y="170" width="440" height="85" as="geometry"/>
    </mxCell>
    <mxCell id="z3_bbox_badge" value="★ Bounding Box Overlay [Match: 89% • Page 4, Lines 142-156]" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#D97706;strokeColor=none;fontSize=10;fontStyle=1;fontColor=#FFFFFF;" vertex="1" parent="z3_rendered_page">
      <mxGeometry x="25" y="146" width="310" height="22" as="geometry"/>
    </mxCell>
    <mxCell id="z3_bbox_text" value="&lt;b&gt;&quot;The retrieval evaluator grades document confidence... When confidence is ambiguous, web search fallback is triggered to retrieve external web knowledge...&quot;&lt;/b&gt;" style="text;html=1;strokeColor=none;fillColor=none;fontSize=11;fontStyle=2;fontColor=#78350F;align=left;verticalAlign=top;" vertex="1" parent="z3_rendered_page">
      <mxGeometry x="30" y="176" width="430" height="75" as="geometry"/>
    </mxCell>

    <!-- Arrow linking Zone 2 Citation to Zone 3 Bounding Box -->
    <mxCell id="edge_click_to_verify" value="&lt;b&gt;Click-to-Verify Linkage (Page 4, Lines 142-156 &amp;amp; Amber Pulse)&lt;/b&gt;" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#9333EA;strokeWidth=2.5;dashed=1;entryX=0;entryY=0.5;entryDx=0;entryDy=0;labelBackgroundColor=#FFFFFF;labelBorderColor=#CBD5E1;fontSize=11;fontStyle=1;fontColor=#6B21A8;" edge="1" parent="vp_studio" source="z2_paper_text" target="z3_bbox">
      <mxGeometry relative="1" as="geometry">
        <Array as="points">
          <mxPoint x="750" y="420"/>
          <mxPoint x="950" y="420"/>
          <mxPoint x="950" y="386"/>
        </Array>
      </mxGeometry>
    </mxCell>

    <!-- Arrow linking Text Selection to Floating AI Toolbar -->
    <mxCell id="edge_select_ai" value="&lt;b&gt;Highlight Text ➔ Floating Copilot (z: 50)&lt;/b&gt;" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#C084FC;strokeWidth=2;labelBackgroundColor=#FFFFFF;labelBorderColor=#CBD5E1;fontSize=11;fontColor=#581C87;" edge="1" parent="zone2_box" source="z2_paper_text" target="z2_ai_toolbar">
      <mxGeometry relative="1" as="geometry"/>
    </mxCell>

    <!-- Arrow linking PDF Quote back to Academic Canvas -->
    <mxCell id="edge_quote_pdf" value="&lt;b&gt;Quote Snippet into Editor (One-click Insert + Auto BibTeX)&lt;/b&gt;" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#D97706;strokeWidth=2;dashed=1;labelBackgroundColor=#FFFFFF;labelBorderColor=#CBD5E1;fontSize=11;fontColor=#92400E;entryX=1;entryY=0.7;entryDx=0;entryDy=0;" edge="1" parent="vp_studio" source="z3_bbox" target="z2_paper_sheet">
      <mxGeometry relative="1" as="geometry">
        <Array as="points">
          <mxPoint x="1050" y="580"/>
          <mxPoint x="960" y="580"/>
        </Array>
      </mxGeometry>
    </mxCell>

  </root>
</mxGraphModel>`;
}

// -----------------------------------------------------------------------------
// Generation & URL Compression
// -----------------------------------------------------------------------------
const diagrams = [
  { filename: 'ui_screen_chat_structure.drawio', xml: buildChatWireframeXML(), title: 'UI Wireframe 1: Academic Chat Workspace (/chat)' },
  { filename: 'ui_screen_studio_structure.drawio', xml: buildStudioWireframeXML(), title: 'UI Wireframe 2: SciStudio 3-Zone Academic IDE (/studio)' }
];

console.log('--- Generating Native Draw.io UI Structure Diagrams ---');
const report = [];

diagrams.forEach(diag => {
  let xml = diag.xml;
  // Repair pass
  const diagramMatch = xml.match(/<mxfile[\s\S]*?<\/mxfile>|<mxGraphModel[\s\S]*?<\/mxGraphModel>/);
  if (diagramMatch && xml.trim() !== diagramMatch[0]) xml = diagramMatch[0];
  xml = xml.replace(/="([^"]*)"/g, (m, v) => {
    return '="' + v.replace(/</g, '&lt;').replace(/&(?!(?:amp|lt|gt|quot|apos|#[0-9]+|#x[0-9a-fA-F]+);)/g, '&amp;') + '"';
  });
  xml = xml.replace(/<mxCell id="([^"]+)" parent="\1"\s*\/>/g, '<mxCell id="$1" parent="0"/>');

  const dest = path.join(OUT_DIR, diag.filename);
  fs.writeFileSync(dest, xml, 'utf8');
  console.log(`Saved: ${dest}`);

  // Compute live browser edit URL
  const compressed = zlib.deflateRawSync(encodeURIComponent(xml)).toString('base64');
  const browserUrl = `https://app.diagrams.net/?grid=0&pv=0&border=10&edit=_blank#R${encodeURIComponent(compressed)}`;

  report.push({
    title: diag.title,
    filename: diag.filename,
    url: browserUrl
  });
});

fs.writeFileSync(
  path.join(OUT_DIR, 'UI_WIREFRAMES_LINKS.md'),
  `# SciStudio UI Structure Wireframes - Draw.io Diagrams

Generated on: ${new Date().toISOString()}

Click on the interactive links below to inspect, view, or customize the exact screen and container wireframes in your browser via draw.io (diagrams.net):

${report.map(r => `### ${r.title}
- **Local File:** \`${r.filename}\`
- **Interactive Browser View Link:** [Open in diagrams.net](${r.url})
`).join('\n')}
`,
  'utf8'
);

console.log('Saved UI wireframes link report to docs/software_upgrade_plan/ui_wireframes/UI_WIREFRAMES_LINKS.md');

