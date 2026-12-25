// ============================================================
// AUTH
// ============================================================
export interface Profile {
  name?: string;
  title?: string;
  email?: string;
  org?: string;
  avatar_url?: string;
}

export interface User {
  id: string;
  email: string;
  created_at: string;
  profile?: Profile;
}

export interface AuthTokens {
  access_token: string;
  token_type: string;
}

// ============================================================
// SESSIONS
// ============================================================
export interface ChatSession {
  id: string;
  user_id: string;
  title: string;
  updated_at: string;
}

export interface ChatSessionDetail extends ChatSession {
  messages: Message[];
}

// ============================================================
// MESSAGES
// ============================================================
export type MessageRole = 'user' | 'agent';

export interface ExportLink {
  type: 'google_docs' | 'google_sheets';
  url: string;
  title: string;
}

export type ExportLinksMap = Record<string, string | null | undefined>;
export type ExportLinksValue = ExportLink[] | ExportLinksMap;

export interface StructuredCitation {
  title?: string;
  doc_name?: string;
  domain?: string;
  page?: number;
  snippet?: string;
  url?: string;
}

export interface MessageFlags {
  expert_required?: boolean;
  python_repl?: boolean;
  web_fallback?: boolean;
  export_to_workspace?: boolean;
}

export interface Message {
  id: string;
  session_id: string;
  role: MessageRole;
  content: string;
  export_links?: ExportLinksValue;
  citations?: StructuredCitation[];
  flags?: MessageFlags;
  created_at: string;
}

// ============================================================
// WEBSOCKET EVENTS
// ============================================================
export type WSEventType =
  | 'status'
  | 'node_update'
  | 'token'
  | 'final_answer'
  | 'export_link'
  | 'title_updated'
  | 'error';

export interface WSEvent {
  type: WSEventType;
  id?: string;
  // for node_update
  node?: string;
  // for token / final_answer
  content?: string;
  // for title_updated
  title?: string;
  // for export_link
  link_type?: string;
  url?: string;
  link_title?: string;
  // for error
  message?: string;
  // generic status message
  detail?: string;
  // query correction metadata
  original_question?: string | null;
  corrected_question?: string | null;
  // export links object (docs/sheets)
  export_links?: ExportLinksValue;
  citations?: StructuredCitation[];
  flags?: MessageFlags;
}

// ============================================================
// UI STATE
// ============================================================
export type NodeStatus = 'running' | 'done';

export interface ActiveNode {
  name: string;
  status: NodeStatus;
}

export interface StreamingMessage {
  role: 'agent';
  content: string;
  activeNodes: ActiveNode[];
  exportLinks: ExportLink[];
  export_links?: ExportLinksValue;
  citations?: StructuredCitation[];
  isStreaming: boolean;
  // query correction
  original_question?: string | null;
  corrected_question?: string | null;
}

export type DisplayMessage =
  | (Message & { isStreaming?: false; original_question?: string | null; corrected_question?: string | null })
  | (StreamingMessage & { id?: string; session_id?: string; created_at?: string; isStreaming: true });

// ============================================================
// SYSTEM CONFIG
// ============================================================
export type AiEngineMode = 'local' | 'hybrid' | 'cloud';

export interface SystemConfig {
  ollama_model: string;
  temperature: number;
  max_tokens: number;
  gpu_boost: boolean;
  auto_analyze: boolean;
  strict_offline_mode: boolean;
  ai_engine_mode?: AiEngineMode;
  reranker_enabled?: boolean;
}

