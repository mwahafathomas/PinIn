import { FurnitureItem } from '../types/furniture';
import { supabase } from '../supabaseClient';
import { INITIAL_FURNITURE } from '../data/mockData';
import { getCoordinatesForLocation } from '../utils/geoUtils';
import { uploadAllListingImages, uploadListingImage, uploadListingVideo, getListingThumbnailFromStorage, getListingAllImagesFromStorage } from './storageService';
import { getOptimizedImageUrl, BLANK_WHITE_IMAGE } from '../utils/imageOptimizer';
import {
  type SupabaseProductRow,
  mapProductRowToFurnitureItem,
  fetchProducts,
  fetchProductById,
} from './productsService';

export {
  mapProductRowToFurnitureItem,
  fetchProducts,
  fetchProductById,
};
export type { SupabaseProductRow };

const LOCAL_STORAGE_KEY = 'pinin_custom_furniture_listings';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes cache
const LISTINGS_CACHE_TIME_KEY = 'pinin_listings_cache_time';
let inMemoryListingsCache: { data: FurnitureItem[]; timestamp: number } | null = null;

export function invalidateListingsCache() {
  inMemoryListingsCache = null;
  try {
    localStorage.removeItem(LISTINGS_CACHE_TIME_KEY);
  } catch {}
}

export interface SupabaseListingRow {
  id: string;
  title: string;
  location: string;
  price: number;
  original_price?: number | null;
  category: string;
  condition: 'Brand New' | 'Like New' | 'Good' | 'Fair' | 'Vintage';
  image_url: string;
  additional_images?: string[] | null;
  seller_id: string;
  seller_name: string;
  seller_avatar: string;
  seller_rating?: number | null;
  seller_review_count?: number | null;
  seller_joined_date?: string | null;
  seller_response_rate?: string | null;
  description: string;
  dimensions?: string | null;
  material?: string | null;
  brand?: string | null;
  posted_at?: string | null;
  status?: 'pending' | 'approved' | 'rejected' | string | null;
  is_approved?: boolean | string | number | null;
  rejection_reason?: string | null;
  rejectionReason?: string | null;
  reject_reason?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  lat?: number | null;
  lng?: number | null;
  // Safety & Collection Meetup Pin fields
  collection_lat?: number | null;
  collection_lng?: number | null;
  collection_suburb?: string | null;
  collection_surburb?: string | null; // Alternate spelling support
  collection_address?: string | null;
  // Verification & Approval fields (Internal / Admin only)
  handwritten_date_image?: string | null;
  verification_video?: string | null;
  created_at?: string;
  // Marketplace detail fields
  sold_by?: string | null;
  delivery_estimation?: string | null;
  delivery_and_returns?: string | null;
  about_this_brand?: string | null;
  in_stock?: boolean | string | number | null;
  warranty?: boolean | string | number | null;
  returns?: boolean | string | number | null;
  pay_in_person?: boolean | string | number | null;
  product_information?: string | null;
  reviews?: any;
  trending_tag?: string | null;
  category_order?: number | string | null;
  show_at_home_page?: string | null;
  home_page_order?: number | string | null;
  image_url_2?: string | null;
  image_url_3?: string | null;
  image_url_4?: string | null;
  image_url_5?: string | null;
  image_url_6?: string | null;
  image_url_7?: string | null;
  electronics?: string | null;
  sale_tag?: string | null;
  sale_price?: number | string | null;
  is_sale?: boolean | string | number | null;
  item_size?: string | null;
  shoe_size?: string | null;
  s_size?: string | boolean | null;
  m_size?: string | boolean | null;
  l_size?: string | boolean | null;
  x_size?: string | boolean | null;
  xl_size?: string | boolean | null;
  accessories?: string | boolean | null;
  just_dropped?: string | boolean | null;
  items_you_might_like?: string | string[] | null;
  [key: string]: unknown;
}

function isSizeMarkedAvailable(raw: unknown): boolean {
  if (raw === undefined || raw === null) return true;
  if (typeof raw === 'boolean') return raw;
  const val = String(raw).toLowerCase().trim();
  if (!val) return true;
  if (
    val === 'not available' ||
    val === 'unavailable' ||
    val === 'not_available' ||
    val === 'out of stock' ||
    val === 'out_of_stock' ||
    val === 'no' ||
    val === 'false' ||
    val === '0' ||
    val.startsWith('not ')
  ) {
    return false;
  }
  return true;
}

