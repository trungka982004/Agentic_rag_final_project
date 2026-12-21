'use client';

import React, { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui';
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Download,
  HelpCircle,
  Mail,
  Phone,
  Play,
  Send,
} from 'lucide-react';

const FAQS = [
  {
    q: 'How do I connect my Zotero library?',
    a: 'Go to Workspace & Account > Academic Preferences, select Zotero, and connect your account or API Key.',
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
    a: 'Yes. Once the agent generates a report, click the "Export to Google Docs" button below the response in Research Chat.',
  },
];

const DOCS = [
  { title: 'User Guide', size: '2.1 MB', type: 'PDF' },
  { title: 'System Support Documentation', size: '1.8 MB', type: 'PDF' },
];

const CATEGORIES = [
  'Document synchronization error',
  'API connection error',
  'Display or rendering issue',
  'New feature request',
  'Other',
];

export default function SupportPage() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const handleSend = () => {
    if (!message.trim()) return;
    setSent(true);
    setTimeout(() => setSent(false), 3500);
    setMessage('');
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Help &amp; Support
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-xl">
          Find answers to frequently asked questions, download manuals, or contact technical support.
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
                  className="flex w-full items-center gap-3 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5 text-left hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                >
                  <Badge variant="danger" size="sm" className="font-mono">
                    {doc.type}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {doc.title}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                      {doc.size}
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

            {/* Video Tutorial Banner */}
            <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--primary)] text-[var(--on-primary)] p-5 flex flex-col items-center justify-center gap-2.5 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15">
                <Play className="h-4 w-4 fill-current" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <div className="text-xs font-semibold">Basic Video Tutorial</div>
              <p className="text-[11px] opacity-80 max-w-xs">
                Walkthrough of RAG document indexing, citation synthesis, and LaTeX Studio drafting.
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
                Submit Support Request
              </h2>
            </div>

            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Our technical team will review and respond to your request within 24 business hours.
            </p>

            <div className="space-y-2 pt-1 text-xs text-[var(--text-secondary)]">
              <div className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
                <span>support@intelligentagent.edu.vn</span>
              </div>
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

            {sent && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-success)]"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>Request submitted successfully. We will respond as soon as possible!</span>
              </div>
            )}

            <Button
              variant="primary"
              size="sm"
              id="support-submit-btn"
              onClick={handleSend}
              disabled={!message.trim()}
              leftIcon={<Send className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
            >
              Submit Request
            </Button>
          </div>
        </div>
      </Card>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--border-default)] text-xs text-[var(--text-secondary)]">
        <div className="flex flex-wrap items-center gap-4">
          {['Terms of Service', 'Privacy Policy', 'Research Community'].map((l) => (
            <button
              key={l}
              type="button"
              className="hover:text-[var(--text-primary)] hover:underline cursor-pointer"
            >
              {l}
            </button>
          ))}
        </div>
        <span>© 2026 SciStudio Intelligent Research Agent. All rights reserved.</span>
      </div>
    </div>
  );
}