// ============================================================
// ACADEMIC STUDIO TYPES
// ============================================================
export interface PaperSection {
  id: string;
  project_id: string;
  title: string;
  slug: string;
  order_index: number;
  content_markdown: string;
  content_latex?: string;
  word_count: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectReference {
  id: string;
  project_id: string;
  bibtex_key: string;
  title: string;
  authors?: string;
  year?: number;
  venue?: string;
  doi?: string;
  pdf_source_path?: string;
  bibtex_raw: string;
  created_at: string;
}

export interface ProjectAsset {
  id: string;
  project_id: string;
  filename: string;
  file_path: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface Project {
  id: string;
  user_id: string;
  title: string;
  template_type: string;
  target_venue?: string;
  primary_domain: string;
  abstract_text?: string;
  keywords: string[];
  created_at: string;
  updated_at: string;
  sections?: PaperSection[];
  references?: ProjectReference[];
  assets?: ProjectAsset[];
}

export interface ActiveCitation {
  bibtexKey: string;
  paperTitle?: string;
  domain?: string;
  pdfName?: string;
  page?: number;
  bbox?: [number, number, number, number];
  rawText?: string;
  citedSnippet?: string;
}

// ============================================================
// AI SERVICES v2.0 — DUAL ENGINE, RERANKER & QUEUE
// ============================================================
export interface AiQueueStats {
  pending?: number;
  running?: number;
  completed?: number;
  failed?: number;
  interactive_pending?: number;
  background_pending?: number;
  [key: string]: unknown;
}

export interface DualEngineStatus {
  mode: AiEngineMode | string;
  strict_offline_mode: boolean;
  local_available: boolean;
  local_model: string;
  ollama_base_url?: string;
  cloud_configured?: boolean;
  cloud_available?: boolean;
  /** @deprecated alias for cloud_available */
  gemini_available?: boolean;
  gemini_fast_model?: string;
  gemini_pro_model?: string;
  reranker_enabled: boolean;
  reranker_backend?: string;
  reranker_model?: string;
  reranker_loaded?: boolean;
  max_iterations?: number;
  queue_stats?: AiQueueStats;
  [key: string]: unknown;
}

export interface AiJobStatus {
  job_id: string;
  name: string;
  job_type?: string;
  priority: number | string;
  status: 'queued' | 'pending' | 'running' | 'completed' | 'failed' | string;
  created_at?: string;
  started_at?: string | null;
  completed_at?: string | null;
  finished_at?: string | null;
  error?: string | null;
  result_summary?: unknown;
  metadata?: Record<string, unknown>;
}

// ============================================================
// AI SERVICES v2.0 — SMART INGESTION & PAPER CARDS
// ============================================================
export interface PaperCard {
  id: string;
  domain: string;
  doc_name: string;
  title: string;
  authors?: string | null;
  year?: number | null;
  objective?: string | null;
  method?: string | null;
  dataset?: string | null;
  limitations?: string | null;
  bibtex?: string | null;
  card_json?: Record<string, unknown> | null;
  status: 'ready' | 'processing' | 'pending' | 'failed' | string;
  created_at?: string;
  updated_at?: string;
}

export interface PaperCardExtractRequest {
  domain: string;
  doc_name: string;
  force_refresh?: boolean;
  strict_offline?: boolean;
  engine_mode?: AiEngineMode;
}

export interface PaperCardDomainUpdateRequest {
  domain: string;
  move_file?: boolean;
}

// ============================================================
// AI SERVICES v2.0 — LITERATURE & GAP AI
// ============================================================
export interface LiteraturePaperRef {
  domain: string;
  doc_name: string;
}

export interface LiteratureMatrixRow {
  card_id?: string;
  doc_name?: string;
  domain?: string;
  title: string;
  authors?: string | null;
  year?: number | string | null;
  objective?: string | null;
  method?: string | null;
  dataset?: string | null;
  limitations?: string | null;
  key_findings?: string | null;
  [key: string]: unknown;
}

export interface ResearchGapItem {
  id?: string;
  title: string;
  description: string;
  supporting_papers?: string[];
  severity?: 'high' | 'medium' | 'low' | string;
  suggested_direction?: string;
  [key: string]: unknown;
}

export interface PaperBlueprintSection {
  title: string;
  slug?: string;
  order_index?: number;
  bullets?: string[];
  summary?: string;
  suggested_citations?: string[];
  content_markdown?: string;
  [key: string]: unknown;
}

export interface LiteratureAnalyzeRequest {
  paper_card_ids?: string[];
  papers?: LiteraturePaperRef[];
  doc_names?: string[];
  domain?: string;
  research_goal?: string;
  research_topic?: string;
  goal?: string;
  strict_offline?: boolean;
  engine_mode?: AiEngineMode;
}

export interface LiteratureAnalyzeResponse {
  topic?: string;
  paper_count: number;
  matrix_columns?: string[];
  literature_matrix: LiteratureMatrixRow[];
  research_gaps: ResearchGapItem[];
  blueprint: PaperBlueprintSection[];
  synthesis_markdown: string;
  summary_markdown?: string;
  engine_used: string;
}

// ============================================================
// AI SERVICES v2.0 — DATA-TO-PAPER AI
// ============================================================
export interface ColumnStatSummary {
  column?: string;
  count?: number;
  mean?: number | null;
  std?: number | null;
  median?: number | null;
  min?: number | null;
  max?: number | null;
  missing?: number;
  [key: string]: unknown;
}

export interface StatisticalTestResult {
  test_name?: string;
  columns?: string[];
  statistic?: number | null;
  p_value?: number | null;
  significant?: boolean;
  interpretation?: string;
  [key: string]: unknown;
}

export interface DataAnalysisStats {
  row_count?: number;
  column_count?: number;
  columns?: string[];
  numeric_columns?: string[];
  descriptive_stats?: Record<string, ColumnStatSummary> | ColumnStatSummary[];
  correlations?: Record<string, Record<string, number>> | Array<Record<string, unknown>>;
  tests?: StatisticalTestResult[];
  p_values?: Record<string, number>;
  sandbox_verified?: boolean;
  [key: string]: unknown;
}

export interface DataAnalysisArtifact {
  id: string;
  user_id?: string;
  session_id?: string | null;
  project_id?: string | null;
  filename: string;
  stats_json: DataAnalysisStats;
  summary_text: string;
  chart_base64?: string | null;
  created_at: string;
}

// ============================================================
// AI SERVICES v2.0 — WORKFLOW ORCHESTRATOR & HITL APPROVAL
// ============================================================
export type WorkflowStatus =
  | 'pending'
  | 'running'
  | 'waiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface WorkflowStepItem {
  step: number;
  name: string;
  label?: string;
  status: 'pending' | 'running' | 'completed' | 'waiting_approval' | 'failed' | string;
  detail?: string;
  started_at?: string;
  finished_at?: string;
  [key: string]: unknown;
}

export interface WorkflowPreviewPayload {
  literature_matrix?: LiteratureMatrixRow[];
  research_gaps?: ResearchGapItem[];
  blueprint?: PaperBlueprintSection[];
  synthesis_markdown?: string;
  data_artifact_id?: string;
  markdown_preview?: string;
  [key: string]: unknown;
}

export interface WorkflowRun {
  id: string;
  user_id?: string;
  session_id?: string | null;
  project_id?: string | null;
  workflow_type: string;
  goal: string;
  current_step: number;
  total_steps: number;
  status: WorkflowStatus | string;
  steps_json: WorkflowStepItem[];
  preview_payload_json?: WorkflowPreviewPayload | null;
  result_json?: Record<string, unknown> | null;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkflowRunCreateRequest {
  goal: string;
  workflow_type?: string;
  session_id?: string;
  project_id?: string;
  domain?: string;
  paper_card_ids?: string[];
  papers?: LiteraturePaperRef[];
  strict_offline?: boolean;
  engine_mode?: AiEngineMode;
}

export interface WorkflowApproveRequest {
  project_id: string;
  target_section_id?: string;
  create_sections_from_blueprint?: boolean;
  include_matrix?: boolean;
  include_gaps?: boolean;
  change_summary?: string;
  mode?: 'append' | 'replace' | 'create_sections';
  approved_sections?: PaperBlueprintSection[];
}

export interface WorkflowApproveResponse {
  workflow?: WorkflowRun;
  id?: string;
  status?: string;
  project_id?: string;
  result_json?: Record<string, unknown> | null;
  updated_section_ids?: string[];
  created_section_ids?: string[];
  message?: string;
}

// ============================================================
// AI SERVICES v2.0 — PROACTIVE VERIFIER & MULTI-REVIEWER AI
// ============================================================
export type ClaimVerificationStatus =
  | 'verified'
  | 'needs_citation'
  | 'weak_support'
  | 'contradicted';

export interface ClaimVerificationBadge {
  claim_index?: number;
  claim_text: string;
  status: ClaimVerificationStatus;
  label_vi: string;
  score: number;
  tier_used?: 'tier1' | 'tier2' | string;
  tier?: 'tier1' | 'tier2' | string;
  reason?: string | null;
  explanation?: string | null;
  domain?: string | null;
  doc_name?: string | null;
  page?: number | null;
  bbox?: [number, number, number, number] | null;
  snippet?: string | null;
  span_id?: string | null;
  bibtex_key?: string | null;
}

export interface ProactiveVerifyRequest {
  project_id: string;
  section_id?: string;
  text: string;
  tier?: 'tier1' | 'tier2';
  strict_offline?: boolean;
  domain?: string;
}

export interface ProactiveVerifyResponse {
  project_id: string;
  section_id?: string | null;
  tier: 'tier1' | 'tier2' | string;
  latency_ms?: number;
  elapsed_ms?: number;
  total_claims?: number;
  verified_count: number;
  needs_citation_count: number;
  weak_support_count: number;
  contradicted_count: number;
  badges: ClaimVerificationBadge[];
  engine_used?: string;
}

export interface ReviewerPerspectiveScore {
  perspective: 'methodology' | 'statistics' | 'style' | string;
  label_vi: string;
  score: number;
  max_score?: number;
  summary: string;
  strengths: string[];
  issues: string[];
  weaknesses?: string[];
}

export interface ConsistencyIssue {
  id?: string;
  issue_type?: string;
  severity: 'high' | 'warning' | 'medium' | 'low' | string;
  category?: string;
  title?: string;
  description: string;
  sections_involved?: string[];
  section_ids?: string[];
  section_titles?: string[];
  expected_value?: string | null;
  found_value?: string | null;
  source_artifact?: string | null;
}

export interface InlineDiffSuggestion {
  id?: string;
  section_id: string;
  section_title: string;
  original: string;
  suggested: string;
  reason: string;
  perspective: string;
}

export interface ConsistencyAuditRequest {
  project_id: string;
  strict_offline?: boolean;
  engine_mode?: AiEngineMode;
}

export interface ConsistencyAuditResponse {
  project_id: string;
  engine_mode?: string;
  parallel_dual_review_used?: boolean;
  dual_review_used?: boolean;
  engines_used: string[];
  engine_label?: string;
  overall_score: number;
  perspectives: ReviewerPerspectiveScore[];
  consistency_issues: ConsistencyIssue[];
  inline_diffs: InlineDiffSuggestion[];
  data_artifacts_checked?: number;
  summary: string;
  latency_ms?: number;
  created_at?: string;
}

// ============================================================
// AI SERVICES v2.0 — SECTION VERSIONING & ROLLBACK
// ============================================================
export type SectionVersionSource = 'manual' | 'ai_diff' | 'orchestrator' | 'rollback' | string;

export interface SectionVersion {
  id: string;
  section_id: string;
  project_id: string;
  user_id?: string;
  version_number: number;
  content_markdown: string;
  change_summary?: string | null;
  source: SectionVersionSource;
  created_at: string;
}

export interface SectionVersionCreateRequest {
  content_markdown?: string;
  change_summary?: string;
  source?: SectionVersionSource;
}
