import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ChevronLeft,
  Search,
  X,
  Tag,
  ArrowRight,
  MapPin,
} from 'lucide-react';
import { FurnitureItem, UserAccount } from '../types/furniture';
import { recordSearchQuery } from '../services/ordersService';
import { getOptimizedImageUrl } from '../utils/imageOptimizer';

interface SearchPageProps {
  isOpen: boolean;
  onClose: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  furnitureList?: FurnitureItem[];
  savedItemIds?: string[];
  onSelectItem?: (item: FurnitureItem) => void;
  onToggleSave?: (id: string, e: React.MouseEvent) => void;
  onViewAllResults: () => void;
  currentUser?: UserAccount;
  // Deprecated props kept optional for backwards compatibility
  initialType?: any;
  conversations?: any[];
  allUsers?: any[];
  onSelectUserForChat?: (user: any) => void;
  onSelectConversation?: (convId: string) => void;
  onSellItemWithTitle?: (title: string) => void;
  onRequireAuth?: () => void;
}

// List of clothing categories for search matching
const SEARCH_CATEGORIES = [
  'Just dropped',
  'Tees, shirts',
  'Trousers',
  'Jeans',
  'Jackets, hoodies',
  'Dresses',
  'Skirts',
  'Accessories',
  'Shoes',
  'Men clothing',
  'Ladies clothing',
];

export const SearchPage: React.FC<SearchPageProps> = ({
  isOpen,
  onClose,
  searchQuery,
  onSearchChange,
  furnitureList = [],
  onSelectItem,
  onViewAllResults,
}) => {
  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [isLoading, setIsLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLocalQuery(searchQuery);
  }, [searchQuery]);

  // Fake load content first like in cart page
  useEffect(() => {
    if (isOpen) {
      setIsLoading(true);
      const timer = setTimeout(() => {
        setIsLoading(false);
      }, 500);

      const focusTimer = setTimeout(() => {
        inputRef.current?.focus();
      }, 150);

      return () => {
        clearTimeout(timer);
        clearTimeout(focusTimer);
      };
    }
  }, [isOpen]);

  // Debounced search recording to Supabase
  useEffect(() => {
    const trimmed = localQuery.trim();
    if (trimmed.length >= 2) {
      const timer = setTimeout(() => {
        recordSearchQuery(trimmed);
      }, 1200);
      return () => clearTimeout(timer);
    }
  }, [localQuery]);

  const handleQueryChange = (val: string) => {
    setLocalQuery(val);
    onSearchChange(val);
  };

  const handleClear = () => {
    setLocalQuery('');
    onSearchChange('');
    inputRef.current?.focus();
  };

  const handleSelectTerm = (term: string) => {
    onSearchChange(term);
    onViewAllResults();
  };

  // Categories suggestions matching current query
  // When search box is empty: blank (return empty array)
  // When user types e.g. "sofa": return matching category words like "Sofas & Couches"
  const matchingCategories = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    if (!q) return [];
    return SEARCH_CATEGORIES.filter((cat) => {
      const lower = cat.toLowerCase();
      // Handle plurals and common aliases (e.g. sofa -> sofas & couches)
      if (lower.includes(q)) return true;
      if (q === 'sofa' && lower.includes('sofas')) return true;
      if (q === 'couch' && lower.includes('couches')) return true;
      if (q === 'bed' && lower.includes('beds')) return true;
      if (q === 'table' && lower.includes('tables')) return true;
      if (q === 'chair' && lower.includes('chairs')) return true;
      return false;
    });
  }, [localQuery]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans select-none">
      {/* Header Bar with integrated search bar */}
      <header className="shrink-0 z-30 w-full bg-white border-b border-gray-200 shadow-xs">
        <div className="w-full max-w-md md:max-w-7xl mx-auto px-4 h-14 flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setLocalQuery('');
              onSearchChange('');
              onClose();
            }}
            aria-label="Go back"
            className="p-2 -ml-2 rounded-lg text-gray-800 hover:bg-gray-100 active:scale-95 transition-transform flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2.5] text-[#2D8EDE]" />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (localQuery.trim()) {
                handleSelectTerm(localQuery.trim());
              }
            }}
            className="relative flex items-center bg-gray-100/90 rounded-2xl px-3.5 py-2 border border-gray-200/80 focus-within:border-gray-200/80 focus-within:bg-white transition-all outline-none ring-0 focus-within:ring-0 flex-1"
          >
            <Search className="w-4 h-4 text-[#2D8EDE] shrink-0 mr-2" />
            <input
              ref={inputRef}
              type="text"
              value={localQuery}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Search shirts, jeans, dresses, hoodies..."
              aria-label="Search clothes"
              className="w-full bg-transparent text-xs sm:text-sm font-semibold text-gray-900 placeholder:text-gray-400 outline-none ring-0 focus:ring-0 focus:outline-none"
            />
            {localQuery.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear search"
                className="p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-200 transition-colors cursor-pointer shrink-0 ml-1"
              >
                <X className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            )}
          </form>
        </div>
      </header>

      {/* 3. Search Results Content Area */}
      <main className="flex-1 w-full max-w-md md:max-w-2xl mx-auto overflow-y-auto px-4 py-4 space-y-4">
        {isLoading ? (
          /* Shimmer Skeleton Loader */
          <div className="space-y-3 animate-pulse pt-1">
            <div className="h-4 w-32 bg-gray-200 rounded-md" />
            <div className="bg-white rounded-3xl border border-gray-200 p-3 space-y-3 shadow-xs">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-none">
                  <div className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-xl bg-gray-200" />
                    <div className="h-4 w-40 bg-gray-200 rounded" />
                  </div>
                  <div className="w-4 h-4 bg-gray-200 rounded" />
                </div>
              ))}
            </div>
          </div>
        ) : localQuery.trim().length > 0 ? (
          /* When user types search query (e.g. "tees"), show category words without tag icon or right arrow */
          <div className="space-y-3">
            {matchingCategories.length > 0 ? (
              <div className="bg-white rounded-3xl border border-gray-200 overflow-hidden shadow-xs divide-y divide-gray-100">
                {matchingCategories.map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => handleSelectTerm(category)}
                    className="w-full flex items-center p-4 hover:bg-gray-50 text-left transition-colors cursor-pointer group"
                  >
                    <span className="text-xs sm:text-sm font-bold text-gray-900">
                      {category}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              /* If no exact category matched, offer to search this keyword directly without icons */
              <div className="bg-white rounded-3xl border border-gray-200 overflow-hidden shadow-xs">
                <button
                  type="button"
                  onClick={() => handleSelectTerm(localQuery.trim())}
                  className="w-full flex items-center p-4 hover:bg-gray-50 text-left transition-colors cursor-pointer group"
                >
                  <span className="text-xs sm:text-sm font-bold text-gray-900">
                    Search &ldquo;{localQuery.trim()}&rdquo;
                  </span>
                </button>
              </div>
            )}
          </div>
        ) : (
          /* When search query is empty, leave area completely blank as requested */
          <div className="py-8" />
        )}
      </main>
    </div>
  );
};
