'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  BookOpenCheck,
  Eye,
  EyeOff,
  FileCode2,
  FlaskConical,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import { apiGetMe, apiLogin, extractApiError } from '@/services/api';
import { useTheme } from '@/lib/theme';
import { Button, Input } from '@/components/ui';

interface FieldErrors {
  email?: string;
  password?: string;
}

const HIGHLIGHTS = [
  {
    icon: BookOpenCheck,
    title: 'Grounded Agentic RAG',
    description: 'Cross-paper synthesis with verifiable inline citations and PDF page provenance.',
  },
  {
    icon: FileCode2,
    title: 'Three-Zone Research Studio',
    description: 'Draft manuscripts in TipTap or LaTeX alongside live citation verification.',
  },
  {
    icon: Sparkles,
    title: 'Quantitative Analytics',
    description: 'Inspect corpus coverage, retrieval diagnostics, and Python REPL outputs.',
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { theme, toggleTheme, mounted } = useTheme();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [errorSummary, setErrorSummary] = useState('');
  const [loading, setLoading] = useState(false);
  const errorSummaryRef = useRef<HTMLDivElement>(null);

  // U-02: Redirect already-authenticated users directly to /chat
  useEffect(() => {
    let active = true;
    const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
    if (!token) return;
    apiGetMe()
      .then(() => {
        if (active) router.replace('/chat');
      })
      .catch((err: unknown) => {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 401) {
          localStorage.removeItem('access_token');
        }
      });
    return () => {
      active = false;
    };
  }, [router]);

  const focusErrorSummary = () => {
    requestAnimationFrame(() => {
      errorSummaryRef.current?.focus();
    });
  };

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address.';
    }
    if (!password || !password.trim()) {
      errors.password = 'Password is required and cannot be blank.';
    }
    return errors;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorSummary('');

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setErrorSummary('Please correct the highlighted fields before signing in.');
      focusErrorSummary();
      return;
    }

    setLoading(true);
    try {
      const tokens = await apiLogin(email.trim().toLowerCase(), password);
      localStorage.setItem('access_token', tokens.access_token);
      router.push('/chat');
    } catch (err: unknown) {
      setErrorSummary(extractApiError(err, 'Incorrect email or password.'));
      focusErrorSummary();
    } finally {
      setLoading(false);
    }
  }

  const isDark = mounted && theme === 'dark';

  return (
    <div className="min-h-dvh w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Editorial Brand Panel (Desktop) */}
      <section
        aria-label="SciStudio overview"
        className="hidden lg:flex lg:col-span-7 flex-col justify-between border-r border-[var(--border-default)] bg-[var(--bg-surface)] p-12 xl:p-16 relative overflow-hidden"
      >
        {/* Subtle Swiss architectural grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              'linear-gradient(to right, var(--text-primary) 1px, transparent 1px), linear-gradient(to bottom, var(--text-primary) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--primary)] text-[var(--on-primary)]">
            <FlaskConical className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
              SciStudio
            </div>
            <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-secondary)]">
              Academic Research IDE
            </div>
          </div>
        </div>

        <div className="relative z-10 my-12 max-w-xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-secondary)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]" aria-hidden="true" />
            Swiss Modernism Workspace · v2.0
          </div>
          <h1 className="mt-6 font-serif text-4xl xl:text-[42px] font-semibold leading-[1.15] tracking-tight text-[var(--text-primary)]">
            Precision literature synthesis and manuscript authoring.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
            Query your private paper corpus with verifiable citations, draft structured academic
            manuscripts, and inspect agent reasoning in one calm workspace.
          </p>

          <dl className="mt-10 grid grid-cols-1 gap-5 border-t border-[var(--border-default)] pt-8">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3.5">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--secondary)]">
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div>
                    <dt className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</dt>
                    <dd className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {item.description}
                    </dd>
                  </div>
                </div>
              );
            })}
          </dl>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-[var(--border-default)] pt-6 font-mono text-[11px] text-[var(--text-secondary)]">
          <span>SCISTUDIO // AGENTIC RAG WORKSPACE</span>
          <span>WCAG AA · LIGHT &amp; DARK</span>
        </div>
      </section>

      {/* Right Auth Form Panel */}
      <main className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-12">
        <div className="flex items-center justify-between">
          <div className="flex lg:hidden items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary)] text-[var(--on-primary)]">
              <FlaskConical className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <span className="text-sm font-semibold tracking-tight">SciStudio</span>
          </div>
          <div className="hidden lg:block" />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            {isDark ? (
              <Sun className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>
        </div>

        <div className="mx-auto my-auto w-full max-w-sm py-8">
          <div className="mb-7">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--secondary)]">
              Researcher Access
            </p>
            <h2 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              Sign in
            </h2>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Continue to your SciStudio research sessions and library.
            </p>
          </div>

          {errorSummary && (
            <div
              ref={errorSummaryRef}
              role="alert"
              tabIndex={-1}
              className="mb-5 flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3.5 py-3 text-xs font-medium text-[var(--status-danger)] outline-none"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{errorSummary}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <Input
              id="email"
              name="email"
              type="email"
              label="Email"
              autoComplete="email"
              placeholder="researcher@university.edu"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }}
              error={fieldErrors.email}
              required
            />

            <Input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              label="Password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }}
              error={fieldErrors.password}
              required
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              }
            />

            <Button
              id="login-submit-btn"
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={loading}
              rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              className="mt-2"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
            New to SciStudio?{' '}
            <Link
              href="/register"
              className="font-semibold text-[var(--secondary)] hover:underline underline-offset-4"
            >
              Create an account
            </Link>
          </p>
        </div>

        <div className="text-center lg:text-left font-mono text-[11px] text-[var(--text-secondary)]">
          Protected by JWT bearer authentication.
        </div>
      </main>
    </div>
  );
}
