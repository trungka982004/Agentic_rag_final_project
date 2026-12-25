'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/lib/theme';
import { parseUtcDate } from '@/lib/utils';
import {
  apiGetSystemConfig,
  apiListChatExports,
  type ChatExport,
} from '@/services/api';
import type { SystemConfig } from '@/types';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui';
import {
  ArrowRight,
  Bookmark,
  ChevronRight,
  Cpu,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Library,
  LifeBuoy,
  Moon,
  Palette,
  Pencil,
  Quote,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';

function SummaryCard({
  title,
  icon,
  href,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Card padding="md" className="flex flex-col">
      <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[var(--border-default)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
            {icon}
          </div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
            {title}
          </h2>
        </div>
        <Link
          href={href}
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--secondary)] hover:underline shrink-0"
        >
          <span>Edit</span>
          <ArrowRight className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>
      <div className="flex-1 divide-y divide-[var(--border-default)]">{children}</div>
    </Card>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 text-xs">
      <span className="text-[var(--text-secondary)] shrink-0">{label}</span>
      <span className="font-medium text-[var(--text-primary)] text-right min-w-0">
        {value}
      </span>
    </div>
  );
}

function ChatExportsPanel() {
  const [exports, setExports] = useState<ChatExport[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await apiListChatExports();
        if (!cancelled) setExports(data);
      } catch {
        /* silent */
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    const interval = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  return (
    <Card padding="md">
      <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[var(--border-default)]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
            <FileText className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Exported Documents from Chat
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Synced automatically every 30 seconds
            </p>
          </div>
        </div>
        <Badge variant="default" size="sm" className="font-mono tabular-nums">
          {loading ? 'Loading...' : `${exports.length} items`}
        </Badge>
      </div>

      {!loading && exports.length === 0 && (
        <div className="py-6 text-center text-xs text-[var(--text-secondary)]">
          No documents have been exported from chat yet.
        </div>
      )}

      {exports.length > 0 && (
        <div className="flex flex-col gap-2 max-h-80 overflow-y-auto pr-1">
          {exports.map((exp) => {
            const parsedDate = parseUtcDate(exp.created_at);
            return (
              <div
                key={exp.message_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {exp.session_title}
                  </div>
                  {exp.question_preview && (
                    <div className="truncate text-xs text-[var(--text-secondary)] mt-0.5">
                      {exp.question_preview}
                    </div>
                  )}
                  <div className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)] mt-1">
                    {parsedDate ? parsedDate.toLocaleString('en-US') : exp.created_at}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {exp.export_links.docs && (
                    <a
                      href={exp.export_links.docs}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--primary-fixed-dim)] bg-[var(--primary-fixed)] px-2.5 py-1 text-xs font-semibold text-[var(--secondary)] hover:opacity-90 transition-opacity"
                    >
                      <FileText className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                      <span>Docs</span>
                      <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  )}
                  {exp.export_links.sheets && (
                    <a
                      href={exp.export_links.sheets}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--status-success-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-success)] hover:opacity-90 transition-opacity"
                    >
                      <FileSpreadsheet className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                      <span>Sheets</span>
                      <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

interface IntegrationSummary {
  zotero?: boolean;
  mendeley?: boolean;
  scholar?: boolean;
  orcid?: string;
}

export default function GeneralOverviewPage() {
  const { user } = useAuth();
  const { theme, setTheme, mounted } = useTheme();
  const [systemConfig, setSystemConfig] = useState<SystemConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);

  const [localSettings] = useState<{
    tags?: string[];
    twoFA?: boolean;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const savedProfile = window.localStorage.getItem('profile_data');
    if (!savedProfile) return null;
    try {
      return JSON.parse(savedProfile);
    } catch {
      return null;
    }
  });

  const [integrations] = useState<IntegrationSummary>(() => {
    if (typeof window === 'undefined') return {};
    const saved = window.localStorage.getItem('academic_integrations');
    if (!saved) return {};
    try {
      const parsed = JSON.parse(saved);
      return {
        zotero: parsed?.zotero?.status === 'connected',
        mendeley: parsed?.mendeley?.status === 'connected',
        scholar: parsed?.scholar?.status === 'connected',
        orcid: typeof parsed?.orcid === 'string' ? parsed.orcid : undefined,
      };
    } catch {
      return {};
    }
  });

  // H-23: Fetch real persisted system configuration from /api/settings/config
  useEffect(() => {
    let active = true;
    apiGetSystemConfig()
      .then((cfg) => {
        if (active) setSystemConfig(cfg);
      })
      .catch(() => {
        // Keep null if unavailable
      })
      .finally(() => {
        if (active) setConfigLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // U-01: Never display hardcoded placeholder identity ("Nguyen Van A" / "VAST" / "2FA: Enabled")
  const fallbackName = user?.email ? user.email.split('@')[0] : 'Researcher';
  const profileName = user?.profile?.name?.trim() || fallbackName;
  const profileTitle = user?.profile?.title?.trim() || '';
  const profileEmail = user?.profile?.email?.trim() || user?.email || '';
  const profileOrg = user?.profile?.org?.trim() || '';
  const avatarUrl = user?.profile?.avatar_url || '';

  const profileTags = Array.isArray(localSettings?.tags) ? localSettings.tags : [];
  const is2FAEnabled = localSettings?.twoFA === true;
  const initial = profileName[0]?.toUpperCase() ?? 'R';
  const activeTheme = mounted ? theme : 'light';

  const tempVal = systemConfig?.temperature ?? 0.2;
  const tempPct = Math.max(0, Math.min(100, Math.round(tempVal * 100)));

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
          General &amp; Theme
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Overview of your researcher profile, interface appearance, and workspace configurations.
        </p>
      </div>

      {/* User Identity Banner */}
      <Card padding="md" className="bg-[var(--primary-fixed)]/45 border-[var(--primary-fixed-dim)]">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--primary)] text-xl font-bold text-[var(--on-primary)] ring-2 ring-[var(--bg-surface)]">
            {avatarUrl ? (
              <img src={avatarUrl} alt="Avatar" className="h-full w-full object-cover" />
            ) : (
              initial
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base font-bold text-[var(--text-primary)] truncate">
              {profileName}
            </div>
            <div className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
              {profileEmail}
              {profileTitle ? ` · ${profileTitle}` : ''}
            </div>
            <div className="mt-2">
              <Badge variant="success" dot>
                Active Researcher
              </Badge>
            </div>
          </div>
          <Link href="/settings/profile">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
            >
              Edit Profile
            </Button>
          </Link>
        </div>
      </Card>

      {/* Appearance & Theme Selector synced with useTheme() */}
      <Card padding="md">
        <CardHeader className="sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
              <Palette className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div>
              <CardTitle>Appearance &amp; Theme</CardTitle>
              <CardDescription>
                Switch between Swiss Modernism Daylight and Scientific Dark workspace surfaces.
              </CardDescription>
            </div>
          </div>
          <Badge variant="secondary" size="sm">
            Current: {activeTheme === 'dark' ? 'Dark' : 'Light'}
          </Badge>
        </CardHeader>

        <CardContent>
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            role="radiogroup"
            aria-label="Color theme preference"
          >
            {/* Light Option */}
            <button
              type="button"
              role="radio"
              aria-checked={activeTheme === 'light'}
              onClick={() => setTheme('light')}
              className={[
                'flex items-start gap-3 rounded-[var(--radius-md)] border p-3.5 text-left transition-colors cursor-pointer',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                activeTheme === 'light'
                  ? 'border-[var(--primary)] bg-[var(--primary-fixed)]/50'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]',
              ].join(' ')}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-slate-200 bg-white text-amber-600 shadow-xs">
                <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    Light Mode
                  </span>
                  {activeTheme === 'light' && (
                    <Badge variant="primary" size="sm">
                      Active
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  High-contrast daylight paper surface for extended literature reading and LaTeX drafting.
                </p>
              </div>
            </button>

            {/* Dark Option */}
            <button
              type="button"
              role="radio"
              aria-checked={activeTheme === 'dark'}
              onClick={() => setTheme('dark')}
              className={[
                'flex items-start gap-3 rounded-[var(--radius-md)] border p-3.5 text-left transition-colors cursor-pointer',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                activeTheme === 'dark'
                  ? 'border-[var(--primary)] bg-[var(--primary-fixed)]/50'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]',
              ].join(' ')}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-slate-700 bg-slate-900 text-sky-400 shadow-xs">
                <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    Dark Mode
                  </span>
                  {activeTheme === 'dark' && (
                    <Badge variant="primary" size="sm">
                      Active
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Low-glare slate surface tuned for late-night RAG analysis and benchmark inspection.
                </p>
              </div>
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Chat Exports Panel */}
      <ChatExportsPanel />

      {/* 2-Column Overview Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Personal Info summary */}
        <SummaryCard
          title="Personal Information"
          icon={<User className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
          href="/settings/profile"
        >
          <InfoRow label="Full Name" value={user?.profile?.name?.trim() || <span className="text-[var(--text-secondary)] font-normal">Not set</span>} />
          <InfoRow label="Academic Title / Degree" value={profileTitle || <span className="text-[var(--text-secondary)] font-normal">Not set</span>} />
          <InfoRow label="Academic Email" value={profileEmail || <span className="text-[var(--text-secondary)] font-normal">Not set</span>} />
          <InfoRow label="Organization" value={profileOrg || <span className="text-[var(--text-secondary)] font-normal">Not set</span>} />
          <InfoRow
            label="Research Areas"
            value={
              profileTags.length > 0 ? (
                <div className="flex flex-wrap justify-end gap-1">
                  {profileTags.map((t) => (
                    <Badge key={t} variant="secondary" size="sm">
                      {t}
                    </Badge>
                  ))}
                </div>
              ) : (
                <span className="text-[var(--text-secondary)] font-normal">Not configured</span>
              )
            }
          />
        </SummaryCard>

        {/* Security & Integration summary */}
        <SummaryCard
          title="Security & Integration"
          icon={<ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
          href="/settings/profile"
        >
          <InfoRow
            label="Two-Factor Auth (2FA)"
            value={
              <Badge variant={is2FAEnabled ? 'warning' : 'default'} size="sm">
                {is2FAEnabled ? 'Requested (Local)' : 'Disabled'}
              </Badge>
            }
          />
          <InfoRow
            label="Zotero"
            value={
              <Badge variant={integrations.zotero ? 'success' : 'default'} size="sm">
                {integrations.zotero ? 'Connected (Local)' : 'Not Connected'}
              </Badge>
            }
          />
          <InfoRow
            label="Mendeley"
            value={
              <Badge variant={integrations.mendeley ? 'success' : 'default'} size="sm">
                {integrations.mendeley ? 'Connected (Local)' : 'Not Connected'}
              </Badge>
            }
          />
          <InfoRow
            label="Google Scholar"
            value={
              <Badge variant={integrations.scholar ? 'success' : 'default'} size="sm">
                {integrations.scholar ? 'Connected (Local)' : 'Not Connected'}
              </Badge>
            }
          />
          <div className="pt-3">
            <Link
              href="/settings/academic"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--secondary)] hover:underline"
            >
              <span>Manage Academic Integrations</span>
              <ArrowRight className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        </SummaryCard>

        {/* LLM Config summary (Live from /api/settings/config) */}
        <SummaryCard
          title="Current AI Configuration"
          icon={<Cpu className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
          href="/settings/config"
        >
          <InfoRow
            label="LLM Model"
            value={
              configLoading ? (
                <span className="text-[var(--text-secondary)]">Loading...</span>
              ) : (
                <span className="font-mono">{systemConfig?.ollama_model ?? 'qwen2.5:7b'}</span>
              )
            }
          />
          <InfoRow
            label="Temperature"
            value={
              <div className="flex items-center justify-end gap-2">
                <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--border-default)]">
                  <div
                    className="h-full rounded-full bg-[var(--primary)]"
                    style={{ width: `${tempPct}%` }}
                  />
                </div>
                <span className="font-mono tabular-nums text-xs">{tempVal.toFixed(1)}</span>
              </div>
            }
          />
          <InfoRow
            label="Max Tokens"
            value={
              <span className="font-mono tabular-nums">
                {systemConfig?.max_tokens ?? 2048}
              </span>
            }
          />
          <InfoRow
            label="GPU Boost"
            value={
              <Badge variant={systemConfig?.gpu_boost !== false ? 'success' : 'default'} size="sm">
                {systemConfig?.gpu_boost !== false ? 'On' : 'Off'}
              </Badge>
            }
          />
          <InfoRow
            label="Strict Offline Mode"
            value={
              <Badge variant={systemConfig?.strict_offline_mode ? 'warning' : 'default'} size="sm">
                {systemConfig?.strict_offline_mode ? 'Enabled' : 'Disabled'}
              </Badge>
            }
          />
        </SummaryCard>

        {/* Quick Access */}
        <Card padding="md">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] pb-3 mb-2 border-b border-[var(--border-default)]">
            Quick Access
          </h2>
          <div className="divide-y divide-[var(--border-default)]">
            {[
              {
                label: 'Document Library',
                desc: 'Manage research PDFs & categories',
                href: '/settings/library',
                icon: Library,
              },
              {
                label: 'Saved Snippets',
                desc: 'View important literature quotes',
                href: '/settings/snippets',
                icon: Bookmark,
              },
              {
                label: 'Scientific Citations',
                desc: 'Export BibTeX & RIS bibliography',
                href: '/settings/citations',
                icon: Quote,
              },
              {
                label: 'Help & Support',
                desc: 'FAQ, manuals & contact support',
                href: '/settings/support',
                icon: LifeBuoy,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center gap-3 py-2.5 group"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] text-[var(--secondary)] group-hover:bg-[var(--primary-fixed)] transition-colors">
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--secondary)] transition-colors">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {item.desc}
                    </div>
                  </div>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-[var(--text-secondary)] group-hover:translate-x-0.5 transition-transform"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
