import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ChevronLeft,
  Search,
  X,
} from 'lucide-react';
import { FurnitureItem, UserAccount } from '../types/furniture';
import { recordSearchQuery } from '../services/ordersService';
import {
  DEFAULT_CATEGORY_GROUPS,
  fetchCategoriesFromSupabase,
} from '../services/categoriesService';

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
  onSelectSearchOption?: (
    term: string,
    gender?: 'men' | 'ladies',
    isCategory?: boolean
  ) => void;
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

interface GenderSearchOption {
  key: string;
  label: string;
  term: string;
  gender?: 'ladies' | 'men';
  isCategory: boolean;
}

// Default list of standalone clothing categories for search matching (used only as fallback)
const DEFAULT_SEARCH_CATEGORIES = [
  'Just dropped',
  'Tees',
  'Shirts',
  'Trousers',
  'Jeans',
  'Jackets',
  'Hoodies',
  'Sweaters',
  'Dresses',
  'Skirts',
  'Accessories',
  'Shoes',
];

function formatCategoryDisplayName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function normalizeCategoryKey(raw: string): string {
  return raw.trim().toLowerCase();
}

function isNoGenderSplitTerm(raw: string): boolean {
  const lower = raw
    .toLowerCase()
    .replace(/\b(men|mens|man|ladies|lady|women|womens|woman)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!lower) return false;
  return (
    /\b(dress|dresses|gown|gowns|skirt|skirts|sweater|sweaters)\b/.test(lower) ||
    lower.startsWith('dress') ||
    lower.startsWith('skirt') ||
    lower.startsWith('sweater')
  );
}

function matchesCategoryQuery(category: string, rawQuery: string): boolean {
  const catLower = category.toLowerCase();
  // Strip optional gender words so queries like "jeans men" or "ladies jeans" still match "Jeans"
  const q = rawQuery
    .toLowerCase()
    .replace(/\b(men|mens|man|ladies|lady|women|womens|woman)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!q) return false;
  if (catLower.includes(q)) return true;

  const singular = q.endsWith('es')
    ? q.slice(0, -2)
    : q.endsWith('s') && q.length > 2
    ? q.slice(0, -1)
    : q;
  if (singular.length >= 2 && catLower.includes(singular)) return true;

  // Common standalone clothing aliases
  if ((q.includes('denim') || q.includes('jean')) && catLower.includes('jean')) return true;
  if ((q.includes('tee') || q.includes('t-shirt') || q.includes('tshirt')) && catLower.includes('tee')) return true;
  if (q.includes('shirt') && !q.includes('t-shirt') && !q.includes('tshirt') && catLower.includes('shirt')) return true;
  if ((q.includes('pant') || q.includes('trouser') || q.includes('chino') || q.includes('slack')) && catLower.includes('trouser')) return true;
  if ((q.includes('jacket') || q.includes('coat')) && catLower.includes('jacket')) return true;
  if (q.includes('hoodie') && catLower.includes('hoodie')) return true;
  if ((q.includes('sweater') || q.includes('jumper')) && catLower.includes('sweater')) return true;
  if ((q.includes('dress') || q.includes('gown')) && catLower.includes('dress')) return true;
  if (q.includes('skirt') && catLower.includes('skirt')) return true;
  if ((q.includes('accessor') || q.includes('bag') || q.includes('hat') || q.includes('cap') || q.includes('belt') || q.includes('watch')) && catLower.includes('accessor')) return true;
  if ((q.includes('shoe') || q.includes('sneaker') || q.includes('boot') || q.includes('heel') || q.includes('sandal') || q.includes('trainer')) && catLower.includes('shoe')) return true;
  if ((q.includes('drop') || q.includes('new')) && catLower.includes('dropped')) return true;

  return false;
}

