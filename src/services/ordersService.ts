import { supabase } from '../supabaseClient';
import { archiveListingImage } from './listingArchiveService';
import { snapshotListingImageToOrderBucket } from './storageService';
import { getUserScopedKey, normalizeUserKey } from '../utils/userStorage';

export interface OrderItem {
  listingId?: string;
  itemBought: string;
  itemPrice: number;
  quantity: number;
  imageUrl?: string;
  size?: string;
  sellerName?: string;
  sellerId?: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  listingId?: string;
  username: string;
  userEmail: string;
  buyerName: string;
  buyerEmail: string;
  buyerId?: string;
  sellerName: string;
  sellerId?: string;
  delivery: string;
  deliveryEstimation: string;
  recipientName?: string;
  recipientPhone?: string;
  streetAddressLine1?: string;
  streetAddressLine2?: string;
  streetAddressLine3?: string;
  cityTown?: string;
  province?: string;
  postalCode?: string;
  deliveryInstructions?: string;
  itemBought: string;
  itemPrice: number;
  price: number;
  quantity: number;
  dateBought: string;
  status: string; // e.g. 'Delivered', 'Out for delivery', 'Being processed'
  deliveryStatus?: string;
  imageUrl?: string;
  images?: string[];
  items?: OrderItem[];
  created_at?: string;
  packageInfo?: string;
  courier?: string;
  trackingNumber?: string;
  shippingStatus?: 'order_paid' | 'shipped' | 'delivered' | string;
  latestUpdate?: string;
  latestUpdateTime?: string;
  invoiceNumber?: string;
  deliveryFee?: number;
}

const ORDERS_STORAGE_BASE_KEY = 'pinin_orders_history_v2';

function getOrdersStorageKey(explicitUserKey?: string | null): string | null {
  return getUserScopedKey(ORDERS_STORAGE_BASE_KEY, explicitUserKey);
}

// Generate a readable PinIn order number (e.g. PIN-839210)
export function generateOrderNumber(): string {
  const randomNum = Math.floor(100000 + Math.random() * 900000);
  return `PIN-${randomNum}`;
}

// Format delivery estimation: 2 days to 5 days from order date
export function calculateDeliveryEstimation(baseDate: Date = new Date()): string {
  const start = new Date(baseDate.getTime() + 2 * 24 * 60 * 60 * 1000);
  const end = new Date(baseDate.getTime() + 5 * 24 * 60 * 60 * 1000);
  const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' };
  return `2 to 5 days (${start.toLocaleDateString('en-ZA', options)} - ${end.toLocaleDateString('en-ZA', options)})`;
}

