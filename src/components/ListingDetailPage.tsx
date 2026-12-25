import React, { useState, useRef, useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Bookmark,
  MoreVertical,
  Flag,
  Share,
  Check,
  X,
  Tag,
  Image as ImageIcon,
  ShoppingCart,
  Plus,
  Minus,
  Truck,
  Star,
  Info,
  AlertCircle,
  ThumbsUp,
} from 'lucide-react';
import { FurnitureItem, UserAccount } from '../types/furniture';
import { getOptimizedImageUrl, BLANK_IMAGE, BLANK_WHITE_IMAGE } from '../utils/imageOptimizer';
import { addToCart, getCartItems } from '../services/cartService';
import { isListingInStock, getListingAvailableDate } from '../services/listingStockService';
import { fetchListingById } from '../services/listingsService';
import {
  ProductReview,
  calculateBayesianRating,
  fetchVisibleListingReviews,
  shouldShowOnListingPage,
  toggleReviewHelpful,
} from '../services/reviewsService';
import { Share as NativeShare } from '@capacitor/share';
import { supabase } from '../supabaseClient';
import { getListingAllImagesFromStorage } from '../services/storageService';
import { PhotoViewerModal } from './PhotoViewerModal';
import { ListingReviewsModal, StarRatingDisplay } from './ListingReviewsModal';
import { ReportReviewModal } from './ReportReviewModal';
import { FurnitureCard } from './FurnitureCard';
import { registerBackHandler } from '../utils/backNavigation';

const CLOTHING_SIZES = ['S', 'M', 'L', 'X', 'XL'] as const;
const SHOE_SIZES = ['3', '4', '5', '6', '7', '8', '9'] as const;

interface SizeChartRow {
  id?: string | number;
  listing_id?: string | null;
  label_size: string;
  uk: string;
  waist: string;
  hips: string;
  height: string;
  display_order?: number;
}

const DEFAULT_SIZE_CHART_ROWS: SizeChartRow[] = [
  { label_size: 'S', uk: '31', waist: '78-82', hips: '94-98', height: '170-175', display_order: 1 },
  { label_size: 'M', uk: '32', waist: '82-86', hips: '98-102', height: '175-180', display_order: 2 },
  { label_size: 'L', uk: '34', waist: '86-91', hips: '102-107', height: '180-185', display_order: 3 },
  { label_size: 'XL', uk: '36', waist: '91-96', hips: '107-112', height: '185-190', display_order: 4 },
  { label_size: 'XXL', uk: '38', waist: '96-102', hips: '112-118', height: '185-190', display_order: 5 },
];

function parseShoeSizeOptions(rawShoeSize?: string): string[] {
  const defaultSizes = [...SHOE_SIZES];
  if (!rawShoeSize || !rawShoeSize.trim()) return defaultSizes;
  const cleaned = rawShoeSize.trim().toLowerCase();
  if (cleaned === '3-9' || cleaned === '3 - 9' || cleaned === '3 to 9' || cleaned === 'all') {
    return defaultSizes;
  }
  const tokens = rawShoeSize
    .split(/[,;/]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return tokens.length > 0 ? tokens : defaultSizes;
}

interface ListingDetailPageProps {
  item: FurnitureItem | null;
  isOpen: boolean;
  onClose: () => void;
  isSaved?: boolean;
  onToggleSave: (id: string, e: React.MouseEvent) => void;
  onShare: (item: FurnitureItem) => void;
  onReport?: (item: FurnitureItem, reason: string, details?: string) => void;
  onOpenSearch?: () => void;
  onOpenCart?: () => void;
  user?: UserAccount;
  onOpenAuth?: (mode?: 'signin' | 'register') => void;
  allListings?: FurnitureItem[];
  savedItemIds?: string[];
  onSelectItem?: (item: FurnitureItem) => void;
  // Deprecated props kept optional for backwards compatibility
  onSendMessageToSeller?: (item: FurnitureItem, message: string) => void;
  onOpenUserProfile?: (userId: string, initialData?: any) => void;
  onOpenMessages?: () => void;
  onOpenNotifications?: () => void;
  unreadMessagesCount?: number;
  unreadNotificationsCount?: number;
}

const REPORT_REASONS = [
  "description doesn't match product",
  'wrong product image',
  'blurry product image',
  'high price',
  'duplicate product',
  'other',
];

function getEstimatedDeliveryDateRange(): string {
  const now = new Date();
  const start = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  const end = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);

  const startDay = String(start.getDate()).padStart(2, '0');
  const endDay = String(end.getDate()).padStart(2, '0');
  const endMonth = end.toLocaleDateString('en-US', { month: 'long' });

  if (start.getMonth() !== end.getMonth()) {
    const startMonth = start.toLocaleDateString('en-US', { month: 'long' });
    return `${startDay} ${startMonth} - ${endDay} ${endMonth}`;
  }
  return `${startDay} - ${endDay} ${endMonth}`;
}

