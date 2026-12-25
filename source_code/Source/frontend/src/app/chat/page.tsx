'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  FileSpreadsheet,
  FlaskConical,
  Globe,
  Layers,
  Plus,
} from 'lucide-react';
import { apiCreateSession } from '@/services/api';
import { Button } from '@/components/ui';

const CAPABILITIES = [
  {
    icon: BookOpen,
    label: 'Local RAG Corpus',
    desc: 'Query indexed PDF papers with grounded source citations',
  },
  {
    icon: Layers,
    label: 'Multi-Domain Routing',
    desc: 'Auto-route queries across 8 academic disciplines or filter by field',
  },
  {
    icon: Globe,
    label: 'Web Search Fallback',
    desc: 'Retrieve up-to-date literature when local sources are missing',
  },
  {
    icon: FileSpreadsheet,
    label: 'Workspace Export',
    desc: 'Publish structured reports and Mermaid diagrams to Google Docs & Sheets',
  },
];

export default function ChatIndexPage() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  const handleStartConversation = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    try {
      const session = await apiCreateSession('New Conversation');
      window.dispatchEvent(new CustomEvent('chat-session-created', { detail: session }));
      router.push(`/chat/${session.id}`);
    } catch (err) {
      console.error(err);
    } finally {
      setCreating(false);
    }
  }, [creating, router]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto bg-[var(--bg-canvas)] px-6 py-10 text-center">
      <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-[var(--radius-xl)] border border-[var(--primary-fixed-dim)] bg-[var(--primary-fixed)] text-[var(--secondary)] shadow-[var(--shadow-1)]">
          <FlaskConical className="h-8 w-8" strokeWidth={1.75} aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Select or start a research session
          </h1>
          <p className="mx-auto max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
            Choose an existing thread from the sidebar, attach a PDF from your corpus, or start a new chat to begin.
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          loading={creating}
          onClick={handleStartConversation}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
        >
          New Chat
        </Button>

        <div className="mt-2 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
          {CAPABILITIES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-left shadow-[var(--shadow-1)]"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] text-[var(--secondary)]">
                  <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {item.label}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {item.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
