'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FlaskConical,
  Moon,
  Sun,
} from 'lucide-react';
import { apiGetMe, apiLogin, apiRegister, extractApiError } from '@/services/api';
import { useTheme } from '@/lib/theme';
import { Button, Input } from '@/components/ui';

interface FieldErrors {
  email?: string;
  password?: string;
  confirm?: string;
}

const ONBOARDING_STEPS = [
  'Upload and index your PDF papers into a private vector library.',
  'Run multi-step Agentic RAG queries with verifiable page citations.',
  'Draft and export LaTeX / BibTeX manuscripts directly from Studio.',
];

export default function RegisterPage() {
  const router = useRouter();
  const { theme, toggleTheme, mounted } = useTheme();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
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
      errors.password = 'Password cannot be empty or whitespace only.';
    } else if (password.trim().length < 6) {
      errors.password = 'Password must be at least 6 non-whitespace characters.';
    } else if (new TextEncoder().encode(password).length > 72) {
      errors.password = 'Password must not exceed 72 bytes.';
    }
    if (!confirm) {
      errors.confirm = 'Please confirm your password.';
    } else if (password !== confirm) {
      errors.confirm = 'Confirm password does not match.';
    }
    return errors;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorSummary('');

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setErrorSummary('Please fix the highlighted fields to create your account.');
      focusErrorSummary();
      return;
    }

    setLoading(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      await apiRegister(normalizedEmail, password);
      const tokens = await apiLogin(normalizedEmail, password);
      localStorage.setItem('access_token', tokens.access_token);
      router.push('/chat');
    } catch (err: unknown) {
      setErrorSummary(
        extractApiError(err, 'Registration failed. Email might already be in use.')
      );
      focusErrorSummary();
    } finally {
      setLoading(false);
    }
  }

  const isDark = mounted && theme === 'dark';

  return (
    <div className="min-h-dvh w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Editorial Panel (Desktop) */}
      <section
        aria-label="SciStudio workspace introduction"
        className="hidden lg:flex lg:col-span-7 flex-col justify-between border-r border-[var(--border-default)] bg-[var(--bg-surface)] p-12 xl:p-16 relative overflow-hidden"
      >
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
            New Researcher Onboarding
          </div>
          <h1 className="mt-6 font-serif text-4xl xl:text-[42px] font-semibold leading-[1.15] tracking-tight text-[var(--text-primary)]">
            Build your verified research knowledge base in minutes.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
            Create your SciStudio workspace to organize papers, run agentic literature reviews, and
            author publication-ready manuscripts.
          </p>

          <ul className="mt-10 flex flex-col gap-4 border-t border-[var(--border-default)] pt-8">
            {ONBOARDING_STEPS.map((step) => (
              <li key={step} className="flex items-start gap-3 text-sm text-[var(--text-primary)]">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-success)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-[var(--border-default)] pt-6 font-mono text-[11px] text-[var(--text-secondary)]">
          <span>SCISTUDIO // AGENTIC RAG WORKSPACE</span>
          <span>PRIVATE CORPUS · BIBTEX EXPORT</span>
        </div>
      </section>

      {/* Right Form Panel */}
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
              Create Workspace
            </p>
            <h2 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              Create account
            </h2>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Start your academic research workspace with SciStudio.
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
              id="reg-email"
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
              id="reg-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              label="Password"
              hint="Minimum 6 characters."
              autoComplete="new-password"
              placeholder="Create a password"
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

            <Input
              id="reg-confirm"
              name="confirm"
              type={showConfirm ? 'text' : 'password'}
              label="Confirm Password"
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={confirm}
              onChange={(e) => {
                setConfirm(e.target.value);
                if (fieldErrors.confirm) setFieldErrors((prev) => ({ ...prev, confirm: undefined }));
              }}
              error={fieldErrors.confirm}
              required
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  aria-pressed={showConfirm}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  {showConfirm ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              }
            />

            <Button
              id="register-submit-btn"
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={loading}
              rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              className="mt-2"
            >
              {loading ? 'Creating account...' : 'Create Account'}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
            Already have an account?{' '}
            <Link
              href="/login"
              className="font-semibold text-[var(--secondary)] hover:underline underline-offset-4"
            >
              Sign in
            </Link>
          </p>
        </div>

        <div className="text-center lg:text-left font-mono text-[11px] text-[var(--text-secondary)]">
          By registering, you initialize a private SciStudio library.
        </div>
      </main>
    </div>
  );
}
