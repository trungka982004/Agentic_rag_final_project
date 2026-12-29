import axios from 'axios';
import type {
  AuthTokens,
  User,
  ChatSession,
  ChatSessionDetail,
  Project,
  PaperSection,
  ProjectReference,
  ProjectAsset,
  SystemConfig,
  DualEngineStatus,
  AiJobStatus,
  PaperCard,
  PaperCardExtractRequest,
  PaperCardDomainUpdateRequest,
  LiteratureAnalyzeRequest,
  LiteratureAnalyzeResponse,
  DataAnalysisArtifact,
  WorkflowRun,
  WorkflowRunCreateRequest,
  WorkflowApproveRequest,
  WorkflowApproveResponse,
  ProactiveVerifyRequest,
  ProactiveVerifyResponse,
  ConsistencyAuditRequest,
  ConsistencyAuditResponse,
  SectionVersion,
  SectionVersionCreateRequest,
} from '@/types';

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:8000';
const BASE_URL = API_BASE_URL;

const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

/**
 * Safely extract a human-readable string message from any Axios / FastAPI / Pydantic error.
 * NEVER returns an object or array (prevents React "Objects are not valid as a React child" crash).
 */
export function extractApiError(
  err: unknown,
  fallback = 'An unexpected error occurred. Please try again.'
): string {
  if (!err) return fallback;

  if (typeof err === 'string') {
    return err.trim() || fallback;
  }

  const responseData = (
    err as {
      response?: {
        status?: number;
        data?: {
          detail?: unknown;
          message?: unknown;
          error?: unknown;
        };
      };
    }
  )?.response?.data;

  const detail = responseData?.detail ?? responseData?.message ?? responseData?.error;

  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim();
  }

  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const record = item as { loc?: unknown[]; msg?: unknown; message?: unknown };
          const msg =
            typeof record.msg === 'string'
              ? record.msg.trim()
              : typeof record.message === 'string'
                ? record.message.trim()
                : '';
          if (!msg) return '';
          if (Array.isArray(record.loc) && record.loc.length > 0) {
            const fieldParts = record.loc
              .filter((part) => part !== 'body' && part !== 'query' && part !== 'path')
              .map((part) => String(part));
            if (fieldParts.length > 0) {
              return `${fieldParts.join('.')}: ${msg}`;
            }
          }
          return msg;
        }
        return '';
      })
      .filter(Boolean);
    if (messages.length > 0) {
      return messages.join('; ');
    }
  }

  if (detail && typeof detail === 'object') {
    const obj = detail as { msg?: unknown; message?: unknown };
    if (typeof obj.msg === 'string' && obj.msg.trim()) return obj.msg.trim();
    if (typeof obj.message === 'string' && obj.message.trim()) return obj.message.trim();
  }

  if (err instanceof Error && err.message) {
    if (err.message === 'Network Error') {
      return 'Unable to reach the server. Please verify the backend is running and try again.';
    }
    return err.message;
  }

  return fallback;
}

// Attach Bearer token from localStorage on each request
api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// Redirect to login on 401 — except during login itself or when already on /login (C-05)
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err?.response?.status;
    const reqUrl = String(err?.config?.url || '');
    const isLoginRequest = reqUrl.includes('/api/auth/login');

    if (status === 401 && typeof window !== 'undefined') {
      const isOnLoginPage = window.location.pathname === '/login';
      if (!isLoginRequest && !isOnLoginPage) {
        localStorage.removeItem('access_token');
        window.location.href = '/login';
      }
    }
    return Promise.reject(err);
  }
);

// ============================================================
// AUTH
// ============================================================
export async function apiRegister(email: string, password: string): Promise<User> {
  const res = await api.post<User>('/api/auth/register', { email, password });
  return res.data;
}

