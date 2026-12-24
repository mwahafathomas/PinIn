import { FurnitureItem } from '../types/furniture';
import { supabase } from '../supabaseClient';
import { snapshotListingImageToOrderBucket } from './storageService';
import {
  getActiveStoredUser,
  getUserScopedKey,
} from '../utils/userStorage';

export interface CartItem {
  id: string; // unique cart entry id
  listingId: string;
  title: string;
  price: number;
  imageUrl: string;
  location: string;
  condition: string;
  sellerName: string;
  sellerId?: string;
  sellerEmail?: string;
  quantity: number;
  addedAt: string;
  size?: string;
}

const CART_STORAGE_BASE_KEY = 'pinin_cart_items_v2';
const GUEST_CART_STORAGE_KEY = 'pinin_cart_items_v2_guest';
const CART_EVENT_NAME = 'pinin_cart_updated';

function getCurrentCartStorageKey(): string {
  return getUserScopedKey(CART_STORAGE_BASE_KEY) || GUEST_CART_STORAGE_KEY;
}

// Helper to get cart from localStorage scoped to the active signed-in user (or guest cart when signed out)
export function getCartItems(): CartItem[] {
  try {
    const storageKey = getCurrentCartStorageKey();
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.filter((item: CartItem) => {
      const key = item?.listingId || item?.id;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  } catch {
    return [];
  }
}

async function resolveActiveCartUser(
  explicitUserId?: string,
  explicitUserEmail?: string
): Promise<{ id: string | null; email: string | null } | null> {
  const stored = getActiveStoredUser();
  let id = explicitUserId || stored?.id || null;
  let email = explicitUserEmail || stored?.email || null;

  if (id === 'guest' || id === 'guest_deleted') {
    id = null;
  }

  if (!id && !email) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.user) {
        id = data.session.user.id || null;
        email = data.session.user.email || null;
      }
    } catch {}
  }

  if (!id && !email) return null;
  return {
    id: id ? String(id).trim() : null,
    email: email ? String(email).trim().toLowerCase() : null,
  };
}

