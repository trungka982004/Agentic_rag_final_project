'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { apiUpdateProfile, apiUploadAvatar } from '@/services/api';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
} from '@/components/ui';
import {
  Camera,
  CheckCircle2,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';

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
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]',
        checked ? 'bg-[var(--primary)]' : 'bg-[var(--border-default)]',
      ].join(' ')}
    >
      <span
        className={[
          'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-5' : 'translate-x-0.5',
        ].join(' ')}
      />
    </button>
  );
}

function readSavedProfilePrefs(): { tags?: string[]; twoFA?: boolean } {
  if (typeof window === 'undefined') return {};
  const saved = window.localStorage.getItem('profile_data');
  if (!saved) return {};
  try {
    return JSON.parse(saved);
  } catch {
    return {};
  }
}

export default function ProfilePage() {
  const { user, refetch } = useAuth();
  const router = useRouter();
  const [twoFA, setTwoFA] = useState<boolean>(() => {
    const prefs = readSavedProfilePrefs();
    return prefs.twoFA !== undefined ? prefs.twoFA : true;
  });
  const [tags, setTags] = useState<string[]>(() => {
    const prefs = readSavedProfilePrefs();
    return Array.isArray(prefs.tags) && prefs.tags.length > 0
      ? prefs.tags
      : ['Artificial Intelligence', 'Natural Language Processing', 'Deep Learning'];
  });
  const [newTagInput, setNewTagInput] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [avatarOverride, setAvatarOverride] = useState<string | null>(null);

  const [formOverrides, setFormOverrides] = useState<{
    name?: string;
    title?: string;
    email?: string;
    org?: string;
    pwCurrent: string;
    pwNew: string;
    pwConfirm: string;
  }>({
    pwCurrent: '',
    pwNew: '',
    pwConfirm: '',
  });

  const avatarUrl = avatarOverride ?? user?.profile?.avatar_url ?? '';
  const formData = {
    name: formOverrides.name ?? user?.profile?.name ?? 'Nguyen Van A',
    title: formOverrides.title ?? user?.profile?.title ?? 'PhD / Associate Professor',
    email: formOverrides.email ?? user?.profile?.email ?? user?.email ?? 'a.nguyen@academic.edu.vn',
    org: formOverrides.org ?? user?.profile?.org ?? 'Institute of Information Technology – VAST',
    pwCurrent: formOverrides.pwCurrent,
    pwNew: formOverrides.pwNew,
    pwConfirm: formOverrides.pwConfirm,
  };

  const setAvatarUrl = (url: string) => setAvatarOverride(url);
  const setFormData = (next: typeof formData) => setFormOverrides(next);

  const handleAddTag = () => {
    const cleaned = newTagInput.trim();
    if (cleaned && !tags.includes(cleaned)) {
      setTags((prev) => [...prev, cleaned]);
    }
    setNewTagInput('');
    setAddingTag(false);
  };

  const handleSave = async () => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await apiUpdateProfile({
        name: formData.name,
        title: formData.title,
        email: formData.email,
        org: formData.org,
        avatar_url: avatarUrl,
      });

      localStorage.setItem(
        'profile_data',
        JSON.stringify({
          tags,
          twoFA,
        })
      );

      if (refetch) {
        await refetch();
      }

      setShowToast(true);
      setTimeout(() => setShowToast(false), 3000);
    } catch (err) {
      console.error(err);
      setErrorMsg('Failed to save profile. Please verify your connection and retry.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    router.push('/settings');
  };

  return (
    <div className="space-y-6 max-w-3xl relative">
      {/* Toast Notification */}
      {showToast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--status-success)] shadow-[var(--shadow-2)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>Profile updated successfully!</span>
        </div>
      )}

      {/* Header */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Personal Information
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Update your academic details, research areas, and security settings.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-[var(--radius-sm)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-4 py-3 text-xs font-medium text-[var(--status-danger)]"
        >
          {errorMsg}
        </div>
      )}

      {/* Profile Identity Card */}
      <Card padding="md">
        <div className="flex items-center gap-4 pb-5 mb-5 border-b border-[var(--border-default)]">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => document.getElementById('avatar-upload-input')?.click()}
              title="Click to change avatar"
              aria-label="Upload profile avatar"
              className="group relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-[var(--primary)] text-xl font-bold text-[var(--on-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Avatar"
                  className="h-full w-full object-cover"
                />
              ) : (
                formData.name.charAt(0).toUpperCase()
              )}
              <span className="absolute inset-0 flex items-center justify-center bg-slate-950/50 opacity-0 group-hover:opacity-100 transition-opacity">
                <Camera className="h-4 w-4 text-white" strokeWidth={1.75} aria-hidden="true" />
              </span>
            </button>
            <span
              aria-hidden="true"
              className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full bg-[var(--status-success)] ring-2 ring-[var(--bg-surface)]"
            />
            <input
              id="avatar-upload-input"
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  try {
                    const res = await apiUploadAvatar(file);
                    setAvatarUrl(res.avatar_url);
                  } catch (err) {
                    console.error(err);
                    setErrorMsg('Failed to upload avatar image.');
                  }
                }
              }}
            />
          </div>

          <div className="min-w-0">
            <div className="text-base font-bold text-[var(--text-primary)] truncate">
              {formData.name}
            </div>
            <div className="mt-1">
              <Badge variant="success" dot>
                ACTIVE
              </Badge>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            id="name"
            label="Full Name"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          />
          <Input
            id="title"
            label="Academic Title / Degree"
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          />
          <Input
            id="email"
            label="Academic Email"
            type="email"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
          />
          <Input
            id="org"
            label="Organization / Institution"
            value={formData.org}
            onChange={(e) => setFormData({ ...formData, org: e.target.value })}
          />

          {/* Research Interest Tags */}
          <div className="sm:col-span-2 space-y-1.5">
            <span className="block text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              Research Areas of Interest
            </span>
            <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 p-2.5 min-h-[44px]">
              {tags.map((tag) => (
                <Badge key={tag} variant="secondary" size="md" className="gap-1.5">
                  <span>{tag}</span>
                  <button
                    type="button"
                    onClick={() => setTags((t) => t.filter((x) => x !== tag))}
                    aria-label={`Remove ${tag}`}
                    className="inline-flex items-center justify-center rounded-full hover:bg-black/10 p-0.5 cursor-pointer"
                  >
                    <X className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                  </button>
                </Badge>
              ))}

              {addingTag ? (
                <div className="inline-flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddTag();
                      if (e.key === 'Escape') {
                        setAddingTag(false);
                        setNewTagInput('');
                      }
                    }}
                    placeholder="e.g. Graph RAG"
                    autoFocus
                    className="h-7 w-36 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                  />
                  <Button variant="primary" size="sm" onClick={handleAddTag}>
                    Add
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  id="add-tag-btn"
                  onClick={() => setAddingTag(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--border-default)] px-2.5 py-1 text-xs font-medium text-[var(--secondary)] hover:border-[var(--secondary)] hover:bg-[var(--primary-fixed)]/40 transition-colors cursor-pointer"
                >
                  <Plus className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                  <span>Add Area</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* Security Section */}
      <Card padding="md">
        <CardHeader className="flex-row items-center gap-2.5">
          <ShieldCheck className="h-4 w-4 text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />
          <CardTitle>Security Settings</CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              id="pwCurrent"
              type="password"
              label="Current Password"
              value={formData.pwCurrent}
              onChange={(e) => setFormData({ ...formData, pwCurrent: e.target.value })}
              placeholder="••••••••••••"
            />
            <Input
              id="pwNew"
              type="password"
              label="New Password"
              value={formData.pwNew}
              onChange={(e) => setFormData({ ...formData, pwNew: e.target.value })}
              placeholder="Enter new password"
            />
            <Input
              id="pwConfirm"
              type="password"
              label="Confirm New Password"
              value={formData.pwConfirm}
              onChange={(e) => setFormData({ ...formData, pwConfirm: e.target.value })}
              placeholder="Confirm password"
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={[
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)]',
                  twoFA
                    ? 'bg-[var(--primary-fixed)] text-[var(--secondary)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]',
                ].join(' ')}
              >
                <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Two-Factor Authentication (2FA)
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  Secure your account using mobile verification codes
                </div>
              </div>
            </div>
            <Switch
              checked={twoFA}
              onChange={setTwoFA}
              label="Toggle Two-Factor Authentication"
            />
          </div>
        </CardContent>
      </Card>

      {/* Action Buttons */}
      <div className="flex items-center justify-end gap-2.5 pt-2">
        <Button variant="outline" id="profile-cancel-btn" onClick={handleCancel}>
          Cancel
        </Button>
        <Button
          variant="primary"
          id="profile-save-btn"
          onClick={handleSave}
          loading={isSaving}
        >
          {isSaving ? 'Saving...' : 'Save Profile'}
        </Button>
      </div>
    </div>
  );
}
