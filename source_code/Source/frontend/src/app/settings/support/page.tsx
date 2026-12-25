'use client';

import React, { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Modal,
} from '@/components/ui';
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  HelpCircle,
  Mail,
  Phone,
  Play,
  Send,
} from 'lucide-react';

const FAQS = [
  {
    q: 'How do I import references from Zotero or Mendeley?',
    a: 'Export a .bib file from Zotero or Mendeley and add entries in SciStudio (Zone 3 → BibTeX) or manage exported citations under Scientific Citations. Direct OAuth sync is planned for a future release.',
  },
  {
    q: 'What is the maximum PDF file size supported by the system?',
    a: 'We currently support PDF files up to 50MB each to ensure optimal indexing and RAG analysis speed.',
  },
  {
    q: 'How can I change the citation format?',
    a: 'Go to Scientific Citations and select your style (APA, MLA, Chicago, or BibTeX) from the selector above the table.',
  },
  {
    q: 'How long does the AI Agent take to analyze a document?',
    a: 'It typically takes 30 seconds to 2 minutes depending on document length. You will see an "Analyzing..." status in the Document Library.',
  },
  {
    q: 'Can I export research results to Google Docs?',
    a: 'Yes, when Google Workspace OAuth credentials are configured and Strict Offline Mode is disabled in System Config.',
  },
];

const DOCS = [
  {
    title: 'SciStudio Quick-Start User Guide',
    filename: 'SciStudio_User_Guide.md',
    type: 'MD',
    content: [
      '# SciStudio Quick-Start User Guide',
      '',
      '1. **Document Library (`/settings/library`)**: Upload PDFs up to 50 MB into one of 8 academic domains (CS/IT, Math, Physics, Electronics, Medicine, Economics, Law, Agriculture) or custom categories.',
      '2. **Research Chat (`/chat`)**: Select a specific domain or "All Domains (Auto)" to query your private corpus with grounded citations and reasoning steps.',
      '3. **Research Studio (`/studio`)**: Draft manuscripts in Full Document or Focus Section mode, verify inline citations (`\\cite{key}`) against real PDF pages, run AI Copilot modes, and export PDF / Overleaf ZIP / LaTeX / BibTeX.',
      '4. **Benchmark Analytics (`/analysis`)**: Inspect RAGAS evaluation metrics, SOTA comparisons, and per-query traces.',
      '5. **System Config (`/settings/config`)**: Customize Ollama model, temperature, max tokens, and Strict Offline Mode.',
    ].join('\n'),
  },
  {
    title: 'System Support & Troubleshooting Guide',
    filename: 'SciStudio_Support_Documentation.md',
    type: 'MD',
    content: [
      '# SciStudio System Support & Troubleshooting',
      '',
      '- **Ollama / LLM Connectivity**: Ensure the local Ollama service is running and the selected model in `/settings/config` is pulled.',
      '- **PDF Upload Rejected**: Verify the file is a valid, non-corrupted PDF under 50 MB.',
      '- **Strict Offline Mode**: When enabled in `/settings/config`, all external web search and Google Workspace exports are blocked.',
      '- **Contact**: support@intelligentagent.edu.vn',
    ].join('\n'),
  },
];

const CATEGORIES = [
  'Document synchronization error',
  'API connection error',
  'Display or rendering issue',
  'New feature request',
  'Other',
];

const POLICY_MODALS: Record<string, { title: string; body: string }> = {
  'Terms of Service': {
    title: 'Terms of Service',
    body: 'SciStudio is an academic research workspace designed for local and institutional literature synthesis. Users are responsible for verifying generated citations and complying with publisher licensing for uploaded PDFs.',
  },
  'Privacy Policy': {
    title: 'Privacy Policy',
    body: 'Your manuscripts, chat sessions, and uploaded PDFs remain stored on your configured local/institutional PostgreSQL and ChromaDB instance. Enable Strict Offline Mode in System Config to disable all external web fallback and Google Workspace integrations.',
  },
  'Research Community': {
    title: 'Research Community',
    body: 'SciStudio is developed as an open academic Agentic RAG workspace. Share feedback, benchmark datasets, or reproducible evaluation capsules with your research team via your deployment administrator.',
  },
};

