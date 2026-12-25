'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiGetMe } from '@/services/api';
import type { User } from '@/types';

const USER_SCOPED_STORAGE_KEYS = [
  'access_token',
  'profile_data',
  'active_domain',
  'custom_domains',
  'saved_snippets',
  'academic_integrations',
];

const PRESERVED_STORAGE_KEYS = new Set(['scistudio_theme']);

/**
 * Clear all user-scoped localStorage entries on logout to prevent cross-user data leaks (H-04),
 * while preserving device-level UI preferences like light/dark theme.
 */
export function clearUserScopedStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of USER_SCOPED_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (
        key &&
        !PRESERVED_STORAGE_KEYS.has(key) &&
        (key.startsWith('scistudio_') || key.startsWith('user_'))
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const fetchMe = useCallback(async () => {
    const token = localStorage.getItem('access_token');
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const me = await apiGetMe();
      setUser(me);
      setAuthError(null);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      // H-06: Only clear credentials & treat as signed-out on HTTP 401, NOT on 500/network/timeout
      if (status === 401) {
        clearUserScopedStorage();
        setUser(null);
      } else {
        setAuthError('Unable to reach server. Please retry.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('access_token');
    if (!token) {
      Promise.resolve().then(() => {
        if (active) setLoading(false);
      });
      return () => {
        active = false;
      };
    }
    apiGetMe()
      .then((me) => {
        if (active) {
          setUser(me);
          setAuthError(null);
        }
      })
      .catch((err: unknown) => {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 401) {
          clearUserScopedStorage();
          if (active) setUser(null);
        } else if (active) {
          setAuthError('Unable to reach server. Please retry.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const logout = useCallback(() => {
    clearUserScopedStorage();
    setUser(null);
    window.location.href = '/login';
  }, []);

  return { user, loading, authError, logout, refetch: fetchMe };
}
