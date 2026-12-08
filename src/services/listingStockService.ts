import { supabase } from '../supabaseClient';
import { FurnitureItem } from '../types/furniture';

/**
 * Record an item as bought in the app (increments bought count locally for history)
 */
export function recordListingAsBought(listingId: string | number, quantity: number = 1) {
  if (!listingId) return;
  const idStr = String(listingId);
  try {
    const currentCount = getListingBoughtCount(idStr);
    const newCount = currentCount + Math.max(1, quantity);
    localStorage.setItem(`pinin_bought_count_${idStr}`, String(newCount));
    localStorage.setItem(`pinin_bought_time_${idStr}`, String(Date.now()));
  } catch {}
}

export function getListingBoughtCount(listingId: string | number): number {
  if (!listingId) return 0;
  try {
    const val = localStorage.getItem(`pinin_bought_count_${String(listingId)}`);
    return val ? Number(val) || 0 : 0;
  } catch {
    return 0;
  }
}

export function getListingBoughtTimestamp(listingId: string | number): number | null {
  if (!listingId) return null;
  try {
    const val = localStorage.getItem(`pinin_bought_time_${String(listingId)}`);
    return val ? Number(val) : null;
  } catch {
    return null;
  }
}

/**
 * Determine if a listing is available for purchase.
 * Changed: item appears as out of stock only when quantity becomes 0 or less in Supabase / item quantity.
 */
export function isListingInStock(item?: Partial<FurnitureItem> | null): boolean {
  if (!item) return true;

  const status = (item.availabilityStatus || '').trim().toLowerCase();
  if (status === 'out of stock' || status === 'unavailable') {
    return false;
  }

  // Check quantity from item properties
  const qty = typeof (item as any).quantity === 'number'
    ? (item as any).quantity
    : typeof item.stockQuantity === 'number'
    ? item.stockQuantity
    : undefined;

  if (qty !== undefined && qty <= 0) {
    return false;
  }

  return true;
}

export function getListingAvailableDate(item?: Partial<FurnitureItem> | null): string {
  if (item?.availableDate && item.availableDate.trim()) {
    return item.availableDate.trim();
  }

  const boughtTime = item?.id ? getListingBoughtTimestamp(item.id) : null;
  const baseTime = boughtTime || Date.now();
  const future = new Date(baseTime + 4 * 24 * 60 * 60 * 1000);

  const day = future.getDate();
  const month = future.toLocaleDateString('en-GB', { month: 'long' });
  const year = future.getFullYear();

  return `${day} ${month} ${year}`;
}

export function getOutOfStockMessage(item?: Partial<FurnitureItem> | null): string {
  const dateStr = getListingAvailableDate(item);
  return `Out of stock, will be available on ${dateStr}`;
}
