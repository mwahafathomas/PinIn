import React, { useState, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronDown,
  SlidersHorizontal,
  Bookmark,
} from 'lucide-react';
import { FurnitureItem, FilterState } from '../types/furniture';
import { BLANK_WHITE_IMAGE, getOptimizedImageUrl } from '../utils/imageOptimizer';
import { getListingThumbnailFromStorage } from '../services/storageService';
import { formatDisplayCategory } from '../utils/formatUtils';

interface FilterResultsPageProps {
  isOpen: boolean;
  onClose: () => void;
  items: FurnitureItem[];
  filters: FilterState;
  appliedCount: number;
  onSelectItem: (item: FurnitureItem) => void;
  savedItemIds?: string[];
  onToggleSave?: (itemId: string, e: React.MouseEvent) => void;
  onOpenMessages?: () => void;
  onOpenNotifications?: () => void;
  unreadMessagesCount?: number;
  unreadNotificationsCount?: number;
  onOpenSell?: () => void;
}

const PAGE_SIZE = 12;

const ResultItemCard: React.FC<{
  item: FurnitureItem;
  isSaved: boolean;
  onSelectItem: (item: FurnitureItem) => void;
  onToggleSave?: (itemId: string, e: React.MouseEvent) => void;
}> = ({ item, isSaved, onSelectItem, onToggleSave }) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [thumbnailUrl, setThumbnailUrl] = useState<string>(
    item.imageUrl && item.imageUrl !== BLANK_WHITE_IMAGE ? item.imageUrl : BLANK_WHITE_IMAGE
  );

  useEffect(() => {
    let isMounted = true;
    if (item.imageUrl && item.imageUrl !== BLANK_WHITE_IMAGE) {
      setThumbnailUrl(item.imageUrl);
    }

    const fetchThumbnail = async () => {
      try {
        const url = await getListingThumbnailFromStorage(item.id);
        if (!isMounted) return;
        if (url && url !== BLANK_WHITE_IMAGE) {
          setThumbnailUrl(url);
        } else if (!item.imageUrl || item.imageUrl === BLANK_WHITE_IMAGE) {
          setThumbnailUrl(BLANK_WHITE_IMAGE);
        }
      } catch {
        if (isMounted && (!item.imageUrl || item.imageUrl === BLANK_WHITE_IMAGE)) {
          setThumbnailUrl(BLANK_WHITE_IMAGE);
        }
      }
    };

    fetchThumbnail();
    return () => {
      isMounted = false;
    };
  }, [item.id, item.imageUrl]);

  return (
    <div
      onClick={() => onSelectItem(item)}
      className="group relative flex flex-col self-start w-full bg-white rounded-none border border-gray-200 overflow-clip touch-pan-y shadow-xs hover:shadow-md transition-all cursor-pointer"
    >
      {/* Photo Container: exact 4:5 aspect ratio matching Home page listing cards */}
      <div className="relative aspect-4/5 w-full bg-gray-100 rounded-none overflow-clip touch-pan-y shrink-0">
        {/* Shimmer Skeleton while image loads */}
        {!isLoaded && (
          <div className="absolute inset-0 bg-gradient-to-r from-gray-200 via-gray-100 to-gray-200 animate-pulse z-0 pointer-events-none" />
        )}

        <img
          src={
            thumbnailUrl && thumbnailUrl !== BLANK_WHITE_IMAGE
              ? getOptimizedImageUrl(thumbnailUrl, { width: 400, quality: 70, format: 'webp' })
              : BLANK_WHITE_IMAGE
          }
          alt={item.title}
          onLoad={() => setIsLoaded(true)}
          onError={(e) => {
            setIsLoaded(true);
            const target = e.currentTarget;
            target.src = BLANK_WHITE_IMAGE;
          }}
          className={`absolute inset-0 w-full h-full object-cover [@media(hover:hover)]:group-hover:scale-105 transition-all duration-300 rounded-none select-none pointer-events-none ${
            isLoaded ? 'opacity-100' : 'opacity-0'
          }`}
          loading="lazy"
          decoding="async"
          draggable={false}
        />

        {/* Price Blue Badge with Rand 'R' */}
        <div className="absolute top-2 left-2 z-10 pointer-events-none">
          {item.salePrice !== undefined && item.salePrice !== null && item.salePrice > 0 ? (
            <div className="bg-[#2D8EDE] text-white text-xs font-black px-2 py-0.5 rounded-lg shadow-sm flex flex-col items-start leading-tight">
              <span className="line-through text-white/70 text-[10px] font-semibold">
                R{item.originalPrice || item.price}
              </span>
              <span className="text-white text-xs font-black">
                R{item.salePrice}
              </span>
            </div>
          ) : (
            <div className="bg-[#2D8EDE] text-white text-xs font-black px-2 py-0.5 rounded-lg shadow-sm flex items-center gap-1">
              <span>R{item.price}</span>
            </div>
          )}
        </div>

        {/* Bookmark Save Button */}
        {onToggleSave && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(item.id, e);
            }}
            aria-label={isSaved ? 'Remove from saved' : 'Save item'}
            className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-white/90 backdrop-blur-xs flex items-center justify-center text-gray-700 hover:text-[#2D8EDE] active:scale-90 transition-all shadow-xs cursor-pointer"
          >
            <Bookmark
              className={`w-4 h-4 ${
                isSaved
                  ? 'fill-[#2D8EDE] text-[#2D8EDE]'
                  : 'text-gray-700 hover:text-[#2D8EDE]'
              }`}
            />
          </button>
        )}
      </div>

      {/* Info Area matching Home page listing cards */}
      <div className="px-2.5 py-2 bg-white h-[3.25rem] shrink-0 flex flex-col justify-center border-t border-gray-100 overflow-clip">
        <h3 className="font-bold text-xs text-gray-900 truncate group-hover:text-[#2D8EDE] transition-colors leading-tight">
          {item.title}
        </h3>
        <span className="text-[11px] text-gray-500 capitalize truncate mt-0.5">
          {formatDisplayCategory(item.category, item.title)}
        </span>
      </div>
    </div>
  );
};