export const ListingDetailPage: React.FC<ListingDetailPageProps> = ({
  item,
  isOpen,
  onClose,
  isSaved = false,
  onToggleSave,
  onShare,
  onReport,
  onOpenCart,
  user,
  onOpenAuth,
  allListings = [],
  savedItemIds = [],
  onSelectItem,
}) => {
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [failedThumbnails, setFailedThumbnails] = useState<Record<number, boolean>>({});
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDeliveryReturnsOpen, setIsDeliveryReturnsOpen] = useState(false);
  const [isAboutBrandOpen, setIsAboutBrandOpen] = useState(false);
  const [isSizeChartOpen, setIsSizeChartOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState("description doesn't match product");
  const [otherDetails, setOtherDetails] = useState('');
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [feedbackToast, setFeedbackToast] = useState<{ message: string; type: 'success' | 'warning' } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [listingImages, setListingImages] = useState<string[]>([BLANK_WHITE_IMAGE]);
  const [fetchedRelatedById, setFetchedRelatedById] = useState<Record<string, FurnitureItem>>({});
  const [deliveryReturnsTableText, setDeliveryReturnsTableText] = useState<string>('');
  const [sizeChartRows, setSizeChartRows] = useState<SizeChartRow[]>(DEFAULT_SIZE_CHART_ROWS);
  const [listingReviews, setListingReviews] = useState<ProductReview[]>([]);
  const [isLoadingReviews, setIsLoadingReviews] = useState(false);
  const [isAllReviewsOpen, setIsAllReviewsOpen] = useState(false);
  const [helpfulPendingIds, setHelpfulPendingIds] = useState<Record<string, boolean>>({});
  const [openListingReviewMenuId, setOpenListingReviewMenuId] = useState<string | null>(null);
  const [activeReportReview, setActiveReportReview] = useState<ProductReview | null>(null);
  const mainScrollRef = useRef<HTMLElement>(null);
  const pushedDeliveryHistoryRef = useRef(false);
  const pushedAboutBrandHistoryRef = useRef(false);
  const pushedSizeChartHistoryRef = useRef(false);
  const pushedReportReviewHistoryRef = useRef(false);

  const openDeliveryReturnsPage = () => {
    setIsDeliveryReturnsOpen(true);
    try {
      window.history.pushState(
        { ...(window.history.state || {}), pininDeliveryReturns: true },
        '',
        window.location.href
      );
      pushedDeliveryHistoryRef.current = true;
    } catch {
      pushedDeliveryHistoryRef.current = false;
    }
  };

  const closeDeliveryReturnsPage = () => {
    setIsDeliveryReturnsOpen(false);
    if (pushedDeliveryHistoryRef.current) {
      pushedDeliveryHistoryRef.current = false;
      try {
        window.history.back();
      } catch {}
    }
  };

  const openAboutBrandPage = () => {
    setIsAboutBrandOpen(true);
    try {
      window.history.pushState(
        { ...(window.history.state || {}), pininAboutBrand: true },
        '',
        window.location.href
      );
      pushedAboutBrandHistoryRef.current = true;
    } catch {
      pushedAboutBrandHistoryRef.current = false;
    }
  };

  const closeAboutBrandPage = () => {
    setIsAboutBrandOpen(false);
    if (pushedAboutBrandHistoryRef.current) {
      pushedAboutBrandHistoryRef.current = false;
      try {
        window.history.back();
      } catch {}
    }
  };

  const openSizeChartPage = () => {
    setIsSizeChartOpen(true);
    try {
      window.history.pushState(
        { ...(window.history.state || {}), pininSizeChart: true },
        '',
        window.location.href
      );
      pushedSizeChartHistoryRef.current = true;
    } catch {
      pushedSizeChartHistoryRef.current = false;
    }
  };

  const closeSizeChartPage = () => {
    setIsSizeChartOpen(false);
    if (pushedSizeChartHistoryRef.current) {
      pushedSizeChartHistoryRef.current = false;
      try {
        window.history.back();
      } catch {}
    }
  };

  const openListingReportReviewPage = (review: ProductReview) => {
    setOpenListingReviewMenuId(null);
    setActiveReportReview(review);
    try {
      window.history.pushState(
        { ...(window.history.state || {}), pininListingReportReview: true },
        '',
        window.location.href
      );
      pushedReportReviewHistoryRef.current = true;
    } catch {
      pushedReportReviewHistoryRef.current = false;
    }
  };

  const closeListingReportReviewPage = () => {
    setActiveReportReview(null);
    if (pushedReportReviewHistoryRef.current) {
      pushedReportReviewHistoryRef.current = false;
      try {
        window.history.back();
      } catch {}
    }
  };

  // Load ALL images from Supabase Storage bucket "listing-images" (folder OR direct file matching listing.id)
  useEffect(() => {
    if (!item?.id || !isOpen) return;
    const id = item.id.toString();
    let isMounted = true;

    const fetchListingImages = async () => {
      try {
        const imageUrls = await getListingAllImagesFromStorage(id);
        if (!isMounted) return;
        setListingImages(imageUrls.length > 0 ? imageUrls : [BLANK_WHITE_IMAGE]);
      } catch {
        if (isMounted) setListingImages([BLANK_WHITE_IMAGE]);
      }
    };

    fetchListingImages();
    return () => {
      isMounted = false;
    };
  }, [isOpen, item?.id]);

  useEffect(() => {
    // Scroll carousel & page to start on open or when switching to another listing
    if (isOpen) {
      setActiveImageIndex(0);
      setQuantity(1);
      if (carouselRef.current) {
        carouselRef.current.scrollTo({ left: 0, behavior: 'auto' });
      }
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTo({ top: 0, behavior: 'auto' });
      }
      setIsLoading(false);
      setSelectedSize('');
      setFeedbackToast(null);
      setIsDeliveryReturnsOpen(false);
      pushedDeliveryHistoryRef.current = false;
      setIsAboutBrandOpen(false);
      pushedAboutBrandHistoryRef.current = false;
      setIsSizeChartOpen(false);
      pushedSizeChartHistoryRef.current = false;
      setIsAllReviewsOpen(false);
      setOpenListingReviewMenuId(null);
      setActiveReportReview(null);
      pushedReportReviewHistoryRef.current = false;
    }
  }, [isOpen, item?.id]);

  // Close listing-level Report Review page when browser/phone back fires popstate
  useEffect(() => {
    if (!activeReportReview) return;
    const handlePopState = () => {
      pushedReportReviewHistoryRef.current = false;
      setActiveReportReview(null);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeReportReview]);

  // Fetch visible reviews from Supabase `product_reviews` for this listing
  useEffect(() => {
    if (!isOpen || !item?.id) {
      setListingReviews([]);
      return;
    }
    let isMounted = true;
    setIsLoadingReviews(true);
    fetchVisibleListingReviews(item.id)
      .then((rows) => {
        if (isMounted) setListingReviews(rows);
      })
      .catch(() => {
        if (isMounted) setListingReviews([]);
      })
      .finally(() => {
        if (isMounted) setIsLoadingReviews(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, item?.id]);

  const isSignedInUser = Boolean(user?.isLoggedIn && user?.id && user.id !== 'guest');
  const currentUserId = isSignedInUser && user?.id ? user.id.trim() : '';

  const bayesianRating = useMemo(
    () => calculateBayesianRating(listingReviews.map((r) => r.rating)),
    [listingReviews]
  );

  const featuredListingReviews = useMemo(
    () => listingReviews.filter(shouldShowOnListingPage),
    [listingReviews]
  );

  const handleToggleReviewHelpful = async (review: ProductReview) => {
    if (!isSignedInUser || !currentUserId) return;
    if (helpfulPendingIds[review.id]) return;

    setHelpfulPendingIds((prev) => ({ ...prev, [review.id]: true }));
    const res = await toggleReviewHelpful(review, currentUserId);
    setHelpfulPendingIds((prev) => ({ ...prev, [review.id]: false }));

    if (!res.error) {
      setListingReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? { ...r, helpful_count: res.helpfulCount, helpful_user_ids: res.helpfulUserIds }
            : r
        )
      );
    }
  };

  // Close Delivery & returns page when browser/phone back fires popstate
  useEffect(() => {
    if (!isDeliveryReturnsOpen) return;
    const handlePopState = () => {
      pushedDeliveryHistoryRef.current = false;
      setIsDeliveryReturnsOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isDeliveryReturnsOpen]);

  // Close About this brand page when browser/phone back fires popstate
  useEffect(() => {
    if (!isAboutBrandOpen) return;
    const handlePopState = () => {
      pushedAboutBrandHistoryRef.current = false;
      setIsAboutBrandOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isAboutBrandOpen]);

  // Close Size chart page when browser/phone back fires popstate
  useEffect(() => {
    if (!isSizeChartOpen) return;
    const handlePopState = () => {
      pushedSizeChartHistoryRef.current = false;
      setIsSizeChartOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isSizeChartOpen]);

  // Fetch Size chart rows from Supabase `size_chart` table
  useEffect(() => {
    if (!isOpen || !item?.id) return;
    let isMounted = true;

    const loadSizeChart = async () => {
      try {
        const { data, error } = await supabase
          .from('size_chart')
          .select('*')
          .order('display_order', { ascending: true });

        if (!isMounted || error || !Array.isArray(data) || data.length === 0) {
          return;
        }

        const normalizeRow = (row: Record<string, any>): SizeChartRow => ({
          id: row.id,
          listing_id: row.listing_id ? String(row.listing_id).trim() : null,
          label_size: String(row.label_size ?? row.size ?? '').trim(),
          uk: String(row.uk ?? '').trim(),
          waist: String(row.waist ?? '').trim(),
          hips: String(row.hips ?? '').trim(),
          height: String(row.height ?? '').trim(),
          display_order: typeof row.display_order === 'number' ? row.display_order : Number(row.display_order) || 0,
        });

        const parsedRows = data
          .map(normalizeRow)
          .filter((r) => r.label_size.length > 0);

        if (parsedRows.length === 0) return;

        const targetIdLower = String(item.id).trim().toLowerCase();
        const listingSpecific = parsedRows.filter(
          (r) => r.listing_id && r.listing_id.toLowerCase() === targetIdLower
        );
        const generalRows = parsedRows.filter((r) => !r.listing_id);

        const chosen =
          listingSpecific.length > 0
            ? listingSpecific
            : generalRows.length > 0
              ? generalRows
              : parsedRows;

        setSizeChartRows(chosen);
      } catch {
        // Keep default chart rows as fallback
      }
    };

    loadSizeChart();
    return () => {
      isMounted = false;
    };
  }, [isOpen, item?.id, isSizeChartOpen]);

  // Fetch Delivery & returns text from dedicated Supabase `delivery_and_returns` table
  useEffect(() => {
    if (!isOpen || !item?.id) return;
    let isMounted = true;

    const loadDeliveryReturnsInfo = async () => {
      try {
        const { data, error } = await supabase
          .from('delivery_and_returns')
          .select('*');

        if (!isMounted || error || !Array.isArray(data) || data.length === 0) return;

        const extractText = (row: Record<string, any>): string => {
          const val =
            row.content ??
            row.information ??
            row.info ??
            row.description ??
            row.text ??
            row.body ??
            row.message ??
            '';
          return typeof val === 'string' ? val.trim() : String(val || '').trim();
        };

        const targetIdLower = String(item.id).trim().toLowerCase();

        // 1. Prefer a row specifically assigned to this listing_id (if any)
        const specificRow = data.find((row: any) => {
          const rid = String(row.listing_id ?? '').trim().toLowerCase();
          return rid && rid === targetIdLower && extractText(row).length > 0;
        });
        if (specificRow) {
          setDeliveryReturnsTableText(extractText(specificRow));
          return;
        }

        // 2. Otherwise use the general row (listing_id is empty/null)
        const generalRow = data.find((row: any) => {
          const rid = String(row.listing_id ?? '').trim();
          return !rid && extractText(row).length > 0;
        });
        if (generalRow) {
          setDeliveryReturnsTableText(extractText(generalRow));
          return;
        }

        // 3. Otherwise use the first row with text
        const firstWithText = data.find((row: any) => extractText(row).length > 0);
        setDeliveryReturnsTableText(firstWithText ? extractText(firstWithText) : '');
      } catch {
        // Keep fallback
      }
    };

    loadDeliveryReturnsInfo();
    return () => {
      isMounted = false;
    };
  }, [isOpen, item?.id, isDeliveryReturnsOpen]);

  // Fetch any listing IDs listed in `items_you_might_like` that are not yet in `allListings`
  useEffect(() => {
    if (!isOpen || !item?.itemsYouMightLike || item.itemsYouMightLike.length === 0) return;

    const norm = (val: string) => val.trim().toLowerCase().replace(/\s+/g, ' ');
    const compact = (val: string) => val.trim().toLowerCase().replace(/\s+/g, '');
    const currentNorm = norm(String(item.id));
    const currentCompact = compact(String(item.id));

    const existingKeys = new Set<string>();
    for (const l of allListings) {
      if (!l?.id) continue;
      existingKeys.add(norm(String(l.id)));
      existingKeys.add(compact(String(l.id)));
    }
    for (const key of Object.keys(fetchedRelatedById)) {
      existingKeys.add(norm(key));
      existingKeys.add(compact(key));
    }

    const missingIds = item.itemsYouMightLike.filter((rawId) => {
      const n = norm(rawId);
      const c = compact(rawId);
      return (
        n &&
        n !== currentNorm &&
        c !== currentCompact &&
        !existingKeys.has(n) &&
        !existingKeys.has(c)
      );
    });

    if (missingIds.length === 0) return;

    let isMounted = true;
    Promise.all(
      missingIds.map(async (relId) => {
        const found = await fetchListingById(relId);
        return { relId, found };
      })
    )
      .then((results) => {
        if (!isMounted) return;
        const foundMap: Record<string, FurnitureItem> = {};
        for (const { relId, found } of results) {
          if (found) {
            foundMap[norm(String(found.id))] = found;
            foundMap[compact(String(found.id))] = found;
            foundMap[norm(relId)] = found;
            foundMap[compact(relId)] = found;
          }
        }
        if (Object.keys(foundMap).length > 0) {
          setFetchedRelatedById((prev) => ({ ...prev, ...foundMap }));
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [isOpen, item?.id, item?.itemsYouMightLike, allListings]);

  // Resolve "Items you might like": show ALL IDs from Supabase `items_you_might_like` column
  // preserving their exact order, or fall back to other listings in the app when empty.
  const relatedListings = useMemo<FurnitureItem[]>(() => {
    if (!item) return [];
    const norm = (val: string) => val.trim().toLowerCase().replace(/\s+/g, ' ');
    const compact = (val: string) => val.trim().toLowerCase().replace(/\s+/g, '');
    const currentNorm = norm(String(item.id));
    const currentCompact = compact(String(item.id));

    const poolByExactId = new Map<string, FurnitureItem>();
    const poolByNormId = new Map<string, FurnitureItem>();
    const poolByCompactId = new Map<string, FurnitureItem>();
    for (const candidate of [...allListings, ...Object.values(fetchedRelatedById)]) {
      if (!candidate?.id) continue;
      const exactKey = String(candidate.id).trim();
      const normKey = norm(exactKey);
      const compactKey = compact(exactKey);
      if (normKey === currentNorm || compactKey === currentCompact) continue;
      if (!poolByExactId.has(exactKey)) poolByExactId.set(exactKey, candidate);
      if (!poolByNormId.has(normKey)) poolByNormId.set(normKey, candidate);
      if (!poolByCompactId.has(compactKey)) poolByCompactId.set(compactKey, candidate);
    }

    const configuredIds = item.itemsYouMightLike || [];
    if (configuredIds.length > 0) {
      const matched: FurnitureItem[] = [];
      const seen = new Set<string>();
      for (const rawId of configuredIds) {
        const trimmed = rawId.trim();
        if (!trimmed) continue;
        const found =
          poolByExactId.get(trimmed) ||
          poolByNormId.get(norm(trimmed)) ||
          poolByCompactId.get(compact(trimmed)) ||
          poolByCompactId.get(compact(`listing ${trimmed}`));
        if (found) {
          const foundKey = norm(String(found.id));
          if (!seen.has(foundKey)) {
            seen.add(foundKey);
            matched.push(found);
          }
        }
      }
      if (matched.length > 0) {
        return matched;
      }
    }

    // Fallback when no IDs are set in `items_you_might_like`: show other listings in the app
    const others = allListings.filter((candidate) => {
      if (!candidate?.id) return false;
      const n = norm(String(candidate.id));
      const c = compact(String(candidate.id));
      return n !== currentNorm && c !== currentCompact;
    });
    const sameCategory = others.filter(
      (c) =>
        item.category &&
        c.category &&
        c.category.toLowerCase().trim() === item.category.toLowerCase().trim()
    );
    const remaining = others.filter((c) => !sameCategory.some((sc) => sc.id === c.id));
    return [...sameCategory, ...remaining].slice(0, 8);
  }, [item, allListings, fetchedRelatedById]);

  // Record view into Supabase `listing_views` table
  useEffect(() => {
    if (isOpen && item?.id) {
      supabase.auth
        .getUser()
        .then(({ data }) => {
          const currentUser = data?.user;
          supabase
            .from('listing_views')
            .insert([
              {
                listing_id: item.id,
                listing_title: item.title,
                user_id: currentUser?.id || null,
                user_email: currentUser?.email || null,
              },
            ])
            .then();
        })
        .catch(() => {});
    }
  }, [isOpen, item?.id]);

  const carouselRef = useRef<HTMLDivElement>(null);

  const handleOverlayBackRef = useRef<() => boolean>(() => false);
  handleOverlayBackRef.current = () => {
    if (activeReportReview) {
      closeListingReportReviewPage();
      return true;
    }
    if (isPhotoModalOpen) {
      setIsPhotoModalOpen(false);
      return true;
    }
    if (isDeliveryReturnsOpen) {
      closeDeliveryReturnsPage();
      return true;
    }
    if (isAboutBrandOpen) {
      closeAboutBrandPage();
      return true;
    }
    if (isSizeChartOpen) {
      closeSizeChartPage();
      return true;
    }
    if (isReportModalOpen) {
      setIsReportModalOpen(false);
      return true;
    }
    if (isMenuOpen) {
      setIsMenuOpen(false);
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!isOpen) return;
    return registerBackHandler(() => handleOverlayBackRef.current());
  }, [isOpen]);

  if (!isOpen || !item) return null;

  const isItemInStock = isListingInStock(item);
  const itemAvailableDate = getListingAvailableDate(item);
  const allImages = listingImages.length > 0 ? listingImages : [BLANK_WHITE_IMAGE];
  const isShoeListing = Boolean(
    (item.category && item.category.toLowerCase().includes('shoe')) ||
      (item.shoeSize && item.shoeSize.trim().length > 0)
  );
  const availableClothingSizes = CLOTHING_SIZES.filter((sz) => {
    const availability = item.sizeAvailability;
    if (!availability) return true;
    return availability[sz] !== false;
  });
  const sizeOptions: readonly string[] = isShoeListing
    ? parseShoeSizeOptions(item.shoeSize)
    : availableClothingSizes;

  const handleCarouselScroll = () => {
    if (carouselRef.current) {
      const { scrollLeft, clientWidth } = carouselRef.current;
      if (clientWidth > 0) {
        const nextIndex = Math.max(
          0,
          Math.min(allImages.length - 1, Math.round(scrollLeft / clientWidth))
        );
        if (nextIndex !== activeImageIndex) {
          setActiveImageIndex(nextIndex);
        }
      }
    }
  };

  const scrollToImageIndex = (index: number) => {
    const validIndex = Math.max(0, Math.min(index, allImages.length - 1));
    setActiveImageIndex(validIndex);
    if (carouselRef.current) {
      carouselRef.current.scrollTo({
        left: validIndex * carouselRef.current.clientWidth,
        behavior: 'smooth',
      });
    }
  };

  const handlePrevImage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (allImages.length <= 1) return;
    const prev = activeImageIndex > 0 ? activeImageIndex - 1 : allImages.length - 1;
    scrollToImageIndex(prev);
  };

  const handleNextImage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (allImages.length <= 1) return;
    const next = activeImageIndex < allImages.length - 1 ? activeImageIndex + 1 : 0;
    scrollToImageIndex(next);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        handlePrevImage();
      } else if (e.key === 'ArrowRight') {
        handleNextImage();
      } else if (e.key === 'Escape') {
        if (isDeliveryReturnsOpen) {
          closeDeliveryReturnsPage();
        } else if (isAboutBrandOpen) {
          closeAboutBrandPage();
        } else if (isSizeChartOpen) {
          closeSizeChartPage();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeImageIndex, allImages.length, isDeliveryReturnsOpen, isAboutBrandOpen, isSizeChartOpen]);

  const handleAddToCart = () => {
    if (!item.isAccessory && !selectedSize) {
      setFeedbackToast({ message: 'select size', type: 'warning' });
      setTimeout(() => {
        setFeedbackToast(null);
      }, 2500);
      return;
    }

    const currentCart = getCartItems();
    const alreadyInCart = currentCart.some((c) => c.listingId === item.id);
    if (alreadyInCart) {
      setFeedbackToast({ message: 'item is already in users cart', type: 'warning' });
      setTimeout(() => {
        setFeedbackToast(null);
      }, 4000);
      return;
    }

    const finalQty = Math.min(5, Math.max(1, quantity));
    addToCart(item, finalQty, item.isAccessory ? undefined : selectedSize);
    setFeedbackToast({ message: 'Added to your cart!', type: 'success' });
    setTimeout(() => {
      setFeedbackToast(null);
    }, 2500);
  };

  const handleBuyNow = () => {
    if (!item.isAccessory && !selectedSize) {
      setFeedbackToast({ message: 'select size', type: 'warning' });
      setTimeout(() => {
        setFeedbackToast(null);
      }, 2500);
      return;
    }

    const finalQty = Math.min(5, Math.max(1, quantity));
    addToCart(item, finalQty, item.isAccessory ? undefined : selectedSize);
    if (onOpenCart) {
      onOpenCart();
    }
  };

  const handleConfirmReport = () => {
    if (onReport) {
      const finalReason = reportReason;
      const customText = reportReason.toLowerCase() === 'other' ? otherDetails.trim() : undefined;
      onReport(item, finalReason, customText);
    }
    setIsReportModalOpen(false);
    setIsMenuOpen(false);
    setOtherDetails('');
  };

  const handleNativeShare = async (itemToShare: FurnitureItem) => {
    const shareUrl = `https://pinin.co.za/product/${itemToShare.id}`;
    const shareText = `I found this ${itemToShare.title} (R${itemToShare.price}) on PinIn. Check it out: ${shareUrl}`;

    try {
      await NativeShare.share({
        title: 'Check this on PinIn',
        text: shareText,
        url: shareUrl,
        dialogTitle: 'Share Furniture Listing',
      });
    } catch {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(shareUrl);
      }
    }
  };

  const sellerDisplayName = item.seller?.name || 'PinIn Verified Seller';

  return (
    <div
      className="fixed inset-0 z-50 bg-gray-50 flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans"
      onClick={() => setIsMenuOpen(false)}
    >
      {/* Top Header Bar */}
      <header className="shrink-0 z-30 w-full bg-white border-b border-gray-200 shadow-xs">
        <div className="w-full max-w-md md:max-w-7xl mx-auto px-4 md:px-6 lg:px-8 h-14 flex items-center justify-between relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Go back"
            className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
          </button>

          <div className="absolute left-1/2 -translate-x-1/2 max-w-[200px] sm:max-w-xs truncate px-2 text-center">
            <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans truncate block">
              {item.title}
            </span>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsMenuOpen((prev) => !prev);
              }}
              aria-label="More options"
              className="p-2 -mr-2 rounded-lg text-gray-800 hover:bg-gray-100 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
            >
              <MoreVertical className="w-5 h-5 text-gray-700 hover:text-[#2D8EDE]" />
            </button>

            {isMenuOpen && (
              <div
                className="absolute right-0 mt-2 w-44 bg-white rounded-2xl shadow-xl border border-gray-200 py-1 z-40 animate-in fade-in zoom-in-95 duration-100"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={async () => {
                    setIsMenuOpen(false);
                    await handleNativeShare(item);
                    onShare?.(item);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-semibold text-gray-700 hover:bg-blue-50 hover:text-[#2D8EDE] flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Share className="w-4 h-4 text-gray-500" />
                  <span>Share Listing</span>
                </button>

                <div className="h-px bg-gray-100 my-1" />

                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    setIsReportModalOpen(true);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-semibold text-gray-900 hover:bg-gray-100 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Flag className="w-4 h-4 text-gray-900" />
                  <span>Report Listing</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        ref={mainScrollRef}
        className="flex-1 w-full max-w-md md:max-w-7xl mx-auto overflow-y-auto touch-pan-y px-4 md:px-6 lg:px-8 pt-4 pb-12"
        style={{ touchAction: 'pan-y' }}
      >
        {isLoading ? (
          <div className="w-full max-w-2xl mx-auto space-y-4 animate-pulse">
            {/* Shimmer Hero Image */}
            <div className="aspect-4/3 w-full bg-gradient-to-r from-gray-200 via-gray-100 to-gray-200 rounded-3xl relative overflow-hidden" />

            {/* Shimmer Thumbnails */}
            <div className="flex gap-2.5 pt-1">
              <div className="w-14 h-14 bg-gray-200 rounded-xl" />
              <div className="w-14 h-14 bg-gray-200 rounded-xl" />
              <div className="w-14 h-14 bg-gray-200 rounded-xl" />
            </div>

            {/* Shimmer Badges */}
            <div className="flex gap-2 pt-2">
              <div className="h-6 w-20 bg-gray-200 rounded-lg" />
              <div className="h-6 w-32 bg-gray-200 rounded-lg" />
              <div className="h-6 w-24 bg-gray-200 rounded-lg" />
            </div>

            {/* Shimmer Title Lines */}
            <div className="space-y-2 pt-1">
              <div className="h-7 w-4/5 bg-gray-200 rounded-lg" />
              <div className="h-7 w-2/5 bg-gray-200 rounded-lg" />
            </div>

            {/* Shimmer Price Pill */}
            <div className="h-9 w-36 bg-gray-200 rounded-xl" />

            {/* Shimmer Delivery and Seller cards */}
            <div className="h-16 w-full bg-gray-200 rounded-2xl" />
            <div className="h-20 w-full bg-gray-200 rounded-2xl" />

            {/* Shimmer Description Lines */}
            <div className="space-y-2 pt-2">
              <div className="h-4 w-full bg-gray-200 rounded" />
              <div className="h-4 w-5/6 bg-gray-200 rounded" />
              <div className="h-4 w-3/4 bg-gray-200 rounded" />
              <div className="h-4 w-1/2 bg-gray-200 rounded" />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-8 items-start">
          {/* Left Column: Photos Carousel & Details */}
          <div className="md:col-span-6 lg:col-span-7 space-y-3.5">
            {/* Swipeable Images Carousel - Full Size Edge-to-Edge Without White Corners */}
            <div className="-mx-4 -mt-4 md:mx-0 md:mt-0 relative w-[calc(100%+2rem)] md:w-full h-[380px] sm:h-[480px] overflow-hidden group rounded-none">
              <div
                ref={carouselRef}
                onScroll={handleCarouselScroll}
                className="w-full h-full flex flex-nowrap gap-0 p-0 m-0 overflow-x-auto overflow-y-hidden snap-x snap-mandatory scroll-smooth no-scrollbar touch-pan-x rounded-none"
                style={{
                  scrollSnapType: 'x mandatory',
                  touchAction: 'pan-x',
                  scrollBehavior: 'smooth',
                  WebkitOverflowScrolling: 'touch',
                  overscrollBehaviorX: 'contain',
                }}
              >
                {allImages.map((imgUrl, idx) => (
                  <div
                    key={idx}
                    onClick={() => setIsPhotoModalOpen(true)}
                    className="w-full min-w-full max-w-full basis-full h-full shrink-0 grow-0 p-0 m-0 snap-center snap-always relative flex items-center justify-center cursor-pointer rounded-none"
                    style={{
                      scrollSnapAlign: 'center',
                      scrollSnapStop: 'always',
                    }}
                  >
                    <img
                      src={typeof navigator !== 'undefined' && !navigator.onLine ? BLANK_WHITE_IMAGE : imgUrl}
                      alt={`${item.title} photo ${idx + 1}`}
                      onError={(e) => {
                        e.currentTarget.src = BLANK_WHITE_IMAGE;
                      }}
                      className="w-full h-full block object-cover select-none rounded-none p-0 m-0"
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                    />
                  </div>
                ))}
              </div>



              {/* Photo counter */}
              {allImages.length > 1 && (
                <div className="absolute bottom-3 left-3 bg-black/70 text-white text-xs font-bold px-2.5 py-1 rounded-full backdrop-blur-xs z-10 pointer-events-none shadow-md">
                  {activeImageIndex + 1}/{allImages.length}
                </div>
              )}
            </div>

            {/* Thumbnail preview strip */}
            {allImages.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                {allImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => scrollToImageIndex(idx)}
                    className={`relative shrink-0 w-16 h-16 rounded-xl overflow-hidden border-2 transition-all cursor-pointer bg-white ${
                      activeImageIndex === idx
                        ? 'border-[#2D8EDE] ring-2 ring-blue-200 scale-95'
                        : 'border-gray-200 hover:border-gray-400 opacity-70 hover:opacity-100'
                    }`}
                  >
                    {failedThumbnails[idx] ? (
                      <div className="w-full h-full bg-white flex items-center justify-center">
                        <ImageIcon className="w-6 h-6 text-gray-300" />
                      </div>
                    ) : (
                      <img
                        src={img}
                        alt=""
                        onError={() => {
                          setFailedThumbnails((prev) => ({ ...prev, [idx]: true }));
                        }}
                        className="w-full h-full object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* Description (Clean, with grey divider) */}
            <div className="py-4 border-b border-gray-200 space-y-2">
              <h2 className="text-xs font-black text-gray-900 uppercase tracking-wider">
                <span>Description</span>
              </h2>
              <p className="text-xs sm:text-sm text-gray-700 leading-relaxed font-medium whitespace-pre-line">
                {item.description ||
                  'High quality apparel piece available on PinIn. Well maintained and ready for immediate purchase.'}
              </p>
            </div>


          </div>

          {/* Right Column: Title, Price, Details, and Seller Info */}
          <div className="md:col-span-6 lg:col-span-5 space-y-4">
            {/* Title, Price, Save Bookmark & Share (Clean, with grey divider) */}
            <div className="pb-4 border-b border-gray-200 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <h1 className="text-lg sm:text-xl font-black text-gray-900 tracking-tight leading-tight">
                    {item.title}
                  </h1>
                </div>

                {/* Save / Bookmark Icon */}
                <button
                  type="button"
                  onClick={(e) => onToggleSave(item.id, e)}
                  aria-label={isSaved ? 'Remove from saved' : 'Save listing'}
                  className="w-10 h-10 rounded-xl bg-gray-50 hover:bg-blue-50 border border-gray-200 flex items-center justify-center text-gray-700 hover:text-[#2D8EDE] active:scale-90 transition-all shrink-0 cursor-pointer"
                >
                  <Bookmark
                    className={`w-5 h-5 ${
                      isSaved
                        ? 'fill-[#2D8EDE] text-[#2D8EDE]'
                        : 'text-gray-700 hover:text-[#2D8EDE]'
                    }`}
                  />
                </button>
              </div>

              {/* Price & Share */}
              <div className="flex items-center justify-between pt-1">
                {item.salePrice !== undefined && item.salePrice !== null && item.salePrice > 0 ? (
                  <div className="bg-[#2D8EDE] text-white px-4 py-1.5 rounded-lg shadow-xs inline-flex flex-col items-start leading-tight">
                    <span className="line-through text-white/70 text-xs font-semibold">
                      R{item.originalPrice || item.price}
                    </span>
                    <span className="text-base sm:text-lg font-black text-white">
                      R{item.salePrice}
                    </span>
                  </div>
                ) : (
                  <div className="bg-[#2D8EDE] text-white text-base sm:text-lg font-black px-4 py-1.5 rounded-lg shadow-xs inline-flex items-center">
                    R{item.price}
                  </div>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    await handleNativeShare(item);
                    onShare?.(item);
                  }}
                  className="py-1.5 px-3 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Share className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
              </div>

              {/* Value Highlights */}
              <div className="pt-2 space-y-2">
                <div
                  className={`w-full text-white text-xs font-extrabold py-2 px-2.5 rounded-lg shadow-xs flex items-center justify-center text-center ${
                    isItemInStock ? 'bg-[#2D8EDE]' : 'bg-gray-600'
                  }`}
                >
                  {isItemInStock
                    ? item.stockType?.toLowerCase().includes('in stock')
                      ? 'In stock'
                      : item.stockType
                      ? item.stockType.charAt(0).toUpperCase() + item.stockType.slice(1)
                      : 'Made to order'
                    : 'Out of stock'}
                </div>

                {/* Delivery & Returns clickable row */}
                <button
                  type="button"
                  onClick={openDeliveryReturnsPage}
                  className="w-full flex items-center justify-between py-2.5 px-1 text-left text-xs sm:text-sm font-extrabold text-gray-900 hover:text-[#2D8EDE] active:opacity-75 transition-colors cursor-pointer"
                >
                  <span>Delivery &amp; Returns</span>
                  <ChevronRight className="w-4 h-4 text-gray-500 shrink-0" />
                </button>

                {/* About this brand clickable row */}
                <button
                  type="button"
                  onClick={openAboutBrandPage}
                  className="w-full flex items-center justify-between py-2.5 px-1 text-left text-xs sm:text-sm font-extrabold text-gray-900 hover:text-[#2D8EDE] active:opacity-75 transition-colors cursor-pointer border-t border-gray-200"
                >
                  <span>About this brand</span>
                  <ChevronRight className="w-4 h-4 text-gray-500 shrink-0" />
                </button>
              </div>

              {/* Sizes: Hidden when accessories === 'yes', otherwise Shoe sizes (3-9) or Clothing sizes (S, M, L, X, XL) */}
              {!item.isAccessory && (
                <div className="pt-3 border-t border-gray-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-gray-900 uppercase tracking-wider">
                      {isShoeListing ? 'Select Shoe Size' : 'Select Size'}
                    </span>
                    <span className="text-xs font-black text-[#2D8EDE]">
                      Size: {selectedSize || 'Not selected'}
                    </span>
                  </div>
                  {sizeOptions.length > 0 ? (
                    <div className={`grid gap-1.5 ${sizeOptions.length === 7 ? 'grid-cols-7' : 'grid-cols-5'}`}>
                      {sizeOptions.map((sz) => {
                        const isSelected = selectedSize === sz;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setSelectedSize(sz)}
                            className={`py-2 px-1 text-center font-black text-xs rounded-xl border transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-[#2D8EDE] text-white border-[#2D8EDE] shadow-xs'
                                : 'bg-white text-gray-800 border-gray-300 hover:border-[#2D8EDE]'
                            }`}
                          >
                            {sz}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs font-semibold text-gray-500">
                      No sizes currently available
                    </p>
                  )}

                  {/* Size chart clickable row below Select Size */}
                  <button
                    type="button"
                    onClick={openSizeChartPage}
                    className="w-full flex items-center justify-between pt-2 pb-1 px-1 text-left text-xs sm:text-sm font-extrabold text-gray-900 hover:text-[#2D8EDE] active:opacity-75 transition-colors cursor-pointer mt-1"
                  >
                    <span>Size chart</span>
                    <ChevronRight className="w-4 h-4 text-gray-500 shrink-0" />
                  </button>
                </div>
              )}

              {/* Delivery Estimation */}
              <div className="pt-3 border-t border-gray-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#2D8EDE]" />
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block">
                      Delivery Estimation
                    </span>
                    <span className="text-xs font-black text-gray-900">
                      {getEstimatedDeliveryDateRange()}
                    </span>
                  </div>
                </div>
                <span className="text-[11px] font-bold text-[#2D8EDE]">
                  Door-to-door
                </span>
              </div>

              {/* Reviews section under Delivery Estimation */}
              <div className="pt-3 border-t border-gray-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-extrabold text-gray-900">
                    Reviews
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs sm:text-sm font-black text-gray-900">
                      {bayesianRating.toFixed(1)}
                    </span>
                    <StarRatingDisplay rating={bayesianRating} sizeClass="w-3.5 h-3.5" />
                    <span className="text-[11px] font-semibold text-gray-500">
                      ({listingReviews.length}{' '}
                      {listingReviews.length === 1 ? 'review' : 'reviews'})
                    </span>
                  </div>
                </div>

                {/* Featured reviews where listing_page_display = 'show review' */}
                {featuredListingReviews.length > 0 && (
                  <div className="divide-y divide-gray-200">
                    {featuredListingReviews.map((rev) => {
                      const hasMarkedHelpful = Boolean(
                        currentUserId && rev.helpful_user_ids.includes(currentUserId)
                      );
                      const isHelpfulBusy = Boolean(helpfulPendingIds[rev.id]);
                      return (
                        <div key={rev.id} className="py-2.5 first:pt-1 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-extrabold text-gray-900 truncate">
                              {rev.first_name}
                            </p>

                            {/* 3 dots -> shows "Report review" */}
                            <div className="relative shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenListingReviewMenuId((prev) =>
                                    prev === rev.id ? null : rev.id
                                  )
                                }
                                aria-label="Review options"
                                className="p-1 -mr-1 text-gray-500 hover:text-gray-700 rounded-md cursor-pointer"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              {openListingReviewMenuId === rev.id && (
                                <>
                                  <div
                                    className="fixed inset-0 z-20"
                                    onClick={() => setOpenListingReviewMenuId(null)}
                                  />
                                  <div className="absolute right-0 top-7 z-30 min-w-[140px] bg-white border border-gray-200 rounded-xl shadow-lg py-1 overflow-hidden">
                                    <button
                                      type="button"
                                      onClick={() => openListingReportReviewPage(rev)}
                                      className="w-full px-3.5 py-2 text-left text-xs font-bold text-gray-800 hover:bg-gray-50 active:bg-gray-100 whitespace-nowrap cursor-pointer"
                                    >
                                      Report review
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-gray-700 font-medium leading-relaxed line-clamp-2">
                            {rev.your_review}
                          </p>
                          <div className="pt-0.5">
                            <button
                              type="button"
                              disabled={!isSignedInUser || isHelpfulBusy}
                              onClick={() => {
                                if (!isSignedInUser || isHelpfulBusy) return;
                                handleToggleReviewHelpful(rev);
                              }}
                              className={`inline-flex items-center gap-1.5 text-[11px] font-bold py-1 px-2 rounded-lg border transition-colors ${
                                !isSignedInUser
                                  ? 'border-gray-200 text-gray-400 bg-gray-50 cursor-not-allowed'
                                  : hasMarkedHelpful
                                  ? 'border-[#2D8EDE] text-[#2D8EDE] bg-blue-50/70 cursor-pointer'
                                  : 'border-gray-300 text-gray-700 hover:border-[#2D8EDE] hover:text-[#2D8EDE] cursor-pointer'
                              }`}
                            >
                              <ThumbsUp
                                className={`w-3 h-3 ${
                                  hasMarkedHelpful && isSignedInUser
                                    ? 'fill-[#2D8EDE] text-[#2D8EDE]'
                                    : ''
                                }`}
                              />
                              <span>Helpful</span>
                              <span>({rev.helpful_count})</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Show all reviews button */}
                <button
                  type="button"
                  onClick={() => setIsAllReviewsOpen(true)}
                  className="w-full flex items-center justify-between pt-2 pb-0.5 px-1 text-left text-xs sm:text-sm font-extrabold text-[#2D8EDE] hover:text-[#2579BE] active:opacity-75 transition-colors cursor-pointer border-t border-gray-200"
                >
                  <span>Show all reviews</span>
                  <ChevronRight className="w-4 h-4 text-[#2D8EDE] shrink-0" />
                </button>
              </div>
            </div>

            {/* Sold by & SKU */}
            <div className="pb-3 border-b border-gray-200 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                    Sold by
                  </span>
                  <p className="font-extrabold text-xs sm:text-sm text-gray-900 mt-0.5">
                    {item.soldBy || sellerDisplayName}
                  </p>
                </div>
                {item.supplierSku && (
                  <div className="text-right">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                      SKU
                    </span>
                    <span className="text-xs font-mono font-bold text-gray-600 bg-gray-100 px-2 py-0.5 rounded">
                      {item.supplierSku}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Items you might like section at bottom of listing page */}
        {!isLoading && relatedListings.length > 0 && (
          <section className="mt-6 pt-5 border-t border-gray-200 space-y-3">
            <h2 className="text-sm sm:text-base font-black text-gray-900 tracking-tight">
              Items you might like
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
              {relatedListings.map((relatedItem, idx) => (
                <FurnitureCard
                  key={`${relatedItem.id}-${idx}`}
                  item={relatedItem}
                  isSaved={savedItemIds.includes(relatedItem.id)}
                  onSelect={(clicked) => {
                    if (onSelectItem) {
                      onSelectItem(clicked);
                    }
                  }}
                  onToggleSave={onToggleSave}
                  showMenuDots={false}
                />
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Pinned & Always Visible "Add to Cart" Bottom Bar */}
      {!isLoading && (
        <div className="shrink-0 z-40 bg-white border-t border-gray-200 px-4 py-3 shadow-[0_-3px_12px_rgba(0,0,0,0.06)]">
          <div className="w-full max-w-md md:max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                Total Price
              </span>
              <span className="text-base sm:text-lg font-black text-[#2D8EDE]">
                R{item.price * quantity}
              </span>
            </div>

            {isItemInStock ? (
              <div className="flex items-center gap-2.5">
                {/* Quantity Selector */}
                <div className="flex items-center border border-gray-200 rounded-lg bg-gray-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-7 h-7 rounded hover:bg-gray-200 text-gray-700 flex items-center justify-center cursor-pointer transition-colors"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center text-xs font-black text-gray-900">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity((q) => {
                        const stockLimit =
                          typeof item.stockQuantity === 'number' && item.stockQuantity > 0
                            ? Math.min(item.stockQuantity, 5)
                            : 5;
                        return Math.min(stockLimit, q + 1);
                      })
                    }
                    disabled={
                      quantity >= 5 ||
                      (typeof item.stockQuantity === 'number' && item.stockQuantity > 0 && quantity >= item.stockQuantity)
                    }
                    className="w-7 h-7 rounded hover:bg-gray-200 disabled:opacity-40 disabled:hover:bg-transparent text-gray-700 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Action Button: Add to Cart */}
                <button
                  type="button"
                  onClick={handleAddToCart}
                  className="py-3 px-5 sm:px-8 bg-[#2D8EDE] hover:bg-[#2579BE] text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>Add to Cart</span>
                </button>
              </div>
            ) : (
              <div className="flex-1 max-w-sm py-3 px-3 sm:px-4 bg-gray-100 border border-gray-300 text-gray-800 font-black text-[11px] sm:text-xs rounded-xl text-center select-none shadow-2xs">
                Out of stock, will be available on {itemAvailableDate}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Centered Feedback Message in Middle of Screen */}
      {feedbackToast && (
        <div className="fixed inset-0 z-70 flex items-center justify-center pointer-events-none p-4 animate-in fade-in zoom-in-95 duration-200">
          <div className="bg-gray-900/95 text-white backdrop-blur-md px-6 py-4 rounded-2xl shadow-2xl flex flex-col items-center gap-2 max-w-xs text-center border border-white/10 pointer-events-auto">
            {feedbackToast.type === 'success' ? (
              <div className="w-11 h-11 rounded-full bg-[#2D8EDE] flex items-center justify-center shadow-md">
                <Check className="w-6 h-6 stroke-[3] text-white" />
              </div>
            ) : (
              <div className="w-11 h-11 rounded-full bg-amber-500 flex items-center justify-center shadow-md">
                <AlertCircle className="w-6 h-6 stroke-[2.5] text-white" />
              </div>
            )}
            <span className="text-sm font-black tracking-wide">{feedbackToast.message}</span>
            {feedbackToast.type === 'success' && onOpenCart && (
              <button
                type="button"
                onClick={onOpenCart}
                className="mt-1 text-xs text-[#2D8EDE] bg-white px-3 py-1 rounded-full font-extrabold hover:bg-gray-100 transition-colors cursor-pointer"
              >
                View Cart
              </button>
            )}
            {feedbackToast.message.includes('already in users cart') && onOpenCart && (
              <button
                type="button"
                onClick={onOpenCart}
                className="mt-2 text-xs text-[#2D8EDE] bg-white px-4 py-1.5 rounded-full font-black hover:bg-gray-100 transition-colors cursor-pointer shadow-md active:scale-95"
              >
                view items
              </button>
            )}
          </div>
        </div>
      )}

      {/* Full Page Delivery & Returns View (Slide Transition Right to Left) */}
      <AnimatePresence>
        {isDeliveryReturnsOpen && (
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
            className="fixed inset-0 z-60 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans"
          >
            {/* Header: Blue go back button at top left & "Delivery & returns" centered */}
            <header className="shrink-0 z-30 w-full bg-white border-b border-gray-300">
              <div className="w-full max-w-md md:max-w-7xl mx-auto px-4 h-14 flex items-center justify-between relative">
                <button
                  type="button"
                  onClick={closeDeliveryReturnsPage}
                  aria-label="Go back"
                  className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50/50 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
                </button>

                <div className="absolute left-1/2 -translate-x-1/2">
                  <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans whitespace-nowrap">
                    Delivery &amp; returns
                  </span>
                </div>

                <div className="w-6" />
              </div>
            </header>

            {/* Plain text content from Supabase `delivery_and_returns` table (no surrounding box) */}
            <main className="flex-1 w-full max-w-md md:max-w-2xl mx-auto overflow-y-auto px-5 py-6">
              {(deliveryReturnsTableText || item.deliveryAndReturns || '').trim().length > 0 ? (
                <p className="text-xs sm:text-sm text-gray-800 leading-relaxed font-medium whitespace-pre-line">
                  {deliveryReturnsTableText || item.deliveryAndReturns}
                </p>
              ) : null}
            </main>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full Page About This Brand View (Slide Transition Right to Left) */}
      <AnimatePresence>
        {isAboutBrandOpen && (
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
            className="fixed inset-0 z-60 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans"
          >
            {/* Header: Blue go back button at top left & "About this brand" centered */}
            <header className="shrink-0 z-30 w-full bg-white border-b border-gray-300">
              <div className="w-full max-w-md md:max-w-7xl mx-auto px-4 h-14 flex items-center justify-between relative">
                <button
                  type="button"
                  onClick={closeAboutBrandPage}
                  aria-label="Go back"
                  className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50/50 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
                </button>

                <div className="absolute left-1/2 -translate-x-1/2">
                  <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans whitespace-nowrap">
                    About this brand
                  </span>
                </div>

                <div className="w-6" />
              </div>
            </header>

            {/* Plain text content from Supabase `about_this_brand` column (no surrounding box) */}
            <main className="flex-1 w-full max-w-md md:max-w-2xl mx-auto overflow-y-auto px-5 py-6">
              {item.aboutThisBrand && item.aboutThisBrand.trim().length > 0 ? (
                <p className="text-xs sm:text-sm text-gray-800 leading-relaxed font-medium whitespace-pre-line">
                  {item.aboutThisBrand}
                </p>
              ) : null}
            </main>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full Page Size Chart View (Slide Transition Right to Left) */}
      <AnimatePresence>
        {isSizeChartOpen && (
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
            className="fixed inset-0 z-60 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans"
          >
            {/* Header: Blue go back button at top left & "Size chart" centered */}
            <header className="shrink-0 z-30 w-full bg-white border-b border-gray-300">
              <div className="w-full max-w-md md:max-w-7xl mx-auto px-4 h-14 flex items-center justify-between relative">
                <button
                  type="button"
                  onClick={closeSizeChartPage}
                  aria-label="Go back"
                  className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50/50 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
                </button>

                <div className="absolute left-1/2 -translate-x-1/2">
                  <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans whitespace-nowrap">
                    Size chart
                  </span>
                </div>

                <div className="w-6" />
              </div>
            </header>

            {/* Size Chart Table loaded from Supabase `size_chart` table */}
            <main className="flex-1 w-full max-w-md md:max-w-2xl mx-auto overflow-y-auto px-4 py-6">
              <div className="w-full rounded-xl border border-gray-200 overflow-hidden bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-center text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-[#F7F7F7] border-b border-gray-200">
                        <th className="py-3.5 px-2 font-bold text-gray-900 border-r border-gray-200 whitespace-nowrap">
                          Label Size
                        </th>
                        <th className="py-3.5 px-2 font-bold text-gray-900 border-r border-gray-200 whitespace-nowrap">
                          UK
                        </th>
                        <th className="py-3.5 px-2 font-bold text-gray-900 border-r border-gray-200 whitespace-nowrap">
                          Waist
                        </th>
                        <th className="py-3.5 px-2 font-bold text-gray-900 border-r border-gray-200 whitespace-nowrap">
                          Hips
                        </th>
                        <th className="py-3.5 px-2 font-bold text-gray-900 whitespace-nowrap">
                          Height
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sizeChartRows.map((row, idx) => (
                        <tr
                          key={row.id ?? `${row.label_size}-${idx}`}
                          className="border-b border-gray-200 last:border-b-0 bg-white"
                        >
                          <td className="py-3.5 px-2 font-bold text-gray-900 border-r border-gray-200 whitespace-nowrap bg-[#F7F7F7]">
                            {row.label_size}
                          </td>
                          <td className="py-3.5 px-2 font-semibold text-gray-900 border-r border-gray-200 whitespace-nowrap">
                            {row.uk}
                          </td>
                          <td className="py-3.5 px-2 font-semibold text-gray-900 border-r border-gray-200 whitespace-nowrap">
                            {row.waist}
                          </td>
                          <td className="py-3.5 px-2 font-semibold text-gray-900 border-r border-gray-200 whitespace-nowrap">
                            {row.hips}
                          </td>
                          <td className="py-3.5 px-2 font-semibold text-gray-900 whitespace-nowrap">
                            {row.height}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </main>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full Page Report Listing Flow */}
      <AnimatePresence>
        {isReportModalOpen && (
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
            className="fixed inset-0 z-60 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans select-none"
          >
          {/* Header: Go back option (<) on top left and App Name in middle */}
          <header className="shrink-0 z-30 w-full bg-white border-b border-gray-300">
            <div className="w-full max-w-md md:max-w-7xl mx-auto px-4 h-14 flex items-center justify-between relative">
              <button
                type="button"
                onClick={() => setIsReportModalOpen(false)}
                aria-label="Go back"
                className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50/50 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
              </button>

              <div className="absolute left-1/2 -translate-x-1/2">
                <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans">
                  Report listing
                </span>
              </div>

              <div className="w-6" />
            </div>
          </header>

          {/* Full Page Body */}
          <main className="flex-1 w-full max-w-md md:max-w-2xl mx-auto overflow-y-auto px-5 py-6 space-y-6">
            <div className="space-y-1">
              <p className="text-xs text-gray-500 font-medium">
                Please select why you are reporting "{item.title}":
              </p>
            </div>

            <div className="space-y-2.5">
              {REPORT_REASONS.map((reason) => (
                <label
                  key={reason}
                  className={`flex items-center gap-3 p-3.5 rounded-2xl border text-xs font-bold cursor-pointer transition-all ${
                    reportReason === reason
                      ? 'border-[#2D8EDE] bg-blue-50/60 text-gray-900 shadow-2xs'
                      : 'border-gray-200 text-gray-800 hover:bg-gray-50 bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="reportReason"
                    value={reason}
                    checked={reportReason === reason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="text-[#2D8EDE] focus:ring-[#2D8EDE]"
                  />
                  <span className="capitalize">{reason}</span>
                </label>
              ))}

              {reportReason.toLowerCase() === 'other' && (
                <div className="pt-2 animate-in fade-in duration-150">
                  <label className="block text-xs font-bold text-gray-800 mb-1.5">
                    Write your reason:
                  </label>
                  <textarea
                    value={otherDetails}
                    onChange={(e) => setOtherDetails(e.target.value)}
                    placeholder="Please provide details about this issue..."
                    rows={4}
                    autoFocus
                    className="w-full text-xs p-3.5 rounded-2xl border border-gray-300 focus:border-[#2D8EDE] focus:ring-1 focus:ring-[#2D8EDE] outline-none font-medium text-gray-900 placeholder:text-gray-400 resize-none bg-gray-50/50"
                  />
                </div>
              )}
            </div>
          </main>

          {/* Bottom Pinned Action */}
          <footer className="shrink-0 bg-white border-t border-gray-200 px-5 py-4">
            <div className="w-full max-w-md md:max-w-2xl mx-auto">
              <button
                type="button"
                onClick={handleConfirmReport}
                disabled={reportReason.toLowerCase() === 'other' && !otherDetails.trim()}
                className="w-full py-3.5 px-4 bg-[#2D8EDE] hover:bg-[#2579BE] disabled:opacity-50 text-white font-black text-sm rounded-xl shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center capitalize"
              >
                Submit report
              </button>
            </div>
          </footer>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Fullscreen Photo Modal with all-directional matrix pinch zoom and pan */}
      <PhotoViewerModal
        isOpen={isPhotoModalOpen}
        onClose={() => setIsPhotoModalOpen(false)}
        images={allImages.length > 0 ? allImages : [item.imageUrl]}
        initialIndex={activeImageIndex}
        title={item.title}
      />

      {/* Full Page Reviews Modal (slides from left to right) + Nested Write Review Page */}
      <ListingReviewsModal
        isOpen={isAllReviewsOpen}
        onClose={() => setIsAllReviewsOpen(false)}
        item={item}
        itemImageUrl={allImages[0] && allImages[0] !== BLANK_WHITE_IMAGE ? allImages[0] : item.imageUrl}
        reviews={listingReviews}
        isLoadingReviews={isLoadingReviews}
        user={user}
        onToggleHelpful={handleToggleReviewHelpful}
        helpfulPendingIds={helpfulPendingIds}
        onReviewSubmitted={() => {
          if (item?.id) {
            fetchVisibleListingReviews(item.id).then(setListingReviews).catch(() => {});
          }
        }}
      />

      {/* Full Page Report Review Modal (opened from featured reviews on Listing page) */}
      <ReportReviewModal
        review={activeReportReview}
        onClose={closeListingReportReviewPage}
        user={user}
      />
    </div>
  );
};
