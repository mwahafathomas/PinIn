import { supabase } from '../supabaseClient';

export interface ProductReview {
  id: string;
  listing_id: string;
  order_id?: string | null;
  order_date?: string | null;
  item_title?: string | null;
  item_image_url?: string | null;
  user_id?: string | null;
  user_email?: string | null;
  first_name: string;
  rating: number;
  review_title: string;
  your_review: string;
  visibility?: string | null;
  listing_page_display?: string | null;
  helpful_count: number;
  helpful_user_ids: string[];
  created_at: string;
  daysAfterPurchase?: number | null;
}

const BAYESIAN_PRIOR_WEIGHT = 5;
const BAYESIAN_PRIOR_MEAN = 3.5;

/**
 * Calculates a Bayesian average rating on a 1..5 scale.
 * Returns 0 when there are no reviews.
 */
export function calculateBayesianRating(ratings: number[]): number {
  const validRatings = ratings.filter((r) => Number.isFinite(r) && r >= 1 && r <= 5);
  const count = validRatings.length;
  if (count === 0) return 0;

  const sum = validRatings.reduce((acc, r) => acc + r, 0);
  const score =
    (BAYESIAN_PRIOR_WEIGHT * BAYESIAN_PRIOR_MEAN + sum) /
    (BAYESIAN_PRIOR_WEIGHT + count);

  return Math.round(score * 10) / 10;
}

/**
 * Checks whether a review is marked to appear inside the Listing Page Reviews preview.
 */
export function shouldShowOnListingPage(review: ProductReview): boolean {
  return (
    String(review.listing_page_display || '')
      .trim()
      .toLowerCase() === 'show review'
  );
}

/**
 * Formats a review timestamp as a readable real date (e.g. "12 Dec 2026").
 */
export function formatReviewDate(isoDate?: string | null): string {
  if (!isoDate) return '';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Formats the real "Reviewed X days after purchase" line based on purchase and review dates.
 */
export function formatReviewedAfterPurchase(review: ProductReview): string {
  if (typeof review.daysAfterPurchase === 'number' && Number.isFinite(review.daysAfterPurchase)) {
    const days = Math.max(0, Math.floor(review.daysAfterPurchase));
    if (days === 0) return 'Reviewed on day of purchase';
    if (days === 1) return 'Reviewed 1 day after purchase';
    return `Reviewed ${days} days after purchase`;
  }
  const fallbackDate = formatReviewDate(review.created_at);
  return fallbackDate ? `Reviewed on ${fallbackDate}` : '';
}

function parseDateMs(raw?: string | null): number | null {
  if (!raw) return null;
  const ms = new Date(raw).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function computeDaysBetween(orderDateIso?: string | null, reviewDateIso?: string | null): number | null {
  const orderMs = parseDateMs(orderDateIso);
  const reviewMs = parseDateMs(reviewDateIso);
  if (orderMs === null || reviewMs === null) return null;
  const diffDays = Math.floor((reviewMs - orderMs) / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
}

function normalizeStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v || '').trim()).filter(Boolean);
      }
    } catch {
      return raw
        .replace(/^\{|\}$/g, '')
        .split(',')
        .map((s) => s.replace(/^"|"$/g, '').trim())
        .filter(Boolean);
    }
  }
  return [];
}

/**
 * Loads all visible (`visibility = 'show'`) reviews for a listing from Supabase `product_reviews`.
 * Resolves real purchase dates from `order_date` or matching `orders` rows to calculate days after purchase.
 */