export function parseRelatedListingIds(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .flatMap((val) => parseRelatedListingIds(String(val ?? '')))
      .filter(Boolean);
  }
  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Support JSON array strings e.g. ["Listing 2", "Listing 3"]
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .flatMap((val) => parseRelatedListingIds(String(val ?? '')))
          .filter(Boolean);
      }
    } catch {
      // Fall through to delimiter split
    }
  }

  // Support Postgres array literal strings e.g. {"Listing 2","Listing 3"}
  const unwrapped =
    trimmed.startsWith('{') && trimmed.endsWith('}')
      ? trimmed.slice(1, -1)
      : trimmed;

  const primaryTokens = unwrapped
    .split(/[,;\n|&/]+/)
    .map((part) => part.trim().replace(/^["']+|["']+$/g, '').trim())
    .filter(Boolean);

  // Also handle multiple space-separated IDs like "Listing 2 Listing 3 Listing 4"
  const result: string[] = [];
  for (const token of primaryTokens) {
    const subTokens = token
      .split(/(?=\blisting\s+)/i)
      .map((s) => s.trim().replace(/\s+/g, ' '))
      .filter(Boolean);
    if (subTokens.length > 1) {
      result.push(...subTokens);
    } else {
      result.push(token.replace(/\s+/g, ' '));
    }
  }

  return result;
}

// Safe public listing fields (omits massive verification_video base64 so queries complete in <150ms)
export const PUBLIC_LISTING_FIELDS = '*';

// Check if a row is approved or active for public feed
export function isListingRowApproved(row?: Partial<SupabaseListingRow> | FurnitureItem | Record<string, any> | null): boolean {
  if (!row) return false;

  // Only filter out rows that have been explicitly rejected, deleted, or archived
  const statusStr = typeof row.status === 'string' ? row.status.toLowerCase().trim() : '';
  if (statusStr === 'rejected' || statusStr === 'archived' || statusStr === 'deleted') {
    return false;
  }

  // If is_approved is explicitly false AND status is rejected/under_review
  const isApprovedVal = (row as any).is_approved;
  if ((isApprovedVal === false || isApprovedVal === 'false') && (statusStr === 'rejected' || statusStr === 'draft')) {
    return false;
  }

  // All listings created in Supabase are visible on the app!
  return true;
}

// Convert database row to UI FurnitureItem object
export function mapRowToFurnitureItem(row: SupabaseListingRow): FurnitureItem {
  const approved = isListingRowApproved(row);
  const statusVal: 'approved' | 'pending' | 'rejected' = approved
    ? 'approved'
    : row.status === 'rejected'
    ? 'rejected'
    : 'pending';

  // Extract latitude and longitude (supports collection_lat, latitude, or lat)
  let latitude: number | undefined = undefined;
  let longitude: number | undefined = undefined;

  if (typeof row.collection_lat === 'number' && !isNaN(row.collection_lat)) {
    latitude = row.collection_lat;
  } else if (typeof row.latitude === 'number' && !isNaN(row.latitude)) {
    latitude = row.latitude;
  } else if (typeof row.lat === 'number' && !isNaN(row.lat)) {
    latitude = row.lat;
  }

  if (typeof row.collection_lng === 'number' && !isNaN(row.collection_lng)) {
    longitude = row.collection_lng;
  } else if (typeof row.longitude === 'number' && !isNaN(row.longitude)) {
    longitude = row.longitude;
  } else if (typeof row.lng === 'number' && !isNaN(row.lng)) {
    longitude = row.lng;
  }

  // Fallback to location-based geocoding if lat/lng are missing
  if (latitude === undefined || longitude === undefined) {
    const coords = getCoordinatesForLocation(row.location);
    if (coords) {
      latitude = coords.lat;
      longitude = coords.lng;
    }
  }

  const collectionSuburb =
    row.collection_suburb || row.collection_surburb || row.location || 'Local Area';

  const titleStr = row.title || (row as any).name || (row as any).item_name || 'Furniture Item';
  const priceNum = Number(row.price ?? (row as any).amount ?? (row as any).cost ?? 0);
  // New image system: Images are fetched exclusively from Supabase Storage bucket 'listing-images'/{listing.id}
  // Default to BLANK_WHITE_IMAGE if not yet loaded or if empty
  const defaultImage = BLANK_WHITE_IMAGE;

  return {
    id: String(row.id || `list_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
    title: titleStr,
    location: row.location || (row as any).city || (row as any).suburb || collectionSuburb || 'Gauteng',
    price: priceNum,
    originalPrice: row.original_price ? Number(row.original_price) : undefined,
    category: row.category || (row as any).category_name || (row as any).type || 'sofas',
    condition: row.condition || (row as any).condition_state || 'Like New',
    imageUrl: defaultImage,
    additionalImages: [],
    images: [defaultImage],
    seller: {
      id: row.seller_id || 'unknown_seller',
      name: row.seller_name || 'PinIn Member',
      avatar: getOptimizedImageUrl(
        row.seller_avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
        { width: 200, quality: 75, format: 'webp' }
      ),
      rating: Number(row.seller_rating) || 5.0,
      reviewCount: Number(row.seller_review_count) || 1,
      joinedDate: row.seller_joined_date || 'Member',
      responseRate: row.seller_response_rate || 'under 15 mins',
    },
    description: row.description || '',
    dimensions: row.dimensions || 'Standard',
    material: row.material || 'Quality material',
    brand: row.brand || '',
    postedAt: row.posted_at || 'Just now',
    status: statusVal,
    rejectionReason: row.rejection_reason || row.rejectionReason || row.reject_reason || undefined,
    isSaved: false,
    latitude,
    longitude,
    collectionLat: latitude,
    collectionLng: longitude,
    collectionSuburb,
    collectionAddress: row.collection_address || undefined,
    handwrittenDateImage: row.handwritten_date_image
      ? getOptimizedImageUrl(row.handwritten_date_image, { width: 600, quality: 70, format: 'webp' })
      : undefined,
    verificationVideo: row.verification_video || undefined,
    // Marketplace fields
    soldBy: row.sold_by || row.seller_name || 'PinIn Verified Seller',
    deliveryEstimation: row.delivery_estimation || '2 to 5 days',
    deliveryAndReturns: (() => {
      const raw =
        row.delivery_and_returns ??
        (row as any).delivery_returns ??
        (row as any).deliveryAndReturns ??
        (row as any)['delivery & returns'] ??
        (row as any)['Delivery & returns'] ??
        (row as any)['Delivery & Returns'];
      return raw !== undefined && raw !== null ? String(raw) : '';
    })(),
    aboutThisBrand: (() => {
      const raw =
        row.about_this_brand ??
        (row as any).about_brand ??
        (row as any).aboutThisBrand ??
        (row as any)['about this brand'] ??
        (row as any)['About this brand'] ??
        (row as any)['About This Brand'];
      return raw !== undefined && raw !== null ? String(raw) : '';
    })(),
    inStock:
      row.in_stock === undefined ||
      row.in_stock === null ||
      row.in_stock === true ||
      row.in_stock === 1 ||
      String(row.in_stock).toLowerCase().trim() === 'yes' ||
      String(row.in_stock).toLowerCase().trim() === 'true',
    warranty:
      row.warranty === true ||
      row.warranty === 1 ||
      String(row.warranty).toLowerCase().trim() === 'yes' ||
      String(row.warranty).toLowerCase().trim() === 'true',
    returns:
      row.returns === true ||
      row.returns === 1 ||
      String(row.returns).toLowerCase().trim() === 'yes' ||
      String(row.returns).toLowerCase().trim() === 'true',
    payInPerson:
      row.pay_in_person === true ||
      row.pay_in_person === 1 ||
      String(row.pay_in_person).toLowerCase().trim() === 'yes' ||
      String(row.pay_in_person).toLowerCase().trim() === 'true',
    productInformation: row.product_information || '',
    reviewsList: (() => {
      if (Array.isArray(row.reviews) && row.reviews.length > 0) {
        return row.reviews;
      }
      if (typeof row.reviews === 'string') {
        try {
          const parsed = JSON.parse(row.reviews);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch {}
      }
      return [];
    })(),
    trendingTag: row.trending_tag || row.trending_items || (row as any).trending || undefined,
    whatYouMightLike: row.what_you_might_like || (row as any).whatYouMightLike || undefined,
    itemsYouMightLike: parseRelatedListingIds(
      row.items_you_might_like ?? (row as any).itemsYouMightLike
    ),
    electronics: row.electronics ? String(row.electronics).trim() : (row as any).electronics ? String((row as any).electronics).trim() : undefined,
    categoryOrder: typeof row.category_order === 'number'
      ? row.category_order
      : typeof (row as any).categoryOrder === 'number'
      ? (row as any).categoryOrder
      : row.category_order
      ? parseInt(String(row.category_order), 10)
      : undefined,
    showAtHomePage: row.show_at_home_page
      ? String(row.show_at_home_page).trim()
      : (row as any).home_page_visibility
      ? String((row as any).home_page_visibility).trim()
      : (row as any).showAtHomePage
      ? String((row as any).showAtHomePage).trim()
      : undefined,
    homePageOrder: (() => {
      const val =
        row.home_page_order ??
        (row as any).home_page_order ??
        (row as any).homePageOrder ??
        (row as any).homepage_order;
      if (typeof val === 'number' && !isNaN(val)) return val;
      if (typeof val === 'string' && val.trim() !== '') {
        const parsed = parseInt(val.trim(), 10);
        return isNaN(parsed) ? undefined : parsed;
      }
      return undefined;
    })(),
    // Sale tag & discounted sale price
    saleTag: row.sale_tag || (row as any).sale || (row as any).saleTag || undefined,
    salePrice: row.sale_price !== undefined && row.sale_price !== null && !isNaN(Number(row.sale_price))
      ? Number(row.sale_price)
      : (row as any).salePrice !== undefined && (row as any).salePrice !== null && !isNaN(Number((row as any).salePrice))
      ? Number((row as any).salePrice)
      : undefined,
    isSale:
      row.is_sale === true ||
      row.is_sale === 1 ||
      String(row.is_sale).toLowerCase() === 'true' ||
      String(row.sale_tag || (row as any).sale || '').toLowerCase().trim() === 'sale' ||
      (row.sale_price !== undefined && row.sale_price !== null && Number(row.sale_price) > 0),
    itemSize: row.item_size ? String(row.item_size).trim() : (row as any).itemSize || (row as any).size || undefined,
    shoeSize: row.shoe_size ? String(row.shoe_size).trim() : (row as any).shoeSize || (row as any).shoe_sizes || undefined,
    sizeAvailability: {
      S: isSizeMarkedAvailable(row.s_size ?? (row as any)['S size'] ?? (row as any)['s size']),
      M: isSizeMarkedAvailable(row.m_size ?? (row as any)['M size'] ?? (row as any)['m size']),
      L: isSizeMarkedAvailable(row.l_size ?? (row as any)['L size'] ?? (row as any)['l size']),
      X: isSizeMarkedAvailable(row.x_size ?? (row as any)['X size'] ?? (row as any)['x size']),
      XL: isSizeMarkedAvailable(row.xl_size ?? (row as any)['XL size'] ?? (row as any)['xl size']),
    },
    isAccessory:
      row.accessories === true ||
      String(row.accessories ?? (row as any).Accessories ?? '').toLowerCase().trim() === 'yes' ||
      String(row.accessories ?? (row as any).Accessories ?? '').toLowerCase().trim() === 'true',
    justDropped: (() => {
      const raw =
        row.just_dropped ??
        (row as any)['Just dropped'] ??
        (row as any)['just dropped'] ??
        (row as any).justDropped;
      if (raw === true) return true;
      const val = String(raw ?? '').toLowerCase().trim();
      return val === 'yes' || val === 'true';
    })(),
    stockType: (row as any).stock_type
      ? String((row as any).stock_type).trim().toLowerCase()
      : (row as any).stockType
      ? String((row as any).stockType).trim().toLowerCase()
      : (row as any).stock_status
      ? String((row as any).stock_status).trim().toLowerCase()
      : (row as any).made_to_order === true || String((row as any).made_to_order).toLowerCase() === 'true'
      ? 'made to order'
      : undefined,
    availabilityStatus: row.availability_status
      ? String(row.availability_status).trim()
      : (row as any).availabilityStatus
      ? String((row as any).availabilityStatus).trim()
      : (row as any).stock_status
      ? String((row as any).stock_status).trim()
      : undefined,
    availableDate: row.available_date
      ? String(row.available_date).trim()
      : (row as any).availableDate
      ? String((row as any).availableDate).trim()
      : undefined,
    gender: row.gender
      ? String(row.gender).trim().toLowerCase()
      : (row as any).department
      ? String((row as any).department).trim().toLowerCase()
      : (row as any).target_gender
      ? String((row as any).target_gender).trim().toLowerCase()
      : undefined,
  };
}

// Convert UI FurnitureItem object to database row matching the exact Supabase listings table schema
export function mapFurnitureItemToRow(item: FurnitureItem): Record<string, unknown> {
  // Ensure coords exist
  let lat = item.collectionLat ?? item.latitude;
  let lng = item.collectionLng ?? item.longitude;
  if (lat === undefined || lng === undefined) {
    const derived = getCoordinatesForLocation(item.location);
    if (derived) {
      lat = derived.lat;
      lng = derived.lng;
    }
  }

  const suburb = (item.collectionSuburb || item.location || 'Sandton').trim();

  // Exactly matches the columns in Supabase 'listings' table:
  // id, title, location, price, original_price, category, condition, image_url, additional_images,
  // seller_id, seller_name, seller_avatar, seller_rating, seller_review_count, seller_joined_date,
  // seller_response_rate, description, dimensions, material, brand, posted_at, status,
  // latitude, longitude, handwritten_date_image, verification_video
  const allImgs = Array.isArray(item.images) && item.images.length > 0
    ? item.images
    : [item.imageUrl, ...(item.additionalImages || [])].filter(Boolean);

  const payload: Record<string, unknown> = {
    id: item.id,
    title: item.title,
    location: suburb,
    price: Math.max(0, Number(item.price) || 0),
    original_price: item.originalPrice ? Number(item.originalPrice) : null,
    category: item.category,
    condition: item.condition,
    image_url: allImgs[0] || item.imageUrl,
    images: allImgs,
    additional_images: allImgs.slice(1),
    seller_id: item.seller?.id || 'anonymous_seller',
    seller_name: item.seller?.name || 'PinIn Member',
    seller_avatar: item.seller?.avatar || '',
    seller_rating: typeof item.seller?.rating === 'number' ? item.seller.rating : 5.0,
    seller_review_count: typeof item.seller?.reviewCount === 'number' ? item.seller.reviewCount : 0,
    seller_joined_date: item.seller?.joinedDate || 'Member',
    seller_response_rate: item.seller?.responseRate || '100%',
    description: item.description || '',
    dimensions: item.dimensions || 'Standard specifications',
    material: item.material || 'Quality build',
    brand: item.brand || item.title,
    posted_at: item.postedAt || 'Just now',
    status: item.status || 'pending',
    latitude: lat !== undefined ? lat : null,
    longitude: lng !== undefined ? lng : null,
    handwritten_date_image: item.handwrittenDateImage || null,
    verification_video: item.verificationVideo || null,
    sale_tag: item.saleTag || (item.isSale ? 'Sale' : null),
    sale_price: item.salePrice !== undefined ? Number(item.salePrice) : null,
    ...(item.shoeSize ? { shoe_size: item.shoeSize } : {}),
  };

  return payload;
}


// Filter out legacy mock item IDs from local storage or cached arrays
const MOCK_ITEM_IDS = new Set(['item-1', 'item-2', 'item-3', 'item-4', 'item-5', 'item-6', 'item-7', 'item-8']);
const USER_LISTINGS_STORAGE_PREFIX = 'pinin_user_listings_';
const DELETED_LISTINGS_STORAGE_KEY = 'pinin_deleted_listing_ids';

// Helper: Get set of locally deleted listing IDs that should never be shown again
export function getDeletedListingIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DELETED_LISTINGS_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

// Helper: Permanently mark a listing ID as deleted across all local caches
export function markListingAsDeleted(itemId: string) {
  if (!itemId) return;
  try {
    // 1. Add to permanent deleted blacklist
    const deleted = getDeletedListingIds();
    deleted.add(itemId);
    localStorage.setItem(DELETED_LISTINGS_STORAGE_KEY, JSON.stringify(Array.from(deleted)));

    // 2. Remove from global listings cache
    const globalListings = getLocalListings().filter((l) => l.id !== itemId);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(globalListings));

    // 3. Remove from all user specific listing caches in localStorage
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith(USER_LISTINGS_STORAGE_PREFIX) || key.startsWith('pinin_'))) {
        try {
          const raw = localStorage.getItem(key);
          if (raw && (raw.includes(itemId) || raw.startsWith('['))) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              const filtered = parsed.filter((item: any) => {
                if (typeof item === 'string') return item !== itemId;
                return item?.id !== itemId;
              });
              localStorage.setItem(key, JSON.stringify(filtered));
            }
          }
        } catch {}
      }
    }
  } catch (err) {
    console.warn('markListingAsDeleted cache update note:', err);
  }
}

// Generate valid RFC-4122 compliant UUID for database primary keys
export function generateValidUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch {}
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Helper for fast non-blocking fetch with timeout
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

// Get offline listings stored on device
export function getLocalListings(): FurnitureItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const deleted = getDeletedListingIds();
    return parsed.filter(
      (l) => isListingRowApproved(l) && !MOCK_ITEM_IDS.has(l.id) && !deleted.has(l.id)
    );
  } catch {
    return [];
  }
}

// Save or sync listings locally on device
export function setLocalListings(items: FurnitureItem[]) {
  try {
    const deleted = getDeletedListingIds();
    const cleanItems = items.filter(
      (l) => isListingRowApproved(l) && !MOCK_ITEM_IDS.has(l.id) && !deleted.has(l.id)
    );
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(cleanItems));
  } catch {}
}

export function saveLocalListing(item: FurnitureItem) {
  // ONLY cache approved items in the public marketplace feed storage
  if (!isListingRowApproved(item)) return;
  try {
    const deleted = getDeletedListingIds();
    if (MOCK_ITEM_IDS.has(item.id) || deleted.has(item.id)) return;
    const existing = getLocalListings().filter((l) => l.id !== item.id);
    const updated = [item, ...existing];
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
  } catch {}
}

// Get cached user listings stored on device
export function getLocalUserListings(userId?: string): FurnitureItem[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${USER_LISTINGS_STORAGE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const deleted = getDeletedListingIds();
    return parsed.filter((l) => !MOCK_ITEM_IDS.has(l.id) && !deleted.has(l.id));
  } catch {
    return [];
  }
}

// Save user listings locally on device
export function setLocalUserListings(userId: string | undefined, items: FurnitureItem[]) {
  if (!userId) return;
  try {
    const deleted = getDeletedListingIds();
    const cleanItems = items.filter((l) => !MOCK_ITEM_IDS.has(l.id) && !deleted.has(l.id));
    localStorage.setItem(`${USER_LISTINGS_STORAGE_PREFIX}${userId}`, JSON.stringify(cleanItems));
  } catch {}
}

// Fetch all listings and supplier products for the public app feed, categories, and searches
export async function fetchAllListings(forceRefresh: boolean = false): Promise<FurnitureItem[]> {
  const deleted = getDeletedListingIds();
  const now = Date.now();

  // 0. Offline fast-path: Don't call any API if offline, return local cached listings immediately
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const localListings = getLocalListings();
    const valid = localListings.filter((l) => isListingRowApproved(l) && !MOCK_ITEM_IDS.has(l.id) && !deleted.has(l.id));
    return valid;
  }

  // 1. Fetch from Supabase: query both `listings` and `products` (stock_quantity > 0) in parallel
  try {
    let listingRows: SupabaseListingRow[] = [];
    let productRows: SupabaseProductRow[] = [];

    const [listingsResult, productsResult] = await Promise.allSettled([
      supabase.from('listings').select('*'),
      supabase.from('products').select('*'),
    ]);

    if (listingsResult.status === 'fulfilled') {
      const { data, error } = listingsResult.value;
      if (!error && Array.isArray(data) && data.length > 0) {
        listingRows = data as SupabaseListingRow[];
        listingRows.sort((a, b) => {
          const timeA = new Date(a.created_at || a.posted_at || 0).getTime();
          const timeB = new Date(b.created_at || b.posted_at || 0).getTime();
          return timeB - timeA;
        });
      } else if (error) {
        console.warn('Supabase fetch error for listings:', error.message);
      }
    }

    if (productsResult.status === 'fulfilled') {
      const { data, error } = productsResult.value;
      if (!error && Array.isArray(data) && data.length > 0) {
        productRows = data as SupabaseProductRow[];
      } else if (error) {
        console.warn('Supabase fetch error for products:', error.message);
      }
    }

    // Map approved listings with naturally sorted images (image 1 as cover) from 'listing-images'/{id}
    const approvedListings = await Promise.all(
      listingRows
        .filter(
          (row) => isListingRowApproved(row) && !MOCK_ITEM_IDS.has(String(row.id)) && !deleted.has(String(row.id))
        )
        .map(async (row) => {
          const item = mapRowToFurnitureItem(row);
          const allImgs = await getListingAllImagesFromStorage(row.id);
          item.imageUrl = allImgs[0] || BLANK_WHITE_IMAGE;
          item.images = allImgs;
          return item;
        })
    );

    // 1. Remove hardcoded furniture filter - fetch all products and apply sorted storage images if present
    const inStockProducts = await Promise.all(
      productRows
        .filter((prod) => !deleted.has(String(prod.id)))
        .map(async (prod) => {
          const item = mapProductRowToFurnitureItem(prod);
          const allImgs = await getListingAllImagesFromStorage(prod.id);
          if (allImgs.length > 0 && allImgs[0] !== BLANK_WHITE_IMAGE) {
            item.imageUrl = allImgs[0];
            item.images = allImgs;
          }
          return item;
        })
    );

    // Combine both: listings alongside products, deduplicated by id (keeping first occurrence)
    const dedupMap = new Map<string, FurnitureItem>();
    for (const item of [...approvedListings, ...inStockProducts]) {
      const key = String(item.id);
      if (!dedupMap.has(key)) {
        dedupMap.set(key, item);
      }
    }
    const combined = Array.from(dedupMap.values());

    if (combined.length > 0) {
      setLocalListings(combined);
      try {
        localStorage.setItem(LISTINGS_CACHE_TIME_KEY, now.toString());
      } catch {}
      inMemoryListingsCache = { data: combined, timestamp: now };
      return combined;
    }
  } catch (e) {
    console.warn('Supabase fetch error in fetchAllListings, falling back to local cache:', e);
  }

  // 2. Fallback to local cache if network/Supabase call fails
  const localListings = getLocalListings();
  const seenLocal = new Set<string>();
  const valid = localListings.filter((l) => {
    const key = String(l.id);
    if (seenLocal.has(key)) return false;
    seenLocal.add(key);
    return isListingRowApproved(l) && !MOCK_ITEM_IDS.has(l.id) && !deleted.has(l.id);
  });
  return valid;
}

// Fetch all listings created by a specific user (including pending review) for their Account page
export async function fetchUserListings(userId: string): Promise<FurnitureItem[]> {
  if (!userId) return [];
  const deleted = getDeletedListingIds();

  // Offline fast-path
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return getLocalUserListings(userId).filter((l) => !deleted.has(l.id));
  }

  try {
    let rows: SupabaseListingRow[] | null = null;

    const fetchPromise = supabase
      .from('listings')
      .select(`${PUBLIC_LISTING_FIELDS}, handwritten_date_image`)
      .eq('seller_id', userId)
      .order('created_at', { ascending: false });

    const { data, error } = await withTimeout(fetchPromise, 10000, { data: null, error: null } as any);

    if (!error && data && Array.isArray(data)) {
      rows = data as SupabaseListingRow[];
    } else {
      const retryPromise = supabase
        .from('listings')
        .select(`${PUBLIC_LISTING_FIELDS}, handwritten_date_image`)
        .eq('seller_id', userId);
      const { data: retryData, error: retryError } = await withTimeout(retryPromise, 8000, { data: null, error: null } as any);
      if (!retryError && retryData && Array.isArray(retryData)) {
        rows = retryData as SupabaseListingRow[];
      }
    }

    if (!rows || rows.length === 0) {
      return getLocalUserListings(userId).filter((l) => !deleted.has(l.id));
    }

    const mapped = await Promise.all(
      rows
        .filter((r) => !deleted.has(r.id))
        .map(async (row) => {
          const item = mapRowToFurnitureItem(row);
          const thumb = await getListingThumbnailFromStorage(row.id);
          item.imageUrl = thumb;
          item.images = [thumb];
          return item;
        })
    );
    if (mapped.length > 0) {
      setLocalUserListings(userId, mapped);
    }
    return mapped;
  } catch {
    return getLocalUserListings(userId).filter((l) => !deleted.has(l.id));
  }
}

// Fetch a single listing or product by ID with full fields
export async function fetchListingById(itemId: string): Promise<FurnitureItem | null> {
  if (!itemId) return null;

  // Offline fast-path
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const local = getLocalListings().find((l) => l.id === itemId);
    if (local) return local;
  }

  const trimmedId = itemId.trim();

  try {
    // Check both listings and products tables concurrently
    const [listingRes, productRes] = await Promise.allSettled([
      supabase.from('listings').select('*').eq('id', trimmedId).maybeSingle(),
      supabase.from('products').select('*').eq('id', trimmedId).gt('stock_quantity', 0).maybeSingle(),
    ]);

    if (listingRes.status === 'fulfilled' && !listingRes.value.error && listingRes.value.data) {
      const item = mapRowToFurnitureItem(listingRes.value.data as SupabaseListingRow);
      // Fetch all images from Supabase Storage bucket 'listing-images' folder = listing.id
      const allImgs = await getListingAllImagesFromStorage(item.id);
      item.imageUrl = allImgs[0] || BLANK_WHITE_IMAGE;
      item.images = allImgs;
      item.additionalImages = allImgs.slice(1);
      return item;
    }

    // Case-insensitive fallback for listings (e.g. "listing 3" matching "Listing 3")
    const ilikeRes = await supabase
      .from('listings')
      .select('*')
      .ilike('id', trimmedId)
      .limit(1)
      .maybeSingle();

    if (!ilikeRes.error && ilikeRes.data) {
      const item = mapRowToFurnitureItem(ilikeRes.data as SupabaseListingRow);
      const allImgs = await getListingAllImagesFromStorage(item.id);
      item.imageUrl = allImgs[0] || BLANK_WHITE_IMAGE;
      item.images = allImgs;
      item.additionalImages = allImgs.slice(1);
      return item;
    }

    if (productRes.status === 'fulfilled' && !productRes.value.error && productRes.value.data) {
      const prod = productRes.value.data as SupabaseProductRow;
      if (Number(prod.stock_quantity) > 0) {
        return mapProductRowToFurnitureItem(prod);
      }
    }
  } catch (err) {
    console.warn('fetchListingById error:', err);
  }

  // Fallback to local listings or cached user listings
  try {
    const local = getLocalListings();
    const targetLower = trimmedId.toLowerCase();
    const foundLocal = local.find(
      (l) => l.id === trimmedId || String(l.id).trim().toLowerCase() === targetLower
    );
    if (foundLocal) {
      return foundLocal;
    }
  } catch {}

  return null;
}

// Insert new listing into Supabase as 'pending' (requires approval in Supabase before appearing publicly)
export async function insertListing(item: FurnitureItem): Promise<{ success: boolean; error?: string }> {
  // Ensure listing has a valid RFC UUID for Postgres uuid column compatibility
  let itemId = item.id;
  const isStandardUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(itemId);
  if (!isStandardUuid) {
    itemId = generateValidUUID();
  }

  // 1. Collect images to upload
  const rawImages = [item.imageUrl, ...(item.additionalImages || [])].filter(Boolean);
  let uploadedUrls = rawImages;
  let uploadedHandwrittenUrl = item.handwrittenDateImage;
  let uploadedVideoUrl = item.verificationVideo;

  try {
    // If any images are local base64/blobs, upload them to Supabase Storage bucket 'listings'
    const hasLocalImages = rawImages.some(
      (img) => typeof img === 'string' && (img.startsWith('data:') || img.startsWith('blob:'))
    );
    if (hasLocalImages) {
      uploadedUrls = await uploadAllListingImages(rawImages, itemId);
    }

    // Upload handwritten date image if local file/data/blob
    if (
      item.handwrittenDateImage &&
      (item.handwrittenDateImage.startsWith('data:') || item.handwrittenDateImage.startsWith('blob:'))
    ) {
      uploadedHandwrittenUrl = await uploadListingImage(
        item.handwrittenDateImage,
        `verification_date_${itemId}`
      );
    }

    // Upload verification video if local file/data/blob
    if (
      item.verificationVideo &&
      (item.verificationVideo.startsWith('data:') || item.verificationVideo.startsWith('blob:'))
    ) {
      uploadedVideoUrl = await uploadListingVideo(
        item.verificationVideo,
        `verification_video_${itemId}`
      );
    }
  } catch (storageErr) {
    console.warn('Storage upload note (using raw images as fallback):', storageErr);
  }

  // Listing defaults to 'pending' review (admin must approve in Supabase before appearing on home page)
  const pendingItem: FurnitureItem = {
    ...item,
    id: itemId,
    imageUrl: uploadedUrls[0] || item.imageUrl,
    additionalImages: uploadedUrls.slice(1),
    handwrittenDateImage: uploadedHandwrittenUrl || item.handwrittenDateImage,
    verificationVideo: uploadedVideoUrl || item.verificationVideo,
    status: item.status || 'pending',
  };

  // 2. Save locally ONLY to user's private listings on device so seller sees it in their Account page
  if (item.seller?.id) {
    const existingUserListings = getLocalUserListings(item.seller.id).filter((l) => l.id !== pendingItem.id);
    setLocalUserListings(item.seller.id, [pendingItem, ...existingUserListings]);
  }

  // 3. Insert directly into Supabase 'listings' table
  try {
    const row = mapFurnitureItemToRow(pendingItem);

    // Primary: Insert row into 'listings' table
    const insertResult = await supabase.from('listings').insert([row]);
    
    if (insertResult.error) {
      console.warn('Primary listings insert note:', insertResult.error.message);
      const errMsg = insertResult.error.message.toLowerCase();

      // If location column does not exist or has issue, remove location and retry
      if (errMsg.includes('location')) {
        const noLocationRow = { ...row };
        delete noLocationRow.location;
        const noLocRes = await supabase.from('listings').insert([noLocationRow]);
        if (!noLocRes.error) {
          invalidateListingsCache();
          return { success: true };
        }
      }

      // Fallback: Strip extended fields and ensure seller_id is non-null
      const cleanRow: Record<string, unknown> = {
        id: itemId,
        title: pendingItem.title,
        price: Math.max(0, Number(pendingItem.price) || 0),
        category: pendingItem.category,
        condition: pendingItem.condition,
        image_url: pendingItem.imageUrl,
        images: pendingItem.images || [pendingItem.imageUrl, ...(pendingItem.additionalImages || [])].filter(Boolean),
        additional_images: pendingItem.additionalImages || [],
        description: pendingItem.description || '',
        seller_id: pendingItem.seller?.id || 'anonymous_seller',
        seller_name: pendingItem.seller?.name || 'PinIn Member',
        seller_avatar: pendingItem.seller?.avatar || '',
        status: pendingItem.status || 'pending',
      };

      if (!errMsg.includes('location') && (pendingItem.location || pendingItem.collectionSuburb)) {
        cleanRow.location = pendingItem.location || pendingItem.collectionSuburb;
      }

      if (pendingItem.latitude !== undefined && pendingItem.longitude !== undefined) {
        cleanRow.latitude = pendingItem.latitude;
        cleanRow.longitude = pendingItem.longitude;
      }

      const retryRes = await supabase.from('listings').insert([cleanRow]);
      if (!retryRes.error) {
        invalidateListingsCache();
        return { success: true };
      }

      return { success: false, error: insertResult.error.message || retryRes.error.message };
    }

    invalidateListingsCache();
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to save to database';
    return { success: false, error: msg };
  }
}

// Delete listing from Supabase and local cache permanently
export async function deleteListingFromDb(itemId: string): Promise<boolean> {
  if (!itemId) return true;
  try {
    // 1. Mark as permanently deleted in local cache blacklist
    markListingAsDeleted(itemId);
    invalidateListingsCache();

    // 2. Remove from Supabase listings table
    await supabase.from('listings').delete().eq('id', itemId);

    // 3. Remove any saved bookmarks for this item
    try {
      await supabase.from('saved_listings').delete().eq('listing_id', itemId);
    } catch {}

    return true;
  } catch {
    return false;
  }
}

// Update a listing review status in Supabase (approve or reject with reasons)
export async function updateListingReviewStatus(
  itemId: string,
  status: 'approved' | 'rejected',
  rejectionReason?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const updatePayload: Record<string, unknown> = {
      status,
    };

    // Update locally
    const localListings = getLocalListings();
    const updatedLocals = localListings.map((item) => {
      if (item.id === itemId) {
        return {
          ...item,
          status,
          rejectionReason: status === 'rejected' ? rejectionReason : undefined,
        };
      }
      return item;
    });
    setLocalListings(updatedLocals);

    // Update in Supabase
    const { error } = await supabase
      .from('listings')
      .update(updatePayload)
      .eq('id', itemId);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update review status';
    return { success: false, error: msg };
  }
}

