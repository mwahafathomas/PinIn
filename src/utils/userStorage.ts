export interface StoredActiveUser {
  id?: string;
  email?: string;
  name?: string;
  surname?: string;
  isLoggedIn?: boolean;
}

const INVALID_USER_IDS = new Set([
  '',
  'guest',
  'guest_deleted',
  'user_default_id',
  'user_guest',
]);

const LEGACY_UNSCOPED_KEYS = [
  'pinin_cart_items_v1',
  'pinin_saved_delivery_address_v2',
  'pinin_address_book_v2',
  'pinin_orders_history_v1',
  'pinin_has_ever_ordered',
  'pinin_local_refunds_v1',
  'pinin_local_returns_requests_v1',
  'pinin_return_requests_v1',
];

export function normalizeUserKey(rawKey?: string | null): string | null {
  if (!rawKey || typeof rawKey !== 'string') return null;
  const trimmed = rawKey.trim().toLowerCase();
  if (!trimmed || INVALID_USER_IDS.has(trimmed)) return null;
  return trimmed;
}

export function getActiveStoredUser(): StoredActiveUser | null {
  try {
    const raw = localStorage.getItem('user_data');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.isLoggedIn === false) return null;

    const validId = normalizeUserKey(parsed.id);
    const validEmail = normalizeUserKey(parsed.email);
    if (!validId && !validEmail) return null;

    return {
      id: validId ? String(parsed.id).trim() : undefined,
      email: validEmail || undefined,
      name: typeof parsed.name === 'string' ? parsed.name : undefined,
      surname: typeof parsed.surname === 'string' ? parsed.surname : undefined,
      isLoggedIn: true,
    };
  } catch {
    return null;
  }
}

export function getActiveUserStorageKey(): string | null {
  const user = getActiveStoredUser();
  if (!user) return null;
  return normalizeUserKey(user.id) || normalizeUserKey(user.email);
}

export function getUserScopedKey(
  baseKey: string,
  explicitUserKey?: string | null
): string | null {
  const key = normalizeUserKey(explicitUserKey) || getActiveUserStorageKey();
  if (!key) return null;
  return `${baseKey}_${key}`;
}

export function syncStoredUserData(user: StoredActiveUser | null): void {
  try {
    if (!user || user.isLoggedIn === false) {
      localStorage.removeItem('user_data');
      return;
    }
    const validId = normalizeUserKey(user.id);
    const validEmail = normalizeUserKey(user.email);
    if (!validId && !validEmail) {
      localStorage.removeItem('user_data');
      return;
    }
    localStorage.setItem(
      'user_data',
      JSON.stringify({
        ...user,
        isLoggedIn: true,
      })
    );
  } catch {}
}

export function clearLegacyUnscopedUserStorage(): void {
  try {
    for (const key of LEGACY_UNSCOPED_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {}
}