export async function fetchVisibleListingReviews(listingId: string): Promise<ProductReview[]> {
  const cleanId = String(listingId || '').trim();
  if (!cleanId) return [];

  const { data, error } = await supabase
    .from('product_reviews')
    .select('*')
    .eq('listing_id', cleanId)
    .order('created_at', { ascending: false });

  if (error || !Array.isArray(data)) {
    return [];
  }

  // Strictly include only rows explicitly marked "show" in visibility
  const visibleRows = data.filter(
    (row: any) => String(row?.visibility || '').trim().toLowerCase() === 'show'
  );

  if (visibleRows.length === 0) return [];

  // Lookup real order purchase dates for reviews that don't have order_date stored directly
  const orderDatesByOrderId: Record<string, string> = {};
  const orderDatesByUserId: Record<string, string> = {};
  const orderDatesByEmail: Record<string, string> = {};

  const missingOrderIds = Array.from(
    new Set(
      visibleRows
        .filter((r: any) => !r.order_date && r.order_id)
        .map((r: any) => String(r.order_id).trim())
        .filter(Boolean)
    )
  );

  if (missingOrderIds.length > 0) {
    try {
      const { data: ordersById } = await supabase
        .from('orders')
        .select('id, created_at, date_bought')
        .in('id', missingOrderIds);

      if (Array.isArray(ordersById)) {
        ordersById.forEach((o: any) => {
          const id = String(o?.id || '').trim();
          const dateVal = o?.created_at || o?.date_bought || '';
          if (id && dateVal) {
            orderDatesByOrderId[id] = dateVal;
          }
        });
      }
    } catch {
      // Ignore if orders query is restricted by RLS
    }
  }

  const stillMissingUserIds = Array.from(
    new Set(
      visibleRows
        .filter((r: any) => !r.order_date && (!r.order_id || !orderDatesByOrderId[String(r.order_id).trim()]) && r.user_id)
        .map((r: any) => String(r.user_id).trim())
        .filter(Boolean)
    )
  );

  if (stillMissingUserIds.length > 0) {
    try {
      const { data: matchingOrders } = await supabase
        .from('orders')
        .select('id, user_id, customer_email, listing_id, created_at, date_bought')
        .in('user_id', stillMissingUserIds)
        .eq('listing_id', cleanId)
        .order('created_at', { ascending: true });

      if (Array.isArray(matchingOrders)) {
        matchingOrders.forEach((o: any) => {
          const dateVal = o?.created_at || o?.date_bought || '';
          if (!dateVal) return;
          if (o?.user_id && !orderDatesByUserId[String(o.user_id).trim()]) {
            orderDatesByUserId[String(o.user_id).trim()] = dateVal;
          }
          if (o?.customer_email && !orderDatesByEmail[String(o.customer_email).trim().toLowerCase()]) {
            orderDatesByEmail[String(o.customer_email).trim().toLowerCase()] = dateVal;
          }
        });
      }
    } catch {
      // Ignore if orders query is restricted by RLS
    }
  }

  return visibleRows.map((row: any): ProductReview => {
    const helpfulUserIds = normalizeStringArray(row.helpful_user_ids);
    const rawCount = Number(row.helpful_count);
    const helpfulCount = Number.isFinite(rawCount)
      ? Math.max(0, rawCount)
      : helpfulUserIds.length;

    const orderIdStr = row.order_id ? String(row.order_id).trim() : '';
    const userIdStr = row.user_id ? String(row.user_id).trim() : '';
    const emailStr = row.user_email ? String(row.user_email).trim().toLowerCase() : '';

    const resolvedOrderDate: string | null =
      row.order_date ||
      (orderIdStr ? orderDatesByOrderId[orderIdStr] : null) ||
      (userIdStr ? orderDatesByUserId[userIdStr] : null) ||
      (emailStr ? orderDatesByEmail[emailStr] : null) ||
      null;

    const parsedRating = Math.min(5, Math.max(1, Number(row.rating) || 1));

    return {
      id: String(row.id),
      listing_id: String(row.listing_id || cleanId),
      order_id: row.order_id || null,
      order_date: resolvedOrderDate,
      item_title: row.item_title || null,
      item_image_url: row.item_image_url || null,
      user_id: row.user_id || null,
      user_email: row.user_email || null,
      first_name: String(row.first_name || 'Customer').trim() || 'Customer',
      rating: parsedRating,
      review_title: String(row.review_title || '').trim(),
      your_review: String(row.your_review || '').trim(),
      visibility: row.visibility || null,
      listing_page_display: row.listing_page_display || null,
      helpful_count: helpfulCount,
      helpful_user_ids: helpfulUserIds,
      created_at: row.created_at || new Date().toISOString(),
      daysAfterPurchase: computeDaysBetween(resolvedOrderDate, row.created_at),
    };
  });
}

/**
 * Toggles "Helpful" for a signed-in user on a review and persists to Supabase `product_reviews`.
 */
