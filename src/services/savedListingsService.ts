import { supabase } from '../supabaseClient';
import { snapshotListingImageToOrderBucket } from './storageService';

const LOCAL_SAVED_KEY_PREFIX = 'pinin_saved_posts_';

export function getLocalSavedItemIds(userId: string): string[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_SAVED_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setLocalSavedItemIds(userId: string, itemIds: string[]) {
  try {
    localStorage.setItem(`${LOCAL_SAVED_KEY_PREFIX}${userId}`, JSON.stringify(itemIds));
  } catch {}
}

async function withTimeout<T>(promise: PromiseLike<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  try {
    const result = await Promise.race([Promise.resolve(promise), timeoutPromise]);
    if (timer) clearTimeout(timer);
    return result;
  } catch {
    if (timer) clearTimeout(timer);
    return fallback;
  }
}

export async function fetchUserSavedListingIds(userId: string): Promise<string[]> {
  if (!userId) return [];

  try {
    const query = supabase
      .from('saved_listings')
      .select('listing_id')
      .eq('user_id', userId);

    const { data, error } = await withTimeout(query, 6000, { data: null, error: null } as any);

    if (error || !data || !Array.isArray(data)) {
      return getLocalSavedItemIds(userId);
    }

    const ids = data.map((row: { listing_id: string }) => row.listing_id);
    setLocalSavedItemIds(userId, ids);
    return ids;
  } catch {
    return getLocalSavedItemIds(userId);
  }
}

export async function fetchUserSavedItems(userId: string): Promise<Array<{ listing_id: string; image_url?: string }>> {
  if (!userId) return [];
  try {
    const query = supabase
      .from('saved_items')
      .select('listing_id, image_url')
      .eq('user_id', userId);

    const { data, error } = await withTimeout(query, 6000, { data: null, error: null } as any);

    if (error || !data || !Array.isArray(data) || data.length === 0) {
      const query2 = supabase
        .from('saved_listings')
        .select('listing_id, image_url')
        .eq('user_id', userId);
      const res2 = await withTimeout(query2, 6000, { data: null, error: null } as any);
      if (res2.data && Array.isArray(res2.data) && res2.data.length > 0) {
        return res2.data;
      }
      const localIds = getLocalSavedItemIds(userId);
      return localIds.map((id) => ({
        listing_id: id,
        image_url: localStorage.getItem(`pinin_saved_img_${userId}_${id}`) || undefined,
      }));
    }

    return data;
  } catch {
    const localIds = getLocalSavedItemIds(userId);
    return localIds.map((id) => ({
      listing_id: id,
      image_url: localStorage.getItem(`pinin_saved_img_${userId}_${id}`) || undefined,
    }));
  }
}

export async function saveListingForUser(userId: string, listingId: string): Promise<boolean> {
  if (!userId || !listingId) return false;

  // 1. Snapshot listing image to order-images bucket using saved ID as filename (e.g. Saved 123)
  const savedRowId = `saved_${userId}_${listingId}`;
  const snapshotUrl = await snapshotListingImageToOrderBucket(listingId, savedRowId);

  // 2. Update local cache
  const current = getLocalSavedItemIds(userId);
  if (!current.includes(listingId)) {
    setLocalSavedItemIds(userId, [listingId, ...current]);
  }
  if (snapshotUrl) {
    try {
      localStorage.setItem(`pinin_saved_img_${userId}_${listingId}`, snapshotUrl);
    } catch {}
  }

  // 3. Insert into Supabase `saved_items`, `saved_listings`, `user_saved_items` tables with image_url
  try {
    const rowData = {
      id: `${userId}_${listingId}`,
      user_id: userId,
      listing_id: listingId,
      image_url: snapshotUrl || null,
      created_at: new Date().toISOString(),
    };

    const { error } = await supabase.from('saved_listings').upsert([rowData]);

    try {
      await supabase.from('saved_items').upsert([rowData]);
    } catch {}

    try {
      await supabase.from('user_saved_items').upsert([rowData]);
    } catch {}

    return !error;
  } catch {
    return false;
  }
}

export async function removeSavedListingForUser(userId: string, listingId: string): Promise<boolean> {
  if (!userId || !listingId) return false;

  const current = getLocalSavedItemIds(userId).filter((id) => id !== listingId);
  setLocalSavedItemIds(userId, current);
  try {
    localStorage.removeItem(`pinin_saved_img_${userId}_${listingId}`);
  } catch {}

  try {
    const { error } = await supabase
      .from('saved_listings')
      .delete()
      .eq('user_id', userId)
      .eq('listing_id', listingId);

    try {
      await supabase
        .from('saved_items')
        .delete()
        .eq('user_id', userId)
        .eq('listing_id', listingId);
    } catch {}

    try {
      await supabase
        .from('user_saved_items')
        .delete()
        .eq('user_id', userId)
        .eq('listing_id', listingId);
    } catch {}

    return !error;
  } catch {
    return false;
  }
}
