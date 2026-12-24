import { supabase } from '../supabaseClient';
import { DeliveryAddress } from '../types/furniture';
import { getActiveStoredUser, getUserScopedKey } from '../utils/userStorage';

export const SAVED_ADDRESS_KEY = 'pinin_saved_delivery_address_v3';
export const ADDRESS_BOOK_KEY = 'pinin_address_book_v3';
const ADDRESS_SYNC_TS_KEY = 'pinin_address_sync_ts_v1';

// Cache synced data in localStorage for 12 hours to avoid unnecessary Supabase egress
const SYNC_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

// In-memory session cache keyed by normalized user email
const sessionAddressCache = new Map<string, DeliveryAddress[]>();
// Deduplicate concurrent fetches for the same user
const inFlightFetches = new Map<string, Promise<DeliveryAddress[]>>();

function resolveUserEmail(explicitEmail?: string | null): string | null {
  const raw = explicitEmail || getActiveStoredUser()?.email || '';
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || !trimmed.includes('@')) return null;
  return trimmed;
}

function getScopedKey(baseKey: string, explicitUserKey?: string | null): string | null {
  return getUserScopedKey(baseKey, explicitUserKey);
}

function isSameAddress(a: DeliveryAddress, b: DeliveryAddress): boolean {
  return (
    (a.streetAddressLine1 || '').toLowerCase().trim() === (b.streetAddressLine1 || '').toLowerCase().trim() &&
    (a.postalCode || '').trim() === (b.postalCode || '').trim()
  );
}

function isSameAddressStrict(a: DeliveryAddress, b: DeliveryAddress): boolean {
  return (
    isSameAddress(a, b) &&
    (a.recipientName || '').toLowerCase().trim() === (b.recipientName || '').toLowerCase().trim()
  );
}