export default function SupportPage() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [message, setMessage] = useState('');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [policyModalKey, setPolicyModalKey] = useState<string | null>(null);

  const handleDownloadGuide = (doc: (typeof DOCS)[number]) => {
    const blob = new Blob([doc.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // M-14: Draft real mailto email + copy summary locally instead of faking an API submission
  const handleSend = () => {
    const trimmed = message.trim();
    if (!trimmed) return;
    const subject = encodeURIComponent(`[SciStudio Support] ${category}`);
    const body = encodeURIComponent(trimmed);
    const mailtoUrl = `mailto:support@intelligentagent.edu.vn?subject=${subject}&body=${body}`;
    window.open(mailtoUrl, '_blank', 'noopener,noreferrer');
    setStatusNote(
      'Opened your email client with the support draft. No external ticket server is configured in this local build.'
    );
    setMessage('');
  };

  const handleCopyTicket = () => {
    const trimmed = message.trim();
    if (!trimmed) return;
    const summary = `Subject: [SciStudio Support] ${category}\n\n${trimmed}`;
    navigator.clipboard?.writeText(summary);
    setStatusNote('Copied support details to clipboard.');
  };

  const activePolicy = policyModalKey ? POLICY_MODALS[policyModalKey] : null;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Help &amp; Support
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-xl">
          Find answers to frequently asked questions, download quick-start manuals, or prepare a technical support email.
        </p>
      </div>

      {/* Two-column layout: FAQ + Documentation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* FAQ */}
        <Card padding="md">
          <CardHeader className="flex-row items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
              <HelpCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <CardTitle>Frequently Asked Questions</CardTitle>
          </CardHeader>

          <CardContent className="space-y-2">
            {FAQS.map((faq, i) => {
              const isOpen = openIdx === i;
              return (
                <div
                  key={i}
                  className="overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-default)]"
                >
                  <button
                    type="button"
                    id={`faq-toggle-${i}`}
                    aria-expanded={isOpen}
                    onClick={() => setOpenIdx(isOpen ? null : i)}
                    className="flex w-full items-center justify-between gap-3 bg-[var(--bg-surface)] px-3.5 py-3 text-left hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
                      {faq.q}
                    </span>
                    <ChevronRight
                      className={[
                        'h-4 w-4 shrink-0 text-[var(--secondary)] transition-transform duration-150',
                        isOpen ? 'rotate-90' : '',
                      ].join(' ')}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <div className="border-t border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Manuals & Guides */}
        <Card padding="md">
          <CardHeader className="flex-row items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
              <BookOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <CardTitle>Manuals &amp; Guides</CardTitle>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="space-y-2.5">
              {DOCS.map((doc, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleDownloadGuide(doc)}
                  className="flex w-full items-center gap-3 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5 text-left hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                >
                  <Badge variant="secondary" size="sm" className="font-mono">
                    {doc.type}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {doc.title}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                      {doc.filename}
                    </div>
                  </div>
                  <Download
                    className="h-4 w-4 shrink-0 text-[var(--secondary)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>

            {/* Video Tutorial Banner — clearly labeled Coming Soon */}
            <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-5 flex flex-col items-center justify-center gap-2 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--primary-fixed)] text-[var(--secondary)]">
                <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Video Walkthrough Tutorials
                </span>
                <Badge variant="default" size="sm">
                  Coming Soon
                </Badge>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] max-w-xs">
                Recorded walkthroughs for RAG document indexing, citation verification, and LaTeX Studio drafting will be published here.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Contact Support Form */}
      <Card padding="md">
        <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-6">
          {/* Contact Info */}
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
                <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Draft Support Email
              </h2>
            </div>

            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Prepare a pre-formatted support message for your email client or copy it to share with your deployment administrator.
            </p>

            <div className="space-y-2 pt-1 text-xs text-[var(--text-secondary)]">
              <a
                href="mailto:support@intelligentagent.edu.vn"
                className="flex items-center gap-2 hover:text-[var(--secondary)] hover:underline"
              >
                <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
                <span>support@intelligentagent.edu.vn</span>
              </a>
              <div className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 shrink-0 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-mono tabular-nums">+84 (024) 1234 5678</span>
              </div>
            </div>
          </div>

          {/* Form */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="support-category"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]"
              >
                Subject
              </label>
              <select
                id="support-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-10 w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] cursor-pointer"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="support-message"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]"
              >
                Describe the Issue
              </label>
              <textarea
                id="support-message"
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Please describe the issue you are experiencing..."
                className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] resize-y leading-relaxed"
              />
            </div>

            {statusNote && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-success)]"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>{statusNote}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                id="support-submit-btn"
                onClick={handleSend}
                disabled={!message.trim()}
                leftIcon={<Send className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
              >
                Open Email Draft
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopyTicket}
                disabled={!message.trim()}
                leftIcon={<Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
              >
                Copy Message
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--border-default)] text-xs text-[var(--text-secondary)]">
        <div className="flex flex-wrap items-center gap-4">
          {Object.keys(POLICY_MODALS).map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => setPolicyModalKey(label)}
              className="hover:text-[var(--text-primary)] hover:underline cursor-pointer"
            >
              {label}
            </button>
          ))}
        </div>
        <span>© 2026 SciStudio Intelligent Research Agent. All rights reserved.</span>
      </div>

      {/* Info Modal for Footer Links */}
      <Modal
        open={Boolean(activePolicy)}
        onClose={() => setPolicyModalKey(null)}
        title={activePolicy?.title || ''}
        size="sm"
        footer={
          <Button variant="primary" size="sm" onClick={() => setPolicyModalKey(null)}>
            Close
          </Button>
        }
      >
        <p className="text-sm leading-relaxed text-[var(--text-primary)]">
          {activePolicy?.body}
        </p>
      </Modal>
    </div>
  );
}