// Local cache helpers scoped per active user
export function getLocalOrders(explicitUserKey?: string | null): OrderRecord[] {
  try {
    const storageKey = getOrdersStorageKey(explicitUserKey);
    if (!storageKey) return [];
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalOrder(order: OrderRecord): void {
  try {
    const userKey = order.buyerId || order.buyerEmail || order.userEmail;
    const storageKey = getOrdersStorageKey(userKey);
    if (!storageKey) return;
    const orders = getLocalOrders(userKey);
    const updated = [order, ...orders.filter((o) => o.id !== order.id && o.orderNumber !== order.orderNumber)];
    localStorage.setItem(storageKey, JSON.stringify(updated));
  } catch (e) {
    console.warn('Failed to save order to localStorage:', e);
  }
}

export function saveMultipleLocalOrders(newOrders: OrderRecord[]): void {
  try {
    const first = newOrders[0];
    const userKey = first?.buyerId || first?.buyerEmail || first?.userEmail;
    const storageKey = getOrdersStorageKey(userKey);
    if (!storageKey) return;
    const orders = getLocalOrders(userKey);
    const newNumbers = new Set(newOrders.map((o) => o.orderNumber));
    const filteredOld = orders.filter((o) => !newNumbers.has(o.orderNumber));
    const combined = [...newOrders, ...filteredOld];
    localStorage.setItem(storageKey, JSON.stringify(combined));
  } catch (e) {
    console.warn('Failed to save orders to localStorage:', e);
  }
}

export function updateLocalOrderStatus(
  orderId: string,
  orderNumber: string | undefined,
  updates: Partial<OrderRecord>,
  explicitUserKey?: string | null
): void {
  try {
    const storageKey = getOrdersStorageKey(explicitUserKey);
    if (!storageKey) return;
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    const updated = parsed.map((o: OrderRecord) =>
      o.id === orderId || (orderNumber && o.orderNumber === orderNumber)
        ? { ...o, ...updates }
        : o
    );
    localStorage.setItem(storageKey, JSON.stringify(updated));
  } catch {}
}

export interface PlaceOrderItemInput {
  listingId?: string;
  itemBought: string;
  itemPrice: number;
  sellerName?: string;
  sellerId?: string;
  quantity: number;
  imageUrl?: string;
  size?: string;
}

/**
 * Try to claim the next available order number and tracking number from `order_tracking_pool` table
 */
export async function claimOrderTrackingFromPool(): Promise<{
  orderNumber?: string;
  trackingNumber?: string;
  poolId?: number | string;
} | null> {
  try {
    const { data, error } = await supabase
      .from('order_tracking_pool')
      .select('*')
      .ilike('status', 'available')
      .order('id', { ascending: true })
      .limit(1);

    if (!error && Array.isArray(data) && data.length > 0 && data[0].order_number) {
      const row = data[0];
      // Mark row as used
      try {
        await supabase
          .from('order_tracking_pool')
          .update({ status: 'used', used_at: new Date().toISOString() })
          .eq('id', row.id);
      } catch (updErr) {
        console.warn('Notice updating order_tracking_pool status:', updErr);
      }

      return {
        orderNumber: String(row.order_number).trim(),
        trackingNumber: row.tracking_number ? String(row.tracking_number).trim() : undefined,
        poolId: row.id,
      };
    }
  } catch (err) {
    console.warn('order_tracking_pool query notice:', err);
  }
  return null;
}

// Create a new unified order for all items in the cart
export async function createOrder(data: {
  orderNumber?: string;
  username: string;
  userEmail: string;
  buyerName?: string;
  buyerEmail?: string;
  buyerId?: string;
  sellerName?: string;
  sellerId?: string;
  listingId?: string;
  delivery: string;
  deliveryEstimation?: string;
  recipientName?: string;
  recipientPhone?: string;
  streetAddressLine1?: string;
  streetAddressLine2?: string;
  streetAddressLine3?: string;
  cityTown?: string;
  province?: string;
  postalCode?: string;
  deliveryInstructions?: string;
  itemBought?: string;
  itemPrice?: number;
  price?: number;
  quantity?: number;
  imageUrl?: string;
  deliveryFee?: number;
  deliveryAddressText?: string;
  status?: string;
  items?: PlaceOrderItemInput[];
}): Promise<{ success: boolean; orders: OrderRecord[]; order: OrderRecord; error?: string }> {
  // Claim order & tracking number from Supabase `order_tracking_pool` if available
  let orderNumber = data.orderNumber;
  let pooledTrackingNumber: string | undefined = undefined;

  if (!orderNumber) {
    const pooled = await claimOrderTrackingFromPool();
    if (pooled?.orderNumber) {
      orderNumber = pooled.orderNumber;
      pooledTrackingNumber = pooled.trackingNumber;
    } else {
      orderNumber = generateOrderNumber();
    }
  }
  const now = new Date();
  const dateBoughtIso = now.toISOString();
  const dateBoughtFormatted = now.toLocaleDateString('en-ZA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const deliveryEstimation = data.deliveryEstimation || calculateDeliveryEstimation(now);

  const username = data.username.trim() || data.buyerName?.trim() || 'PinIn Buyer';
  const userEmail = data.userEmail.trim().toLowerCase() || data.buyerEmail?.trim().toLowerCase() || 'customer@pinin.co.za';

  // Determine items in cart
  const itemsToProcess: PlaceOrderItemInput[] =
    data.items && data.items.length > 0
      ? data.items
      : [
          {
            listingId: data.listingId,
            itemBought: data.itemBought || 'Item',
            itemPrice: data.itemPrice ?? data.price ?? 0,
            sellerName: data.sellerName || 'PinIn Verified Seller',
            sellerId: data.sellerId,
            quantity: data.quantity || 1,
            imageUrl: data.imageUrl,
          },
        ];

  // Calculate totals across cart items
  const totalCalculatedPrice =
    data.price !== undefined
      ? Number(data.price)
      : itemsToProcess.reduce(
          (sum, item) => sum + (Number(item.itemPrice) || 0) * (Number(item.quantity) || 1),
          0
        );

  const totalQuantity =
    data.quantity !== undefined
      ? Number(data.quantity)
      : itemsToProcess.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);

  // Extract all item images for Page 10 (first 4 displayed)
  const imagesList = itemsToProcess
    .map((item) => item.imageUrl)
    .filter((img): img is string => typeof img === 'string' && img.length > 0);
  if (data.imageUrl && !imagesList.includes(data.imageUrl)) {
    imagesList.unshift(data.imageUrl);
  }

  // Generate valid RFC4122 UUID so it works for both uuid and text column types in Postgres
  const orderId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : 'a' + Date.now().toString(16).padStart(31, '0');
  const summaryTitle =
    itemsToProcess.length === 1
      ? itemsToProcess[0].itemBought
      : `${itemsToProcess[0].itemBought} + ${itemsToProcess.length - 1} more`;

  const orderItemsList: OrderItem[] = itemsToProcess.map((item) => ({
    listingId: item.listingId,
    itemBought: item.itemBought,
    itemPrice: Number(item.itemPrice) || 0,
    quantity: Number(item.quantity) || 1,
    imageUrl: item.imageUrl,
    size: item.size || 'Standard',
    sellerName: item.sellerName,
    sellerId: item.sellerId,
  }));

  const trackingNumber = pooledTrackingNumber || orderNumber.replace('PIN-', 'PIN-TRK-');
  const invoiceNumber = orderNumber.replace('PIN-', 'INV-');
  const orderStatus = data.status || 'Order placed';

  // Single unified order record for the entire cart
  const record: OrderRecord = {
    id: orderId,
    orderNumber,
    invoiceNumber,
    listingId: itemsToProcess[0]?.listingId,
    username,
    userEmail,
    buyerName: username,
    buyerEmail: userEmail,
    buyerId: data.buyerId,
    sellerName: itemsToProcess[0]?.sellerName?.trim() || 'PinIn Verified Seller',
    sellerId: itemsToProcess[0]?.sellerId,
    delivery: data.delivery.trim(),
    deliveryEstimation,
    recipientName: data.recipientName?.trim(),
    recipientPhone: data.recipientPhone?.trim(),
    streetAddressLine1: data.streetAddressLine1?.trim(),
    streetAddressLine2: data.streetAddressLine2?.trim(),
    streetAddressLine3: data.streetAddressLine3?.trim(),
    cityTown: data.cityTown?.trim(),
    province: data.province?.trim() || 'Gauteng',
    postalCode: data.postalCode?.trim(),
    deliveryInstructions: data.deliveryInstructions?.trim(),
    itemBought: summaryTitle,
    itemPrice: itemsToProcess[0]?.itemPrice || 0,
    price: totalCalculatedPrice,
    quantity: totalQuantity,
    dateBought: dateBoughtFormatted,
    status: orderStatus,
    deliveryStatus: orderStatus,
    shippingStatus: 'order_paid',
    packageInfo: 'Standard parcel',
    courier: 'PinIn Express',
    trackingNumber,
    latestUpdate: 'Order placed and confirmed',
    latestUpdateTime: dateBoughtIso,
    imageUrl: imagesList[0] || data.imageUrl,
    images: imagesList,
    items: orderItemsList,
    deliveryFee: data.deliveryFee,
    created_at: dateBoughtIso,
  };

  // Snapshot EVERY purchased item image to the durable order-images bucket so deleting a listing never breaks order images
  const snapshottedItems: OrderItem[] = await Promise.all(
    orderItemsList.map(async (item, idx) => {
      const targetName = idx === 0 ? `Order_${orderId}` : `Order_${orderId}_${idx}`;
      const snap = await snapshotListingImageToOrderBucket(
        item.listingId || record.listingId || orderId,
        targetName,
        item.imageUrl || (idx === 0 ? data.imageUrl : undefined)
      );
      return {
        ...item,
        imageUrl: snap || item.imageUrl || undefined,
      };
    })
  );

  const durableImagesList = Array.from(
    new Set(
      snapshottedItems
        .map((item) => item.imageUrl)
        .filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
    )
  );

  const primarySnapshotUrl =
    durableImagesList[0] ||
    (await snapshotListingImageToOrderBucket(
      record.listingId || orderId,
      `Order_${orderId}`,
      imagesList[0] || data.imageUrl
    )) ||
    imagesList[0] ||
    data.imageUrl ||
    null;

  record.items = snapshottedItems;
  record.imageUrl = primarySnapshotUrl || undefined;
  record.images =
    durableImagesList.length > 0
      ? durableImagesList
      : primarySnapshotUrl
        ? [primarySnapshotUrl]
        : [];

  // Cache locally immediately so user confirmation is guaranteed
  saveLocalOrder(record);

  // Permanently archive all item images into listing_images_archive so deleted listings retain their image
  orderItemsList.forEach((it) => {
    if (it.listingId && it.imageUrl) {
      archiveListingImage(it.listingId, it.imageUrl, it.itemBought);
    }
  });
  if (record.listingId && record.imageUrl) {
    archiveListingImage(record.listingId, record.imageUrl, record.itemBought, record.images);
  }

  // 1. Insert into Supabase `orders` table using exact columns verified on public.orders
  let insertedToSupabase = false;
  let insertErrorMessage: string | undefined;

  const formattedAddress =
    data.deliveryAddressText?.trim() ||
    [
      record.streetAddressLine1,
      record.streetAddressLine2,
      record.cityTown,
      record.province,
      record.postalCode,
    ]
      .filter(Boolean)
      .join(', ') ||
    '';

  const deliveryAddressValue: string | null = formattedAddress.trim() || null;

  try {
    const ordersRow = {
      id: record.id,
      order_number: record.orderNumber,
      invoice_number: record.invoiceNumber,
      listing_id: record.listingId || null,
      username: record.username,
      user_email: record.userEmail,
      buyer_name: record.buyerName,
      buyer_email: record.buyerEmail,
      buyer_id: record.buyerId || null,
      seller_name: record.sellerName,
      seller_id: record.sellerId || null,
      item_bought: record.itemBought,
      item_price: Number(record.itemPrice) || 0,
      quantity: Number(record.quantity) || 1,
      price: Number(record.price) || 0,
      delivery: record.delivery,
      delivery_address: deliveryAddressValue,
      delivery_estimation: record.deliveryEstimation,
      recipient_name: record.recipientName || null,
      recipient_phone: record.recipientPhone || null,
      street_address_line1: record.streetAddressLine1 || null,
      street_address_line2: record.streetAddressLine2 || null,
      street_address_line3: record.streetAddressLine3 || null,
      city_town: record.cityTown || null,
      province: record.province || 'Gauteng',
      postal_code: record.postalCode || null,
      delivery_instructions: record.deliveryInstructions || null,
      date_bought: record.dateBought,
      status: record.status,
      delivery_status: record.deliveryStatus,
      shipping_status: record.shippingStatus,
      package_info: record.packageInfo,
      courier: record.courier,
      tracking_number: record.trackingNumber,
      latest_update: record.latestUpdate,
      latest_update_time: record.latestUpdateTime,
      items: record.items,
      images: record.images,
      image_url: record.imageUrl || null,
    };

    const { data: insertedData, error: insertError } = await supabase
      .from('orders')
      .insert([ordersRow])
      .select();

    if (!insertError) {
      insertedToSupabase = true;
      if (insertedData && insertedData[0]?.id) {
        record.id = String(insertedData[0].id);
      }
      console.log('[Supabase Orders] Insert succeeded');
    } else {
      insertErrorMessage = insertError.message;
      console.error('[Supabase Orders] Insert failed:', insertErrorMessage);
    }

    // Only invoke send-order-email directly for non-pending orders; Paystack webhook sends email once paid
    if (insertedToSupabase && orderStatus !== 'pending') {
      try {
        console.log('Sending email for order', record.id);
        const { data: emailData, error: emailError } = await supabase.functions.invoke('send-order-email', {
          body: { order_id: record.id, type: 'purchase' }
        });
        console.log('Email result', emailData, emailError);
      } catch (e) {
        console.error('Email failed', e);
      }
    }

    // Also record into Supabase `orders_history` table
    if (insertedToSupabase) {
      try {
        await supabase.from('orders_history').insert([
          {
            order_number: record.orderNumber,
            user_email: record.userEmail,
            user_id: record.buyerId || null,
            buyer_name: record.buyerName,
            item_bought: record.itemBought,
            price: record.price,
            quantity: record.quantity,
            status: record.status,
            delivery: record.delivery,
            tracking_number: record.trackingNumber,
          },
        ]);
      } catch (histErr) {
        console.warn('orders_history insert notice:', histErr);
      }
    }
  } catch (e: any) {
    insertErrorMessage = e?.message || 'Failed to insert order.';
    console.warn('[Supabase Orders] Insert error:', e);
  }

  if (!insertedToSupabase) {
    return {
      success: false,
      orders: [],
      order: record,
      error: insertErrorMessage || 'Could not create order in database.',
    };
  }

  // 2. If listing exists, update buyer info in `listings` table
  for (const item of itemsToProcess) {
    if (item.listingId) {
      try {
        await supabase
          .from('listings')
          .update({
            buyer_name: record.username,
            buyer_email: record.userEmail,
            seller_name: record.sellerName,
            delivery: record.delivery,
            order_number: record.orderNumber,
            date_bought: record.dateBought,
            item_bought: item.itemBought,
            price: item.itemPrice,
          })
          .eq('id', item.listingId);
      } catch (e) {
        console.warn('Listing table order columns update notice:', e);
      }
    }

    // 3. Record in `most_bought_items`
    recordBoughtItem(item.itemBought, item.listingId, item.itemPrice * item.quantity, item.quantity).catch(
      (err) => console.warn('Record bought item stats notice:', err)
    );
  }

  return {
    success: true,
    orders: [record],
    order: record,
  };
}

// Record an item purchase in `most_bought_items` table
export async function recordBoughtItem(
  itemTitle: string,
  listingId?: string,
  revenue: number = 0,
  quantity: number = 1
): Promise<void> {
  const cleanTitle = itemTitle.trim();
  if (!cleanTitle) return;

  try {
    const { data: existing } = await supabase
      .from('most_bought_items')
      .select('id, total_sold, total_revenue')
      .ilike('item_title', cleanTitle)
      .maybeSingle();

    if (existing) {
      await supabase
        .from('most_bought_items')
        .update({
          total_sold: (existing.total_sold || 0) + quantity,
          total_revenue: (Number(existing.total_revenue) || 0) + revenue,
          last_bought_at: new Date().toISOString(),
        })
        .eq('id', existing.id);
    } else {
      await supabase.from('most_bought_items').insert([
        {
          item_title: cleanTitle,
          listing_id: listingId || null,
          total_sold: quantity,
          total_revenue: revenue,
          last_bought_at: new Date().toISOString(),
        },
      ]);
    }
  } catch (e) {
    console.warn('Failed to update most_bought_items in Supabase:', e);
  }
}

// Record a search query in `most_searched_items` table
export async function recordSearchQuery(query: string, category?: string): Promise<void> {
  const cleanQuery = query.trim();
  if (!cleanQuery || cleanQuery.length < 2) return;

  try {
    const { data: existing } = await supabase
      .from('most_searched_items')
      .select('id, search_count')
      .ilike('query', cleanQuery)
      .maybeSingle();

    if (existing) {
      await supabase
        .from('most_searched_items')
        .update({
          search_count: (existing.search_count || 1) + 1,
          last_searched_at: new Date().toISOString(),
        })
        .eq('id', existing.id);
    } else {
      await supabase.from('most_searched_items').insert([
        {
          query: cleanQuery,
          search_count: 1,
          category: category || null,
          last_searched_at: new Date().toISOString(),
        },
      ]);
    }
  } catch (e) {
    console.warn('Failed to record search query:', e);
  }
}

// Fetch user's orders from Supabase (or local cache fallback) with unified cart grouping
export async function getUserOrders(userEmail?: string, buyerId?: string): Promise<OrderRecord[]> {
  const cleanEmail = userEmail && userEmail.trim() ? userEmail.trim().toLowerCase() : '';
  const validBuyerId = normalizeUserKey(buyerId);

  // Never query or return orders when no valid signed-in user identifier is provided
  if (!cleanEmail && !validBuyerId) {
    return [];
  }

  const scopedKey = validBuyerId || cleanEmail;
  const localOrders = getLocalOrders(scopedKey).filter((ord) => {
    const ordEmail = (ord.buyerEmail || ord.userEmail || '').trim().toLowerCase();
    const ordBuyerId = normalizeUserKey(ord.buyerId);
    if (validBuyerId && ordBuyerId && ordBuyerId === validBuyerId) return true;
    if (cleanEmail && ordEmail && ordEmail === cleanEmail) return true;
    return false;
  });

  try {
    let data: any[] | null = null;
    let error: any = null;

    if (cleanEmail) {
      const firstTry = await supabase
        .from('orders')
        .select('*')
        .or(`buyer_email.ilike.${cleanEmail},user_email.ilike.${cleanEmail}`)
        .order('created_at', { ascending: false });

      data = firstTry.data;
      error = firstTry.error;
    } else if (validBuyerId) {
      const res = await supabase
        .from('orders')
        .select('*')
        .eq('buyer_id', buyerId!.trim())
        .order('created_at', { ascending: false });
      data = res.data;
      error = res.error;
    }

    if (!error && data && data.length > 0) {
      // Group rows by order_number to ensure multi-item cart purchases are 1 single order
      const groupedMap = new Map<string, any[]>();
      for (const row of data) {
        const num = row.order_number || row.id;
        if (!groupedMap.has(num)) {
          groupedMap.set(num, []);
        }
        groupedMap.get(num)!.push(row);
      }

      const parsedSupabaseOrders: OrderRecord[] = [];

      groupedMap.forEach((rows, orderNum) => {
        const first = rows[0];

        // Always read image_url directly from the Supabase `orders` table column saved at purchase time
        const rowImageUrls = Array.from(
          new Set(
            rows
              .map((r) => (typeof r.image_url === 'string' ? r.image_url.trim() : ''))
              .filter((url) => url.length > 0)
          )
        );
        const primaryOrderImageUrl = rowImageUrls[0] || '';

        const rowImageByListingId = new Map<string, string>();
        rows.forEach((r) => {
          const rListingId = r.listing_id ? String(r.listing_id).trim() : '';
          const rImg = typeof r.image_url === 'string' ? r.image_url.trim() : '';
          if (rListingId && rImg && !rowImageByListingId.has(rListingId)) {
            rowImageByListingId.set(rListingId, rImg);
          }
        });

        // Parse items if stored as JSON/array on row, or build from rows
        let items: OrderItem[] = [];
        if (first.items) {
          try {
            items = typeof first.items === 'string' ? JSON.parse(first.items) : first.items;
          } catch {
            items = [];
          }
        }

        if (!Array.isArray(items) || items.length === 0) {
          items = rows.map((r) => ({
            listingId: r.listing_id,
            itemBought: r.item_bought || 'Item',
            itemPrice: Number(r.item_price) || Number(r.price) || 0,
            quantity: Number(r.quantity) || 1,
            imageUrl: (typeof r.image_url === 'string' && r.image_url.trim()) || primaryOrderImageUrl || undefined,
            size: r.item_size || r.size || 'Standard',
            sellerName: r.seller_name,
            sellerId: r.seller_id,
          }));
        } else {
          // Ensure each item's image comes from `orders.image_url` (or durable snapshot) rather than stale deleted listing-images URLs
          items = items.map((it, idx) => {
            const matchedRowImg = it.listingId ? rowImageByListingId.get(String(it.listingId).trim()) : undefined;
            const existingImg = typeof it.imageUrl === 'string' ? it.imageUrl.trim() : '';
            const isDurableOrderImg = existingImg.includes('/order-images/');

            let resolvedImg = existingImg;
            if (items.length === 1 && primaryOrderImageUrl) {
              resolvedImg = primaryOrderImageUrl;
            } else if (matchedRowImg) {
              resolvedImg = matchedRowImg;
            } else if (!isDurableOrderImg && idx === 0 && primaryOrderImageUrl) {
              resolvedImg = primaryOrderImageUrl;
            } else if (!resolvedImg && primaryOrderImageUrl) {
              resolvedImg = primaryOrderImageUrl;
            }

            return {
              ...it,
              imageUrl: resolvedImg || undefined,
            };
          });
        }

        // Build order images strictly from `orders.image_url` (and per-item snapshots for multi-item orders)
        let images: string[] = [];
        if (items.length <= 1 && primaryOrderImageUrl) {
          images = [primaryOrderImageUrl];
        } else {
          const collected = new Set<string>();
          rowImageUrls.forEach((url) => collected.add(url));
          items.forEach((it) => {
            if (it.imageUrl && it.imageUrl.trim()) {
              collected.add(it.imageUrl.trim());
            }
          });
          if (collected.size === 0 && Array.isArray(first.images)) {
            first.images.filter(Boolean).forEach((img: string) => collected.add(img));
          }
          images = Array.from(collected);
        }

        const totalPrice = rows.reduce(
          (sum, r) => sum + (Number(r.price) || Number(r.item_price) || 0),
          0
        );
        const totalQuantity = rows.reduce((sum, r) => sum + (Number(r.quantity) || 1), 0);

        parsedSupabaseOrders.push({
          id: first.id,
          orderNumber: orderNum,
          invoiceNumber: first.invoice_number || orderNum.replace('PIN-', 'INV-'),
          listingId: first.listing_id,
          username: first.username || first.buyer_name || 'PinIn Buyer',
          userEmail: first.user_email || first.buyer_email || first.email || '',
          buyerName: first.buyer_name || first.username || 'PinIn Buyer',
          buyerEmail: first.buyer_email || first.user_email || first.email || '',
          buyerId: first.buyer_id,
          sellerName: first.seller_name || 'PinIn Verified Seller',
          sellerId: first.seller_id,
          delivery: first.delivery || first.delivery_address || 'Standard Delivery',
          deliveryEstimation: first.delivery_estimation || '2 to 5 days',
          recipientName: first.recipient_name,
          recipientPhone: first.recipient_phone,
          streetAddressLine1: first.street_address_line1,
          streetAddressLine2: first.street_address_line2,
          streetAddressLine3: first.street_address_line3,
          cityTown: first.city_town,
          province: first.province || 'Gauteng',
          postalCode: first.postal_code,
          deliveryInstructions: first.delivery_instructions,
          itemBought:
            items.length > 1
              ? `${items[0].itemBought} + ${items.length - 1} more`
              : first.item_bought || items[0]?.itemBought || 'Item',
          itemPrice: Number(first.item_price) || items[0]?.itemPrice || 0,
          price: totalPrice > 0 ? totalPrice : Number(first.price) || 0,
          quantity: totalQuantity > 0 ? totalQuantity : Number(first.quantity) || 1,
          dateBought: first.date_bought || new Date(first.created_at || Date.now()).toLocaleDateString(),
          status: first.status || first.delivery_status || 'Order placed',
          deliveryStatus: first.delivery_status || first.status || 'Order placed',
          shippingStatus: first.shipping_status || 'order_paid',
          packageInfo: first.package_info || 'Standard parcel',
          courier: first.courier || 'PinIn Express',
          trackingNumber: first.tracking_number || orderNum.replace('PIN-', 'PIN-TRK-'),
          latestUpdate: first.latest_update || 'Order confirmed and being prepared',
          latestUpdateTime: first.latest_update_time || first.created_at || new Date().toISOString(),
          imageUrl: primaryOrderImageUrl || images[0] || undefined,
          images,
          items,
          created_at: first.created_at,
        });
      });

      // Merge with local orders, avoiding duplicate orderNumbers
      const seenNumbers = new Set(parsedSupabaseOrders.map((o) => o.orderNumber));
      const combined = [
        ...parsedSupabaseOrders,
        ...localOrders.filter((l) => !seenNumbers.has(l.orderNumber)),
      ];
      return combined;
    }
  } catch (e) {
    console.warn('Orders query notice:', e);
  }

  return localOrders;
}

// Aliases for compatibility
export const fetchUserOrders = getUserOrders;

/**
 * Update order status and trigger Supabase Edge Function `send-order-email`
 */
export async function updateOrderStatus(orderId: string, newStatus: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('orders')
      .update({
        status: newStatus,
        delivery_status: newStatus,
        latest_update: `Order status updated to ${newStatus}`,
      })
      .eq('id', orderId);

    if (error) {
      console.warn('[Supabase Orders] updateOrderStatus notice:', error.message);
    }

    try {
      const lower = (newStatus || '').toLowerCase();
      if (lower === 'cancelled' || lower === 'refunded') {
        await supabase.functions.invoke('send-order-email', { body: { order_id: orderId, type: 'refund' } });
      } else if (lower === 'returned') {
        await supabase.functions.invoke('send-order-email', { body: { order_id: orderId, type: 'return' } });
      }
    } catch (e) {
      console.error('Email failed', e);
    }

    return !error;
  } catch (err) {
    console.warn('[Supabase Orders] updateOrderStatus error:', err);
    return false;
  }
}

export interface AvailableListingsSnapshot {
  ids: Set<string>;
  titles: Set<string>;
  titlesById: Record<string, string>;
  loaded: boolean;
}

export async function fetchAvailableListingsFromSupabase(): Promise<AvailableListingsSnapshot> {
  const ids = new Set<string>();
  const titles = new Set<string>();
  const titlesById: Record<string, string> = {};

  try {
    const pageSize = 1000;
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from('listings')
        .select('id, title, status')
        .range(from, from + pageSize - 1);

      if (error || !Array.isArray(data)) {
        return { ids, titles, titlesById, loaded: false };
      }

      for (const row of data as Array<{ id?: string | null; title?: string | null; status?: string | null }>) {
        const statusStr = typeof row.status === 'string' ? row.status.trim().toLowerCase() : '';
        if (statusStr === 'deleted' || statusStr === 'rejected' || statusStr === 'archived') {
          continue;
        }
        const rawId = row.id != null ? String(row.id).trim() : '';
        const rawTitle = typeof row.title === 'string' ? row.title.trim() : '';
        if (rawId) {
          ids.add(rawId.toLowerCase());
          if (rawTitle) {
            titlesById[rawId] = rawTitle;
          }
        }
        if (rawTitle) {
          titles.add(rawTitle.toLowerCase());
        }
      }

      if (data.length < pageSize) {
        break;
      }
      from += pageSize;
    }

    return { ids, titles, titlesById, loaded: true };
  } catch {
    return { ids, titles, titlesById, loaded: false };
  }
}