export function getLocalSavedDeliveryAddress(explicitUserKey?: string | null): DeliveryAddress | null {
  try {
    const key = getScopedKey(SAVED_ADDRESS_KEY, explicitUserKey);
    if (!key) return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function getLocalAllSavedAddresses(explicitUserKey?: string | null): DeliveryAddress[] {
  try {
    const bookKey = getScopedKey(ADDRESS_BOOK_KEY, explicitUserKey);
    if (!bookKey) return [];
    const raw = localStorage.getItem(bookKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(0, 3);
    }
    const single = getLocalSavedDeliveryAddress(explicitUserKey);
    return single ? [single] : [];
  } catch {
    return [];
  }
}

export function writeLocalAllAddresses(list: DeliveryAddress[], explicitUserKey?: string | null): void {
  try {
    const savedKey = getScopedKey(SAVED_ADDRESS_KEY, explicitUserKey);
    const bookKey = getScopedKey(ADDRESS_BOOK_KEY, explicitUserKey);
    if (!savedKey || !bookKey) return;

    const capped = list.slice(0, 3);
    localStorage.setItem(bookKey, JSON.stringify(capped));
    if (capped.length > 0) {
      localStorage.setItem(savedKey, JSON.stringify(capped[0]));
    } else {
      localStorage.removeItem(savedKey);
    }
  } catch (e) {
    console.warn('Failed to write delivery addresses to localStorage:', e);
  }
}

function markSyncedNow(email: string): void {
  try {
    localStorage.setItem(`${ADDRESS_SYNC_TS_KEY}_${email}`, String(Date.now()));
  } catch {}
}

function isLocalSyncFresh(email: string): boolean {
  try {
    const raw = localStorage.getItem(`${ADDRESS_SYNC_TS_KEY}_${email}`);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < SYNC_CACHE_TTL_MS;
  } catch {
    return false;
  }
}

function mapRowToDeliveryAddress(row: any): DeliveryAddress {
  return {
    recipientName: row.recipient_name || '',
    recipientPhone: row.recipient_phone || '',
    streetAddressLine1: row.street_address_line1 || '',
    streetAddressLine2: row.street_address_line2 || '',
    streetAddressLine3: row.street_address_line3 || undefined,
    cityTown: row.city_town || '',
    province: row.province || 'Gauteng',
    postalCode: row.postal_code || '',
    deliveryInstructions: row.delivery_instructions || '',
  };
}

export function syncLocalAllAddresses(
  list: DeliveryAddress[],
  explicitEmail?: string | null
): void {
  const capped = list.slice(0, 3);
  writeLocalAllAddresses(capped);
  const email = resolveUserEmail(explicitEmail);
  if (email) {
    sessionAddressCache.set(email, capped);
    markSyncedNow(email);
  }
}

function hasEverSyncedBefore(email: string): boolean {
  try {
    return Boolean(localStorage.getItem(`${ADDRESS_SYNC_TS_KEY}_${email}`));
  } catch {
    return false;
  }
}

/**
 * Loads the user's delivery addresses from Supabase `user_delivery_addresses`
 * with aggressive client-side caching to keep Supabase egress near zero:
 * - Instant return from in-memory session cache if already loaded this session.
 * - Instant return from localStorage if already synced within TTL.
 * - Otherwise fetches at most 3 rows with explicit minimal columns once.
 */
export async function loadUserDeliveryAddresses(
  explicitEmail?: string | null,
  options?: { forceRefresh?: boolean }
): Promise<DeliveryAddress[]> {
  const email = resolveUserEmail(explicitEmail);
  if (!email) {
    return [];
  }

  // 1. In-memory session cache (0 Supabase egress)
  if (!options?.forceRefresh && sessionAddressCache.has(email)) {
    return sessionAddressCache.get(email) || [];
  }

  // 2. Fresh localStorage cache (0 Supabase egress across reloads within TTL)
  if (!options?.forceRefresh && isLocalSyncFresh(email)) {
    const localList = getLocalAllSavedAddresses();
    sessionAddressCache.set(email, localList);
    return localList;
  }

  // 3. Deduplicate concurrent calls
  const existingFlight = inFlightFetches.get(email);
  if (existingFlight) {
    return existingFlight;
  }

  const syncedPreviously = hasEverSyncedBefore(email);

  const fetchPromise = (async (): Promise<DeliveryAddress[]> => {
    try {
      const { data, error } = await supabase
        .from('user_delivery_addresses')
        .select(
          'recipient_name,recipient_phone,street_address_line1,street_address_line2,street_address_line3,city_town,province,postal_code,delivery_instructions'
        )
        .eq('user_email', email)
        .order('created_at', { ascending: false })
        .limit(3);

      if (error) {
        console.warn('Could not load user_delivery_addresses from Supabase:', error.message);
        const fallback = getLocalAllSavedAddresses();
        sessionAddressCache.set(email, fallback);
        return fallback;
      }

      const deduped: DeliveryAddress[] = [];
      for (const row of data || []) {
        const mapped = mapRowToDeliveryAddress(row);
        if (!mapped.streetAddressLine1) continue;
        if (!deduped.some((existing) => isSameAddress(existing, mapped))) {
          deduped.push(mapped);
        }
        if (deduped.length >= 3) break;
      }

      // If this device has pre-existing local addresses from before Supabase sync existed,
      // preserve them and push them up once so the user does not lose their saved address.
      if (deduped.length === 0 && !syncedPreviously) {
        const existingLocal = getLocalAllSavedAddresses();
        if (existingLocal.length > 0) {
          sessionAddressCache.set(email, existingLocal);
          markSyncedNow(email);
          for (const addr of [...existingLocal].reverse()) {
            saveUserDeliveryAddress(addr, email);
          }
          return existingLocal;
        }
      }

      sessionAddressCache.set(email, deduped);
      writeLocalAllAddresses(deduped);
      markSyncedNow(email);
      return deduped;
    } catch (err) {
      console.warn('Error fetching user_delivery_addresses:', err);
      const fallback = getLocalAllSavedAddresses();
      sessionAddressCache.set(email, fallback);
      return fallback;
    } finally {
      inFlightFetches.delete(email);
    }
  })();

  inFlightFetches.set(email, fetchPromise);
  return fetchPromise;
}

/**
 * Saves/updates a delivery address locally and persists it to Supabase `user_delivery_addresses`.
 * Uses return=minimal writes (no `.select()`) so write operations add 0 bytes of response egress.
 */
export function saveUserDeliveryAddress(
  address: DeliveryAddress,
  explicitEmail?: string | null
): DeliveryAddress[] {
  const existing = getLocalAllSavedAddresses();
  const filtered = existing.filter((a) => !isSameAddress(a, address));
  const updated = [address, ...filtered].slice(0, 3);

  writeLocalAllAddresses(updated);

  const email = resolveUserEmail(explicitEmail);
  if (email) {
    sessionAddressCache.set(email, updated);
    markSyncedNow(email);

    // Sync to Supabase in the background (minimal response, 0 read egress)
    void (async () => {
      try {
        await supabase
          .from('user_delivery_addresses')
          .delete()
          .eq('user_email', email)
          .eq('street_address_line1', address.streetAddressLine1.trim())
          .eq('postal_code', address.postalCode.trim());

        const { error } = await supabase.from('user_delivery_addresses').insert([
          {
            user_email: email,
            recipient_name: address.recipientName.trim(),
            recipient_phone: address.recipientPhone.trim(),
            street_address_line1: address.streetAddressLine1.trim(),
            street_address_line2: address.streetAddressLine2.trim(),
            street_address_line3: address.streetAddressLine3?.trim() || null,
            city_town: address.cityTown.trim(),
            province: address.province.trim() || 'Gauteng',
            postal_code: address.postalCode.trim(),
            delivery_instructions: address.deliveryInstructions.trim(),
            created_at: new Date().toISOString(),
          },
        ]);

        if (error) {
          console.warn('Failed to save delivery address to Supabase:', error.message);
        }
      } catch (err) {
        console.warn('Exception saving delivery address to Supabase:', err);
      }
    })();
  }

  return updated;
}

/**
 * Deletes a delivery address locally and removes it from Supabase `user_delivery_addresses`.
 * Uses minimal write (no `.select()`) for 0 bytes of response egress.
 */
export function deleteUserDeliveryAddress(
  target: DeliveryAddress,
  explicitEmail?: string | null
): DeliveryAddress[] {
  const updated = getLocalAllSavedAddresses().filter((a) => !isSameAddressStrict(a, target));
  writeLocalAllAddresses(updated);

  const email = resolveUserEmail(explicitEmail);
  if (email) {
    sessionAddressCache.set(email, updated);
    markSyncedNow(email);

    void (async () => {
      try {
        const { error } = await supabase
          .from('user_delivery_addresses')
          .delete()
          .eq('user_email', email)
          .eq('street_address_line1', (target.streetAddressLine1 || '').trim())
          .eq('postal_code', (target.postalCode || '').trim());

        if (error) {
          console.warn('Failed to delete delivery address from Supabase:', error.message);
        }
      } catch (err) {
        console.warn('Exception deleting delivery address from Supabase:', err);
      }
    })();
  }

  return updated;
}
