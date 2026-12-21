import axios from 'axios';
import type {
  AuthTokens,
  User,
  ChatSession,
  ChatSessionDetail,
  Project,
  PaperSection,
  ProjectReference,
} from '@/types';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:8000';

const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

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

// Redirect to login on 401
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && typeof window !== 'undefined') {
      localStorage.removeItem('access_token');
      window.location.href = '/login';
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

// ============================================================
// PROFILE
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

export async function apiDeleteSession(sessionId: string): Promise<void> {
  await api.delete(`/api/sessions/${sessionId}`);
}

// ============================================================
// DOCUMENTS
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


// ==========================================================
// ============================================================
// ACADEMIC STUDIO PROJECTS & SECTIONS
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

export async function apiUpdateSection(
  projectId: string,
  sectionId: string,
  data: { content_markdown?: string; title?: string }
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

export async function apiAttachReference(
  projectId: string,
  ref: Partial<ProjectReference>
): Promise<ProjectReference> {
  const res = await api.post<ProjectReference>(`/api/projects/${projectId}/references`, ref);
  return res.data;
}

export default api;
