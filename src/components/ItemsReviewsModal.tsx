import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, Package, Star, AlertCircle, Pencil, Trash2 } from 'lucide-react';
import {
  OrderRecord,
  AvailableListingsSnapshot,
  fetchAvailableListingsFromSupabase,
  isListingAvailableInSnapshot,
} from '../services/ordersService';
import { UserAccount } from '../types/furniture';
import { supabase } from '../supabaseClient';
import { getOptimizedImageUrl } from '../utils/imageOptimizer';
import { registerBackHandler } from '../utils/backNavigation';
import { ReviewGuidelinesModal } from './ReviewGuidelinesModal';

interface ItemsReviewsModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: OrderRecord[];
  user?: UserAccount;
}

interface BoughtReviewItem {
  key: string;
  orderId: string;
  listingId?: string;
  imageUrl: string;
  fallbackTitle: string;
}

interface SubmittedReviewItem {
  id: string;
  listing_id?: string | null;
  order_id?: string | null;
  item_title?: string | null;
  item_image_url?: string | null;
  first_name?: string | null;
  rating: number;
  review_title?: string | null;
  your_review?: string | null;
  created_at?: string | null;
}

export const ItemsReviewsModal: React.FC<ItemsReviewsModalProps> = ({
  isOpen,
  onClose,
  orders = [],
  user,
}) => {
  const [activeTab, setActiveTab] = useState<'order-items' | 'reviews-history'>('order-items');
  const [reviewedItems, setReviewedItems] = useState<SubmittedReviewItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [listingTitlesById, setListingTitlesById] = useState<Record<string, string>>({});
  const [orderImagesByOrderId, setOrderImagesByOrderId] = useState<Record<string, string>>({});
  const [orderImagesByListingId, setOrderImagesByListingId] = useState<Record<string, string>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [availableListings, setAvailableListings] = useState<AvailableListingsSnapshot>({
    ids: new Set(),
    titles: new Set(),
    titlesById: {},
    loaded: false,
  });
  const [isCheckingListings, setIsCheckingListings] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    setIsCheckingListings(true);
    fetchAvailableListingsFromSupabase()
      .then((snapshot) => {
        if (!isMounted) return;
        setAvailableListings(snapshot);
        if (snapshot.loaded && Object.keys(snapshot.titlesById).length > 0) {
          setListingTitlesById((prev) => ({ ...prev, ...snapshot.titlesById }));
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsCheckingListings(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  // View Review slide-in page state (opened from Reviews history)
  const [activeViewReview, setActiveViewReview] = useState<SubmittedReviewItem | null>(null);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeletingReview, setIsDeletingReview] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Write Review slide-in page state (supports both creating and editing an existing review)
  const [activeWriteItem, setActiveWriteItem] = useState<{
    reviewId?: string;
    orderId: string;
    listingId?: string;
    imageUrl: string;
    title: string;
  } | null>(null);
  const [firstName, setFirstName] = useState('');
  const [rating, setRating] = useState<number>(0);
  const [reviewTitle, setReviewTitle] = useState('');
  const [yourReview, setYourReview] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittedNotice, setSubmittedNotice] = useState(false);
  const [isGuidelinesOpen, setIsGuidelinesOpen] = useState(false);

  const pushedItemsReviewsHistoryRef = useRef(false);
  const pushedViewReviewHistoryRef = useRef(false);
  const pushedWriteReviewHistoryRef = useRef(false);
  const pushedGuidelinesHistoryRef = useRef(false);
  const ignorePopStateCountRef = useRef(0);
  const activeViewReviewRef = useRef(activeViewReview);
  activeViewReviewRef.current = activeViewReview;
  const activeWriteItemRef = useRef(activeWriteItem);
  activeWriteItemRef.current = activeWriteItem;
  const isGuidelinesOpenRef = useRef(isGuidelinesOpen);
  isGuidelinesOpenRef.current = isGuidelinesOpen;
  const isDeleteConfirmOpenRef = useRef(isDeleteConfirmOpen);
  isDeleteConfirmOpenRef.current = isDeleteConfirmOpen;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const resetWriteForm = () => {
    setFirstName('');
    setRating(0);
    setReviewTitle('');
    setYourReview('');
    setFormError('');
    setSubmittedNotice(false);
    setIsSubmitting(false);
  };

  const openViewReviewPage = (rev: SubmittedReviewItem) => {
    setDeleteError('');
    setIsDeleteConfirmOpen(false);
    isDeleteConfirmOpenRef.current = false;
    setActiveViewReview(rev);
    activeViewReviewRef.current = rev;
    try {
      window.history.pushState(
        { ...(window.history.state || {}), pininViewReview: true },
        '',
        window.location.href
      );
      pushedViewReviewHistoryRef.current = true;
    } catch {
      pushedViewReviewHistoryRef.current = false;
    }
  };

  const closeViewReviewPage = () => {
    setIsDeleteConfirmOpen(false);
    isDeleteConfirmOpenRef.current = false;
    setDeleteError('');
    setActiveViewReview(null);
    activeViewReviewRef.current = null;
    if (pushedViewReviewHistoryRef.current) {
      pushedViewReviewHistoryRef.current = false;
      ignorePopStateCountRef.current += 1;
      try {
        window.history.back();
      } catch {
        ignorePopStateCountRef.current = Math.max(0, ignorePopStateCountRef.current - 1);
      }
    }
  };

  const openWriteReviewPage = (
    item: {
      reviewId?: string;
      orderId: string;
      listingId?: string;
      imageUrl: string;
      title: string;
    },
    initialValues?: {
      firstName?: string;
      rating?: number;
      reviewTitle?: string;
      yourReview?: string;
    }
  ) => {
    resetWriteForm();
    if (initialValues) {
      setFirstName(initialValues.firstName || '');
      setRating(initialValues.rating || 0);
      setReviewTitle(initialValues.reviewTitle || '');
      setYourReview(initialValues.yourReview || '');
    }
    setActiveWriteItem(item);
    activeWriteItemRef.current = item;
    try {
      window.history.pushState(
        { ...(window.history.state || {}), pininWriteReview: true },
        '',
        window.location.href
      );
      pushedWriteReviewHistoryRef.current = true;
    } catch {
      pushedWriteReviewHistoryRef.current = false;
    }
  };

  const openGuidelinesPage = () => {
    setIsGuidelinesOpen(true);
    isGuidelinesOpenRef.current = true;
    try {
      window.history.pushState(
        { ...(window.history.state || {}), pininReviewGuidelines: true },
        '',
        window.location.href
      );
      pushedGuidelinesHistoryRef.current = true;
    } catch {
      pushedGuidelinesHistoryRef.current = false;
    }
  };

  const closeGuidelinesPage = () => {
    setIsGuidelinesOpen(false);
    isGuidelinesOpenRef.current = false;
    if (pushedGuidelinesHistoryRef.current) {
      pushedGuidelinesHistoryRef.current = false;
      ignorePopStateCountRef.current += 1;
      try {
        window.history.back();
      } catch {
        ignorePopStateCountRef.current = Math.max(0, ignorePopStateCountRef.current - 1);
      }
    }
  };

  const closeWriteReviewPage = () => {
    setIsGuidelinesOpen(false);
    isGuidelinesOpenRef.current = false;
    pushedGuidelinesHistoryRef.current = false;
    setActiveWriteItem(null);
    activeWriteItemRef.current = null;
    resetWriteForm();
    if (pushedWriteReviewHistoryRef.current) {
      pushedWriteReviewHistoryRef.current = false;
      ignorePopStateCountRef.current += 1;
      try {
        window.history.back();
      } catch {
        ignorePopStateCountRef.current = Math.max(0, ignorePopStateCountRef.current - 1);
      }
    }
  };

  const handleCloseItemsReviews = () => {
    if (isGuidelinesOpenRef.current) {
      closeGuidelinesPage();
      return;
    }
    if (isDeleteConfirmOpenRef.current) {
      setIsDeleteConfirmOpen(false);
      isDeleteConfirmOpenRef.current = false;
      return;
    }
    if (activeWriteItemRef.current) {
      closeWriteReviewPage();
      return;
    }
    if (activeViewReviewRef.current) {
      closeViewReviewPage();
      return;
    }
    if (pushedItemsReviewsHistoryRef.current) {
      pushedItemsReviewsHistoryRef.current = false;
      ignorePopStateCountRef.current += 1;
      try {
        window.history.back();
      } catch {
        ignorePopStateCountRef.current = Math.max(0, ignorePopStateCountRef.current - 1);
      }
    }
    onCloseRef.current();
  };

  // Push browser history state on open & manage Guidelines, Write Review, View Review, and Items Reviews back navigation
  useEffect(() => {
    if (!isOpen) return;
    ignorePopStateCountRef.current = 0;
    try {
      window.history.pushState(
        { ...(window.history.state || {}), pininItemsReviews: true },
        '',
        window.location.href
      );
      pushedItemsReviewsHistoryRef.current = true;
    } catch {
      pushedItemsReviewsHistoryRef.current = false;
    }

    const handlePopState = () => {
      if (ignorePopStateCountRef.current > 0) {
        ignorePopStateCountRef.current -= 1;
        return;
      }
      if (isGuidelinesOpenRef.current) {
        pushedGuidelinesHistoryRef.current = false;
        setIsGuidelinesOpen(false);
        isGuidelinesOpenRef.current = false;
        return;
      }
      if (isDeleteConfirmOpenRef.current) {
        setIsDeleteConfirmOpen(false);
        isDeleteConfirmOpenRef.current = false;
        return;
      }
      if (activeWriteItemRef.current) {
        pushedWriteReviewHistoryRef.current = false;
        setActiveWriteItem(null);
        activeWriteItemRef.current = null;
        resetWriteForm();
        return;
      }
      if (activeViewReviewRef.current) {
        pushedViewReviewHistoryRef.current = false;
        setActiveViewReview(null);
        activeViewReviewRef.current = null;
        setDeleteError('');
        return;
      }
      pushedItemsReviewsHistoryRef.current = false;
      onCloseRef.current();
    };

    window.addEventListener('popstate', handlePopState);
    const unregisterHardwareBack = registerBackHandler(() => {
      if (isGuidelinesOpenRef.current) {
        closeGuidelinesPage();
        return true;
      }
      if (isDeleteConfirmOpenRef.current) {
        setIsDeleteConfirmOpen(false);
        isDeleteConfirmOpenRef.current = false;
        return true;
      }
      if (activeWriteItemRef.current) {
        closeWriteReviewPage();
        return true;
      }
      if (activeViewReviewRef.current) {
        closeViewReviewPage();
        return true;
      }
      handleCloseItemsReviews();
      return true;
    });

    return () => {
      window.removeEventListener('popstate', handlePopState);
      unregisterHardwareBack();
    };
  }, [isOpen]);

  // Flatten all unique listings the user once bought across all orders (each unique listing appears only once)
  const boughtItems = useMemo<BoughtReviewItem[]>(() => {
    const uniqueList: BoughtReviewItem[] = [];
    const indexByListingId = new Map<string, number>();
    const indexByTitle = new Map<string, number>();

    const addUniqueItem = (entry: BoughtReviewItem) => {
      if (!isListingAvailableInSnapshot(availableListings, entry.listingId, entry.fallbackTitle)) {
        return;
      }
      const cleanListingId = entry.listingId ? String(entry.listingId).trim().toLowerCase() : '';
      const cleanTitle = (entry.fallbackTitle || '').trim().toLowerCase();

      let existingIdx: number | undefined;
      if (cleanListingId && indexByListingId.has(cleanListingId)) {
        existingIdx = indexByListingId.get(cleanListingId);
      } else if (cleanTitle && cleanTitle !== 'item' && indexByTitle.has(cleanTitle)) {
        existingIdx = indexByTitle.get(cleanTitle);
      }

      if (existingIdx !== undefined) {
        const existing = uniqueList[existingIdx];
        if (!existing.imageUrl && entry.imageUrl) {
          existing.imageUrl = entry.imageUrl;
        }
        if (!existing.listingId && entry.listingId) {
          existing.listingId = entry.listingId;
        }
        if (cleanListingId && !indexByListingId.has(cleanListingId)) {
          indexByListingId.set(cleanListingId, existingIdx);
        }
        if (cleanTitle && cleanTitle !== 'item' && !indexByTitle.has(cleanTitle)) {
          indexByTitle.set(cleanTitle, existingIdx);
        }
        return;
      }

      const newIdx = uniqueList.length;
      uniqueList.push(entry);
      if (cleanListingId) {
        indexByListingId.set(cleanListingId, newIdx);
      }
      if (cleanTitle && cleanTitle !== 'item') {
        indexByTitle.set(cleanTitle, newIdx);
      }
    };

    (orders || []).forEach((order, orderIdx) => {
      const orderImageUrl = (order.imageUrl || '').trim();
      if (order.items && order.items.length > 0) {
        order.items.forEach((it, itemIdx) => {
          const resolvedImage =
            order.items!.length === 1
              ? orderImageUrl || (it.imageUrl || '').trim()
              : (it.imageUrl || '').trim() || orderImageUrl;
          addUniqueItem({
            key: `${order.id || order.orderNumber || orderIdx}_${it.listingId || itemIdx}_${itemIdx}`,
            orderId: order.id,
            listingId: it.listingId || order.listingId,
            imageUrl: resolvedImage,
            fallbackTitle: it.itemBought || order.itemBought || 'Item',
          });
        });
      } else {
        addUniqueItem({
          key: `${order.id || order.orderNumber || orderIdx}_0`,
          orderId: order.id,
          listingId: order.listingId,
          imageUrl: orderImageUrl,
          fallbackTitle: order.itemBought || 'Item',
        });
      }
    });

    return uniqueList;
  }, [orders, availableListings]);

  const visibleReviewedItems = useMemo(
    () =>
      reviewedItems.filter((rev) =>
        isListingAvailableInSnapshot(availableListings, rev.listing_id, rev.item_title)
      ),
    [reviewedItems, availableListings]
  );

  // Load item titles from Supabase `listings` table (for both bought items and reviewed items)
  useEffect(() => {
    if (!isOpen) return;

    const listingIds = Array.from(
      new Set(
        [
          ...boughtItems.map((item) => (item.listingId ? String(item.listingId).trim() : '')),
          ...reviewedItems.map((rev) => (rev.listing_id ? String(rev.listing_id).trim() : '')),
        ].filter((id) => id.length > 0)
      )
    );

    if (listingIds.length === 0) return;

    let isMounted = true;
    supabase
      .from('listings')
      .select('id, title')
      .in('id', listingIds)
      .then(({ data, error }) => {
        if (!isMounted || error || !Array.isArray(data)) return;
        const map: Record<string, string> = {};
        data.forEach((row: any) => {
          if (row?.id && typeof row.title === 'string' && row.title.trim()) {
            map[String(row.id).trim()] = row.title.trim();
          }
        });
        setListingTitlesById((prev) => ({ ...prev, ...map }));
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, boughtItems, reviewedItems]);

  // Load reviewed item images from Supabase `orders` table (`image_url` column)
  useEffect(() => {
    if (!isOpen || reviewedItems.length === 0) return;

    const orderIds = Array.from(
      new Set(
        reviewedItems
          .map((rev) => (rev.order_id ? String(rev.order_id).trim() : ''))
          .filter(Boolean)
      )
    );
    const listingIds = Array.from(
      new Set(
        reviewedItems
          .map((rev) => (rev.listing_id ? String(rev.listing_id).trim() : ''))
          .filter(Boolean)
      )
    );

    let isMounted = true;

    const fetchOrderImages = async () => {
      if (orderIds.length > 0) {
        try {
          const { data } = await supabase
            .from('orders')
            .select('id, listing_id, image_url')
            .in('id', orderIds);
          if (isMounted && Array.isArray(data)) {
            const byOrder: Record<string, string> = {};
            const byListing: Record<string, string> = {};
            data.forEach((row: any) => {
              const url = typeof row?.image_url === 'string' ? row.image_url.trim() : '';
              if (!url) return;
              if (row?.id) byOrder[String(row.id).trim()] = url;
              if (row?.listing_id) byListing[String(row.listing_id).trim()] = url;
            });
            setOrderImagesByOrderId((prev) => ({ ...prev, ...byOrder }));
            setOrderImagesByListingId((prev) => ({ ...prev, ...byListing }));
          }
        } catch {}
      }

      if (listingIds.length > 0) {
        try {
          const { data } = await supabase
            .from('orders')
            .select('id, listing_id, image_url')
            .in('listing_id', listingIds)
            .order('created_at', { ascending: false });
          if (isMounted && Array.isArray(data)) {
            const byOrder: Record<string, string> = {};
            const byListing: Record<string, string> = {};
            data.forEach((row: any) => {
              const url = typeof row?.image_url === 'string' ? row.image_url.trim() : '';
              if (!url) return;
              if (row?.id && !byOrder[String(row.id).trim()]) {
                byOrder[String(row.id).trim()] = url;
              }
              if (row?.listing_id && !byListing[String(row.listing_id).trim()]) {
                byListing[String(row.listing_id).trim()] = url;
              }
            });
            setOrderImagesByOrderId((prev) => ({ ...prev, ...byOrder }));
            setOrderImagesByListingId((prev) => ({ ...prev, ...byListing }));
          }
        } catch {}
      }
    };

    fetchOrderImages();
    return () => {
      isMounted = false;
    };
  }, [isOpen, reviewedItems]);

  const resolveReviewImageFromOrders = (rev: SubmittedReviewItem): string => {
    const orderIdKey = rev.order_id ? String(rev.order_id).trim() : '';
    const listingIdKey = rev.listing_id ? String(rev.listing_id).trim() : '';

    if (orderIdKey && orderImagesByOrderId[orderIdKey]) {
      return orderImagesByOrderId[orderIdKey];
    }

    const matchedOrderById = orderIdKey
      ? orders.find((o) => String(o.id || '').trim() === orderIdKey)
      : undefined;
    if (matchedOrderById?.imageUrl && matchedOrderById.imageUrl.trim()) {
      return matchedOrderById.imageUrl.trim();
    }

    if (listingIdKey && orderImagesByListingId[listingIdKey]) {
      return orderImagesByListingId[listingIdKey];
    }

    const matchedBought = boughtItems.find(
      (b) =>
        (orderIdKey && String(b.orderId || '').trim() === orderIdKey) ||
        (listingIdKey && b.listingId && String(b.listingId).trim() === listingIdKey)
    );
    if (matchedBought?.imageUrl && matchedBought.imageUrl.trim()) {
      return matchedBought.imageUrl.trim();
    }

    return (rev.item_image_url || '').trim();
  };

  const resolveReviewTitle = (rev: SubmittedReviewItem): string => {
    const listingIdKey = rev.listing_id ? String(rev.listing_id).trim() : '';
    const orderIdKey = rev.order_id ? String(rev.order_id).trim() : '';
    const matchedBought = boughtItems.find(
      (b) =>
        (orderIdKey && String(b.orderId || '').trim() === orderIdKey) ||
        (listingIdKey && b.listingId && String(b.listingId).trim() === listingIdKey)
    );
    return (
      (listingIdKey && listingTitlesById[listingIdKey]) ||
      rev.item_title ||
      matchedBought?.fallbackTitle ||
      'Item'
    );
  };

  const formatReviewDateLabel = (iso?: string | null): string => {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime())
      ? ''
      : d.toLocaleDateString('en-ZA', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });
  };

  // Fetch user's submitted reviews from Supabase `product_reviews` for Reviews history
  const fetchReviewsHistory = async () => {
    setIsLoadingHistory(true);
    try {
      let resolvedUserId = user?.id && user.id !== 'guest' ? user.id.trim() : '';
      let resolvedEmail = user?.email ? user.email.trim().toLowerCase() : '';

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.user) {
          if (!resolvedUserId && sessionData.session.user.id) {
            resolvedUserId = sessionData.session.user.id;
          }
          if (!resolvedEmail && sessionData.session.user.email) {
            resolvedEmail = sessionData.session.user.email.trim().toLowerCase();
          }
        }
      } catch {}

      let rows: SubmittedReviewItem[] = [];
      if (resolvedUserId) {
        const { data, error } = await supabase
          .from('product_reviews')
          .select('*')
          .eq('user_id', resolvedUserId)
          .order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) {
          rows = data as SubmittedReviewItem[];
        }
      }

      if (rows.length === 0 && resolvedEmail) {
        const { data, error } = await supabase
          .from('product_reviews')
          .select('*')
          .ilike('user_email', resolvedEmail)
          .order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) {
          rows = data as SubmittedReviewItem[];
        }
      }

      setReviewedItems(rows);
    } catch {
      // Keep existing state on transient error
    } finally {
      setIsLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab('order-items');
    fetchReviewsHistory();
  }, [isOpen, user?.id, user?.email]);

  useEffect(() => {
    if (isOpen && activeTab === 'reviews-history') {
      fetchReviewsHistory();
    }
  }, [isOpen, activeTab]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWriteItem) return;

    const cleanFirstName = firstName.trim();
    const cleanReviewTitle = reviewTitle.trim();
    const cleanYourReview = yourReview.trim();

    if (!cleanFirstName) {
      setFormError('Please enter your first name.');
      return;
    }
    if (rating < 1 || rating > 5) {
      setFormError('Please choose a rating.');
      return;
    }
    if (!cleanReviewTitle) {
      setFormError('Please enter a review title.');
      return;
    }
    if (!cleanYourReview) {
      setFormError('Please write your review.');
      return;
    }

    setFormError('');
    setIsSubmitting(true);

    try {
      let resolvedUserId = user?.id && user.id !== 'guest' ? user.id : null;
      let resolvedEmail = user?.email || null;
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.user) {
          resolvedUserId = sessionData.session.user.id || resolvedUserId;
          resolvedEmail = sessionData.session.user.email || resolvedEmail;
        }
      } catch {}

      if (activeWriteItem.reviewId) {
        const updatePayload = {
          first_name: cleanFirstName,
          rating,
          review_title: cleanReviewTitle,
          your_review: cleanYourReview,
        };

        const { data: updatedRows, error } = await supabase
          .from('product_reviews')
          .update(updatePayload)
          .eq('id', activeWriteItem.reviewId)
          .select();

        if (error) {
          setFormError(error.message || 'Could not update your review. Please try again.');
          setIsSubmitting(false);
          return;
        }

        const updatedRecord: SubmittedReviewItem | null =
          Array.isArray(updatedRows) && updatedRows[0]
            ? (updatedRows[0] as SubmittedReviewItem)
            : activeViewReviewRef.current
            ? { ...activeViewReviewRef.current, ...updatePayload }
            : null;

        if (updatedRecord) {
          setReviewedItems((prev) =>
            prev.map((item) => (item.id === activeWriteItem.reviewId ? { ...item, ...updatedRecord } : item))
          );
          if (activeViewReviewRef.current?.id === activeWriteItem.reviewId) {
            const merged = { ...activeViewReviewRef.current, ...updatedRecord };
            setActiveViewReview(merged);
            activeViewReviewRef.current = merged;
          }
        }
      } else {
        const newReviewPayload = {
          listing_id: activeWriteItem.listingId || '',
          order_id: activeWriteItem.orderId || null,
          item_title: activeWriteItem.title,
          item_image_url: activeWriteItem.imageUrl || null,
          user_id: resolvedUserId,
          user_email: resolvedEmail,
          first_name: cleanFirstName,
          rating,
          review_title: cleanReviewTitle,
          your_review: cleanYourReview,
          visibility: "don't show",
        };

        const { data: insertedRows, error } = await supabase
          .from('product_reviews')
          .insert([newReviewPayload])
          .select();

        if (error) {
          setFormError(error.message || 'Could not submit your review. Please try again.');
          setIsSubmitting(false);
          return;
        }

        const insertedItem: SubmittedReviewItem =
          Array.isArray(insertedRows) && insertedRows[0]
            ? (insertedRows[0] as SubmittedReviewItem)
            : {
                id: `local_${Date.now()}`,
                ...newReviewPayload,
                created_at: new Date().toISOString(),
              };
        setReviewedItems((prev) => [insertedItem, ...prev]);
      }

      setSubmittedNotice(true);
      setIsSubmitting(false);
    } catch (err: any) {
      setFormError(err?.message || 'Could not submit your review. Please try again.');
      setIsSubmitting(false);
    }
  };

  const handleConfirmDeleteReview = async () => {
    const target = activeViewReviewRef.current;
    if (!target || isDeletingReview) return;

    setIsDeletingReview(true);
    setDeleteError('');

    try {
      const { error } = await supabase
        .from('product_reviews')
        .delete()
        .eq('id', target.id);

      if (error) {
        setDeleteError(error.message || 'Could not delete your review. Please try again.');
        setIsDeletingReview(false);
        return;
      }

      setReviewedItems((prev) => prev.filter((item) => item.id !== target.id));
      setIsDeletingReview(false);
      setIsDeleteConfirmOpen(false);
      isDeleteConfirmOpenRef.current = false;
      closeViewReviewPage();
    } catch (err: any) {
      setDeleteError(err?.message || 'Could not delete your review. Please try again.');
      setIsDeletingReview(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans select-none">
      {/* 1 & 2: Top Header Bar (1: Blue go back button, 2: "Items Reviews") */}
      <header className="shrink-0 z-30 w-full bg-white border-b border-gray-300">
        <div className="w-full max-w-md md:max-w-3xl mx-auto px-4 h-14 flex items-center justify-between relative">
          <button
            type="button"
            onClick={handleCloseItemsReviews}
            aria-label="Go back"
            className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50/50 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
          </button>

          <div className="absolute left-1/2 -translate-x-1/2">
            <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans whitespace-nowrap">
              Items Reviews
            </span>
          </div>

          <div className="w-6" />
        </div>
      </header>

      {/* 3 & 4: Top Tabs Row ("Order items" & "Reviews history") */}
      <div className="shrink-0 w-full bg-white border-b border-gray-300">
        <div className="w-full max-w-md md:max-w-3xl mx-auto px-4 py-2.5 grid grid-cols-2 gap-3">
          {/* 3: Order items */}
          <button
            type="button"
            onClick={() => setActiveTab('order-items')}
            className={`py-2 px-3 rounded-xl border text-xs sm:text-sm text-center cursor-pointer transition-colors ${
              activeTab === 'order-items'
                ? 'border-[#2D8EDE] bg-blue-50/40 font-extrabold text-[#2D8EDE]'
                : 'border-gray-300 bg-white font-bold text-gray-700'
            }`}
          >
            Order items
          </button>

          {/* 4: Reviews history */}
          <button
            type="button"
            onClick={() => setActiveTab('reviews-history')}
            className={`py-2 px-3 rounded-xl border text-xs sm:text-sm text-center cursor-pointer transition-colors ${
              activeTab === 'reviews-history'
                ? 'border-[#2D8EDE] bg-blue-50/40 font-extrabold text-[#2D8EDE]'
                : 'border-gray-300 bg-white font-bold text-gray-700'
            }`}
          >
            Reviews history
          </button>
        </div>
      </div>

      {/* Main Content: Order items vs Reviews history */}
      <main className="flex-1 w-full max-w-md md:max-w-3xl mx-auto overflow-y-auto divide-y divide-gray-300 bg-white">
        {isCheckingListings ? (
          <div className="w-full flex-1 bg-white min-h-[320px]" />
        ) : activeTab === 'order-items' ? (
          boughtItems.length > 0 ? (
            boughtItems.map((item) => {
              const title =
                (item.listingId && listingTitlesById[String(item.listingId).trim()]) ||
                item.fallbackTitle;
              const imgUrl =
                item.imageUrl && !failedImages[item.imageUrl] ? item.imageUrl : '';

              const handleOpenWrite = () =>
                openWriteReviewPage({
                  orderId: item.orderId,
                  listingId: item.listingId,
                  imageUrl: item.imageUrl,
                  title,
                });

              return (
                <div
                  key={item.key}
                  role="button"
                  tabIndex={0}
                  onClick={handleOpenWrite}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenWrite();
                    }
                  }}
                  className="grid grid-cols-[120px_1fr] sm:grid-cols-[150px_1fr] divide-x divide-gray-300 w-full min-h-[124px] bg-white cursor-pointer hover:bg-gray-50/70 active:bg-gray-100/60 transition-colors"
                >
                  {/* 5, 8, 11: Item image from Supabase `orders` table `image_url` column */}
                  <div className="p-2.5 flex items-center justify-center">
                    {imgUrl ? (
                      <img
                        src={getOptimizedImageUrl(imgUrl, { width: 240, quality: 75, format: 'webp' })}
                        alt={title}
                        onError={() => {
                          if (item.imageUrl) {
                            setFailedImages((prev) => ({ ...prev, [item.imageUrl]: true }));
                          }
                        }}
                        className="w-24 h-24 sm:w-28 sm:h-28 object-cover rounded-lg pointer-events-none select-none"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400">
                        <Package className="w-8 h-8 stroke-[1.5]" />
                      </div>
                    )}
                  </div>

                  {/* Right cell: Title (6, 9, 12), 5 grey stars (7, 10, 13), Blue "Write review" (14, 15, 16) */}
                  <div className="p-3.5 flex flex-col justify-between text-left">
                    {/* 6, 9, 12: Title from listings table */}
                    <h3 className="text-xs sm:text-sm font-black text-gray-900 line-clamp-2 leading-snug">
                      {title}
                    </h3>

                    {/* Bottom row: 5 grey stars on left + blue "Write review" on bottom right */}
                    <div className="flex items-end justify-between gap-2 pt-4">
                      {/* 7, 10, 13: 5 grey stars */}
                      <div className="flex items-center gap-0.5" aria-label="0 out of 5 stars">
                        {[1, 2, 3, 4, 5].map((starNum) => (
                          <Star
                            key={starNum}
                            className="w-4 h-4 text-gray-300 fill-gray-300 shrink-0"
                          />
                        ))}
                      </div>

                      {/* 14, 15, 16: "Write review" in blue */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenWrite();
                        }}
                        className="text-xs font-extrabold text-[#2D8EDE] hover:underline whitespace-nowrap cursor-pointer active:opacity-75"
                      >
                        Write review
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="p-10 text-center space-y-3 my-auto">
              <div className="w-14 h-14 rounded-full bg-blue-50 text-[#2D8EDE] flex items-center justify-center mx-auto">
                <Star className="w-7 h-7 stroke-[2]" />
              </div>
              <h2 className="text-sm font-extrabold text-gray-900">
                No items to review yet
              </h2>
              <p className="text-xs text-gray-500 max-w-xs mx-auto">
                Items you purchase on PinIn will appear here so you can review them.
              </p>
            </div>
          )
        ) : isLoadingHistory && visibleReviewedItems.length === 0 ? (
          <div className="p-6 space-y-4 animate-pulse">
            {[1, 2].map((i) => (
              <div key={i} className="flex gap-3 items-center">
                <div className="w-24 h-24 bg-gray-200 rounded-lg shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-3/4 bg-gray-200 rounded" />
                  <div className="h-3 w-1/3 bg-gray-200 rounded" />
                  <div className="h-3 w-5/6 bg-gray-200 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : visibleReviewedItems.length > 0 ? (
          visibleReviewedItems.map((rev) => {
            const rawImg = resolveReviewImageFromOrders(rev);
            const imgUrl = rawImg && !failedImages[rawImg] ? rawImg : '';
            const title = resolveReviewTitle(rev);
            const reviewDate = formatReviewDateLabel(rev.created_at);

            return (
              <div
                key={rev.id}
                role="button"
                tabIndex={0}
                onClick={() => openViewReviewPage(rev)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openViewReviewPage(rev);
                  }
                }}
                className="grid grid-cols-[120px_1fr] sm:grid-cols-[150px_1fr] divide-x divide-gray-300 last:border-b last:border-gray-300 w-full min-h-[124px] bg-white cursor-pointer hover:bg-gray-50/70 active:bg-gray-100/60 transition-colors"
              >
                {/* Item image */}
                <div className="p-2.5 flex items-center justify-center bg-white">
                  {imgUrl ? (
                    <img
                      src={getOptimizedImageUrl(imgUrl, { width: 240, quality: 75, format: 'webp' })}
                      alt={title}
                      onError={() => {
                        if (rawImg) {
                          setFailedImages((prev) => ({ ...prev, [rawImg]: true }));
                        }
                      }}
                      className="w-24 h-24 sm:w-28 sm:h-28 object-cover rounded-lg pointer-events-none select-none"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400">
                      <Package className="w-8 h-8 stroke-[1.5]" />
                    </div>
                  )}
                </div>

                {/* Reviewed item details */}
                <div className="p-3.5 flex flex-col justify-between bg-white text-left space-y-2">
                  <div className="space-y-1">
                    <h3 className="text-xs sm:text-sm font-black text-gray-900 line-clamp-2 leading-snug">
                      {title}
                    </h3>
                    <div className="flex items-center gap-0.5 pt-0.5" aria-label={`${rev.rating} out of 5 stars`}>
                      {[1, 2, 3, 4, 5].map((starNum) => (
                        <Star
                          key={starNum}
                          className={`w-4 h-4 shrink-0 ${
                            starNum <= Number(rev.rating || 0)
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-gray-300 fill-gray-300'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="space-y-0.5">
                    {rev.review_title && (
                      <p className="text-xs font-extrabold text-gray-900 line-clamp-1">
                        {rev.review_title}
                      </p>
                    )}
                    {rev.your_review && (
                      <p className="text-xs font-medium text-gray-600 line-clamp-2 leading-relaxed">
                        {rev.your_review}
                      </p>
                    )}
                    {reviewDate && (
                      <p className="text-[10px] font-bold text-gray-400 pt-0.5">
                        {reviewDate}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="p-10 text-center space-y-3 my-auto">
            <div className="w-14 h-14 rounded-full bg-blue-50 text-[#2D8EDE] flex items-center justify-center mx-auto">
              <Star className="w-7 h-7 stroke-[2]" />
            </div>
            <h2 className="text-sm font-extrabold text-gray-900">
              No reviews submitted yet
            </h2>
            <p className="text-xs text-gray-500 max-w-xs mx-auto">
              Items you have reviewed will appear here.
            </p>
          </div>
        )}
      </main>

      {/* Full Page View Review (Slide Transition Right to Left, opened from Reviews history) */}
      <AnimatePresence>
        {activeViewReview && (() => {
          const viewRawImg = resolveReviewImageFromOrders(activeViewReview);
          const viewImgUrl = viewRawImg && !failedImages[viewRawImg] ? viewRawImg : '';
          const viewTitle = resolveReviewTitle(activeViewReview);
          const viewDate = formatReviewDateLabel(activeViewReview.created_at);

          return (
            <motion.div
              key="view-review-page"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
              className="fixed inset-0 z-[55] bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans select-none"
            >
              {/* 1 & 2: Top Header Bar (1: Blue go back button, 2: "Review" centered) */}
              <header className="shrink-0 z-30 w-full bg-white border-b border-gray-300">
                <div className="w-full max-w-md md:max-w-3xl mx-auto px-4 h-14 flex items-center justify-between relative">
                  <button
                    type="button"
                    onClick={closeViewReviewPage}
                    aria-label="Go back"
                    className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50/50 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
                  </button>

                  <div className="absolute left-1/2 -translate-x-1/2">
                    <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans whitespace-nowrap">
                      Review
                    </span>
                  </div>

                  <div className="w-6" />
                </div>
              </header>

              {/* Main Content matching wireframe (3 on left; 4 & 8 top right, 5 stars, 6 title, 7 review+date & 9/10 icons) */}
              <main className="flex-1 w-full max-w-md md:max-w-3xl mx-auto overflow-y-auto bg-white">
                <div className="grid grid-cols-[120px_1fr] sm:grid-cols-[150px_1fr] divide-x divide-gray-300 border-b border-gray-300 w-full bg-white">
                  {/* 3: Item reviewed image loaded from orders.image_url */}
                  <div className="p-3 flex items-start justify-center bg-white">
                    {viewImgUrl ? (
                      <img
                        src={getOptimizedImageUrl(viewImgUrl, {
                          width: 240,
                          quality: 75,
                          format: 'webp',
                        })}
                        alt={viewTitle}
                        onError={() => {
                          if (viewRawImg) {
                            setFailedImages((prev) => ({ ...prev, [viewRawImg]: true }));
                          }
                        }}
                        className="w-24 h-24 sm:w-28 sm:h-28 object-cover rounded-lg pointer-events-none select-none"
                      />
                    ) : (
                      <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400">
                        <Package className="w-8 h-8 stroke-[1.5]" />
                      </div>
                    )}
                  </div>

                  {/* Right Details Column: 4, 5, 6, 7, 8, 9, 10 */}
                  <div className="p-3.5 flex flex-col justify-between bg-white text-left space-y-2.5 min-w-0">
                    {/* Top Row: 4 (Item Title) on left + 8 ("View guidelines" in blue) on right */}
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-xs sm:text-sm font-black text-gray-900 leading-snug break-words min-w-0">
                        {viewTitle}
                      </h2>
                      <button
                        type="button"
                        onClick={openGuidelinesPage}
                        className="text-[11px] sm:text-xs font-extrabold text-[#2D8EDE] hover:text-[#2579BE] whitespace-nowrap shrink-0 cursor-pointer active:opacity-75"
                      >
                        View guidelines
                      </button>
                    </div>

                    {/* 5: Stars rated */}
                    <div
                      className="flex items-center gap-0.5"
                      aria-label={`${activeViewReview.rating} out of 5 stars`}
                    >
                      {[1, 2, 3, 4, 5].map((starNum) => (
                        <Star
                          key={starNum}
                          className={`w-4 h-4 shrink-0 ${
                            starNum <= Number(activeViewReview.rating || 0)
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-gray-300 fill-gray-300'
                          }`}
                        />
                      ))}
                    </div>

                    {/* 6: Review Title */}
                    {activeViewReview.review_title && (
                      <p className="text-xs sm:text-sm font-extrabold text-gray-900 leading-snug">
                        {activeViewReview.review_title}
                      </p>
                    )}

                    {/* Bottom Row: 7 (Review text + Date below it) on left + 9 (Pencil) & 10 (Bin) on right */}
                    <div className="flex items-end justify-between gap-3 pt-0.5">
                      <div className="min-w-0 flex-1 space-y-1">
                        {activeViewReview.your_review && (
                          <p className="text-xs sm:text-sm font-medium text-gray-700 leading-relaxed whitespace-pre-wrap select-text break-words">
                            {activeViewReview.your_review}
                          </p>
                        )}
                        {viewDate && (
                          <p className="text-[11px] font-semibold text-gray-400 pt-0.5">
                            {viewDate}
                          </p>
                        )}
                      </div>

                      {/* 9 (Pencil icon) & 10 (Bin icon) */}
                      <div className="flex items-center gap-2 shrink-0 pb-0.5">
                        <button
                          type="button"
                          aria-label="Edit review"
                          onClick={() =>
                            openWriteReviewPage(
                              {
                                reviewId: activeViewReview.id,
                                orderId: activeViewReview.order_id || '',
                                listingId: activeViewReview.listing_id || undefined,
                                imageUrl: viewRawImg,
                                title: viewTitle,
                              },
                              {
                                firstName: activeViewReview.first_name || '',
                                rating: Number(activeViewReview.rating || 0),
                                reviewTitle: activeViewReview.review_title || '',
                                yourReview: activeViewReview.your_review || '',
                              }
                            )
                          }
                          className="p-1.5 rounded-lg text-gray-700 hover:text-[#2D8EDE] hover:bg-blue-50/50 active:scale-95 transition-all cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          aria-label="Delete review"
                          onClick={() => {
                            setDeleteError('');
                            setIsDeleteConfirmOpen(true);
                            isDeleteConfirmOpenRef.current = true;
                          }}
                          className="p-1.5 rounded-lg text-gray-700 hover:text-red-600 hover:bg-red-50/60 active:scale-95 transition-all cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </main>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Delete Review Confirmation Popup (no background blur, no icons) */}
      {isDeleteConfirmOpen && (
        <div
          className="fixed inset-0 z-[75] bg-black/45 flex items-center justify-center px-5 font-sans select-none"
          onClick={() => {
            if (isDeletingReview) return;
            setIsDeleteConfirmOpen(false);
            isDeleteConfirmOpenRef.current = false;
          }}
        >
          <div
            className="w-full max-w-xs bg-white rounded-2xl p-5 shadow-xl space-y-4 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-sm sm:text-base font-extrabold text-gray-900">
                Delete review
              </h3>
              <p className="text-xs sm:text-sm font-medium text-gray-600 leading-relaxed">
                Are you sure you want to delete your review?
              </p>
            </div>

            {deleteError && (
              <p className="text-xs font-bold text-red-600">
                {deleteError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={isDeletingReview}
                onClick={() => {
                  setIsDeleteConfirmOpen(false);
                  isDeleteConfirmOpenRef.current = false;
                }}
                className="px-4 py-2 rounded-xl border border-gray-300 bg-white text-xs sm:text-sm font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingReview}
                onClick={handleConfirmDeleteReview}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs sm:text-sm font-extrabold text-white disabled:opacity-50 cursor-pointer"
              >
                {isDeletingReview ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Page Write Review View (Slide Transition Right to Left) */}
      <AnimatePresence>
        {activeWriteItem && (
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
            className="fixed inset-0 z-60 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans"
          >
            {/* 1 & 2: Header with blue go back button & "Write Review" centered */}
            <header className="shrink-0 z-30 w-full bg-white border-b border-gray-300">
              <div className="w-full max-w-md md:max-w-3xl mx-auto px-4 h-14 flex items-center justify-between relative">
                <button
                  type="button"
                  onClick={closeWriteReviewPage}
                  aria-label="Go back"
                  className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50/50 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
                </button>

                <div className="absolute left-1/2 -translate-x-1/2">
                  <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans whitespace-nowrap">
                    Write Review
                  </span>
                </div>

                <div className="w-6" />
              </div>
            </header>

            {/* Form Body */}
            <form
              onSubmit={handleSubmitReview}
              className="flex-1 flex flex-col overflow-hidden w-full max-w-md md:max-w-3xl mx-auto"
            >
              <main className="flex-1 overflow-y-auto px-4 py-5 space-y-5 text-left">
                {/* 3 & 4: Chosen item image (from orders.image_url) and chosen item title */}
                <div className="flex items-center gap-3.5 pb-4 border-b border-gray-200">
                  <div className="shrink-0">
                    {activeWriteItem.imageUrl && !failedImages[activeWriteItem.imageUrl] ? (
                      <img
                        src={getOptimizedImageUrl(activeWriteItem.imageUrl, {
                          width: 200,
                          quality: 75,
                          format: 'webp',
                        })}
                        alt={activeWriteItem.title}
                        onError={() => {
                          setFailedImages((prev) => ({
                            ...prev,
                            [activeWriteItem.imageUrl]: true,
                          }));
                        }}
                        className="w-20 h-20 object-cover rounded-xl border border-gray-200 pointer-events-none select-none"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-xl bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-400">
                        <Package className="w-7 h-7 stroke-[1.5]" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <h2 className="text-sm sm:text-base font-black text-gray-900 leading-snug line-clamp-3">
                      {activeWriteItem.title}
                    </h2>
                  </div>
                </div>

                {/* 5: First Name */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="review-first-name"
                    className="block text-xs sm:text-sm font-extrabold text-gray-900"
                  >
                    First Name
                  </label>
                  <input
                    id="review-first-name"
                    type="text"
                    value={firstName}
                    onChange={(e) => {
                      setFirstName(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="Enter your first name"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-medium text-gray-900 bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2D8EDE] focus:border-[#2D8EDE] select-text"
                  />
                </div>

                {/* 6: Choose a rating with 5 stars below */}
                <div className="space-y-2">
                  <span className="block text-xs sm:text-sm font-extrabold text-gray-900">
                    Choose a rating
                  </span>
                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((starNum) => {
                      const isActive = starNum <= rating;
                      return (
                        <button
                          key={starNum}
                          type="button"
                          onClick={() => {
                            setRating(starNum);
                            if (formError) setFormError('');
                          }}
                          aria-label={`Rate ${starNum} out of 5 stars`}
                          className="p-0.5 cursor-pointer active:scale-90 transition-transform"
                        >
                          <Star
                            className={`w-7 h-7 transition-colors ${
                              isActive
                                ? 'text-amber-400 fill-amber-400'
                                : 'text-gray-300 fill-gray-300'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 7: Review title */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="review-title-input"
                    className="block text-xs sm:text-sm font-extrabold text-gray-900"
                  >
                    Review title
                  </label>
                  <input
                    id="review-title-input"
                    type="text"
                    value={reviewTitle}
                    onChange={(e) => {
                      setReviewTitle(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="Give your review a title"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-medium text-gray-900 bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2D8EDE] focus:border-[#2D8EDE] select-text"
                  />
                </div>

                {/* 8 & 10: Your review + "Tell us why you would recommend this to someone" */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="your-review-textarea"
                    className="block text-xs sm:text-sm font-extrabold text-gray-900"
                  >
                    Your review
                  </label>
                  <textarea
                    id="your-review-textarea"
                    rows={5}
                    maxLength={1000}
                    value={yourReview}
                    onChange={(e) => {
                      setYourReview(e.target.value.slice(0, 1000));
                      if (formError) setFormError('');
                    }}
                    placeholder="Tell us why you would recommend this to someone"
                    className="w-full px-3.5 py-3 text-xs sm:text-sm font-medium text-gray-900 bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2D8EDE] focus:border-[#2D8EDE] resize-none select-text"
                  />
                  <div className="flex items-center justify-between pt-0.5">
                    <button
                      type="button"
                      onClick={openGuidelinesPage}
                      className="text-xs sm:text-sm font-extrabold text-[#2D8EDE] hover:text-[#2579BE] active:opacity-75 transition-colors cursor-pointer"
                    >
                      View guidelines
                    </button>
                    <span
                      className={`text-xs font-bold ${
                        yourReview.length >= 1000 ? 'text-red-500' : 'text-gray-500'
                      }`}
                    >
                      {yourReview.length}/1000
                    </span>
                  </div>
                </div>

                {formError && (
                  <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}
              </main>

              {/* 9: Submit review button */}
              <footer className="shrink-0 bg-white border-t border-gray-200 px-4 py-3.5">
                <button
                  type="submit"
                  disabled={isSubmitting || submittedNotice}
                  className="w-full py-3.5 px-4 bg-[#2D8EDE] hover:bg-[#2579BE] disabled:opacity-50 text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition-all active:scale-95 cursor-pointer"
                >
                  {isSubmitting ? 'Submitting...' : 'Submit review'}
                </button>
              </footer>
            </form>

            {/* Centered Review Submitted Confirmation Popup (no icons) */}
            {submittedNotice && (
              <div className="fixed inset-0 z-[75] bg-black/45 flex items-center justify-center px-5 font-sans select-none">
                <div className="w-full max-w-xs bg-white rounded-2xl p-6 shadow-xl text-center space-y-4">
                  <div className="space-y-2">
                    <h3 className="text-base font-extrabold text-gray-900">
                      Review submitted
                    </h3>
                    <p className="text-xs sm:text-sm font-medium text-gray-600 leading-relaxed">
                      Your review has been submitted for approval. You can now view it in Reviews history.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeWriteReviewPage}
                    className="w-full py-2.5 px-4 bg-[#2D8EDE] hover:bg-[#2579BE] text-white font-extrabold text-xs sm:text-sm rounded-xl transition-colors active:scale-95 cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full-Page Review Guidelines View */}
      <ReviewGuidelinesModal
        isOpen={isGuidelinesOpen}
        onClose={closeGuidelinesPage}
      />
    </div>
  );
};