export async function toggleReviewHelpful(
  review: ProductReview,
  userId: string
): Promise<{ helpfulCount: number; helpfulUserIds: string[]; error?: string }> {
  const cleanUserId = String(userId || '').trim();
  if (!cleanUserId || cleanUserId === 'guest') {
    return {
      helpfulCount: review.helpful_count,
      helpfulUserIds: review.helpful_user_ids,
      error: 'Sign in required',
    };
  }

  const alreadyMarked = review.helpful_user_ids.includes(cleanUserId);
  const nextUserIds = alreadyMarked
    ? review.helpful_user_ids.filter((id) => id !== cleanUserId)
    : [...review.helpful_user_ids, cleanUserId];

  const nextCount = alreadyMarked
    ? Math.max(0, review.helpful_count - 1)
    : review.helpful_count + 1;

  const { error } = await supabase
    .from('product_reviews')
    .update({
      helpful_count: nextCount,
      helpful_user_ids: nextUserIds,
    })
    .eq('id', review.id);

  if (error) {
    return {
      helpfulCount: review.helpful_count,
      helpfulUserIds: review.helpful_user_ids,
      error: error.message,
    };
  }

  return {
    helpfulCount: nextCount,
    helpfulUserIds: nextUserIds,
  };
}

export interface SubmitListingReviewInput {
  listingId: string;
  itemTitle: string;
  itemImageUrl?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  firstName: string;
  rating: number;
  reviewTitle: string;
  yourReview: string;
}

/**
 * Inserts a new customer review into `product_reviews` with `visibility: "don't show"`.
 * Automatically attaches `order_id` and `order_date` if the user has a matching order for this listing.
 */
export async function submitListingProductReview(
  input: SubmitListingReviewInput
): Promise<{ success: boolean; error?: string }> {
  let resolvedUserId =
    input.userId && input.userId !== 'guest' ? input.userId.trim() : null;
  let resolvedEmail = input.userEmail ? input.userEmail.trim() : null;

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData?.session?.user) {
      resolvedUserId = sessionData.session.user.id || resolvedUserId;
      resolvedEmail = sessionData.session.user.email || resolvedEmail;
    }
  } catch {
    // Fallback to passed user values
  }

  // Try to attach the user's real order_id and order_date for this listing if they bought it
  let matchedOrderId: string | null = null;
  let matchedOrderDate: string | null = null;

  if (resolvedUserId || resolvedEmail) {
    try {
      let query = supabase
        .from('orders')
        .select('id, listing_id, created_at, date_bought, items_json')
        .order('created_at', { ascending: false })
        .limit(50);

      if (resolvedUserId) {
        query = query.eq('user_id', resolvedUserId);
      } else if (resolvedEmail) {
        query = query.ilike('customer_email', resolvedEmail);
      }

      const { data: userOrders } = await query;
      if (Array.isArray(userOrders)) {
        const cleanListingId = String(input.listingId).trim();
        const found = userOrders.find((ord: any) => {
          if (String(ord?.listing_id || '').trim() === cleanListingId) return true;
          if (ord?.items_json) {
            try {
              const items =
                typeof ord.items_json === 'string'
                  ? JSON.parse(ord.items_json)
                  : ord.items_json;
              if (Array.isArray(items)) {
                return items.some(
                  (it: any) => String(it?.listingId || it?.listing_id || '').trim() === cleanListingId
                );
              }
            } catch {
              return false;
            }
          }
          return false;
        });

        if (found) {
          matchedOrderId = found.id ? String(found.id) : null;
          matchedOrderDate = found.created_at || found.date_bought || null;
        }
      }
    } catch {
      // Non-blocking if orders table isn't accessible
    }
  }

  const basePayload: Record<string, any> = {
    listing_id: String(input.listingId).trim(),
    order_id: matchedOrderId,
    item_title: input.itemTitle,
    item_image_url: input.itemImageUrl || null,
    user_id: resolvedUserId,
    user_email: resolvedEmail,
    first_name: input.firstName.trim(),
    rating: input.rating,
    review_title: input.reviewTitle.trim(),
    your_review: input.yourReview.trim(),
    visibility: "don't show",
  };

  if (matchedOrderDate) {
    basePayload.order_date = matchedOrderDate;
  }

  let { error } = await supabase.from('product_reviews').insert([basePayload]);

  // If `order_date` column has not been added via SQL yet, retry without it
  if (error && matchedOrderDate && /order_date/i.test(error.message || '')) {
    const fallbackPayload = { ...basePayload };
    delete fallbackPayload.order_date;
    const retry = await supabase.from('product_reviews').insert([fallbackPayload]);
    error = retry.error;
  }

  if (error) {
    return { success: false, error: error.message || 'Could not submit your review.' };
  }

  return { success: true };
}