export const SearchPage: React.FC<SearchPageProps> = ({
  isOpen,
  onClose,
  searchQuery,
  onSearchChange,
  onViewAllResults,
  onSelectSearchOption,
}) => {
  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [isLoading, setIsLoading] = useState(true);
  const [allCategories, setAllCategories] = useState<string[]>(DEFAULT_SEARCH_CATEGORIES);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLocalQuery(searchQuery);
  }, [searchQuery]);

  // Load standalone categories from Supabase (with fallback to defaults) so every app category is searchable individually
  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    fetchCategoriesFromSupabase()
      .then((groups) => {
        if (!isMounted) return;
        const sourceGroups = groups && groups.length > 0 ? groups : DEFAULT_CATEGORY_GROUPS;
        const dedupMap = new Map<string, string>();
        for (const group of sourceGroups) {
          for (const rawItemName of group.items || []) {
            // Split any legacy comma-separated labels so every category appears alone
            const parts = String(rawItemName)
              .split(',')
              .map((part) => part.trim())
              .filter(Boolean);
            for (const part of parts) {
              const key = normalizeCategoryKey(part);
              if (!key || key === 'men' || key === 'ladies' || key === 'women') continue;
              if (!dedupMap.has(key)) {
                dedupMap.set(key, formatCategoryDisplayName(part));
              }
            }
          }
        }
        const resolved = Array.from(dedupMap.values());
        setAllCategories(resolved.length > 0 ? resolved : DEFAULT_SEARCH_CATEGORIES);
      })
      .catch(() => {
        // Keep default categories
      });
    return () => {
      isMounted = false;
    };
  }, [isOpen]);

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
    if (onSelectSearchOption) {
      onSelectSearchOption(term, undefined, false);
    } else {
      onSearchChange(term);
      onViewAllResults();
    }
  };

  const handleSelectGenderOption = (option: GenderSearchOption) => {
    if (onSelectSearchOption) {
      onSelectSearchOption(option.term, option.gender, option.isCategory);
    } else {
      onSearchChange(option.label);
      onViewAllResults();
    }
  };

  // Build search suggestions: single option for dresses/skirts/sweaters, gender-split (Ladies & Men) for other categories
  const genderSuggestions = useMemo<GenderSearchOption[]>(() => {
    const trimmed = localQuery.trim();
    if (!trimmed) return [];

    const queryNoGenderSplit = isNoGenderSplitTerm(trimmed);
    const matchedCats = allCategories.filter((cat) => matchesCategoryQuery(cat, trimmed));

    if (matchedCats.length > 0) {
      const options: GenderSearchOption[] = [];
      for (const cat of matchedCats) {
        if (isNoGenderSplitTerm(cat) || queryNoGenderSplit) {
          options.push({
            key: `${cat}-single`,
            label: cat,
            term: cat,
            gender: undefined,
            isCategory: true,
          });
        } else {
          options.push({
            key: `${cat}-ladies`,
            label: `${cat} Ladies`,
            term: cat,
            gender: 'ladies',
            isCategory: true,
          });
          options.push({
            key: `${cat}-men`,
            label: `${cat} Men`,
            term: cat,
            gender: 'men',
            isCategory: true,
          });
        }
      }
      return options;
    }

    // If no exact category matched, strip trailing gender word
    const cleanTerm = trimmed
      .replace(/\b(men|mens|ladies|women|womens)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim() || trimmed;

    if (isNoGenderSplitTerm(cleanTerm) || queryNoGenderSplit) {
      return [
        {
          key: `${cleanTerm}-single`,
          label: cleanTerm,
          term: cleanTerm,
          gender: undefined,
          isCategory: false,
        },
      ];
    }

    return [
      {
        key: `${cleanTerm}-ladies`,
        label: `${cleanTerm} Ladies`,
        term: cleanTerm,
        gender: 'ladies',
        isCategory: false,
      },
      {
        key: `${cleanTerm}-men`,
        label: `${cleanTerm} Men`,
        term: cleanTerm,
        gender: 'men',
        isCategory: false,
      },
    ];
  }, [localQuery, allCategories]);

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
            <div className="border-t border-b border-gray-200 divide-y divide-gray-200">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center gap-3 py-3.5 px-1">
                  <div className="w-4 h-4 rounded-full bg-gray-200" />
                  <div className="h-4 w-40 bg-gray-200 rounded" />
                </div>
              ))}
            </div>
          </div>
        ) : genderSuggestions.length > 0 ? (
          /* Gender options with straight horizontal divider lines (no boxes) and search icon */
          <div className="border-t border-b border-gray-200 divide-y divide-gray-200">
            {genderSuggestions.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => handleSelectGenderOption(option)}
                className="w-full flex items-center gap-3 py-3.5 px-1 hover:bg-gray-50 text-left transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4 text-gray-500 shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-gray-900">
                  {option.label}
                </span>
              </button>
            ))}
          </div>
        ) : (
          /* When search query is empty, leave area completely blank as requested */
          <div className="py-8" />
        )}
      </main>
    </div>
  );
};