export function isListingAvailableInSnapshot(
  snapshot: AvailableListingsSnapshot,
  listingId?: string | null,
  fallbackTitle?: string | null
): boolean {
  if (!snapshot.loaded) return true;
  const cleanId = listingId != null ? String(listingId).trim().toLowerCase() : '';
  if (cleanId) {
    return snapshot.ids.has(cleanId);
  }
  const cleanTitle = fallbackTitle != null ? String(fallbackTitle).trim().toLowerCase() : '';
  if (cleanTitle && cleanTitle !== 'item') {
    return snapshot.titles.has(cleanTitle);
  }
  return false;
}

export function filterOrdersByAvailableListings(
  orders: OrderRecord[],
  snapshot: AvailableListingsSnapshot
): OrderRecord[] {
  if (!snapshot.loaded) return orders;

  const filtered: OrderRecord[] = [];
  for (const order of orders) {
    if (order.items && order.items.length > 0) {
      const availableItems = order.items.filter((it) =>
        isListingAvailableInSnapshot(snapshot, it.listingId || order.listingId, it.itemBought || order.itemBought)
      );
      if (availableItems.length === 0) {
        continue;
      }
      if (availableItems.length === order.items.length) {
        filtered.push(order);
      } else {
        const availableImages = Array.from(
          new Set(
            availableItems
              .map((it) => (typeof it.imageUrl === 'string' ? it.imageUrl.trim() : ''))
              .filter(Boolean)
          )
        );
        const summaryTitle =
          availableItems.length === 1
            ? availableItems[0].itemBought
            : `${availableItems[0].itemBought} + ${availableItems.length - 1} more`;
        filtered.push({
          ...order,
          listingId: availableItems[0].listingId || order.listingId,
          itemBought: summaryTitle,
          items: availableItems,
          imageUrl: availableImages[0] || order.imageUrl,
          images: availableImages.length > 0 ? availableImages : order.images,
        });
      }
    } else if (isListingAvailableInSnapshot(snapshot, order.listingId, order.itemBought)) {
      filtered.push(order);
    }
  }
  return filtered;
}