// Sync to Supabase `user_cart_items` table with a durable image snapshot so deleting a listing won't break cart images
async function syncCartItemToSupabase(item: CartItem) {
  try {
    const activeUser = await resolveActiveCartUser();
    if (!activeUser) return;

    const userKeyPart = (activeUser.id || activeUser.email || 'user').replace(/[^a-zA-Z0-9._-]/g, '_');
    const listingKeyPart = (item.listingId || item.id).replace(/[^a-zA-Z0-9._-]/g, '_');
    const snapshotUrl = await snapshotListingImageToOrderBucket(
      item.listingId,
      `cart_${userKeyPart}_${listingKeyPart}`,
      item.imageUrl
    );
    const durableImageUrl = snapshotUrl || item.imageUrl || '';

    // Update local cart item with the durable snapshot URL if it changed
    if (durableImageUrl && durableImageUrl !== item.imageUrl) {
      const current = getCartItems();
      const idx = current.findIndex((c) => c.listingId === item.listingId);
      if (idx > -1) {
        current[idx] = { ...current[idx], imageUrl: durableImageUrl };
        saveCartItems(current);
      }
    }

    const rowPayload = {
      id: item.id,
      user_id: activeUser.id,
      user_email: activeUser.email,
      listing_id: item.listingId,
      title: item.title,
      price: item.price,
      quantity: item.quantity,
      image_url: durableImageUrl || null,
      size: item.size || null,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase.from('user_cart_items').upsert([rowPayload]);
    if (error) {
      console.warn('user_cart_items upsert notice:', error.message);
    }
  } catch (err) {
    console.warn('syncCartItemToSupabase error:', err);
  }
}

// Fetch cart items from Supabase `user_cart_items` table and load item images from it
export async function fetchCartItemsFromSupabase(
  userId?: string,
  userEmail?: string
): Promise<CartItem[]> {
  const localItems = getCartItems();
  const activeUser = await resolveActiveCartUser(userId, userEmail);
  if (!activeUser) return localItems;

  try {
    let rows: any[] | null = null;
    let queryError: any = null;

    if (activeUser.id) {
      const res = await supabase
        .from('user_cart_items')
        .select('*')
        .eq('user_id', activeUser.id)
        .order('updated_at', { ascending: false });
      rows = res.data;
      queryError = res.error;
    }

    if ((!rows || rows.length === 0) && activeUser.email) {
      const resByEmail = await supabase
        .from('user_cart_items')
        .select('*')
        .ilike('user_email', activeUser.email)
        .order('updated_at', { ascending: false });
      if (!resByEmail.error && Array.isArray(resByEmail.data) && resByEmail.data.length > 0) {
        rows = resByEmail.data;
        queryError = null;
      }
    }

    if (queryError || !Array.isArray(rows)) {
      return localItems;
    }

    const localByListingId = new Map<string, CartItem>();
    localItems.forEach((it) => {
      const key = it.listingId || it.id;
      if (key) localByListingId.set(key, it);
    });

    const mergedMap = new Map<string, CartItem>();

    // Populate from `user_cart_items` first so every cart item image loads directly from `user_cart_items.image_url`
    for (const row of rows) {
      const listingId = String(row.listing_id || row.id || '').trim();
      if (!listingId) continue;
      if (mergedMap.has(listingId)) continue;

      const localMatch = localByListingId.get(listingId);
      const dbImageUrl =
        typeof row.image_url === 'string' && row.image_url.trim().length > 0
          ? row.image_url.trim()
          : '';

      mergedMap.set(listingId, {
        id: String(row.id || localMatch?.id || `cart_${listingId}`),
        listingId,
        title: row.title || localMatch?.title || 'Item',
        price: Number(row.price ?? localMatch?.price ?? 0) || 0,
        imageUrl: dbImageUrl || localMatch?.imageUrl || '',
        location: localMatch?.location || 'Gauteng',
        condition: localMatch?.condition || 'Good',
        sellerName: localMatch?.sellerName || 'PinIn Verified Seller',
        sellerId: localMatch?.sellerId,
        sellerEmail: localMatch?.sellerEmail,
        quantity: Math.min(5, Math.max(1, Number(row.quantity ?? localMatch?.quantity ?? 1) || 1)),
        addedAt: row.updated_at || row.created_at || localMatch?.addedAt || new Date().toISOString(),
        size: row.size || localMatch?.size || undefined,
      });
    }

    // Preserve any local-only items not yet synced to Supabase and sync them
    for (const localItem of localItems) {
      const key = localItem.listingId || localItem.id;
      if (!key || mergedMap.has(key)) continue;
      mergedMap.set(key, localItem);
      syncCartItemToSupabase(localItem);
    }

    const mergedItems = Array.from(mergedMap.values());
    saveCartItems(mergedItems);
    return mergedItems;
  } catch (err) {
    console.warn('fetchCartItemsFromSupabase error:', err);
    return localItems;
  }
}

// Notify listeners when auth user changes or cart updates
export function notifyCartChanged(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CART_EVENT_NAME, { detail: getCartItems() }));
    }
  } catch {}
}

// Helper to save cart to localStorage and trigger change event
function saveCartItems(items: CartItem[]): void {
  try {
    const storageKey = getCurrentCartStorageKey();
    localStorage.setItem(storageKey, JSON.stringify(items));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CART_EVENT_NAME, { detail: items }));
    }
  } catch (e) {
    console.warn('Failed to save cart to localStorage:', e);
  }
}

// Merge any items added while signed out into the newly signed-in user's cart
export function mergeGuestCartIntoUserCart(): void {
  try {
    const userKey = getUserScopedKey(CART_STORAGE_BASE_KEY);
    if (!userKey) return;

    const guestRaw = localStorage.getItem(GUEST_CART_STORAGE_KEY);
    if (!guestRaw) return;

    const guestItems: CartItem[] = JSON.parse(guestRaw);
    if (!Array.isArray(guestItems) || guestItems.length === 0) {
      localStorage.removeItem(GUEST_CART_STORAGE_KEY);
      return;
    }

    const userRaw = localStorage.getItem(userKey);
    const userItems: CartItem[] = userRaw ? JSON.parse(userRaw) : [];
    const merged = Array.isArray(userItems) ? [...userItems] : [];

    for (const guestItem of guestItems) {
      const existingIndex = merged.findIndex(
        (c) => c.listingId === guestItem.listingId
      );
      if (existingIndex > -1) {
        merged[existingIndex].quantity = Math.min(5, merged[existingIndex].quantity + (guestItem.quantity || 1));
        if (guestItem.size) {
          merged[existingIndex].size = guestItem.size;
        }
        syncCartItemToSupabase(merged[existingIndex]);
      } else {
        merged.push(guestItem);
        syncCartItemToSupabase(guestItem);
      }
    }

    localStorage.setItem(userKey, JSON.stringify(merged));
    localStorage.removeItem(GUEST_CART_STORAGE_KEY);
    notifyCartChanged();
  } catch {
    // Ignore merge errors
  }
}

