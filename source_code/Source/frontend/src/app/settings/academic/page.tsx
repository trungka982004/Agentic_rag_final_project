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
  ArrowLeft,
  CheckCircle2,
  Link2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unlink,
} from 'lucide-react';

interface ServiceCardProps {
  id: string;
  logo: string;
  name: string;
  status: 'connected' | 'disconnected';
  account?: string;
  lastSync?: string;
  description?: string;
  onSync: () => void;
  onDisconnect: () => void;
  onConnect: () => void;
  isProcessing?: boolean;
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={[
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
        checked ? 'bg-[var(--primary)]' : 'bg-[var(--border-default)]',
      ].join(' ')}
    >
      <span
        className={[
          'pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-4' : 'translate-x-0.5',
        ].join(' ')}
      />
    </button>
  );
}

function ServiceCard({
  id,
  logo,
  name,
  status,
  account,
  lastSync,
  description,
  onSync,
  onDisconnect,
  onConnect,
  isProcessing,
}: ServiceCardProps) {
  const [autoSync, setAutoSync] = useState(status === 'connected');
  const isConnected = status === 'connected';

  return (
    <Card padding="md" className="flex flex-col h-full gap-4">
      <div className="flex items-start gap-3">
        <div
          className={[
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-base font-bold',
            isConnected
              ? 'bg-[var(--primary-fixed)] text-[var(--secondary)]'
              : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
          ].join(' ')}
        >
          {logo}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-[var(--text-primary)]">{name}</span>
            <Badge variant={isConnected ? 'success' : 'default'} size="sm" dot>
              {isConnected ? 'CONNECTED' : 'DISCONNECTED'}
            </Badge>
          </div>
          {account && (
            <div className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">{account}</div>
          )}
        </div>
        {isConnected && (
          <Switch
            checked={autoSync}
            onChange={setAutoSync}
            label={`Auto-sync ${name}`}
          />
        )}
      </div>

      {isConnected ? (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-2.5">
              <div className="text-[11px] text-[var(--text-secondary)]">Account</div>
              <div className="text-xs font-medium text-[var(--text-primary)] mt-0.5 truncate">
                {account}
              </div>
            </div>
            <div className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-2.5">
              <div className="text-[11px] text-[var(--text-secondary)]">Last Updated</div>
              <div className="text-xs font-medium text-[var(--text-primary)] mt-0.5 truncate">
                {lastSync}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-auto pt-1">
            <Button
              variant="outline"
              size="sm"
              fullWidth
              id={`${id}-sync-btn`}
              onClick={onSync}
              loading={isProcessing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
            >
              {isProcessing ? 'Syncing...' : 'Sync Now'}
            </Button>
            <Button
              variant="danger"
              size="sm"
              fullWidth
              id={`${id}-disconnect-btn`}
              onClick={onDisconnect}
              disabled={isProcessing}
              leftIcon={<Unlink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
            >
              Disconnect
            </Button>
          </div>
        </>
      ) : (
        <>
          {description && (
            <p className="text-xs leading-relaxed text-[var(--text-secondary)] flex-1">
              {description}
            </p>
          )}
          <Button
            variant="primary"
            size="sm"
            fullWidth
            id={`${id}-connect-btn`}
            onClick={onConnect}
            loading={isProcessing}
            leftIcon={<Link2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          >
            {isProcessing ? 'Connecting...' : 'Connect Account'}
          </Button>
        </>
      )}
    </Card>
  );
}

export default function AcademicIntegrationPage() {
  const router = useRouter();
  const [orcid, setOrcid] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [showToast, setShowToast] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [services, setServices] = useState<
    { id: string; status: 'connected' | 'disconnected'; account: string; lastSync: string }[]
  >([
    { id: 'zotero', status: 'connected', account: 'nguyenvana_academic', lastSync: 'Auto sync' },
    { id: 'mendeley', status: 'connected', account: 'a.nguyen@mendeley.org', lastSync: '1 hour ago' },
    { id: 'scholar', status: 'disconnected', account: '', lastSync: '' },
  ]);

  const showNotification = (msg: string) => {
    setShowToast(msg);
    setTimeout(() => setShowToast(''), 3000);
  };

  const handleServiceAction = (id: string, action: 'sync' | 'connect' | 'disconnect') => {
    setProcessingId(id);
    setTimeout(() => {
      if (action === 'disconnect') {
        setServices((prev) =>
          prev.map((s) =>
            s.id === id ? { ...s, status: 'disconnected', account: '', lastSync: '' } : s
          )
        );
        showNotification(`Disconnected ${id}`);
      } else if (action === 'connect') {
        setServices((prev) =>
          prev.map((s) =>
            s.id === id
              ? { ...s, status: 'connected', account: `user_${id}@example.com`, lastSync: 'Just now' }
              : s
          )
        );
        showNotification(`Successfully connected to ${id}`);
      } else {
        setServices((prev) =>
          prev.map((s) => (s.id === id ? { ...s, lastSync: 'Just now' } : s))
        );
        showNotification(`Synced data from ${id}`);
      }
      setProcessingId(null);
    }, 800);
  };

  const handleSave = () => {
    setIsSaving(true);
    setTimeout(() => {
      setIsSaving(false);
      showNotification('Settings saved successfully!');
    }, 700);
  };

  const handleCancel = () => {
    router.push('/settings');
  };

  const zotero = services.find((s) => s.id === 'zotero')!;
  const mendeley = services.find((s) => s.id === 'mendeley')!;
  const scholar = services.find((s) => s.id === 'scholar')!;

  return (
    <div className="space-y-6 max-w-4xl relative">
      {/* Toast Notification */}
      {showToast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--status-success)] shadow-[var(--shadow-2)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{showToast}</span>
        </div>
      )}

      {/* Header */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Academic Preferences &amp; Integrations
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-xl">
          Manage and synchronize your research accounts. Connect digital libraries and academic databases to automate document collection.
        </p>
      </div>

      {/* 2x2 Service Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ServiceCard
          id="zotero"
          logo="Z"
          name="Zotero"
          status={zotero.status}
          account={zotero.account}
          lastSync={zotero.lastSync}
          isProcessing={processingId === 'zotero'}
          onSync={() => handleServiceAction('zotero', 'sync')}
          onDisconnect={() => handleServiceAction('zotero', 'disconnect')}
          onConnect={() => handleServiceAction('zotero', 'connect')}
        />
        <ServiceCard
          id="mendeley"
          logo="M"
          name="Mendeley"
          status={mendeley.status}
          account={mendeley.account}
          lastSync={mendeley.lastSync}
          isProcessing={processingId === 'mendeley'}
          onSync={() => handleServiceAction('mendeley', 'sync')}
          onDisconnect={() => handleServiceAction('mendeley', 'disconnect')}
          onConnect={() => handleServiceAction('mendeley', 'connect')}
        />
        <ServiceCard
          id="scholar"
          logo="G"
          name="Google Scholar"
          status={scholar.status}
          account={scholar.account}
          lastSync={scholar.lastSync}
          description="Connect to automatically update citation lists and articles from Google Scholar into the system."
          isProcessing={processingId === 'scholar'}
          onSync={() => handleServiceAction('scholar', 'sync')}
          onDisconnect={() => handleServiceAction('scholar', 'disconnect')}
          onConnect={() => handleServiceAction('scholar', 'connect')}
        />

        {/* ORCID Card */}
        <Card padding="md" className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--status-success-bg)] text-xs font-extrabold text-[var(--status-success)]">
              iD
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">ORCID ID</div>
              <div className="text-xs text-[var(--text-secondary)]">
                Verify academic researcher identity
              </div>
            </div>
          </div>

          <Input
            id="orcid-input"
            label="ORCID Number"
            value={orcid}
            onChange={(e) => setOrcid(e.target.value)}
            placeholder="0000-0000-0000-0000"
            className="font-mono tracking-wider"
          />

          <Button
            variant="outline"
            size="sm"
            fullWidth
            className="mt-auto"
            id="orcid-verify-btn"
            loading={processingId === 'orcid'}
            disabled={!orcid.trim()}
            leftIcon={<ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => {
              setProcessingId('orcid');
              setTimeout(() => {
                showNotification(`Verified ORCID: ${orcid}`);
                setProcessingId(null);
              }, 900);
            }}
          >
            {processingId === 'orcid' ? 'Verifying...' : 'Verify & Connect'}
          </Button>
        </Card>
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--border-default)]">
        <Button
          variant="secondary"
          size="sm"
          id="academic-upgrade-btn"
          leftIcon={<Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => showNotification('SciStudio Academic Pro is active for your workspace.')}
        >
          Upgrade Premium
        </Button>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            id="academic-back-btn"
            onClick={handleCancel}
            leftIcon={<ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          >
            Back
          </Button>
          <Button
            variant="primary"
            size="sm"
            id="academic-save-btn"
            onClick={handleSave}
            loading={isSaving}
          >
            {isSaving ? 'Saving...' : 'Save Connection Settings'}
          </Button>
        </div>
      </div>
    </div>
  );
}