export async function apiLogin(email: string, password: string): Promise<AuthTokens> {
  const formData = new URLSearchParams();
  formData.append('username', email);
  formData.append('password', password);
  const res = await api.post<AuthTokens>('/api/auth/login', formData, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  return res.data;
}

export async function apiGetMe(): Promise<User> {
  const res = await api.get<User>('/api/auth/me');
  return res.data;
}

export async function apiChangePassword(
  current_password: string,
  new_password: string
): Promise<{ message?: string }> {
  const res = await api.put<{ message?: string }>('/api/auth/password', {
    current_password,
    new_password,
  });
  return res.data;
}

// ============================================================
// PROFILE & SYSTEM CONFIG
// ============================================================
export interface ProfileUpdateInput {
  name?: string;
  title?: string;
  email?: string;
  org?: string;
  avatar_url?: string;
}

export async function apiUpdateProfile(data: ProfileUpdateInput): Promise<unknown> {
  const res = await api.put<unknown>('/api/profile', data);
  return res.data;
}

export async function apiUploadAvatar(file: File): Promise<{ avatar_url: string }> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post<{ avatar_url: string }>('/api/profile/avatar', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function apiGetSystemConfig(): Promise<SystemConfig> {
  const res = await api.get<SystemConfig>('/api/settings/config');
  return res.data;
}

export async function apiUpdateSystemConfig(data: Partial<SystemConfig>): Promise<SystemConfig> {
  const res = await api.put<SystemConfig>('/api/settings/config', data);
  return res.data;
}

// ============================================================
// SESSIONS
// ============================================================
export async function apiListSessions(): Promise<ChatSession[]> {
  const res = await api.get<ChatSession[]>('/api/sessions');
  return res.data;
}

export async function apiCreateSession(title: string): Promise<ChatSession> {
  const res = await api.post<ChatSession>('/api/sessions', { title });
  return res.data;
}

export async function apiGetSession(sessionId: string): Promise<ChatSessionDetail> {
  const res = await api.get<ChatSessionDetail>(`/api/sessions/${sessionId}`);
  return res.data;
}

export async function apiRenameSession(sessionId: string, title: string): Promise<ChatSession> {
  const res = await api.patch<ChatSession>(`/api/sessions/${sessionId}`, { title });
  return res.data;
}

export async function apiDeleteSession(sessionId: string): Promise<void> {
  await api.delete(`/api/sessions/${sessionId}`);
}

// ============================================================
// DOCUMENTS & AUTHENTICATED BLOB HELPERS
// ============================================================
export interface DocumentInfo {
  id: string;
  name: string;
  author: string;
  year: number;
  date: string;
  size: string;
  size_bytes?: number;
  status: 'done' | 'indexing' | 'pending';
}

export async function apiListDocuments(): Promise<DocumentInfo[]> {
  const res = await api.get<DocumentInfo[]>('/api/documents');
  return res.data;
}

export async function apiUploadDocument(file: File, domain: string): Promise<unknown> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('domain', domain);
  const res = await api.post<unknown>('/api/documents/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function apiDeleteDocumentsBulk(ids: string[]): Promise<unknown> {
  const res = await api.delete<unknown>('/api/documents/bulk', {
    data: { ids },
  });
  return res.data;
}

export async function apiReassignDocument(id: string, targetDomain: string): Promise<unknown> {
  const res = await api.post<unknown>('/api/documents/reassign', { id, target_domain: targetDomain });
  return res.data;
}

/**
 * Fetch a protected binary resource (PDF, image, asset) with the Bearer token
 * and return an object URL safe for window.open() or <iframe src>.
 */
export async function apiFetchBlobUrl(url: string): Promise<string> {
  const res = await api.get<Blob>(url, { responseType: 'blob' });
  return URL.createObjectURL(res.data);
}

/**
 * Build an authenticated URL for /api/documents/{domain}/{docName}/page-image.
 */
export function buildDocumentPageImageUrl(
  domain: string,
  docName: string,
  page = 1,
  dpi = 150
): string {
  const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') || '' : '';
  const safeDomain = encodeURIComponent(domain);
  const safeDoc = encodeURIComponent(docName);
  const query = new URLSearchParams({
    page: String(page),
    dpi: String(dpi),
  });
  if (token) {
    query.set('token', token);
  }
  return `${BASE_URL}/api/documents/${safeDomain}/${safeDoc}/page-image?${query.toString()}`;
}

// ============================================================
// WEBSOCKET HELPERS
// ============================================================
export function buildWsUrl(sessionId: string): string {
  const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : '';
  const wsBase = BASE_URL.replace(/^http/, 'ws');
  return `${wsBase}/api/ws/chat/${sessionId}?token=${token}`;
}

// ============================================================
// CHAT EXPORTS  (sync with Library / Academic dashboards)
// ============================================================
export interface ChatExport {
  message_id: string;
  session_id: string;
  session_title: string;
  question_preview: string;
  export_links: { docs?: string; sheets?: string };
  created_at: string;
}

export async function apiListChatExports(): Promise<ChatExport[]> {
  const res = await api.get<ChatExport[]>('/api/chat-exports');
  return res.data;
}

// ============================================================
// ACADEMIC STUDIO PROJECTS, SECTIONS, REFERENCES, ASSETS & EXPORTS
// ============================================================
export async function apiListProjects(): Promise<Project[]> {
  const res = await api.get<Project[]>('/api/projects');
  return res.data;
}

export async function apiCreateProject(data: {
  title: string;
  template_type?: string;
  target_venue?: string;
  primary_domain?: string;
  abstract_text?: string;
  keywords?: string[];
}): Promise<Project> {
  const res = await api.post<Project>('/api/projects', data);
  return res.data;
}

export async function apiGetProject(projectId: string): Promise<Project> {
  const res = await api.get<Project>(`/api/projects/${projectId}`);
  return res.data;
}

export async function apiUpdateProject(
  projectId: string,
  data: Partial<{
    title: string;
    template_type: string;
    target_venue: string;
    primary_domain: string;
    abstract_text: string;
    keywords: string[];
  }>
): Promise<Project> {
  const res = await api.put<Project>(`/api/projects/${projectId}`, data);
  return res.data;
}

export async function apiDeleteProject(projectId: string): Promise<void> {
  await api.delete(`/api/projects/${projectId}`);
}

export async function apiUpdateSection(
  projectId: string,
  sectionId: string,
  data: { content_markdown?: string; title?: string; order_index?: number }
): Promise<PaperSection> {
  const res = await api.put<PaperSection>(`/api/projects/${projectId}/sections/${sectionId}`, data);
  return res.data;
}

export async function apiCreateSection(
  projectId: string,
  data: { title: string; slug?: string; order_index?: number; content_markdown?: string }
): Promise<PaperSection> {
  const res = await api.post<PaperSection>(`/api/projects/${projectId}/sections`, data);
  return res.data;
}

export async function apiDeleteSection(projectId: string, sectionId: string): Promise<void> {
  await api.delete(`/api/projects/${projectId}/sections/${sectionId}`);
}

export async function apiReorderSections(
  projectId: string,
  sectionIds: string[]
): Promise<PaperSection[]> {
  const res = await api.post<PaperSection[]>(`/api/projects/${projectId}/sections/reorder`, {
    section_ids: sectionIds,
  });
  return res.data;
}

export async function apiAttachReference(
  projectId: string,
  ref: Partial<ProjectReference>
): Promise<ProjectReference> {
  const res = await api.post<ProjectReference>(`/api/projects/${projectId}/references`, ref);
  return res.data;
}

export async function apiUpdateReference(
  projectId: string,
  refId: string,
  data: Partial<ProjectReference>
): Promise<ProjectReference> {
  const res = await api.put<ProjectReference>(
    `/api/projects/${projectId}/references/${refId}`,
    data
  );
  return res.data;
}

export async function apiDeleteReference(projectId: string, refId: string): Promise<void> {
  await api.delete(`/api/projects/${projectId}/references/${refId}`);
}

export async function apiListAssets(projectId: string): Promise<ProjectAsset[]> {
  const res = await api.get<ProjectAsset[]>(`/api/projects/${projectId}/assets`);
  return res.data;
}

export async function apiUploadAsset(projectId: string, file: File): Promise<ProjectAsset> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post<ProjectAsset>(`/api/projects/${projectId}/assets`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function apiDeleteAsset(projectId: string, assetId: string): Promise<void> {
  await api.delete(`/api/projects/${projectId}/assets/${assetId}`);
}

export async function apiCompileProject(
  projectId: string,
  templateType?: string
): Promise<Blob> {
  const res = await api.post<Blob>(`/api/projects/${projectId}/compile`, undefined, {
    params: templateType ? { template_type: templateType } : undefined,
    responseType: 'blob',
  });
  return res.data;
}

export async function apiCompileProjectWithMeta(
  projectId: string,
  templateType?: string
): Promise<{
  blob: Blob;
  engine?: string;
  cache?: string;
  status?: string;
}> {
  const res = await api.post<Blob>(`/api/projects/${projectId}/compile`, undefined, {
    params: templateType ? { template_type: templateType } : undefined,
    responseType: 'blob',
  });
  return {
    blob: res.data,
    engine: res.headers?.['x-compile-engine'],
    cache: res.headers?.['x-compile-cache'],
    status: res.headers?.['x-compile-status'],
  };
}

export async function apiExportOverleaf(
  projectId: string,
  templateType?: string
): Promise<Blob> {
  const res = await api.get<Blob>(`/api/projects/${projectId}/export/overleaf`, {
    params: templateType ? { template_type: templateType } : undefined,
    responseType: 'blob',
  });
  return res.data;
}

export async function apiExportLatex(
  projectId: string,
  templateType?: string
): Promise<Blob> {
  const res = await api.get<Blob>(`/api/projects/${projectId}/export/latex`, {
    params: templateType ? { template_type: templateType } : undefined,
    responseType: 'blob',
  });
  return res.data;
}

export async function apiExportBibtex(projectId: string): Promise<Blob> {
  const res = await api.get<Blob>(`/api/projects/${projectId}/export/bibtex`, {
    responseType: 'blob',
  });
  return res.data;
}

// ============================================================
// AI SERVICES v2.0 (/api/ai/*)
// ============================================================
export async function apiGetAiStatus(): Promise<DualEngineStatus> {
  const res = await api.get<DualEngineStatus>('/api/ai/status');
  return res.data;
}

export async function apiListAiJobs(): Promise<AiJobStatus[]> {
  const res = await api.get<AiJobStatus[]>('/api/ai/jobs');
  return res.data;
}

export async function apiListPaperCards(params?: {
  domain?: string;
  search?: string;
}): Promise<PaperCard[]> {
  const res = await api.get<PaperCard[]>('/api/ai/paper-cards', { params });
  return res.data;
}

export async function apiGetPaperCard(domain: string, docName: string): Promise<PaperCard> {
  const res = await api.get<PaperCard>(
    `/api/ai/paper-cards/${encodeURIComponent(domain)}/${encodeURIComponent(docName)}`
  );
  return res.data;
}

export async function apiExtractPaperCard(payload: PaperCardExtractRequest): Promise<PaperCard> {
  const res = await api.post<PaperCard>('/api/ai/paper-cards/extract', payload);
  return res.data;
}

export async function apiUpdatePaperCardDomain(
  cardId: string,
  domain: string,
  moveFile = true
): Promise<PaperCard> {
  const body: PaperCardDomainUpdateRequest = { domain, move_file: moveFile };
  const res = await api.patch<PaperCard>(`/api/ai/paper-cards/${encodeURIComponent(cardId)}/domain`, body);
  return res.data;
}

export async function apiAnalyzeLiterature(
  payload: LiteratureAnalyzeRequest
): Promise<LiteratureAnalyzeResponse> {
  const normalized: LiteratureAnalyzeRequest = {
    paper_card_ids: payload.paper_card_ids,
    papers: payload.papers,
    domain: payload.domain,
    research_goal: payload.research_goal ?? payload.goal ?? payload.research_topic,
    strict_offline: payload.strict_offline,
    engine_mode: payload.engine_mode,
  };
  const res = await api.post<LiteratureAnalyzeResponse>('/api/ai/literature/analyze', normalized);
  return res.data;
}

export async function apiRunDataToPaper(
  file: File,
  options?: {
    project_id?: string;
    session_id?: string;
    research_question?: string;
  }
): Promise<DataAnalysisArtifact> {
  const formData = new FormData();
  formData.append('file', file);
  if (options?.project_id) formData.append('project_id', options.project_id);
  if (options?.session_id) formData.append('session_id', options.session_id);
  if (options?.research_question) formData.append('research_question', options.research_question);
  const res = await api.post<DataAnalysisArtifact>('/api/ai/data-to-paper', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function apiListDataArtifacts(params?: {
  project_id?: string;
  session_id?: string;
}): Promise<DataAnalysisArtifact[]> {
  const res = await api.get<DataAnalysisArtifact[]>('/api/ai/data-artifacts', { params });
  return res.data;
}

export async function apiCreateWorkflow(
  payload: WorkflowRunCreateRequest
): Promise<WorkflowRun> {
  const res = await api.post<WorkflowRun>('/api/ai/workflows', payload);
  return res.data;
}

export async function apiListWorkflows(params?: {
  session_id?: string;
  project_id?: string;
}): Promise<WorkflowRun[]> {
  const res = await api.get<WorkflowRun[]>('/api/ai/workflows', { params });
  return res.data;
}

export async function apiGetWorkflow(runId: string): Promise<WorkflowRun> {
  const res = await api.get<WorkflowRun>(`/api/ai/workflows/${encodeURIComponent(runId)}`);
  return res.data;
}

export async function apiApproveWorkflow(
  runId: string,
  payload: WorkflowApproveRequest
): Promise<WorkflowApproveResponse> {
  const normalized = {
    project_id: payload.project_id,
    target_section_id: payload.target_section_id,
    create_sections_from_blueprint:
      payload.create_sections_from_blueprint ??
      (payload.mode ? payload.mode === 'create_sections' : true),
    include_matrix: payload.include_matrix ?? true,
    include_gaps: payload.include_gaps ?? true,
    change_summary: payload.change_summary,
  };
  const res = await api.post<WorkflowApproveResponse>(
    `/api/ai/workflows/${encodeURIComponent(runId)}/approve`,
    normalized
  );
  return res.data;
}

export async function apiVerifyStudioClaims(
  payload: ProactiveVerifyRequest,
  signal?: AbortSignal
): Promise<ProactiveVerifyResponse> {
  const res = await api.post<ProactiveVerifyResponse>('/api/ai/studio/verify-claims', payload, {
    signal,
  });
  return res.data;
}

export async function apiRunConsistencyAudit(
  payload: ConsistencyAuditRequest
): Promise<ConsistencyAuditResponse> {
  const res = await api.post<ConsistencyAuditResponse>('/api/ai/studio/consistency-audit', payload);
  return res.data;
}

export async function apiListSectionVersions(sectionId: string): Promise<SectionVersion[]> {
  const res = await api.get<SectionVersion[]>(
    `/api/ai/studio/sections/${encodeURIComponent(sectionId)}/versions`
  );
  return res.data;
}

export async function apiCreateSectionVersion(
  sectionId: string,
  payload: SectionVersionCreateRequest
): Promise<SectionVersion> {
  const res = await api.post<SectionVersion>(
    `/api/ai/studio/sections/${encodeURIComponent(sectionId)}/versions`,
    payload
  );
  return res.data;
}

export async function apiRollbackSectionVersion(
  sectionId: string,
  versionId: string
): Promise<PaperSection> {
  const res = await api.post<PaperSection>(
    `/api/ai/studio/sections/${encodeURIComponent(sectionId)}/rollback/${encodeURIComponent(versionId)}`
  );
  return res.data;
}

export default api;
