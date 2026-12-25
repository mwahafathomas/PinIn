import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  Star,
  ThumbsUp,
  MoreVertical,
  Package,
  AlertCircle,
} from 'lucide-react';
import { FurnitureItem, UserAccount } from '../types/furniture';
import {
  ProductReview,
  calculateBayesianRating,
  formatReviewDate,
  formatReviewedAfterPurchase,
  submitListingProductReview,
} from '../services/reviewsService';
import { getOptimizedImageUrl } from '../utils/imageOptimizer';
import { registerBackHandler } from '../utils/backNavigation';
import { ReviewGuidelinesModal } from './ReviewGuidelinesModal';
import { ReportReviewModal } from './ReportReviewModal';

interface StarDisplayProps {
  rating: number;
  sizeClass?: string;
}

/**
 * Renders 5 stars supporting whole or fractional ratings (e.g. Bayesian averages like 4.2).
 */
export const StarRatingDisplay: React.FC<StarDisplayProps> = ({
  rating,
  sizeClass = 'w-4 h-4',
}) => {
  const safeRating = Math.min(5, Math.max(0, Number(rating) || 0));
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${safeRating.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((starIndex) => {
        const fillRatio = Math.min(1, Math.max(0, safeRating - (starIndex - 1)));
        const fillPercent = Math.round(fillRatio * 100);
        return (
          <span key={starIndex} className={`relative inline-block ${sizeClass} shrink-0`}>
            <Star className={`${sizeClass} text-gray-300 fill-gray-300`} />
            {fillPercent > 0 && (
              <span
                className="absolute inset-0 overflow-hidden"
                style={{ width: `${fillPercent}%` }}
              >
                <Star className={`${sizeClass} text-amber-400 fill-amber-400`} />
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
};

interface ListingReviewsModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: FurnitureItem;
  itemImageUrl: string;
  reviews: ProductReview[];
  isLoadingReviews?: boolean;
  user?: UserAccount;
  onToggleHelpful: (review: ProductReview) => void;
  helpfulPendingIds: Record<string, boolean>;
  onReviewSubmitted?: () => void;
}

export const ListingReviewsModal: React.FC<ListingReviewsModalProps> = ({
  isOpen,
  onClose,
  item,
  itemImageUrl,
  reviews,
  isLoadingReviews = false,
  user,
  onToggleHelpful,
  helpfulPendingIds,
  onReviewSubmitted,
}) => {
  const [isWriteReviewOpen, setIsWriteReviewOpen] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [rating, setRating] = useState<number>(0);
  const [reviewTitle, setReviewTitle] = useState('');
  const [yourReview, setYourReview] = useState('');
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState(false);
  const [failedItemImage, setFailedItemImage] = useState(false);
  const [isGuidelinesOpen, setIsGuidelinesOpen] = useState(false);
  const [openMenuReviewId, setOpenMenuReviewId] = useState<string | null>(null);
  const [activeReportReview, setActiveReportReview] = useState<ProductReview | null>(null);

  const pushedReviewsHistoryRef = useRef(false);
  const pushedWriteReviewHistoryRef = useRef(false);
  const pushedGuidelinesHistoryRef = useRef(false);
  const pushedReportReviewHistoryRef = useRef(false);
  const ignorePopStateCountRef = useRef(0);
  const isWriteReviewOpenRef = useRef(isWriteReviewOpen);
  isWriteReviewOpenRef.current = isWriteReviewOpen;
  const isGuidelinesOpenRef = useRef(isGuidelinesOpen);
  isGuidelinesOpenRef.current = isGuidelinesOpen;
  const activeReportReviewRef = useRef(activeReportReview);
  activeReportReviewRef.current = activeReportReview;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const isSignedIn = Boolean(user?.isLoggedIn && user?.id && user.id !== 'guest');
  const currentUserId = isSignedIn && user?.id ? user.id.trim() : '';

  const bayesianRating = useMemo(
    () => calculateBayesianRating(reviews.map((r) => r.rating)),
    [reviews]
  );

  const starCounts = useMemo(() => {
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    reviews.forEach((r) => {
      const rounded = Math.min(5, Math.max(1, Math.round(r.rating)));
      counts[rounded] = (counts[rounded] || 0) + 1;
    });
    return counts;
  }, [reviews]);

  const resetWriteForm = () => {
    setFirstName('');
    setRating(0);
    setReviewTitle('');
    setYourReview('');
    setFormError('');
    setIsSubmitting(false);
    setSubmittedNotice(false);
  };

  const openWriteReviewPage = () => {
    resetWriteForm();
    setFailedItemImage(false);
    setIsWriteReviewOpen(true);
    isWriteReviewOpenRef.current = true;
    try {
      window.history.pushState(
        { ...(window.history.state || {}), pininListingWriteReview: true },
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
    setIsWriteReviewOpen(false);
    isWriteReviewOpenRef.current = false;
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

  const openReportReviewPage = (review: ProductReview) => {
    setOpenMenuReviewId(null);
    setActiveReportReview(review);
    activeReportReviewRef.current = review;
    try {
      window.history.pushState(
        { ...(window.history.state || {}), pininReportReview: true },
        '',
        window.location.href
      );
      pushedReportReviewHistoryRef.current = true;
    } catch {
      pushedReportReviewHistoryRef.current = false;
    }
  };

  const closeReportReviewPage = () => {
    setActiveReportReview(null);
    activeReportReviewRef.current = null;
    if (pushedReportReviewHistoryRef.current) {
      pushedReportReviewHistoryRef.current = false;
      ignorePopStateCountRef.current += 1;
      try {
        window.history.back();
      } catch {
        ignorePopStateCountRef.current = Math.max(0, ignorePopStateCountRef.current - 1);
      }
    }
  };

  const handleCloseReviews = () => {
    if (activeReportReviewRef.current) {
      closeReportReviewPage();
      return;
    }
    if (isGuidelinesOpenRef.current) {
      closeGuidelinesPage();
      return;
    }
    if (isWriteReviewOpenRef.current) {
      closeWriteReviewPage();
      return;
    }
    if (pushedReviewsHistoryRef.current) {
      pushedReviewsHistoryRef.current = false;
      ignorePopStateCountRef.current += 1;
      try {
        window.history.back();
      } catch {
        ignorePopStateCountRef.current = Math.max(0, ignorePopStateCountRef.current - 1);
      }
    }
    onCloseRef.current();
  };

  // Manage browser/phone back navigation cleanly: Report Review / Write Review -> Reviews -> Listing Page
  useEffect(() => {
    if (!isOpen) return;

    setOpenMenuReviewId(null);
    ignorePopStateCountRef.current = 0;
    try {
      window.history.pushState(
        { ...(window.history.state || {}), pininListingAllReviews: true },
        '',
        window.location.href
      );
      pushedReviewsHistoryRef.current = true;
    } catch {
      pushedReviewsHistoryRef.current = false;
    }

    const handlePopState = () => {
      if (ignorePopStateCountRef.current > 0) {
        ignorePopStateCountRef.current -= 1;
        return;
      }
      if (activeReportReviewRef.current) {
        pushedReportReviewHistoryRef.current = false;
        setActiveReportReview(null);
        activeReportReviewRef.current = null;
        return;
      }
      if (isGuidelinesOpenRef.current) {
        pushedGuidelinesHistoryRef.current = false;
        setIsGuidelinesOpen(false);
        isGuidelinesOpenRef.current = false;
        return;
      }
      if (isWriteReviewOpenRef.current) {
        pushedWriteReviewHistoryRef.current = false;
        setIsWriteReviewOpen(false);
        isWriteReviewOpenRef.current = false;
        resetWriteForm();
        return;
      }
      pushedReviewsHistoryRef.current = false;
      onCloseRef.current();
    };

    window.addEventListener('popstate', handlePopState);
    const unregisterHardwareBack = registerBackHandler(() => {
      if (activeReportReviewRef.current) {
        closeReportReviewPage();
        return true;
      }
      if (isGuidelinesOpenRef.current) {
        closeGuidelinesPage();
        return true;
      }
      if (isWriteReviewOpenRef.current) {
        closeWriteReviewPage();
        return true;
      }
      handleCloseReviews();
      return true;
    });

    return () => {
      window.removeEventListener('popstate', handlePopState);
      unregisterHardwareBack();
    };
  }, [isOpen]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();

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

    const result = await submitListingProductReview({
      listingId: item.id,
      itemTitle: item.title,
      itemImageUrl: itemImageUrl || item.imageUrl || null,
      userId: isSignedIn ? user?.id : null,
      userEmail: user?.email || null,
      firstName: cleanFirstName,
      rating,
      reviewTitle: cleanReviewTitle,
      yourReview: cleanYourReview,
    });

    if (!result.success) {
      setFormError(result.error || 'Could not submit your review. Please try again.');
      setIsSubmitting(false);
      return;
    }

    setIsSubmitting(false);
    setSubmittedNotice(true);
    onReviewSubmitted?.();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="listing-all-reviews-page"
          initial={{ x: '-100%' }}
          animate={{ x: 0 }}
          exit={{ x: '-100%' }}
          transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
          className="fixed inset-0 z-60 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans select-none"
        >
          {/* 1 & 2: Top Header with blue go back option at top left and "Reviews" centered */}
          <header className="shrink-0 z-30 w-full bg-white border-b border-gray-300">
            <div className="w-full max-w-md md:max-w-3xl mx-auto px-4 h-14 flex items-center justify-between relative">
              <button
                type="button"
                onClick={handleCloseReviews}
                aria-label="Go back"
                className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50/50 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
              </button>

              <div className="absolute left-1/2 -translate-x-1/2">
                <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans whitespace-nowrap">
                  Reviews
                </span>
              </div>

              <div className="w-6" />
            </div>
          </header>

          {/* Main Scrollable Reviews Content */}
          <main className="flex-1 w-full max-w-md md:max-w-3xl mx-auto overflow-y-auto bg-white">
            {/* 3 & 4-7: Rating Summary + Star Distribution Bars */}
            <section className="px-4 py-5 border-b border-gray-300 space-y-3.5">
              {/* 3: Bayesian Rating number with 5 stars on its right */}
              <div className="flex items-center gap-2.5">
                <span className="text-2xl font-black text-gray-900 leading-none">
                  {bayesianRating.toFixed(1)}
                </span>
                <StarRatingDisplay rating={bayesianRating} sizeClass="w-5 h-5" />
                <span className="text-xs font-semibold text-gray-500 ml-1">
                  ({reviews.length} {reviews.length === 1 ? 'review' : 'reviews'})
                </span>
              </div>

              {/* 4 to 7: 5, 4, 3, 2, 1 grey bars filled with blue */}
              <div className="space-y-2 pt-1">
                {[5, 4, 3, 2, 1].map((starNum) => {
                  const countForStar = starCounts[starNum] || 0;
                  const fillPercent =
                    reviews.length > 0 ? Math.round((countForStar / reviews.length) * 100) : 0;

                  return (
                    <div key={starNum} className="flex items-center gap-3">
                      <span className="w-3 text-xs font-extrabold text-gray-800 text-right shrink-0">
                        {starNum}
                      </span>
                      <div className="flex-1 h-2.5 bg-gray-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#2D8EDE] rounded-full transition-all duration-300"
                          style={{ width: `${fillPercent}%` }}
                        />
                      </div>
                      <span className="w-7 text-[11px] font-bold text-gray-500 text-right shrink-0">
                        {countForStar}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Reviews List (strictly from Supabase product_reviews where visibility = 'show') */}
            {isLoadingReviews ? (
              <div className="px-4 py-12 text-center">
                <p className="text-xs font-bold text-gray-500">Loading reviews...</p>
              </div>
            ) : reviews.length === 0 ? (
              <div className="px-4 py-14 text-center space-y-1.5">
                <p className="text-sm font-extrabold text-gray-800">No reviews yet</p>
                <p className="text-xs font-medium text-gray-500">
                  Be the first to share your thoughts on this item.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-gray-300">
                {reviews.map((review) => {
                  const hasMarkedHelpful = Boolean(
                    currentUserId && review.helpful_user_ids.includes(currentUserId)
                  );
                  const isHelpfulBusy = Boolean(helpfulPendingIds[review.id]);
                  const dateLabel = formatReviewDate(review.created_at);
                  const reviewedAfterText = formatReviewedAfterPurchase(review);

                  return (
                    <article key={review.id} className="px-4 py-4 space-y-2">
                      {/* 8 & 14: User name + real date on right, and 3 dots on far right (no action yet) */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                          <span className="text-xs sm:text-sm font-extrabold text-gray-900 truncate">
                            {review.first_name}
                          </span>
                          {dateLabel && (
                            <span className="text-[11px] font-medium text-gray-500 shrink-0">
                              {dateLabel}
                            </span>
                          )}
                        </div>

                        {/* 14: 3 dots -> shows "Report review" dropdown */}
                        <div className="relative shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenuReviewId((prev) => (prev === review.id ? null : review.id))
                            }
                            aria-label="Review options"
                            className="p-1 -mr-1 text-gray-500 hover:text-gray-700 rounded-md cursor-pointer"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {openMenuReviewId === review.id && (
                            <>
                              <div
                                className="fixed inset-0 z-20"
                                onClick={() => setOpenMenuReviewId(null)}
                              />
                              <div className="absolute right-0 top-7 z-30 min-w-[140px] bg-white border border-gray-200 rounded-xl shadow-lg py-1 overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => openReportReviewPage(review)}
                                  className="w-full px-3.5 py-2 text-left text-xs font-bold text-gray-800 hover:bg-gray-50 active:bg-gray-100 whitespace-nowrap cursor-pointer"
                                >
                                  Report review
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      {/* 9: Review title */}
                      {review.review_title && (
                        <h3 className="text-xs sm:text-sm font-extrabold text-gray-900 leading-snug">
                          {review.review_title}
                        </h3>
                      )}

                      {/* 10: Stars they rated */}
                      <div className="pt-0.5">
                        <StarRatingDisplay rating={review.rating} sizeClass="w-3.5 h-3.5" />
                      </div>

                      {/* 11: Full review */}
                      <p className="text-xs sm:text-sm text-gray-700 font-medium leading-relaxed whitespace-pre-wrap select-text">
                        {review.your_review}
                      </p>

                      {/* 12: Real "Reviewed (days) after purchase" */}
                      {reviewedAfterText && (
                        <p className="text-[11px] font-semibold text-gray-500 pt-0.5">
                          {reviewedAfterText}
                        </p>
                      )}

                      {/* 13: "Helpful" with thumb icon and count (signed-in users only) */}
                      <div className="pt-1">
                        <button
                          type="button"
                          disabled={!isSignedIn || isHelpfulBusy}
                          onClick={() => {
                            if (!isSignedIn || isHelpfulBusy) return;
                            onToggleHelpful(review);
                          }}
                          className={`inline-flex items-center gap-1.5 text-xs font-bold py-1 px-2.5 rounded-lg border transition-colors ${
                            !isSignedIn
                              ? 'border-gray-200 text-gray-400 bg-gray-50 cursor-not-allowed'
                              : hasMarkedHelpful
                              ? 'border-[#2D8EDE] text-[#2D8EDE] bg-blue-50/70 cursor-pointer'
                              : 'border-gray-300 text-gray-700 hover:border-[#2D8EDE] hover:text-[#2D8EDE] cursor-pointer'
                          }`}
                        >
                          <ThumbsUp
                            className={`w-3.5 h-3.5 ${
                              hasMarkedHelpful && isSignedIn ? 'fill-[#2D8EDE] text-[#2D8EDE]' : ''
                            }`}
                          />
                          <span>Helpful</span>
                          <span>({review.helpful_count})</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </main>

          {/* 15: Bottom Pinned "Write a review" button */}
          <footer className="shrink-0 bg-white border-t border-gray-300 px-4 py-3.5">
            <div className="w-full max-w-md md:max-w-3xl mx-auto">
              <button
                type="button"
                onClick={openWriteReviewPage}
                className="w-full py-3 px-4 bg-[#2D8EDE] hover:bg-[#2579BE] text-white font-black text-sm rounded-xl shadow-xs transition-all active:scale-[0.99] cursor-pointer"
              >
                Write a review
              </button>
            </div>
          </footer>

          {/* Nested Full-Page Write Review Flow (slides from right to left, returns back to Reviews page) */}
          <AnimatePresence>
            {isWriteReviewOpen && (
              <motion.div
                key="listing-nested-write-review"
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
                className="fixed inset-0 z-70 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans select-none"
              >
                {/* Header: Blue go back button + "Write Review" centered */}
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

                {/* Write Review Form Body */}
                <main className="flex-1 w-full max-w-md md:max-w-3xl mx-auto overflow-y-auto px-4 py-5 bg-white">
                  {/* Chosen item image & title */}
                  <div className="flex items-center gap-3.5 pb-4 border-b border-gray-200">
                    <div className="w-20 h-20 rounded-xl bg-gray-100 border border-gray-200 overflow-hidden shrink-0 flex items-center justify-center">
                      {!failedItemImage && (itemImageUrl || item.imageUrl) ? (
                        <img
                          src={getOptimizedImageUrl(itemImageUrl || item.imageUrl, { width: 240 })}
                          alt={item.title}
                          onError={() => setFailedItemImage(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-7 h-7 text-gray-300" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-extrabold text-gray-900 leading-snug line-clamp-3">
                        {item.title}
                      </p>
                    </div>
                  </div>

                    <form onSubmit={handleSubmitReview} className="pt-5 space-y-5">
                      {/* First Name */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="listing-review-first-name"
                          className="block text-xs sm:text-sm font-extrabold text-gray-900"
                        >
                          First Name
                        </label>
                        <input
                          id="listing-review-first-name"
                          type="text"
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          placeholder="Enter your first name"
                          className="w-full px-3.5 py-2.5 text-sm font-medium text-gray-900 bg-white border border-gray-300 rounded-xl focus:outline-none focus:border-[#2D8EDE] focus:ring-1 focus:ring-[#2D8EDE] placeholder:text-gray-400 select-text"
                        />
                      </div>

                      {/* Choose a rating */}
                      <div className="space-y-2">
                        <span className="block text-xs sm:text-sm font-extrabold text-gray-900">
                          Choose a rating
                        </span>
                        <div className="flex items-center gap-2">
                          {[1, 2, 3, 4, 5].map((starValue) => {
                            const isSelected = starValue <= rating;
                            return (
                              <button
                                key={starValue}
                                type="button"
                                onClick={() => setRating(starValue)}
                                aria-label={`Rate ${starValue} star${starValue > 1 ? 's' : ''}`}
                                className="p-1 cursor-pointer active:scale-90 transition-transform"
                              >
                                <Star
                                  className={`w-7 h-7 transition-colors ${
                                    isSelected
                                      ? 'text-amber-400 fill-amber-400'
                                      : 'text-gray-300 fill-gray-300'
                                  }`}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Review title */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="listing-review-title"
                          className="block text-xs sm:text-sm font-extrabold text-gray-900"
                        >
                          Review title
                        </label>
                        <input
                          id="listing-review-title"
                          type="text"
                          value={reviewTitle}
                          onChange={(e) => setReviewTitle(e.target.value)}
                          placeholder="Give your review a title"
                          className="w-full px-3.5 py-2.5 text-sm font-medium text-gray-900 bg-white border border-gray-300 rounded-xl focus:outline-none focus:border-[#2D8EDE] focus:ring-1 focus:ring-[#2D8EDE] placeholder:text-gray-400 select-text"
                        />
                      </div>

                      {/* Your review + helper prompt */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="listing-review-body"
                          className="block text-xs sm:text-sm font-extrabold text-gray-900"
                        >
                          Your review
                        </label>
                        <textarea
                          id="listing-review-body"
                          rows={5}
                          maxLength={1000}
                          value={yourReview}
                          onChange={(e) => setYourReview(e.target.value.slice(0, 1000))}
                          placeholder="Write your experience with this item..."
                          className="w-full px-3.5 py-2.5 text-sm font-medium text-gray-900 bg-white border border-gray-300 rounded-xl focus:outline-none focus:border-[#2D8EDE] focus:ring-1 focus:ring-[#2D8EDE] placeholder:text-gray-400 resize-none select-text"
                        />
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-medium text-gray-500">
                            Tell us why you would recommend this to someone
                          </p>
                          <span
                            className={`text-xs font-bold shrink-0 ${
                              yourReview.length >= 1000 ? 'text-red-500' : 'text-gray-500'
                            }`}
                          >
                            {yourReview.length}/1000
                          </span>
                        </div>
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={openGuidelinesPage}
                            className="text-xs sm:text-sm font-extrabold text-[#2D8EDE] hover:text-[#2579BE] active:opacity-75 transition-colors cursor-pointer"
                          >
                            View guidelines
                          </button>
                        </div>
                      </div>

                      {formError && (
                        <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>{formError}</span>
                        </div>
                      )}

                      <div className="pt-2 pb-6">
                        <button
                          type="submit"
                          disabled={isSubmitting || submittedNotice}
                          className="w-full py-3.5 px-4 bg-[#2D8EDE] hover:bg-[#2579BE] disabled:opacity-60 text-white font-black text-sm rounded-xl shadow-sm transition-all active:scale-[0.99] cursor-pointer"
                        >
                          {isSubmitting ? 'Submitting...' : 'Submit review'}
                        </button>
                      </div>
                    </form>
                </main>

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

          {/* Full-Page Report Review View (slides right to left, returns back to Reviews page) */}
          <ReportReviewModal
            review={activeReportReview}
            onClose={closeReportReviewPage}
            user={user}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
};
