'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Badge,
  Button,
  Card,
  Input,
} from '@/components/ui';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Info,
  ShieldCheck,
} from 'lucide-react';

const ORCID_REGEX = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
const STORAGE_KEY = 'academic_integrations';

interface StoredIntegrations {
  orcid?: string;
  orcidValidated?: boolean;
}

function readStoredIntegrations(): StoredIntegrations {
  if (typeof window === 'undefined') return {};
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

const COMING_SOON_PROVIDERS = [
  {
    id: 'zotero',
    logo: 'Z',
    name: 'Zotero',
    description:
      'Direct OAuth sync with your Zotero collections and automatic BibTeX bibliography import. Export .bib from Zotero and import via Studio in the meantime.',
  },
  {
    id: 'mendeley',
    logo: 'M',
    name: 'Mendeley',
    description:
      'Synchronize annotated PDFs and Mendeley citation folders once OAuth credentials are configured on your deployment.',
  },
  {
    id: 'scholar',
    logo: 'G',
    name: 'Google Scholar',
    description:
      'Import publication metrics and citation lists from Google Scholar profiles.',
  },
];

export default function AcademicIntegrationPage() {
  const router = useRouter();
  const initial = readStoredIntegrations();
  const [orcid, setOrcid] = useState(initial.orcid ?? '');
  const [orcidError, setOrcidError] = useState<string | null>(null);
  const [orcidSaved, setOrcidSaved] = useState(Boolean(initial.orcidValidated && initial.orcid));
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const validateAndSaveOrcid = () => {
    const trimmed = orcid.trim().toUpperCase();
    setOrcidError(null);

    if (!trimmed) {
      setOrcidError('Please enter an ORCID iD (e.g. 0000-0002-1825-0097).');
      setOrcidSaved(false);
      return;
    }

    if (!ORCID_REGEX.test(trimmed)) {
      setOrcidError(
        'Invalid ORCID format. Expected 16 characters matching XXXX-XXXX-XXXX-XXX[0-9 or X] (e.g. 0000-0002-1825-0097).'
      );
      setOrcidSaved(false);
      showNotification('Invalid ORCID format.', 'error');
      return;
    }

    setOrcid(trimmed);
    setOrcidSaved(true);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ orcid: trimmed, orcidValidated: true })
        );
      } catch {
        // ignore storage error
      }
    }
    showNotification(`Saved valid ORCID iD (${trimmed}) to local preferences.`);
  };

  const handleClearOrcid = () => {
    setOrcid('');
    setOrcidError(null);
    setOrcidSaved(false);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    showNotification('Cleared saved ORCID iD.');
  };

  return (
    <div className="space-y-6 max-w-4xl relative">
      {/* Toast Notification */}
      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          className={[
            'fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-[var(--radius-md)] border px-4 py-2.5 text-sm font-semibold shadow-[var(--shadow-2)]',
            toast.type === 'error'
              ? 'border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
              : 'border-[var(--status-success)]/30 bg-[var(--status-success-bg)] text-[var(--status-success)]',
          ].join(' ')}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Academic Preferences &amp; Integrations
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
          Configure your researcher ORCID identifier and review external reference-manager integration status.
        </p>
      </div>

      {/* Honest status notice */}
      <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <Info className="h-4 w-4 shrink-0 text-[var(--secondary)] mt-0.5" strokeWidth={1.75} aria-hidden="true" />
        <span>
          External OAuth connectors (Zotero, Mendeley, Google Scholar) are not yet configured in this local deployment and are marked <strong>Coming Soon</strong>. You can validate and save your ORCID iD locally below.
        </span>
      </div>

      {/* 2x2 Service Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {COMING_SOON_PROVIDERS.map((provider) => (
          <Card key={provider.id} padding="md" className="flex flex-col h-full gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] text-base font-bold text-[var(--text-secondary)]">
                {provider.logo}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {provider.name}
                  </span>
                  <Badge variant="default" size="sm">
                    Coming Soon
                  </Badge>
                </div>
                <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Not connected
                </div>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-[var(--text-secondary)] flex-1">
              {provider.description}
            </p>

            <Button
              variant="outline"
              size="sm"
              fullWidth
              id={`${provider.id}-connect-btn`}
              disabled
            >
              OAuth Integration Coming Soon
            </Button>
          </Card>
        ))}

        {/* ORCID Card */}
        <Card padding="md" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--status-success-bg)] text-xs font-extrabold text-[var(--status-success)]">
                iD
              </div>
              <div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">ORCID iD</div>
                <div className="text-xs text-[var(--text-secondary)]">
                  Validate &amp; store locally
                </div>
              </div>
            </div>
            {orcidSaved && (
              <Badge variant="success" size="sm" dot>
                Format Valid
              </Badge>
            )}
          </div>

          <Input
            id="orcid-input"
            label="ORCID Number"
            value={orcid}
            onChange={(e) => {
              setOrcid(e.target.value);
              if (orcidError) setOrcidError(null);
              if (orcidSaved) setOrcidSaved(false);
            }}
            placeholder="0000-0002-1825-0097"
            maxLength={19}
            error={orcidError ?? undefined}
            hint="Format: XXXX-XXXX-XXXX-XXXX (last digit may be X)."
            className="font-mono tracking-wider"
          />

          <div className="mt-auto flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              className="flex-1"
              id="orcid-verify-btn"
              disabled={!orcid.trim()}
              leftIcon={<ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
              onClick={validateAndSaveOrcid}
            >
              Validate &amp; Save
            </Button>

            {orcidSaved && ORCID_REGEX.test(orcid) && (
              <>
                <a
                  href={`https://orcid.org/${encodeURIComponent(orcid)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  <span>Profile</span>
                  <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                </a>
                <Button variant="ghost" size="sm" onClick={handleClearOrcid}>
                  Clear
                </Button>
              </>
            )}
          </div>
        </Card>
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2.5 pt-4 border-t border-[var(--border-default)]">
        <Button
          variant="outline"
          size="sm"
          id="academic-back-btn"
          onClick={() => router.push('/settings')}
          leftIcon={<ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
        >
          Back to Settings
        </Button>
      </div>
    </div>
  );
}