// Add item to cart (if already in cart with same size, increment quantity - max 5)
// Allowed for both signed-in users and guests
export function addToCart(item: FurnitureItem, quantity: number = 1, size?: string): CartItem[] {
  const current = getCartItems();
  const selectedSize = size || item.itemSize || (item as any).size || undefined;
  const existingIndex = current.findIndex(
    (c) => c.listingId === item.id && (!selectedSize || c.size === selectedSize)
  );

  let targetItem: CartItem;
  if (existingIndex > -1) {
    current[existingIndex].quantity = Math.min(5, current[existingIndex].quantity + quantity);
    if (selectedSize) {
      current[existingIndex].size = selectedSize;
    }
    targetItem = current[existingIndex];
  } else {
    const newItem: CartItem = {
      id: `cart_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      listingId: item.id,
      title: item.title,
      price: Number(item.price) || 0,
      imageUrl: item.imageUrl,
      location: item.location || 'Gauteng',
      condition: item.condition || 'Good',
      sellerName: item.seller?.name || 'PinIn Verified Seller',
      sellerId: item.seller?.id || (item as any).userId,
      sellerEmail: (item.seller as any)?.email,
      quantity: Math.min(5, Math.max(1, quantity)),
      addedAt: new Date().toISOString(),
      size: selectedSize,
    };
    current.push(newItem);
    targetItem = newItem;
  }

  saveCartItems(current);
  syncCartItemToSupabase(targetItem);
  return current;
}

// Remove item from cart
export function removeFromCart(listingId: string): CartItem[] {
  const current = getCartItems();
  const updated = current.filter((c) => c.listingId !== listingId);
  saveCartItems(updated);
  resolveActiveCartUser()
    .then((activeUser) => {
      if (!activeUser) return;
      if (activeUser.id) {
        supabase
          .from('user_cart_items')
          .delete()
          .eq('listing_id', listingId)
          .eq('user_id', activeUser.id)
          .then();
      } else if (activeUser.email) {
        supabase
          .from('user_cart_items')
          .delete()
          .eq('listing_id', listingId)
          .ilike('user_email', activeUser.email)
          .then();
      }
    })
    .catch(() => {});
  return updated;
}

// Update item quantity (capped at max 5)
export function updateCartQuantity(listingId: string, quantity: number): CartItem[] {
  const current = getCartItems();
  if (quantity <= 0) {
    return removeFromCart(listingId);
  }
  const item = current.find((c) => c.listingId === listingId);
  if (item) {
    item.quantity = Math.min(5, Math.max(1, quantity));
    saveCartItems(current);
    syncCartItemToSupabase(item);
  }
  return current;
}

// Clear all items in cart
export function clearCart(): void {
  saveCartItems([]);
}

// Get total item count in cart
export function getCartCount(): number {
  const items = getCartItems();
  return items.reduce((acc, item) => acc + (item.quantity || 1), 0);
}

// Get cart subtotal in Rand (ZAR)
export function getCartSubtotal(): number {
  const items = getCartItems();
  return items.reduce((acc, item) => acc + (item.price || 0) * (item.quantity || 1), 0);
}

// Subscribe to cart updates
export function subscribeToCart(callback: (items: CartItem[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handler = (e: Event) => {
    const custom = e as CustomEvent<CartItem[]>;
    callback(custom.detail || getCartItems());
  };

  window.addEventListener(CART_EVENT_NAME, handler);
  // initial call
  callback(getCartItems());

  return () => {
    window.removeEventListener(CART_EVENT_NAME, handler);
  };
}