export const FilterResultsPage: React.FC<FilterResultsPageProps> = ({
  isOpen,
  onClose,
  items,
  filters,
  appliedCount,
  onSelectItem,
  savedItemIds = [],
  onToggleSave,
  onOpenSell,
}) => {
  const [isLoading, setIsLoading] = useState(true);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Sort items by category order if specified
  const sortedItems = React.useMemo(() => {
    return [...items].sort((a, b) => {
      const orderA = typeof a.categoryOrder === 'number' ? a.categoryOrder : 999999;
      const orderB = typeof b.categoryOrder === 'number' ? b.categoryOrder : 999999;
      if (orderA !== orderB) {
        return orderA - orderB;
      }
      return 0;
    });
  }, [items]);

  useEffect(() => {
    if (isOpen) {
      setIsLoading(true);
      setVisibleCount(PAGE_SIZE);
      const timer = setTimeout(() => {
        setIsLoading(false);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [isOpen, items]);

  // Infinite scroll intersection observer
  useEffect(() => {
    if (!sentinelRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const first = entries[0];
        if (first.isIntersecting && visibleCount < sortedItems.length && !isLoadingMore) {
          setIsLoadingMore(true);
          setTimeout(() => {
            setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, sortedItems.length));
            setIsLoadingMore(false);
          }, 300);
        }
      },
      { threshold: 0.1, rootMargin: '250px' }
    );

    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [visibleCount, sortedItems.length, isLoadingMore]);

  if (!isOpen) return null;

  const visibleItems = sortedItems.slice(0, visibleCount);
  const hasMore = visibleCount < sortedItems.length;

  return (
    <div className="fixed inset-0 z-50 bg-gray-50 flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans select-none">
      {/* Top Header Bar (White) */}
      <header className="shrink-0 z-30 w-full bg-white border-b border-gray-200 shadow-xs">
        <div className="w-full max-w-md md:max-w-7xl mx-auto px-4 md:px-6 lg:px-8 h-14 flex items-center justify-between relative">
          {/* Go back option ( < ) */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Go back"
            className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-gray-100 active:scale-95 transition-transform flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2D8EDE] cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
          </button>

          {/* App Name (PinIn) right in the middle */}
          <div className="absolute left-1/2 -translate-x-1/2">
            <span className="font-extrabold text-2xl tracking-tight text-gray-900 font-sans">
              Pin<span className="text-[#2D8EDE]">In</span>
            </span>
          </div>

          <div className="w-8" aria-hidden="true" />
        </div>
      </header>

      {/* Subheader Bar */}
      <div className="shrink-0 bg-white/95 backdrop-blur-xs border-b border-gray-200">
        <div className="w-full max-w-md md:max-w-7xl mx-auto px-4 md:px-6 lg:px-8 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-black text-gray-900 uppercase tracking-wider flex items-center">
              <span>Results</span>
            </h1>
          </div>
        </div>

        {/* Categories Chips if active */}
        {((filters.categories && filters.categories.length > 0) || (filters.category && filters.category !== 'all')) && (
          <div className="w-full max-w-md md:max-w-7xl mx-auto px-4 md:px-6 lg:px-8 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {filters.categories && filters.categories.length > 0 ? (
              filters.categories.map((cat) => (
                <span
                  key={cat}
                  className="bg-blue-100/80 text-[#2D8EDE] font-extrabold text-[11px] px-2.5 py-0.5 rounded-full whitespace-nowrap capitalize shrink-0"
                >
                  {cat.split('/')[0].trim()}
                </span>
              ))
            ) : filters.category && filters.category !== 'all' ? (
              <span className="bg-blue-100/80 text-[#2D8EDE] font-extrabold text-[11px] px-2.5 py-0.5 rounded-full whitespace-nowrap capitalize shrink-0">
                {filters.category}
              </span>
            ) : null}
          </div>
        )}
      </div>

      {/* Main Grid Area (Scrollable in middle) */}
      <main className="flex-1 w-full max-w-md md:max-w-7xl mx-auto overflow-y-auto touch-pan-y px-3 md:px-6 lg:px-8 pt-3 pb-8">
        {isLoading ? (
          /* Shimmer Skeleton Grid Loader */
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 md:gap-4 animate-pulse">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div
                key={i}
                className="bg-white border border-gray-200 overflow-hidden shadow-xs flex flex-col"
              >
                <div className="aspect-4/3 bg-gray-200" />
                <div className="p-2.5 space-y-2">
                  <div className="h-3.5 bg-gray-200 rounded w-3/4" />
                  <div className="h-3 bg-gray-200 rounded w-1/2" />
                  <div className="pt-2 border-t border-gray-100 flex justify-between">
                    <div className="h-3 bg-gray-200 rounded w-1/3" />
                    <div className="h-3 bg-gray-200 rounded w-1/4" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : sortedItems.length > 0 ? (
          <div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 md:gap-4">
              {visibleItems.map((item) => (
                <ResultItemCard
                  key={item.id}
                  item={item}
                  isSaved={savedItemIds.includes(item.id)}
                  onSelectItem={onSelectItem}
                  onToggleSave={onToggleSave}
                />
              ))}
            </div>

            {/* Shimmer skeleton while loading more */}
            {isLoadingMore && (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 md:gap-4 mt-3 animate-pulse">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="bg-white border border-gray-200 overflow-hidden shadow-xs flex flex-col">
                    <div className="aspect-4/3 bg-gray-200" />
                    <div className="p-2.5 space-y-2">
                      <div className="h-3.5 bg-gray-200 rounded w-3/4" />
                      <div className="h-3 bg-gray-200 rounded w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Sentinel for infinite scroll */}
            <div ref={sentinelRef} className="h-6 w-full" />

            {/* Pagination Button */}
            {hasMore && !isLoadingMore && (
              <div className="text-center pt-5 pb-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, sortedItems.length))}
                  className="py-2.5 px-6 rounded-full bg-white border border-gray-300 hover:border-[#2D8EDE] text-gray-800 hover:text-[#2D8EDE] text-xs font-black shadow-xs active:scale-95 transition-all inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Load more results</span>
                  <ChevronDown className="w-4 h-4" />
                </button>
                <p className="text-[11px] text-gray-400 font-bold mt-2">
                  Showing {visibleItems.length} of {sortedItems.length} items
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="py-20 text-center space-y-2">
            <h2 className="text-base font-black text-gray-900">
              No matching listings
            </h2>
            <p className="text-xs text-gray-500 max-w-xs mx-auto leading-relaxed">
              We couldn't find any listings under this category.
            </p>
          </div>
        )}
      </main>
    </div>
  );
};
