import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Routes,
  Route,
  useLocation,
  useNavigate,
  useParams,
  Navigate,
} from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { App as CapApp } from '@capacitor/app';
import { Share as CapShare } from '@capacitor/share';

import { Header } from './components/Header';
import { ActionNav } from './components/ActionNav';
import { HeroSearch } from './components/HeroSearch';
import { CategoryPills } from './components/CategoryPills';
import { FurnitureGrid } from './components/FurnitureGrid';
import { HomeFeedSections } from './components/HomeFeedSections';
import { HomeAdBanner } from './components/HomeAdBanner';
import { BottomNav } from './components/BottomNav';
import { ListingDetailPage } from './components/ListingDetailPage';
import { CartPage } from './components/CartPage';
import { SavedItemsPage } from './components/SavedItemsPage';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import { LegalPage } from './components/LegalPage';
import { ContactUsPage } from './components/ContactUsPage';
import { DeleteAccountPage } from './components/DeleteAccountPage';
import { EditProfilePage } from './components/EditProfilePage';
import { HelpSupportPage } from './components/HelpSupportPage';
import { AuthPage } from './components/AuthPage';
import { ForgotPasswordEmail } from './components/ForgotPasswordEmail';
import { VerifyResetCode } from './components/VerifyResetCode';
import { NewPassword } from './components/NewPassword';
import { CategoriesPage } from './components/CategoriesPage';
import { FilterResultsPage } from './components/FilterResultsPage';
import { AccountPage } from './components/AccountPage';
import { SearchPage } from './components/SearchPage';
import { PullToRefresh } from './components/PullToRefresh';
import { Toast } from './components/Toast';
import { DesktopFooter } from './components/DesktopFooter';
import { PaymentSuccessPage } from './components/PaymentSuccessPage';
import { InternetBanner } from './components/InternetBanner';
import { OfflineScreen } from './components/OfflineScreen';
import { NotificationPermissionBanner } from './components/NotificationPermissionBanner';
import { Network } from '@capacitor/network';
import {
  getCartCount,
  subscribeToCart,
  notifyCartChanged,
  mergeGuestCartIntoUserCart,
} from './services/cartService';
import { syncStoredUserData, clearLegacyUnscopedUserStorage } from './utils/userStorage';
import {
  initGoogleAnalytics,
  trackPageView,
} from './services/analyticsService';
import { supabase } from './supabaseClient';
import {
  fetchAllListings,
  fetchUserListings,
  fetchListingById,
  insertListing,
  deleteListingFromDb,
  mapRowToFurnitureItem,
  isListingRowApproved,
  getLocalListings,
  getLocalUserListings,
  saveLocalListing,
  getDeletedListingIds,
  generateValidUUID,
  SupabaseListingRow,
  type SupabaseProductRow,
  mapProductRowToFurnitureItem,
} from './services/listingsService';
import {
  fetchAllConversations,
  getLocalConversations,
  saveConversationToDb,
  saveMessageToDb,
  setConversationBlockedInDb,
  clearConversationMessagesInDb,
  markConversationMessagesAsReadInDb,
} from './services/messagesService';
import { formatDisplayName } from './utils/formatUtils';
import { BLANK_WHITE_IMAGE } from './utils/imageOptimizer';
import { submitListingReport } from './services/reportsService';
import {
  fetchUserSavedListingIds,
  fetchUserSavedItems,
  getLocalSavedItemIds,
  getLocalSavedListingMeta,
  saveListingForUser,
  removeSavedListingForUser,
} from './services/savedListingsService';
import {
  getStoredNotifications,
  saveStoredNotifications,
  markAllNotificationIdsAsRead,
  createSubmittedNotification,
  createApprovedNotification,
  createRejectedNotification,
  fetchSupabaseNotifications,
  mapSupabaseNotificationRow,
  SupabaseNotificationRow,
} from './services/notificationsService';

import {
  fetchUserProfile,
  getLocalUserProfile,
  upsertUserProfile,
  ensureUserProfileExists,
  fetchAllRegisteredUsers,
  recordKnownUser,
  AppUserOption,
  markUserProfileUpdated,
  isUserProfileUpdated,
} from './services/profilesService';
import {
  Coordinates,
  getCachedUserLocation,
  requestBrowserLocation,
  clearUserLocationPermission,
  calculateDistanceKm,
  formatDistanceKm,
  getCoordinatesForLocation,
} from './utils/geoUtils';
import { consumeTopBackHandler } from './utils/backNavigation';

import {
  INITIAL_FURNITURE,
  CATEGORIES,
  INITIAL_CONVERSATIONS,
  INITIAL_USER,
} from './data/mockData';
import { DEFAULT_AVATAR_IMAGE } from './data/defaultAvatar';
import {
  FurnitureItem,
  FilterState,
  ChatConversation,
  ChatMessage,
  NotificationItem,
  UserAccount,
  SellFormData,
} from './types/furniture';

const initialSellFormData: SellFormData = {
  title: '',
  images: [],
  price: '',
  category: 'sofas',
  categoryLabel: 'Sofas & Couches',
  location: 'Sandton (Gauteng)',
  model: '',
  isNew: 'Used',
  condition: '',
  description: '',
};

// Page Transition Variants for Framer Motion (300ms ease-in-out slide)
const pageVariants = {
  enter: (direction: number) => ({
    x: direction >= 0 ? '100%' : '-100%',
    zIndex: direction >= 0 ? 20 : 10,
    opacity: 1,
  }),
  center: {
    x: 0,
    zIndex: 15,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? '-100%' : '100%',
    zIndex: direction >= 0 ? 10 : 20,
    opacity: 1,
  }),
};

const pageTransition = {
  duration: 0.3, // 300ms
  ease: [0.4, 0, 0.2, 1], // ease-in-out cubic-bezier
};

// Helper function to match furniture items with one or more categories
function matchFurnitureWithCategories(item: FurnitureItem, categories?: string[], categoryStr?: string): boolean {
  const catsToMatch: string[] = [];
  if (categories && categories.length > 0) {
    catsToMatch.push(...categories);
  } else if (categoryStr && categoryStr !== 'all') {
    catsToMatch.push(...categoryStr.split(',').map((c) => c.trim()).filter(Boolean));
  }

  if (catsToMatch.length === 0 || catsToMatch.includes('all')) {
    return true;
  }

  const titleLower = (item.title || '').toLowerCase();
  const descLower = (item.description || '').toLowerCase();
  const catLower = (item.category || '').toLowerCase();
  const materialLower = (item.material || '').toLowerCase();
  const brandLower = (item.brand || '').toLowerCase();

  return catsToMatch.some((rawCat) => {
    const raw = rawCat.toLowerCase().trim();
    if (!raw || raw === 'all') return true;

    // Direct category ID or name match
    if (catLower === raw || catLower.includes(raw) || raw.includes(catLower)) return true;

    // Clothing category mapping semantics (standalone categories)
    if (raw.includes('tee')) {
      if (
        titleLower.includes('tee') ||
        titleLower.includes('t-shirt') ||
        titleLower.includes('tshirt') ||
        catLower.includes('tee') ||
        descLower.includes('tee')
      )
        return true;
    }
    if (raw.includes('shirt') && !raw.includes('t-shirt') && !raw.includes('tshirt')) {
      if (
        titleLower.includes('shirt') ||
        catLower.includes('shirt') ||
        descLower.includes('shirt')
      )
        return true;
    }
    if (raw.includes('trouser')) {
      if (
        titleLower.includes('trouser') ||
        titleLower.includes('pant') ||
        titleLower.includes('slacks') ||
        catLower.includes('trouser') ||
        catLower.includes('pant') ||
        descLower.includes('trouser')
      )
        return true;
    }
    if (raw.includes('jean')) {
      if (
        titleLower.includes('jean') ||
        titleLower.includes('denim') ||
        catLower.includes('jean') ||
        descLower.includes('jean')
      )
        return true;
    }
    if (raw.includes('jacket')) {
      if (
        titleLower.includes('jacket') ||
        titleLower.includes('coat') ||
        catLower.includes('jacket') ||
        descLower.includes('jacket')
      )
        return true;
    }
    if (raw.includes('hoodie')) {
      if (
        titleLower.includes('hoodie') ||
        catLower.includes('hoodie') ||
        descLower.includes('hoodie')
      )
        return true;
    }
    if (raw.includes('sweater')) {
      if (
        titleLower.includes('sweater') ||
        titleLower.includes('jumper') ||
        catLower.includes('sweater') ||
        descLower.includes('sweater')
      )
        return true;
    }
    if (raw.includes('dress')) {
      if (
        titleLower.includes('dress') ||
        titleLower.includes('gown') ||
        catLower.includes('dress') ||
        descLower.includes('dress')
      )
        return true;
    }
    if (raw.includes('skirt')) {
      if (
        titleLower.includes('skirt') ||
        catLower.includes('skirt') ||
        descLower.includes('skirt')
      )
        return true;
    }
    if (raw.includes('shoe') || raw.includes('sneaker') || raw.includes('boot')) {
      if (
        catLower.includes('shoe') ||
        titleLower.includes('shoe') ||
        titleLower.includes('sneaker') ||
        titleLower.includes('boot') ||
        titleLower.includes('heel') ||
        titleLower.includes('sandal') ||
        titleLower.includes('loafer') ||
        descLower.includes('shoe')
      )
        return true;
    }
    if (raw.includes('accessor')) {
      if (
        catLower.includes('accessor') ||
        titleLower.includes('accessor') ||
        titleLower.includes('bag') ||
        titleLower.includes('belt') ||
        titleLower.includes('hat') ||
        titleLower.includes('cap') ||
        titleLower.includes('watch') ||
        titleLower.includes('sunglass') ||
        titleLower.includes('scarf') ||
        descLower.includes('accessor')
      )
        return true;
    }
    if (raw.includes('just dropped') || raw.includes('new arrival')) {
      return Boolean(item.justDropped);
    }
    if (raw.includes('couch') || raw.includes('sofa')) {
      if (
        catLower === 'sofas' ||
        titleLower.includes('sofa') ||
        titleLower.includes('couch') ||
        descLower.includes('sofa') ||
        descLower.includes('couch') ||
        titleLower.includes('sectional') ||
        titleLower.includes('chaise')
      )
        return true;
    }
    if (raw.includes('table') || raw.includes('coffee') || raw.includes('dining')) {
      if (
        catLower === 'tables' ||
        titleLower.includes('table') ||
        descLower.includes('table') ||
        titleLower.includes('desk') ||
        titleLower.includes('dining')
      )
        return true;
    }
    if (raw.includes('chair') || raw.includes('stool') || raw.includes('bench') || raw.includes('recliner')) {
      if (
        catLower === 'chairs' ||
        titleLower.includes('chair') ||
        descLower.includes('chair') ||
        titleLower.includes('stool') ||
        titleLower.includes('bench') ||
        titleLower.includes('recliner')
      )
        return true;
    }
    if (raw.includes('bed') || raw.includes('mattress') || raw.includes('headboard') || raw.includes('wardrobe') || raw.includes('bedframe')) {
      if (
        catLower === 'beds' ||
        catLower === 'bedroom' ||
        titleLower.includes('bed') ||
        titleLower.includes('mattress') ||
        titleLower.includes('headboard') ||
        titleLower.includes('wardrobe') ||
        titleLower.includes('closet')
      )
        return true;
    }
    if (
      raw.includes('stand') ||
      raw.includes('tv') ||
      raw.includes('cabinet') ||
      raw.includes('storage') ||
      raw.includes('cupboard') ||
      raw.includes('credenza') ||
      raw.includes('bookcase') ||
      raw.includes('shelf') ||
      raw.includes('shelves') ||
      raw.includes('side board') ||
      raw.includes('sideboard')
    ) {
      if (
        catLower === 'storage' ||
        titleLower.includes('stand') ||
        titleLower.includes('tv') ||
        titleLower.includes('cabinet') ||
        titleLower.includes('credenza') ||
        titleLower.includes('storage') ||
        titleLower.includes('bookcase') ||
        titleLower.includes('shelf') ||
        titleLower.includes('shelves') ||
        titleLower.includes('cupboard') ||
        titleLower.includes('sideboard')
      )
        return true;
    }
    if (
      raw.includes('fridge') ||
      raw.includes('refrigerator') ||
      raw.includes('stove') ||
      raw.includes('microwave') ||
      raw.includes('oven') ||
      raw.includes('kettle') ||
      raw.includes('blender') ||
      raw.includes('washing machine')
    ) {
      if (
        catLower === 'kitchen' ||
        catLower === 'storage' ||
        titleLower.includes('fridge') ||
        titleLower.includes('stove') ||
        titleLower.includes('microwave') ||
        titleLower.includes('oven') ||
        titleLower.includes('kettle') ||
        titleLower.includes('blender') ||
        titleLower.includes('washing machine')
      )
        return true;
    }

    // Split category subterms
    const subTerms = raw.split('/').map((s) => s.trim().toLowerCase()).filter(Boolean);
    for (const term of subTerms) {
      if (
        titleLower.includes(term) ||
        descLower.includes(term) ||
        catLower.includes(term) ||
        materialLower.includes(term) ||
        brandLower.includes(term)
      ) {
        return true;
      }
    }

    return false;
  });
}

interface ListingDetailViewProps {
  selectedItem: FurnitureItem | null;
  furnitureList: FurnitureItem[];
  userOwnListings: FurnitureItem[];
  user: UserAccount;
  savedItemIds: string[];
  unreadMessagesCount: number;
  unreadNotificationsCount: number;
  onToggleSave: (itemId: string, e?: React.MouseEvent) => void;
  onShare: (item: FurnitureItem, e?: React.MouseEvent) => void;
  onReport: (item: FurnitureItem, reason: string, details?: string) => void;
  onOpenSearch: () => void;
  onOpenCart?: () => void;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onSelectItem?: (item: FurnitureItem) => void;
  onClose: () => void;
  onSendMessageToSeller?: any;
  onOpenMessages?: any;
  onOpenNotifications?: any;
  onOpenUserProfile?: any;
}

const ListingDetailView: React.FC<ListingDetailViewProps> = ({
  selectedItem,
  furnitureList,
  userOwnListings,
  user,
  savedItemIds,
  onToggleSave,
  onShare,
  onReport,
  onOpenSearch,
  onOpenCart,
  onOpenAuth,
  onSelectItem,
  onClose,
}) => {
  const { id } = useParams<{ id: string }>();
  const [fetchedItem, setFetchedItem] = useState<FurnitureItem | null>(null);

  useEffect(() => {
    let isMounted = true;
    setFetchedItem(null);
    if (id) {
      fetchListingById(id).then((mapped) => {
        if (isMounted && mapped) {
          setFetchedItem(mapped);
        }
      });
    }
    return () => {
      isMounted = false;
    };
  }, [id]);

  const fromSelected = selectedItem?.id === id ? selectedItem : null;
  const fromList = furnitureList.find((i) => i.id === id);
  const fromOwn = userOwnListings.find((i) => i.id === id);
  const validFetched = fetchedItem?.id === id ? fetchedItem : null;
  const baseItem = fromList || fromOwn || validFetched || fromSelected || null;
  const item = baseItem
    ? {
        ...baseItem,
        ...(fromSelected || {}),
        additionalImages:
          baseItem.additionalImages && baseItem.additionalImages.length > 0
            ? baseItem.additionalImages
            : fromSelected?.additionalImages,
        seller: baseItem.seller || fromSelected?.seller,
        description: baseItem.description || fromSelected?.description || '',
        itemsYouMightLike:
          validFetched?.itemsYouMightLike && validFetched.itemsYouMightLike.length > 0
            ? validFetched.itemsYouMightLike
            : baseItem.itemsYouMightLike && baseItem.itemsYouMightLike.length > 0
            ? baseItem.itemsYouMightLike
            : fromSelected?.itemsYouMightLike,
        sizeAvailability:
          validFetched?.sizeAvailability ||
          baseItem.sizeAvailability ||
          fromSelected?.sizeAvailability,
        deliveryAndReturns:
          validFetched?.deliveryAndReturns !== undefined && validFetched.deliveryAndReturns !== ''
            ? validFetched.deliveryAndReturns
            : baseItem.deliveryAndReturns || fromSelected?.deliveryAndReturns || '',
        aboutThisBrand:
          validFetched?.aboutThisBrand !== undefined && validFetched.aboutThisBrand !== ''
            ? validFetched.aboutThisBrand
            : baseItem.aboutThisBrand || fromSelected?.aboutThisBrand || '',
        isAccessory:
          validFetched !== null
            ? validFetched.isAccessory
            : baseItem.isAccessory ?? fromSelected?.isAccessory ?? false,
      }
    : validFetched || fromSelected || fromList || fromOwn || null;

  return (
    <ListingDetailPage
      item={item}
      isOpen={true}
      onClose={onClose}
      isSaved={item ? savedItemIds.includes(item.id) : false}
      onToggleSave={onToggleSave}
      onShare={onShare}
      onReport={onReport}
      onOpenSearch={onOpenSearch}
      onOpenCart={onOpenCart}
      user={user}
      onOpenAuth={onOpenAuth}
      allListings={furnitureList}
      savedItemIds={savedItemIds}
      onSelectItem={onSelectItem}
    />
  );
};

interface SearchPageViewProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  furnitureList: FurnitureItem[];
  savedItemIds: string[];
  conversations: ChatConversation[];
  allUsers: Array<{ id: string; name: string; avatar: string; location?: string; role?: string }>;
  currentUser: UserAccount;
  onClose: () => void;
  onSelectItem: (item: FurnitureItem) => void;
  onToggleSave: (itemId: string, e?: React.MouseEvent) => void;
  onViewAllResults: () => void;
  onSelectSearchOption?: (
    term: string,
    gender?: 'men' | 'ladies',
    isCategory?: boolean
  ) => void;
  onSelectUserForChat: (user: { id: string; name: string; avatar: string; location?: string }) => void;
  onSellItemWithTitle?: (title: string) => void;
  onRequireAuth?: () => void;
}

const SearchPageView: React.FC<SearchPageViewProps> = ({
  searchQuery,
  onSearchChange,
  furnitureList,
  savedItemIds,
  conversations,
  allUsers,
  currentUser,
  onClose,
  onSelectItem,
  onToggleSave,
  onViewAllResults,
  onSelectSearchOption,
  onSelectUserForChat,
  onSellItemWithTitle,
  onRequireAuth,
}) => {
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const initialType = searchParams.get('type') === 'messages' ? 'messages' : 'furniture';

  return (
    <SearchPage
      isOpen={true}
      onClose={onClose}
      initialType={initialType}
      searchQuery={searchQuery}
      onSearchChange={onSearchChange}
      furnitureList={furnitureList}
      savedItemIds={savedItemIds}
      onSelectItem={onSelectItem}
      onToggleSave={onToggleSave}
      onViewAllResults={onViewAllResults}
      onSelectSearchOption={onSelectSearchOption}
      conversations={conversations}
      allUsers={allUsers}
      onSelectUserForChat={onSelectUserForChat}
      currentUser={currentUser}
      onSellItemWithTitle={onSellItemWithTitle}
      onRequireAuth={onRequireAuth}
    />
  );
};

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();

  // Navigation Direction (1 = forward slide in from right, -1 = backward slide in from left)
  const [direction, setDirection] = useState<number>(1);

  // Helper: Navigate forward (Slide in from right, old slides out to left)
  const goTo = (to: string, customDirection = 1) => {
    setDirection(customDirection);
    navigate(to);
  };

  // Helper: Navigate backward (Slide in from left, old slides out to right)
  const goBack = (fallbackPath = '/') => {
    setDirection(-1);
    if (window.history.state && typeof window.history.state.idx === 'number' && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate(fallbackPath);
    }
  };

  const HOME_BACK_ROUTES = useMemo(
    () => new Set(['/categories', '/search', '/results', '/auth', '/login', '/register', '/cart', '/account', '/payment-success']),
    []
  );
  const ACCOUNT_SETTINGS_BACK_ROUTES = useMemo(
    () => new Set(['/edit-profile', '/delete-account']),
    []
  );
  const ACCOUNT_BACK_ROUTES = useMemo(
    () => new Set(['/saved', '/help']),
    []
  );
  const prevPathnameRef = useRef<string>(location.pathname);
  const prevSearchRef = useRef<string>(location.search);
  const wasPopStateRef = useRef<boolean>(false);

  // Listen for browser / hardware back button popstate
  useEffect(() => {
    const handlePopState = () => {
      setDirection(-1);
      wasPopStateRef.current = true;
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Ensure browser/swipe back from Home-bound routes and Account/Saved sub-routes lands cleanly
  useEffect(() => {
    const prevPath = prevPathnameRef.current;
    const prevSearch = prevSearchRef.current;
    const currentPath = location.pathname;
    prevPathnameRef.current = currentPath;
    prevSearchRef.current = location.search;

    if (wasPopStateRef.current) {
      wasPopStateRef.current = false;
      const prevParams = new URLSearchParams(prevSearch);
      const isListingPath =
        prevPath.startsWith('/item/') || prevPath.startsWith('/product/') || prevPath.startsWith('/listing/');

      if (isListingPath && prevParams.get('from') === 'saved') {
        if (currentPath !== '/saved') {
          setDirection(-1);
          navigate('/saved', { replace: true });
          return;
        }
      } else if (
        ACCOUNT_BACK_ROUTES.has(prevPath) ||
        ((prevPath === '/privacy' || prevPath === '/contact' || prevPath === '/legal') && prevParams.get('from') === 'account')
      ) {
        if (currentPath !== '/account') {
          setDirection(-1);
          navigate('/account', { replace: true });
          return;
        }
      } else if (ACCOUNT_SETTINGS_BACK_ROUTES.has(prevPath)) {
        if (currentPath !== '/account' || new URLSearchParams(window.location.search).get('modal') !== 'settings') {
          setDirection(-1);
          navigate('/account?modal=settings', { replace: true });
          return;
        }
      } else if (prevPath === '/forgot-password' || prevPath === '/new-password') {
        if (currentPath !== '/login') {
          setDirection(-1);
          navigate('/login', { replace: true });
          return;
        }
      } else if (prevPath === '/verify-reset-code') {
        if (currentPath !== '/forgot-password') {
          setDirection(-1);
          navigate('/forgot-password', { replace: true });
          return;
        }
      } else if (HOME_BACK_ROUTES.has(prevPath)) {
        setSearchQuery('');
        setSelectedCategory('All');
        setFilters({
          category: 'all',
          categories: [],
          minPrice: 0,
          maxPrice: 20000,
          condition: [],
          sortBy: 'featured',
          location: '',
          locationQuery: '',
        });
        if (currentPath !== '/') {
          setDirection(-1);
          navigate('/', { replace: true });
          return;
        }
      }
    }

    if (currentPath === '/' && (prevPath === '/search' || prevPath === '/results' || prevPath === '/categories')) {
      setSearchQuery('');
      setSelectedCategory('All');
      setFilters({
        category: 'all',
        categories: [],
        minPrice: 0,
        maxPrice: 20000,
        condition: [],
        sortBy: 'featured',
        location: '',
        locationQuery: '',
      });
    }
  }, [location.pathname, location.search, HOME_BACK_ROUTES, ACCOUNT_SETTINGS_BACK_ROUTES, ACCOUNT_BACK_ROUTES, navigate]);

  // State (Initialized from fast local storage caches so screen is populated immediately on open)
  const [furnitureList, setFurnitureList] = useState<FurnitureItem[]>(() => {
    const local = getLocalListings();
    const deleted = getDeletedListingIds();
    const cleanInitial = INITIAL_FURNITURE.filter((l) => !deleted.has(l.id));
    const validLocal = local.filter((l) => isListingRowApproved(l) && !deleted.has(l.id));
    return validLocal.length > 0 ? validLocal : cleanInitial;
  });
  const [userOwnListings, setUserOwnListings] = useState<FurnitureItem[]>(() => {
    const deleted = getDeletedListingIds();
    return getLocalUserListings(INITIAL_USER.id).filter((l) => !deleted.has(l.id));
  });
  const [user, setUser] = useState<UserAccount>(() => {
    // Task 2: On app start, FIRST check localStorage.getItem('user_data')
    try {
      const storedUserData = localStorage.getItem('user_data');
      if (storedUserData) {
        const parsed = JSON.parse(storedUserData);
        if (parsed && (parsed.id || parsed.email)) {
          return {
            ...INITIAL_USER,
            ...parsed,
            isLoggedIn: true,
          };
        }
      }
    } catch {}

    const cachedProfile = getLocalUserProfile(INITIAL_USER.id);
    const cachedSaved = getLocalSavedItemIds(INITIAL_USER.id);
    const isUpdated = isUserProfileUpdated(INITIAL_USER.id) || !!cachedProfile?.name;
    return {
      ...INITIAL_USER,
      ...(cachedProfile || {}),
      isProfileUpdated: isUpdated,
      profileCompleted: isUpdated,
      savedItemIds: cachedSaved && cachedSaved.length > 0 ? cachedSaved : INITIAL_USER.savedItemIds,
    };
  });
  const [conversations, setConversations] = useState<ChatConversation[]>(() => {
    const localConvs = getLocalConversations();
    return localConvs && localConvs.length > 0 ? localConvs : INITIAL_CONVERSATIONS;
  });
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => getStoredNotifications());
  const [savedItemImages, setSavedItemImages] = useState<Record<string, string>>({});
  const [registeredUsers, setRegisteredUsers] = useState<AppUserOption[]>([]);

  // Geolocation & Distance State (Active only if user allowed tracking)
  const [userCoords, setUserCoords] = useState<Coordinates | null>(() => getCachedUserLocation().coords);
  const [hasLocationPermission, setHasLocationPermission] = useState<boolean>(() => getCachedUserLocation().hasPermission);
  const [isLocatingUser, setIsLocatingUser] = useState(false);

  const handleRequestUserLocation = async (silent = false) => {
    setIsLocatingUser(true);
    try {
      const { coords } = await requestBrowserLocation();
      setUserCoords(coords);
      setHasLocationPermission(true);
      if (!silent) {
        showToast('📍 Location enabled! Showing distance in km & nearby furniture.');
      }
    } catch (err: unknown) {
      const isDenied = err && typeof err === 'object' && 'code' in err && (err as { code: number }).code === 1;
      if (!silent) {
        if (isDenied) {
          showToast('Location permission denied in browser. Showing all listings.');
        } else {
          showToast('Could not retrieve current GPS location.');
        }
      }
    } finally {
      setIsLocatingUser(false);
    }
  };

  const handleDisableLocation = () => {
    clearUserLocationPermission();
    setUserCoords(null);
    setHasLocationPermission(false);
    showToast('Location tracking turned off.');
  };

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [filters, setFilters] = useState<FilterState>({
    category: 'all',
    minPrice: 0,
    maxPrice: 20000,
    condition: [],
    sortBy: 'featured',
    location: '',
    locationQuery: '',
  });

  // Modal / Drawer States
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [selectedItem, setSelectedItem] = useState<FurnitureItem | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [showPostReviewPopup, setShowPostReviewPopup] = useState(false);
  const [submittedListingTitle, setSubmittedListingTitle] = useState<string>('');
  const [editProfileSource, setEditProfileSource] = useState<'sell' | 'account' | null>(null);
  const [selectedUserProfile, setSelectedUserProfile] = useState<{ id: string; profile?: any } | null>(null);

  const handleOpenUserProfile = (userId: string, initialData?: any) => {
    setSelectedUserProfile({ id: userId, profile: initialData });
    goTo(`/user/${userId}`, 1);
  };

  // Categories & Filters hide on scroll down / show on scroll up state
  const [isActionNavVisible, setIsActionNavVisible] = useState<boolean>(true);
  const homeLastScrollYRef = useRef<number>(0);

  const handleHomeScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const currentScrollY = e.currentTarget.scrollTop;
    const prevScrollY = homeLastScrollYRef.current;
    const diff = currentScrollY - prevScrollY;

    if (diff > 8 && currentScrollY > 40) {
      // User is scrolling down -> make categories & filters invisible
      setIsActionNavVisible(false);
    } else if (diff < -5 || currentScrollY <= 20) {
      // User is scrolling up -> show categories & filters
      setIsActionNavVisible(true);
    }

    homeLastScrollYRef.current = currentScrollY;
  };

  // Sell Form Persistent State (retained across Category and Location sub-pages)
  const [sellFormData, setSellFormData] = useState<SellFormData>(() => ({
    ...initialSellFormData,
    location: user.location || 'Sandton (Gauteng)',
  }));

  // Update sellFormData location if user profile location updates
  useEffect(() => {
    if (user.location) {
      setSellFormData((prev) => ({
        ...prev,
        location: prev.location === initialSellFormData.location ? user.location : prev.location,
      }));
    }
  }, [user.location]);

  // Toast State
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);
  const authReturnPathRef = useRef<string | null>(null);
  const isExplicitLocalLogoutRef = useRef<boolean>(false);

  // Cart State (live updated)
  const [cartCount, setCartCount] = useState<number>(() => getCartCount());
  useEffect(() => {
    const unsub = subscribeToCart(() => {
      setCartCount(getCartCount());
    });
    return unsub;
  }, []);

  const showToast = (msg: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(msg);
    toastTimeoutRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  };

  // Feed Refreshing & Loading State (with 2.4s artificial shimmer skeleton delay)
  const [isFeedRefreshing, setIsFeedRefreshing] = useState(false);
  const [isFeedLoading, setIsFeedLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsFeedLoading(false);
    }, 2400); // 2.4s smooth artificial loading delay
    return () => clearTimeout(timer);
  }, []);

  // Real-time network connectivity checking (Capacitor Network + browser online/offline + ping)
  const [isInitialLaunchOffline, setIsInitialLaunchOffline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? !navigator.onLine : false;
  });
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  const checkConnectivity = async (): Promise<boolean> => {
    try {
      let connected = true;
      try {
        const status = await Network.getStatus();
        connected = status.connected;
      } catch {
        connected = typeof navigator !== 'undefined' ? navigator.onLine : true;
      }

      if (!connected) {
        setIsOnline(false);
        return false;
      }

      // Validate data capability with timeout ping
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3500);
        const res = await fetch('/api/health?t=' + Date.now(), {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          setIsOnline(true);
          setIsInitialLaunchOffline(false);
          return true;
        }
      } catch {
        // Fallback to navigator.onLine
        const fallback = typeof navigator !== 'undefined' ? navigator.onLine : false;
        setIsOnline(fallback);
        if (fallback) setIsInitialLaunchOffline(false);
        return fallback;
      }

      setIsOnline(true);
      setIsInitialLaunchOffline(false);
      return true;
    } catch {
      const fallback = typeof navigator !== 'undefined' ? navigator.onLine : false;
      setIsOnline(fallback);
      if (fallback) setIsInitialLaunchOffline(false);
      return fallback;
    }
  };

  useEffect(() => {
    const handleOnline = () => {
      checkConnectivity();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Capacitor Network real-time listener
    let networkListenerHandle: any = null;
    try {
      Network.addListener('networkStatusChange', (status) => {
        if (!status.connected) {
          setIsOnline(false);
        } else {
          checkConnectivity();
        }
      }).then((handle) => {
        networkListenerHandle = handle;
      });
      checkConnectivity();
    } catch {
      if (typeof navigator !== 'undefined') {
        setIsOnline(navigator.onLine);
      }
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (networkListenerHandle && typeof networkListenerHandle.remove === 'function') {
        networkListenerHandle.remove();
      }
    };
  }, []);

  // 12-second offline timer: if internet goes off while in app and 12s pass, show offline screen page
  useEffect(() => {
    let timer: number | null = null;
    if (!isOnline) {
      timer = window.setTimeout(() => {
        if (!navigator.onLine) {
          setIsInitialLaunchOffline(true);
        }
      }, 12000);
    } else {
      setIsInitialLaunchOffline(false);
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [isOnline]);

  // Android hardware back button handling via @capacitor/app
  const lastBackPressTimeRef = useRef<number>(0);
  const isMenuOpenRef = useRef(isMenuOpen);
  const showPostReviewPopupRef = useRef(showPostReviewPopup);
  const locationRef = useRef(location);
  const handleGoHomeRef = useRef<() => void>(() => {});

  useEffect(() => {
    isMenuOpenRef.current = isMenuOpen;
  }, [isMenuOpen]);

  useEffect(() => {
    showPostReviewPopupRef.current = showPostReviewPopup;
  }, [showPostReviewPopup]);

  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  useEffect(() => {
    const handleHardwareBack = () => {
      const now = Date.now();
      if (now - lastBackPressTimeRef.current < 250) {
        return;
      }
      lastBackPressTimeRef.current = now;

      // 1. If drawer/menu is open, close drawer first
      if (isMenuOpenRef.current) {
        setIsMenuOpen(false);
        return;
      }

      // 2. If modal popups are open, close them first
      if (showPostReviewPopupRef.current) {
        setShowPostReviewPopup(false);
        return;
      }

      // 3. If a nested modal/overlay page is open, close top layer first
      if (consumeTopBackHandler()) {
        return;
      }

      const currentPath = locationRef.current.pathname;
      const searchParams = new URLSearchParams(locationRef.current.search);

      // 4. ONLY when the app is on Home page, a single hardware back press closes the app
      if (currentPath === '/' || currentPath === '/marketplace' || currentPath === '/home') {
        try {
          CapApp.exitApp();
        } catch (e) {
          console.warn('Could not exit app:', e);
        }
        return;
      }

      // 5. Saved listing detail ALWAYS goes back to Saved Items page
      const isListingPath =
        currentPath.startsWith('/item/') || currentPath.startsWith('/product/') || currentPath.startsWith('/listing/');
      if (isListingPath && searchParams.get('from') === 'saved') {
        setDirection(-1);
        navigate('/saved', { replace: true });
        return;
      }

      // 6. Account sub-routes (Saved Items, Help, Policies/Contact from Account) ALWAYS go back to Account page
      if (
        ACCOUNT_BACK_ROUTES.has(currentPath) ||
        ((currentPath === '/privacy' || currentPath === '/contact') && searchParams.get('from') === 'account')
      ) {
        setDirection(-1);
        navigate('/account', { replace: true });
        return;
      }

      // 7. Pages that MUST ALWAYS return directly to Account Settings (Edit Profile, Delete Account)
      if (ACCOUNT_SETTINGS_BACK_ROUTES.has(currentPath)) {
        setDirection(-1);
        navigate('/account?modal=settings', { replace: true });
        return;
      }

      // 7b. Forgot password flow returns directly to Sign In (or previous reset step)
      if (currentPath === '/forgot-password' || currentPath === '/new-password') {
        setDirection(-1);
        navigate('/login', { replace: true });
        return;
      }
      if (currentPath === '/verify-reset-code') {
        setDirection(-1);
        navigate('/forgot-password', { replace: true });
        return;
      }

      // 8. Pages that MUST ALWAYS return directly to Home page (clearing search & filters)
      if (HOME_BACK_ROUTES.has(currentPath)) {
        if (currentPath === '/results' && searchParams.get('from') === 'categories') {
          setDirection(-1);
          navigate('/categories', { replace: true });
          return;
        }
        handleGoHomeRef.current();
        return;
      }

      // 9. On other pages (e.g., normal product detail), go back cleanly or return Home without ever closing the app
      setDirection(-1);
      if (window.history.state && typeof window.history.state.idx === 'number' && window.history.state.idx > 0) {
        navigate(-1);
      } else {
        handleGoHomeRef.current();
      }
    };

    let listenerHandle: { remove: () => void } | null = null;
    let isMounted = true;

    const setupListener = async () => {
      try {
        const handle = await CapApp.addListener('backButton', () => {
          handleHardwareBack();
        });
        if (isMounted) {
          listenerHandle = handle;
        } else if (handle && typeof handle.remove === 'function') {
          handle.remove();
        }
      } catch (err) {
        console.warn('Capacitor backButton listener registration:', err);
      }
    };

    setupListener();

    // Also support document backbutton event (Capacitor/Cordova webview fallback)
    const onDocBackButton = (e: Event) => {
      e.preventDefault();
      handleHardwareBack();
    };
    document.addEventListener('backbutton', onDocBackButton);

    return () => {
      isMounted = false;
      if (listenerHandle && typeof listenerHandle.remove === 'function') {
        listenerHandle.remove();
      }
      document.removeEventListener('backbutton', onDocBackButton);
    };
  }, [navigate]);

  // Initialize Google Analytics on mount (with Google Consent Mode v2 default denied)
  useEffect(() => {
    initGoogleAnalytics();
  }, []);

  // Track page views on route / URL changes whenever analytics consent is granted
  useEffect(() => {
    const fullPath = location.pathname + location.search;
    const pageTitles: Record<string, string> = {
      '/': 'PinIn',
      '/sell': 'Sell Furniture - PinIn',
      '/categories': 'Categories - PinIn',
      '/filters': 'Filters - PinIn',
      '/location': 'Select Location - PinIn',
      '/results': 'Filter Results - PinIn',
      '/search': 'Search Furniture - PinIn',
      '/messages': 'Messages & Chats - PinIn',
      '/notifications': 'Notifications - PinIn',
      '/account': 'My Account - PinIn',
      '/edit-profile': 'Edit Profile - PinIn',
      '/delete-account': 'Delete Account - PinIn',
      '/saved': 'Saved Items - PinIn',
      '/legal': 'Legal - PinIn',
      '/privacy': 'Privacy Policy - PinIn',
      '/contact': 'Contact Us - PinIn',
      '/auth': 'Sign In / Sign Up - PinIn',
      '/login': 'Sign In - PinIn',
      '/register': 'Sign Up - PinIn',
      '/payment-success': 'Payment Successful - PinIn',
    };
    let title = pageTitles[location.pathname];
    if (!title && location.pathname.startsWith('/item/')) {
      title = selectedItem ? `${selectedItem.title} - PinIn` : 'Furniture Details - PinIn';
    } else if (!title && location.pathname.startsWith('/messages/')) {
      title = 'Chat Conversation - PinIn';
    }
    title = title || 'PinIn';
    trackPageView(fullPath, title);
  }, [location.pathname, location.search, selectedItem]);

  const handleRefreshFeed = async () => {
    setIsFeedRefreshing(true);
    try {
      const items = await fetchAllListings(true);
      if (items) {
        setFurnitureList(items);
      }
      showToast('Marketplace feed refreshed!');
    } catch (err) {
      console.error('Failed to refresh feed:', err);
    } finally {
      setIsFeedRefreshing(false);
    }
  };

  // Check active Supabase session on mount & load persisted listings & messages
  useEffect(() => {
    const syncStatusNotifications = (userId: string, myListings: FurnitureItem[]) => {
      setNotifications((prev) => {
        let updated = [...prev];
        let changed = false;

        myListings.forEach((item) => {
          if (item.status === 'approved') {
            const hasApproved = updated.some(
              (n) => n.type === 'listing_approved' && n.targetItemId === item.id
            );
            const hasSubmitted = updated.some(
              (n) => (n.type === 'listing_submitted' || n.type === 'system') && n.targetItemId === item.id
            );
            if (!hasApproved && hasSubmitted) {
              const notif = createApprovedNotification(item.title, item.id);
              updated = [notif, ...updated];
              changed = true;
            }
          } else if (item.status === 'rejected') {
            const hasRejected = updated.some(
              (n) => n.type === 'listing_rejected' && n.targetItemId === item.id
            );
            const hasSubmitted = updated.some(
              (n) => (n.type === 'listing_submitted' || n.type === 'system') && n.targetItemId === item.id
            );
            if (!hasRejected && hasSubmitted) {
              const notif = createRejectedNotification(item.title, item.id, item.rejectionReason);
              updated = [notif, ...updated];
              changed = true;
            } else if (hasRejected && item.rejectionReason) {
              // Update notification if rejection reason was newly added/updated
              const existingIndex = updated.findIndex(
                (n) => n.type === 'listing_rejected' && n.targetItemId === item.id
              );
              if (existingIndex !== -1 && updated[existingIndex].rejectionReason !== item.rejectionReason) {
                const refreshedNotif = createRejectedNotification(item.title, item.id, item.rejectionReason);
                updated[existingIndex] = refreshedNotif;
                changed = true;
              }
            }
          }
        });

        if (changed) {
          saveStoredNotifications(userId, updated);
        }
        return changed ? updated : prev;
      });
    };

    const syncRemoteNotifications = (userId?: string) => {
      if (!userId || userId === 'guest') {
        setNotifications([]);
        return;
      }
      fetchSupabaseNotifications(userId).then((remoteNotifs) => {
        if (remoteNotifs && remoteNotifs.length > 0) {
          setNotifications((prev) => {
            let updated = [...prev];
            let changed = false;

            remoteNotifs.forEach((r) => {
              const idx = updated.findIndex((u) => u.id === r.id);
              if (idx === -1) {
                updated.unshift(r);
                changed = true;
              } else if (
                updated[idx].message !== r.message ||
                updated[idx].rejectionReason !== r.rejectionReason ||
                updated[idx].title !== r.title
              ) {
                updated[idx] = { ...updated[idx], ...r };
                changed = true;
              }
            });

            if (changed) {
              saveStoredNotifications(userId, updated);
              return [...updated];
            }
            return prev;
          });
        }
      });
    };



    // 1. Fetch fresh listings from Supabase
    fetchAllListings(true).then((items) => {
      setFurnitureList(items || []);
    });

    // Auto-refresh listings when returning to the app window/tab
    const handleWindowFocus = () => {
      fetchAllListings(true).then((items) => {
        if (items && items.length > 0) setFurnitureList(items);
      });
    };
    window.addEventListener('focus', handleWindowFocus);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchAllListings(true).then((items) => {
          if (items && items.length > 0) setFurnitureList(items);
        });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // 2. Fetch conversations & messages from Supabase & offline cache
    fetchAllConversations().then((convs) => {
      setConversations(convs || []);
    });

    // 2b. Fetch all registered users for discovery & messaging
    fetchAllRegisteredUsers().then((users) => {
      if (users && users.length > 0) setRegisteredUsers(users);
    });

    // 3. Fetch active session
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.user) {
        const userMeta = session.user.user_metadata || {};
        const displayName =
          userMeta.full_name ||
          (userMeta.first_name
            ? `${userMeta.first_name} ${userMeta.surname || ''}`.trim()
            : session.user.email?.split('@')[0] || '');

        const cachedProfile = getLocalUserProfile(session.user.id);
        const cachedSaved = getLocalSavedItemIds(session.user.id);
        const deletedIds = getDeletedListingIds();
        const cachedUserListings = getLocalUserListings(session.user.id).filter((l) => !deletedIds.has(l.id));

        setUserOwnListings(cachedUserListings);

        const hydratedUser = {
          id: session.user.id,
          name: cachedProfile?.name || displayName,
          surname: cachedProfile?.surname || userMeta.surname || '',
          bio: cachedProfile?.bio || userMeta.bio || '',
          gender: cachedProfile?.gender || userMeta.gender || '',
          email: cachedProfile?.email || session.user.email || '',
          avatar:
            cachedProfile?.avatar ||
            userMeta.avatar_url ||
            DEFAULT_AVATAR_IMAGE,
          phone: cachedProfile?.phone || userMeta.phone || '',
          location: cachedProfile?.location || userMeta.location || 'Gauteng',
          savedItemIds: cachedSaved,
          listedItemsCount: cachedUserListings.length,
          joinedDate: 'Member',
          isLoggedIn: true,
        };

        // Keep localStorage user_data strictly synced with active session user
        syncStoredUserData(hydratedUser);
        setUser(hydratedUser);
        notifyCartChanged();

        recordKnownUser({
          id: session.user.id,
          name: cachedProfile?.name || displayName,
          avatar: cachedProfile?.avatar || userMeta.avatar_url || DEFAULT_AVATAR_IMAGE,
          email: cachedProfile?.email || session.user.email || '',
          location: cachedProfile?.location || userMeta.location || 'Gauteng',
          role: 'Member',
        });
        fetchAllRegisteredUsers().then((users) => {
          if (users && users.length > 0) setRegisteredUsers(users);
        });



        const storedNotifs = getStoredNotifications(session.user.id);
        setNotifications(storedNotifs);
        syncRemoteNotifications(session.user.id);

        // Ensure user has a row in Supabase 'profiles' table, then fetch fresh profile
        ensureUserProfileExists({
          id: session.user.id,
          name: cachedProfile?.name || userMeta.first_name || displayName,
          surname: cachedProfile?.surname || userMeta.surname || '',
          email: cachedProfile?.email || session.user.email || '',
          avatar: cachedProfile?.avatar || userMeta.avatar_url || DEFAULT_AVATAR_IMAGE,
          phone: cachedProfile?.phone || userMeta.phone || '',
          location: cachedProfile?.location || userMeta.location || 'Gauteng',
          gender: cachedProfile?.gender || userMeta.gender || '',
        }).then(() =>
          fetchUserProfile(session.user.id).then((dbProfile) => {
            if (dbProfile) {
              setUser((prev) => {
                const updated: UserAccount = {
                  ...prev,
                  name: dbProfile.name || prev.name,
                  surname: dbProfile.surname !== undefined ? dbProfile.surname : prev.surname,
                  bio: dbProfile.bio !== undefined ? dbProfile.bio : prev.bio,
                  gender: dbProfile.gender !== undefined ? dbProfile.gender : prev.gender,
                  email: dbProfile.email || prev.email,
                  avatar: dbProfile.avatar || prev.avatar,
                  phone: dbProfile.phone || prev.phone,
                  location: dbProfile.location || prev.location,
                };
                syncStoredUserData(updated);
                return updated;
              });
            }
          })
        );

        fetchUserSavedItems(session.user.id).then((savedItemsData) => {
          if (savedItemsData && Array.isArray(savedItemsData)) {
            const ids = savedItemsData.map((s) => s.listing_id);
            const imgMap: Record<string, string> = {};
            savedItemsData.forEach((s) => {
              if (s.image_url) imgMap[s.listing_id] = s.image_url;
            });
            setUser((prev) => ({ ...prev, savedItemIds: ids }));
            setSavedItemImages(imgMap);
          }
        });

        fetchUserListings(session.user.id).then((myListings) => {
          if (myListings) {
            const cleanListings = myListings.filter((l) => !getDeletedListingIds().has(l.id));
            setUserOwnListings(cleanListings);
            setUser((prev) => ({ ...prev, listedItemsCount: cleanListings.length }));
            syncStatusNotifications(session.user.id, cleanListings);
          }
        });
      } else {
        // Only clear local user state if this device has no locally signed-in user.
        // Do NOT sign this device out just because another device invalidated its remote session.
        let hasLocalUser = false;
        try {
          const raw = localStorage.getItem('user_data');
          if (raw) {
            const parsed = JSON.parse(raw);
            hasLocalUser = Boolean(parsed && (parsed.id || parsed.email) && parsed.id !== 'guest' && parsed.id !== 'guest_deleted');
          }
        } catch {}

        if (!hasLocalUser) {
          syncStoredUserData(null);
          notifyCartChanged();
          syncRemoteNotifications(undefined);
        }
      }
    }).catch(() => {
      // Ignore if supabase credentials or network unavailable
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        const userMeta = session.user.user_metadata || {};
        const displayName =
          userMeta.full_name ||
          (userMeta.first_name
            ? `${userMeta.first_name} ${userMeta.surname || ''}`.trim()
            : session.user.email?.split('@')[0] || 'Member');

        const cachedProfile = getLocalUserProfile(session.user.id);
        const cachedSaved = getLocalSavedItemIds(session.user.id);
        const deletedIds = getDeletedListingIds();
        const cachedUserListings = getLocalUserListings(session.user.id).filter((l) => !deletedIds.has(l.id));

        setUserOwnListings(cachedUserListings);

        const nextSessionUser = {
          id: session.user.id,
          name: cachedProfile?.name || displayName,
          surname: cachedProfile?.surname || userMeta.surname || '',
          bio: cachedProfile?.bio || userMeta.bio || 'Interior design lover, buying and selling unique pre-loved furniture pieces.',
          gender: cachedProfile?.gender || userMeta.gender || '',
          email: cachedProfile?.email || session.user.email || '',
          avatar:
            cachedProfile?.avatar ||
            userMeta.avatar_url ||
            DEFAULT_AVATAR_IMAGE,
          phone: cachedProfile?.phone || userMeta.phone || '+1 (555) 234-5678',
          location: cachedProfile?.location || userMeta.location || 'Gauteng',
          savedItemIds: cachedSaved,
          listedItemsCount: cachedUserListings.length,
          joinedDate: 'Member',
          isLoggedIn: true,
          isProfileUpdated: isUserProfileUpdated(session.user.id) || !!cachedProfile?.name,
          profileCompleted: isUserProfileUpdated(session.user.id) || !!cachedProfile?.name,
        };

        syncStoredUserData(nextSessionUser);
        setUser(nextSessionUser);
        notifyCartChanged();



        const storedNotifs = getStoredNotifications(session.user.id);
        setNotifications(storedNotifs);
        syncRemoteNotifications(session.user.id);

        ensureUserProfileExists({
          id: session.user.id,
          name: cachedProfile?.name || userMeta.first_name || displayName,
          surname: cachedProfile?.surname || userMeta.surname || '',
          email: cachedProfile?.email || session.user.email || '',
          avatar: cachedProfile?.avatar || userMeta.avatar_url || DEFAULT_AVATAR_IMAGE,
          phone: cachedProfile?.phone || userMeta.phone || '',
          location: cachedProfile?.location || userMeta.location || 'Gauteng',
          gender: cachedProfile?.gender || userMeta.gender || '',
        }).then(() =>
          fetchUserProfile(session.user.id).then((dbProfile) => {
            if (dbProfile) {
              const isUpdated = isUserProfileUpdated(session.user.id) || !!dbProfile.name;
              setUser((prev) => {
                const updated: UserAccount = {
                  ...prev,
                  name: dbProfile.name || prev.name,
                  surname: dbProfile.surname !== undefined ? dbProfile.surname : prev.surname,
                  bio: dbProfile.bio !== undefined ? dbProfile.bio : prev.bio,
                  gender: dbProfile.gender !== undefined ? dbProfile.gender : prev.gender,
                  email: dbProfile.email || prev.email,
                  avatar: dbProfile.avatar || prev.avatar,
                  phone: dbProfile.phone || prev.phone,
                  location: dbProfile.location || prev.location,
                  isProfileUpdated: isUpdated || prev.isProfileUpdated,
                  profileCompleted: isUpdated || prev.profileCompleted,
                };
                syncStoredUserData(updated);
                return updated;
              });
            }
          })
        );

        fetchUserSavedItems(session.user.id).then((savedItemsData) => {
          if (savedItemsData && Array.isArray(savedItemsData)) {
            const ids = savedItemsData.map((s) => s.listing_id);
            const imgMap: Record<string, string> = {};
            savedItemsData.forEach((s) => {
              if (s.image_url) imgMap[s.listing_id] = s.image_url;
            });
            setUser((prev) => ({ ...prev, savedItemIds: ids }));
            setSavedItemImages(imgMap);
          }
        });

        fetchUserListings(session.user.id).then((myListings) => {
          if (myListings) {
            setUserOwnListings(myListings);
            setUser((prev) => ({ ...prev, listedItemsCount: myListings.length }));
            syncStatusNotifications(session.user.id, myListings);
          }
        });
      } else {
        // Ignore remote/background SIGNED_OUT events from other devices unless this device explicitly signed out.
        let hasLocalUser = false;
        try {
          const raw = localStorage.getItem('user_data');
          if (raw) {
            const parsed = JSON.parse(raw);
            hasLocalUser = Boolean(parsed && (parsed.id || parsed.email) && parsed.id !== 'guest' && parsed.id !== 'guest_deleted');
          }
        } catch {}

        if (isExplicitLocalLogoutRef.current || !hasLocalUser) {
          syncStoredUserData(null);
          clearLegacyUnscopedUserStorage();
          setUser(INITIAL_USER);
          setUserOwnListings([]);
          notifyCartChanged();
          setNotifications(getStoredNotifications());
          syncRemoteNotifications(undefined);
        }
      }
    });

    // 4. Realtime subscription for listings & messages
    const channel = supabase
      .channel('public:realtime_updates')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'listings' },
        (payload: { eventType: string; new?: Record<string, unknown>; old?: Record<string, unknown> }) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            const newRow = payload.new as unknown as SupabaseListingRow;
            if (isListingRowApproved(newRow)) {
              const newItem = mapRowToFurnitureItem(newRow);
              setFurnitureList((prev) => {
                const without = prev.filter((item) => item.id !== newItem.id);
                return [newItem, ...without];
              });
            }
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            const newRow = payload.new as unknown as SupabaseListingRow;
            if (isListingRowApproved(newRow)) {
              const updatedItem = mapRowToFurnitureItem(newRow);
              setFurnitureList((prev) => {
                const exists = prev.some((item) => item.id === updatedItem.id);
                if (exists) {
                  return prev.map((item) => (item.id === updatedItem.id ? updatedItem : item));
                }
                return [updatedItem, ...prev];
              });
            } else {
              setFurnitureList((prev) => prev.filter((item) => item.id !== newRow.id));
            }
          } else if (payload.eventType === 'DELETE' && payload.old) {
            const deletedId = (payload.old as { id?: string }).id;
            if (deletedId) {
              setFurnitureList((prev) => prev.filter((item) => item.id !== deletedId));
              setUserOwnListings((prev) => prev.filter((item) => item.id !== deletedId));
            }
          }

          supabase.auth.getSession().then(({ data: { session } }) => {
            const currentUserId = session?.user?.id;
            if (currentUserId) {
              if (payload?.eventType === 'UPDATE' && payload.new) {
                const newRow = payload.new as { id?: string; title?: string; status?: string; is_approved?: boolean | string; seller_id?: string };
                const oldRow = payload.old as { status?: string; is_approved?: boolean | string } | undefined;
                if (newRow.seller_id === currentUserId && newRow.id && newRow.title) {
                  const nowApproved = isListingRowApproved(newRow);
                  const wasApproved = isListingRowApproved(oldRow);

                  if (nowApproved && !wasApproved) {
                    setNotifications((prev) => {
                      const alreadyNotified = prev.some(
                        (n) => n.type === 'listing_approved' && n.targetItemId === newRow.id
                      );
                      if (alreadyNotified) return prev;
                      const notif = createApprovedNotification(newRow.title!, newRow.id!);
                      const updated = [notif, ...prev];
                      saveStoredNotifications(currentUserId, updated);
                      return updated;
                    });
                    showToast(`🎉 Your listing "${newRow.title}" was approved by admin and is now live!`);
                  } else if (newRow.status === 'rejected' && oldRow?.status !== 'rejected') {
                    const rowReason = (newRow as Record<string, unknown>).rejection_reason ||
                      (newRow as Record<string, unknown>).rejectionReason ||
                      (newRow as Record<string, unknown>).reject_reason ||
                      undefined;
                    setNotifications((prev) => {
                      const alreadyNotified = prev.some(
                        (n) => n.type === 'listing_rejected' && n.targetItemId === newRow.id
                      );
                      if (alreadyNotified) return prev;
                      const notif = createRejectedNotification(
                        newRow.title!,
                        newRow.id!,
                        typeof rowReason === 'string' ? rowReason : undefined
                      );
                      const updated = [notif, ...prev];
                      saveStoredNotifications(currentUserId, updated);
                      return updated;
                    });
                    showToast(`Your listing "${newRow.title}" was reviewed and not approved.`);
                  }
                }
              }

              fetchUserListings(currentUserId).then((myListings) => {
                if (myListings) {
                  setUserOwnListings(myListings);
                  setUser((prev) => ({ ...prev, listedItemsCount: myListings.length }));
                  syncStatusNotifications(currentUserId, myListings);
                }
              });
            }
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        (payload: { eventType: string; new?: Record<string, unknown>; old?: Record<string, unknown> }) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            const newProd = payload.new as unknown as SupabaseProductRow;
            if (Number(newProd.stock_quantity) > 0) {
              const newItem = mapProductRowToFurnitureItem(newProd);
              setFurnitureList((prev) => {
                const without = prev.filter((item) => item.id !== newItem.id);
                return [newItem, ...without];
              });
            }
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            const newProd = payload.new as unknown as SupabaseProductRow;
            if (Number(newProd.stock_quantity) > 0) {
              const updatedItem = mapProductRowToFurnitureItem(newProd);
              setFurnitureList((prev) => {
                const exists = prev.some((item) => item.id === updatedItem.id);
                if (exists) {
                  return prev.map((item) => (item.id === updatedItem.id ? updatedItem : item));
                }
                return [updatedItem, ...prev];
              });
            } else {
              // Out of stock (stock_quantity <= 0) - remove from public catalog
              setFurnitureList((prev) => prev.filter((item) => item.id !== newProd.id));
            }
          } else if (payload.eventType === 'DELETE' && payload.old) {
            const deletedId = (payload.old as { id?: string }).id;
            if (deletedId) {
              setFurnitureList((prev) => prev.filter((item) => item.id !== deletedId));
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => {
          fetchAllConversations().then((convs) => {
            if (convs) setConversations(convs);
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        () => {
          fetchAllConversations().then((convs) => {
            if (convs) setConversations(convs);
          });
          fetchAllRegisteredUsers().then((users) => {
            if (users && users.length > 0) setRegisteredUsers(users);
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'saved_listings' },
        () => {
          supabase.auth.getSession().then(({ data: { session } }) => {
            if (session?.user?.id) {
              fetchUserSavedItems(session.user.id).then((savedItemsData) => {
                if (savedItemsData && Array.isArray(savedItemsData)) {
                  const ids = savedItemsData.map((s) => s.listing_id);
                  const imgMap: Record<string, string> = {};
                  savedItemsData.forEach((s) => {
                    if (s.image_url) imgMap[s.listing_id] = s.image_url;
                  });
                  setUser((prev) => ({ ...prev, savedItemIds: ids }));
                  setSavedItemImages(imgMap);
                }
              });
            }
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications' },
        (payload: { eventType: string; new?: Record<string, unknown> }) => {
          supabase.auth.getSession().then(({ data: { session } }) => {
            const currentUserId = session?.user?.id;
            if (payload.new) {
              const row = payload.new as unknown as SupabaseNotificationRow;
              const isTargeted = Boolean(currentUserId && row.user_id === currentUserId);

              if (isTargeted) {
                const notif = mapSupabaseNotificationRow(row);
                setNotifications((prev) => {
                  const existsIdx = prev.findIndex((n) => n.id === notif.id);
                  let updated = [...prev];
                  if (existsIdx === -1) {
                    updated = [notif, ...updated];
                  } else {
                    updated[existsIdx] = { ...updated[existsIdx], ...notif };
                  }
                  saveStoredNotifications(currentUserId, updated);
                  return updated;
                });
                if (payload.eventType === 'INSERT') {
                  showToast(`🔔 ${notif.title}`);
                }
              }
            }
            if (currentUserId) {
              syncRemoteNotifications(currentUserId);
            }
          });
        }
      )
      .subscribe();

    return () => {
      subscription.unsubscribe();
      supabase.removeChannel(channel);
    };
  }, []);

  // Mark all notifications as read
  const handleMarkAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      markAllNotificationIdsAsRead(prev.map((n) => n.id));
      const hasUnread = prev.some((n) => !n.read);
      if (!hasUnread) return prev;
      const updated = prev.map((n) => ({ ...n, read: true }));
      saveStoredNotifications(user.id, updated);
      return updated;
    });
  }, [user.id]);

  // Delete individual notification
  const handleDeleteNotification = useCallback((notificationId: string) => {
    setNotifications((prev) => {
      const updated = prev.filter((n) => n.id !== notificationId);
      saveStoredNotifications(user.id, updated);
      return updated;
    });
    showToast('Notification deleted');
  }, [user.id]);

  // Open notifications and clear badge
  const handleOpenNotifications = useCallback(() => {
    handleMarkAllNotificationsRead();
    goTo('/notifications');
  }, [handleMarkAllNotificationsRead]);

  // Guard function to protect private pages & actions with supabase.auth.getSession()
  const requireAuth = async (actionCallback: () => void) => {
    // 1. If user is already logged in, proceed immediately without server requirement
    if (user && user.isLoggedIn && user.id && user.id !== 'guest') {
      actionCallback();
      return;
    }

    // 2. Check localStorage for user_data
    try {
      const storedUserData = localStorage.getItem('user_data');
      if (storedUserData) {
        const parsed = JSON.parse(storedUserData);
        if (parsed && (parsed.id || parsed.email)) {
          setUser((prev) => ({ ...prev, ...parsed, isLoggedIn: true }));
          actionCallback();
          return;
        }
      }
    } catch {}

    // 3. If offline, don't attempt network call to Supabase
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (localStorage.getItem('user_data')) {
        actionCallback();
        return;
      }
      rememberAuthReturnPath();
      setAuthMode('signin');
      goTo('/auth?mode=signin');
      return;
    }

    try {
      const { data: { session }, error } = await supabase.auth.getSession();
      if (!error && session && session.user) {
        actionCallback();
      } else {
        rememberAuthReturnPath();
        setAuthMode('signin');
        goTo('/auth?mode=signin');
      }
    } catch {
      if (user.isLoggedIn || localStorage.getItem('user_data')) {
        actionCallback();
      } else {
        rememberAuthReturnPath();
        setAuthMode('signin');
        goTo('/auth?mode=signin');
      }
    }
  };

  // Scroll to top / Go to Home
  const handleGoHome = () => {
    const mainEl = document.getElementById('home-main-scroll');
    if (mainEl) {
      mainEl.scrollTo({ top: 0, behavior: 'smooth' });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setSearchQuery('');
    setSelectedCategory('All');
    setFilters({
      category: 'all',
      categories: [],
      minPrice: 0,
      maxPrice: 20000,
      condition: [],
      sortBy: 'featured',
      location: '',
      locationQuery: '',
    });
    goTo('/', -1);
  };
  handleGoHomeRef.current = handleGoHome;

  // Sell item with initial title from empty search
  const handleSellWithTitle = (title: string) => {
    requireAuth(() => {
      setSellFormData((prev) => ({
        ...prev,
        title: title || prev.title,
      }));
      goTo('/sell');
    });
  };

  // Toggle Save Item & Persist to Supabase `saved_listings`
  const handleToggleSave = async (itemId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    requireAuth(async () => {
      const isCurrentlySaved = user.savedItemIds.includes(itemId);
      const updatedSavedIds = isCurrentlySaved
        ? user.savedItemIds.filter((id) => id !== itemId)
        : [...user.savedItemIds, itemId];

      setUser((prev) => ({
        ...prev,
        savedItemIds: updatedSavedIds,
      }));

      showToast(isCurrentlySaved ? 'Item removed from wishlist' : 'Item saved to your wishlist');

      if (isCurrentlySaved) {
        setSavedItemImages((prev) => {
          const next = { ...prev };
          delete next[itemId];
          return next;
        });
        await removeSavedListingForUser(user.id, itemId);
      } else {
        const targetItem =
          furnitureList.find((i) => i.id === itemId) ||
          (selectedItem?.id === itemId ? selectedItem : undefined);
        const result = await saveListingForUser(
          user.id,
          itemId,
          targetItem
            ? {
                imageUrl: targetItem.imageUrl,
                title: targetItem.title,
                price: targetItem.price,
              }
            : undefined
        );
        if (result?.imageUrl) {
          setSavedItemImages((prev) => ({
            ...prev,
            [itemId]: result.imageUrl!,
          }));
        }
      }
    });
  };

  // Native Share Item
  const handleShareItem = async (item: FurnitureItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const shareUrl = `https://pinin.co.za/product/${item.id}`;
    const shareText = `I found this ${item.title} (R${item.price}) on PinIn. Check it out: ${shareUrl}`;

    try {
      await CapShare.share({
        title: 'Check this on PinIn',
        text: shareText,
        url: shareUrl,
        dialogTitle: 'Share via',
      });
    } catch (err: any) {
      const errStr = String(err?.message || err || '');
      if (
        errStr.includes('canceled') ||
        errStr.includes('cancelled') ||
        errStr.includes('AbortError') ||
        errStr.includes('dismissed')
      ) {
        return;
      }
      console.warn('Share note:', err);
    }
  };

  // Direct Message from Listing detail
  const handleDirectMessageFromListing = (item: FurnitureItem, messageText: string) => {
    requireAuth(() => {
      let existingConv = conversations.find(
        (c) =>
          c.itemId === item.id ||
          (item.seller?.id && (c.sellerId === item.seller.id || c.buyerId === item.seller.id || c.id.includes(item.seller.id))) ||
          (item.seller?.name && (
            (c.sellerName && c.sellerName.toLowerCase().trim() === item.seller.name.toLowerCase().trim()) ||
            (c.buyerName && c.buyerName.toLowerCase().trim() === item.seller.name.toLowerCase().trim())
          ))
      );

      const formattedTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const newMsg: ChatMessage = {
        id: `m-${Date.now()}`,
        senderId: user.id,
        senderName: user.name,
        text: messageText,
        timestamp: formattedTime,
        date: 'Today',
        isMe: true,
        isRead: false,
      };

      if (!existingConv) {
        const newConv: ChatConversation = {
          id: `conv-${Date.now()}`,
          itemId: item.id,
          itemTitle: item.title,
          itemImage: item.imageUrl,
          itemPrice: item.price,
          sellerName: formatDisplayName(item.seller?.name || 'Seller'),
          sellerAvatar: item.seller?.avatar || DEFAULT_AVATAR_IMAGE,
          sellerId: item.seller?.id,
          buyerId: user.id,
          buyerName: user.name,
          buyerAvatar: user.avatar || DEFAULT_AVATAR_IMAGE,
          lastMessage: newMsg.text,
          lastMessageTime: formattedTime,
          unread: false,
          messages: [newMsg],
        };
        setConversations((prev) => [newConv, ...prev]);
        setActiveConversationId(newConv.id);
        saveConversationToDb(newConv, user.id, user.name, user.avatar);
        saveMessageToDb(newConv.id, newMsg);
        goTo(`/messages/${newConv.id}`);
      } else {
        const updatedConv: ChatConversation = {
          ...existingConv,
          messages: [...existingConv.messages, newMsg],
          lastMessage: newMsg.text,
          lastMessageTime: formattedTime,
          unread: false,
        };
        setConversations((prev) =>
          prev.map((c) => (c.id === existingConv!.id ? updatedConv : c))
        );
        setActiveConversationId(existingConv.id);
        saveConversationToDb(updatedConv, user.id, user.name, user.avatar);
        saveMessageToDb(existingConv.id, newMsg);
        goTo(`/messages/${existingConv.id}`);
      }
      showToast('Message sent to seller!');
    });
  };

  // Message Seller
  const handleMessageSeller = (item: FurnitureItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    requireAuth(() => {
      let existingConv = conversations.find(
        (c) =>
          c.itemId === item.id ||
          (item.seller?.id && (c.sellerId === item.seller.id || c.buyerId === item.seller.id || c.id.includes(item.seller.id))) ||
          (item.seller?.name && (
            (c.sellerName && c.sellerName.toLowerCase().trim() === item.seller.name.toLowerCase().trim()) ||
            (c.buyerName && c.buyerName.toLowerCase().trim() === item.seller.name.toLowerCase().trim())
          ))
      );

      if (!existingConv) {
        const formattedTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const newMsgId = `m-${Date.now()}`;
        const newMsg: ChatMessage = {
          id: newMsgId,
          senderId: user.id,
          senderName: user.name,
          text: `Hi ${formatDisplayName(item.seller.name)}! Is the "${item.title}" in ${item.location} still available?`,
          timestamp: formattedTime,
          date: 'Today',
          isMe: true,
          isRead: false,
        };
        const newConv: ChatConversation = {
          id: `conv-${Date.now()}`,
          itemId: item.id,
          itemTitle: item.title,
          itemImage: item.imageUrl,
          itemPrice: item.price,
          sellerName: formatDisplayName(item.seller.name),
          sellerAvatar: item.seller.avatar,
          sellerId: item.seller.id,
          buyerId: user.id,
          buyerName: user.name,
          buyerAvatar: user.avatar || DEFAULT_AVATAR_IMAGE,
          collectionSuburb: item.collectionSuburb || item.location,
          collectionLat: item.collectionLat || item.latitude,
          collectionLng: item.collectionLng || item.longitude,
          lastMessage: newMsg.text,
          lastMessageTime: formattedTime,
          unread: false,
          messages: [newMsg],
        };
        setConversations((prev) => [newConv, ...prev]);
        setActiveConversationId(newConv.id);
        saveConversationToDb(newConv, user.id, user.name, user.avatar);
        saveMessageToDb(newConv.id, newMsg);
        goTo(`/messages/${newConv.id}`);
      } else {
        setActiveConversationId(existingConv.id);
        goTo(`/messages/${existingConv.id}`);
      }
    });
  };

  // Send reply in chat
  const handleSendMessage = (conversationId: string, text: string) => {
    const formattedTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const newMsg: ChatMessage = {
      id: `m-${Date.now()}`,
      senderId: user.id,
      senderName: user.name,
      text,
      timestamp: formattedTime,
      date: 'Today',
      isMe: true,
      isRead: false,
    };

    setConversations((prev) =>
      prev.map((c) => {
        if (c.id === conversationId) {
          const updatedConv = {
            ...c,
            lastMessage: text,
            lastMessageTime: formattedTime,
            messages: [...c.messages, newMsg],
          };
          saveConversationToDb(updatedConv, user.id, user.name, user.avatar);
          return updatedConv;
        }
        return c;
      })
    );

    saveMessageToDb(conversationId, newMsg);
  };

  // Mark conversation messages as read
  const handleMarkConversationAsRead = useCallback(async (conversationId: string) => {
    if (!conversationId) return;
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id === conversationId) {
          const updatedMessages = c.messages.map((m) =>
            m.senderId !== user.id ? { ...m, isRead: true } : m
          );
          return {
            ...c,
            unread: false,
            messages: updatedMessages,
          };
        }
        return c;
      })
    );
    await markConversationMessagesAsReadInDb(conversationId, user.id);
  }, [user.id]);

  // Block / Unblock / Clear chat
  const handleBlockUser = async (conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, isBlocked: true } : c))
    );
    await setConversationBlockedInDb(conversationId, true);
    showToast('User has been blocked');
  };

  const handleUnblockUser = async (conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, isBlocked: false } : c))
    );
    await setConversationBlockedInDb(conversationId, false);
    showToast('User has been unblocked');
  };

  const handleClearChat = async (conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId ? { ...c, messages: [], lastMessage: 'Chat cleared' } : c
      )
    );
    await clearConversationMessagesInDb(conversationId);
    showToast('Chat history cleared');
  };

  // Start direct conversation with any user
  const handleStartNewConversationWithUser = (
    userOption: { id: string; name: string; avatar: string; location?: string },
    initialMessage?: string
  ): string => {
    const displayName = formatDisplayName(userOption.name);
    let existingConv = conversations.find(
      (c) =>
        (c.sellerId && c.sellerId === userOption.id) ||
        (c.buyerId && c.buyerId === userOption.id) ||
        (c.sellerName && c.sellerName.toLowerCase().trim() === displayName.toLowerCase().trim()) ||
        (c.buyerName && c.buyerName.toLowerCase().trim() === displayName.toLowerCase().trim()) ||
        c.id.includes(userOption.id)
    );

    if (existingConv) {
      if (initialMessage) {
        handleSendMessage(existingConv.id, initialMessage);
      }
      setActiveConversationId(existingConv.id);
      goTo(`/messages/${existingConv.id}`);
      return existingConv.id;
    }

    const newConvId = `conv-user-${userOption.id}-${Date.now()}`;
    const initialMessages: ChatMessage[] = initialMessage
      ? [
          {
            id: `m-${Date.now()}`,
            senderId: user.id,
            senderName: user.name,
            text: initialMessage,
            timestamp: 'Just now',
            date: 'Today',
            isMe: true,
            isRead: false,
          },
        ]
      : [];

    const newConv: ChatConversation = {
      id: newConvId,
      itemId: `direct-${userOption.id}`,
      itemTitle: '',
      itemImage: userOption.avatar || DEFAULT_AVATAR_IMAGE,
      itemPrice: 0,
      sellerName: displayName,
      sellerAvatar: userOption.avatar || DEFAULT_AVATAR_IMAGE,
      sellerId: userOption.id,
      buyerId: user.id,
      buyerName: user.name,
      buyerAvatar: user.avatar || DEFAULT_AVATAR_IMAGE,
      lastMessage: initialMessage || '',
      lastMessageTime: initialMessage ? 'Just now' : '',
      unread: false,
      messages: initialMessages,
    };

    setConversations((prev) => [newConv, ...prev]);
    setActiveConversationId(newConvId);
    saveConversationToDb(newConv, user.id, user.name, user.avatar);
    if (initialMessage && initialMessages[0]) {
      saveMessageToDb(newConvId, initialMessages[0]);
    }
    goTo(`/messages/${newConvId}`);
    return newConvId;
  };

  // Report Listing
  const handleReportListing = async (item: FurnitureItem, reason: string, details?: string) => {
    const reportRes = await submitListingReport(
      item,
      reason,
      {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      details
    );

    if (reportRes.success) {
      showToast("Reported. We'll review it.");
    } else {
      showToast("Reported. We'll review it.");
    }
  };

  // Add new listing (Saved with status 'pending' until approved by admin in Supabase)
  const handleAddListing = async (
    newListing: Omit<FurnitureItem, 'id' | 'seller' | 'createdAt' | 'status'>
  ) => {
    const newItemId = generateValidUUID();
    const newItem: FurnitureItem = {
      ...newListing,
      id: newItemId,
      status: 'pending',
      seller: {
        id: user.id || 'seller_current',
        name: user.name || 'Anonymous Seller',
        avatar: user.avatar,
        rating: 5.0,
        reviewCount: 0,
        joinedDate: user.joinedDate || 'Member',
        responseRate: '100%',
      },
      postedAt: 'Just now',
    };

    // Add to user's private listings so they can track it in their Account page under "Under Review"
    setUserOwnListings((prev) => [newItem, ...prev.filter((i) => i.id !== newItem.id)]);
    // NOTE: Do NOT add to furnitureList (public home feed)! The listing must be approved in Supabase first.

    setUser((prev) => ({
      ...prev,
      listedItemsCount: prev.listedItemsCount + 1,
    }));

    const notif = createSubmittedNotification(newItem.title, newItem.id);
    setNotifications((prev) => {
      const updated = [notif, ...prev];
      if (user.id) {
        saveStoredNotifications(user.id, updated);
      }
      return updated;
    });

    try {
      const res = await insertListing(newItem);
      if (!res.success) {
        console.warn('Listing Supabase sync note:', res.error);
      }
    } catch (err) {
      console.warn('Listing Supabase sync note:', err);
    }

    // Direct to Home page & trigger review popup alert
    setSubmittedListingTitle(newItem.title);
    setShowPostReviewPopup(true);
    setTimeout(() => {
      setShowPostReviewPopup(false);
    }, 4000);

    goTo('/', -1);
  };

  // Delete listing from user's account & Supabase
  const handleDeleteListing = async (listingId: string) => {
    setUserOwnListings((prev) => prev.filter((item) => item.id !== listingId));
    setFurnitureList((prev) => prev.filter((item) => item.id !== listingId));
    setUser((prev) => ({
      ...prev,
      savedItemIds: prev.savedItemIds.filter((id) => id !== listingId),
      listedItemsCount: Math.max(0, prev.listedItemsCount - 1),
    }));

    await deleteListingFromDb(listingId);
    showToast('Listing deleted successfully');
  };

  // Native Share listing from user's account
  const handleShareListing = async (item: FurnitureItem) => {
    const shareUrl = `https://pinin.co.za/product/${item.id}`;
    const shareText = `I found this ${item.title} (R${item.price}) on PinIn. Check it out: ${shareUrl}`;

    try {
      await CapShare.share({
        title: 'Check this on PinIn',
        text: shareText,
        url: shareUrl,
        dialogTitle: 'Share via',
      });
    } catch (err: any) {
      const errStr = String(err?.message || err || '');
      if (
        errStr.includes('canceled') ||
        errStr.includes('cancelled') ||
        errStr.includes('AbortError') ||
        errStr.includes('dismissed')
      ) {
        return;
      }
      console.warn('Share note:', err);
    }
  };

  // Permanent Delete Account
  const handleDeleteAccount = async () => {
    try {
      if (user.id && user.id !== 'user_default_id') {
        await supabase.from('saved_listings').delete().eq('user_id', user.id);
        await supabase.from('listings').delete().eq('seller_id', user.id);
        await supabase.from('profiles').delete().eq('id', user.id);
        await supabase.auth.signOut({ scope: 'local' });
      }
      localStorage.removeItem('pinin-auth-v2');
      localStorage.removeItem('user_token');
      localStorage.removeItem('user_data');
      clearLegacyUnscopedUserStorage();
      sessionStorage.clear();
      notifyCartChanged();
    } catch (err) {
      console.warn('Account deletion note:', err);
    }

    setUser({
      id: 'guest_deleted',
      name: 'Guest',
      surname: 'User',
      bio: 'New user on PinIn',
      email: '',
      avatar: DEFAULT_AVATAR_IMAGE,
      phone: '',
      location: 'Gauteng',
      savedItemIds: [],
      listedItemsCount: 0,
      joinedDate: 'Just now',
      isLoggedIn: false,
    });
    goTo('/', -1);
    showToast('Your account and listings have been permanently deleted');
  };

  // Update bio & location
  const handleUpdateBio = async (newBio: string, newLocation?: string) => {
    const updatedLocation = newLocation || user.location;
    setUser((prev) => ({
      ...prev,
      bio: newBio,
      location: updatedLocation,
    }));
    showToast('Profile details updated');

    if (user.id && user.isLoggedIn) {
      await upsertUserProfile({
        id: user.id,
        name: user.name,
        surname: user.surname,
        email: user.email,
        avatar: user.avatar,
        phone: user.phone,
        location: updatedLocation,
        bio: newBio,
      });
    }
  };

  // Full Profile & Bio Update
  const handleSaveProfileData = async (updatedData: {
    name: string;
    surname?: string;
    bio?: string;
    location?: string;
    phone?: string;
    avatar?: string;
  }) => {
    setUser((prev) => ({
      ...prev,
      ...updatedData,
      isProfileUpdated: true,
      profileCompleted: true,
    }));
    showToast('Profile & bio updated successfully');

    if (user.id) {
      markUserProfileUpdated(user.id);
    }

    if (user.id && user.isLoggedIn) {
      await upsertUserProfile({
        id: user.id,
        name: updatedData.name,
        surname: updatedData.surname || '',
        email: user.email,
        avatar: updatedData.avatar || user.avatar,
        phone: updatedData.phone || user.phone,
        location: updatedData.location || user.location,
        bio: updatedData.bio || '',
      });
    }

    const searchParams = new URLSearchParams(location.search);
    const isFromSell = searchParams.get('from') === 'sell' || editProfileSource === 'sell';
    if (isFromSell) {
      setEditProfileSource(null);
      goTo('/sell', -1);
    } else {
      goTo('/account', -1);
    }
  };

  const AUTH_RETURN_STORAGE_KEY = 'pinin_auth_return_to';
  const AUTH_ROUTE_PATHS = [
    '/auth',
    '/login',
    '/register',
    '/forgot-password',
    '/verify-reset-code',
    '/new-password',
  ];

  const rememberAuthReturnPath = () => {
    if (!AUTH_ROUTE_PATHS.includes(location.pathname)) {
      const currentFullPath = `${location.pathname}${location.search || ''}`;
      authReturnPathRef.current = currentFullPath;
      try {
        sessionStorage.setItem(AUTH_RETURN_STORAGE_KEY, currentFullPath);
      } catch {}
    }
  };

  // Auth handlers
  const handleOpenAuth = (mode: 'signin' | 'register' = 'signin') => {
    rememberAuthReturnPath();
    setAuthMode(mode);
    goTo(`/auth?mode=${mode}`);
  };

  const handleAuthSuccess = (authenticatedUser: UserAccount) => {
    syncStoredUserData(authenticatedUser);
    mergeGuestCartIntoUserCart();
    setUserOwnListings([]);
    setUser(authenticatedUser);
    notifyCartChanged();

    let returnTo = authReturnPathRef.current;
    if (!returnTo) {
      try {
        returnTo = sessionStorage.getItem(AUTH_RETURN_STORAGE_KEY);
      } catch {}
    }
    authReturnPathRef.current = null;
    try {
      sessionStorage.removeItem(AUTH_RETURN_STORAGE_KEY);
    } catch {}

    const safeReturnTo =
      returnTo && !AUTH_ROUTE_PATHS.some((routePath) => returnTo!.startsWith(routePath))
        ? returnTo
        : '/';

    goTo(safeReturnTo, -1);
    showToast('Welcome to PinIn');
  };

  // Strictly device-local Logout - NEVER sends a server logout request or signs out other devices
  const handleLogout = async () => {
    isExplicitLocalLogoutRef.current = true;
    try {
      // 1. Stop background token auto-refresh on this device only (do NOT call supabase.auth.signOut,
      // which hits /auth/v1/logout on the server and can invalidate sessions on other devices)
      try {
        supabase.auth.stopAutoRefresh();
      } catch {}

      // 2. Clear ONLY this device's local auth storage keys
      localStorage.removeItem('pinin-auth-v2');
      localStorage.removeItem('pinin-auth-v2-code-verifier');
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (key && /^sb-.*-auth-token/i.test(key)) {
            localStorage.removeItem(key);
          }
        }
      } catch {}
      localStorage.removeItem('user_token');
      localStorage.removeItem('user_data');
      clearLegacyUnscopedUserStorage();
      sessionStorage.clear();
      setUser(INITIAL_USER);
      setUserOwnListings([]);
      notifyCartChanged();

      // 3. Reload to home so this device starts with a clean signed-out client instance
      window.location.href = '/';
    } catch (e) {
      console.error(e);
      try {
        localStorage.removeItem('pinin-auth-v2');
        localStorage.removeItem('user_token');
        localStorage.removeItem('user_data');
        sessionStorage.clear();
      } catch {}
      setUser(INITIAL_USER);
      window.location.href = '/';
    }
  };

  // Toggle Auth / Sign out
  const handleToggleAuth = async () => {
    if (user.isLoggedIn) {
      await handleLogout();
    } else {
      handleOpenAuth('signin');
    }
  };

  // Clothing department pills after search box: All, Men & Ladies
  const categories = ['All', 'Men', 'Ladies'];

  // Filtered & Sorted items (with km distance & <50km proximity prioritization)
  const { filteredFurniture, nearbyListingsCount } = useMemo(() => {
    const enrichedList = furnitureList.map((item) => {
      if (hasLocationPermission && userCoords) {
        let itemLat = item.latitude;
        let itemLng = item.longitude;

        if (itemLat === undefined || itemLng === undefined) {
          const derived = getCoordinatesForLocation(item.location);
          if (derived) {
            itemLat = derived.lat;
            itemLng = derived.lng;
          }
        }

        if (typeof itemLat === 'number' && typeof itemLng === 'number') {
          const distKm = calculateDistanceKm(userCoords.lat, userCoords.lng, itemLat, itemLng);
          return {
            ...item,
            distanceKm: distKm,
            distanceText: formatDistanceKm(distKm),
          };
        }
      }

      return {
        ...item,
        distanceKm: undefined,
        distanceText: undefined,
      };
    });

    const filtered = enrichedList.filter((item) => {
      // Clothing Gender filter (Men & Ladies)
      const activeGender = (
        filters.gender || (selectedCategory !== 'All' ? selectedCategory.toLowerCase().trim() : '')
      ).toLowerCase().trim();

      if (activeGender === 'men' || activeGender === 'ladies' || activeGender === 'women') {
        const isLadiesActive = activeGender === 'ladies' || activeGender === 'women';
        const itemGender = (item.gender || '').toLowerCase().trim();
        if (itemGender) {
          // Explicit gender assigned from Supabase
          const itemMatchesLadies =
            itemGender === 'ladies' ||
            itemGender === 'women' ||
            itemGender === 'woman' ||
            itemGender === 'female';
          const itemMatchesMen =
            itemGender === 'men' ||
            itemGender === 'man' ||
            itemGender === 'male';
          if (isLadiesActive) {
            if (!itemMatchesLadies && itemGender !== 'unisex') {
              return false;
            }
          } else if (!itemMatchesMen && itemGender !== 'unisex') {
            return false;
          }
        } else {
          // Inferred fallback for legacy listings
          const itemCat = (item.category || '').toLowerCase().trim();
          const itemTitle = (item.title || '').toLowerCase().trim();
          const itemDesc = (item.description || '').toLowerCase().trim();

          if (activeGender === 'men') {
            const isMenMatch =
              itemCat === 'men' ||
              itemCat.includes('men') ||
              itemTitle.includes('men') ||
              itemDesc.includes('men') ||
              itemCat.includes('male') ||
              itemTitle.includes('male') ||
              itemCat.includes('shirt') ||
              itemTitle.includes('shirt') ||
              itemCat.includes('jean') ||
              itemTitle.includes('jean') ||
              itemCat.includes('trouser') ||
              itemTitle.includes('trouser') ||
              itemCat.includes('hoodie') ||
              itemTitle.includes('hoodie') ||
              itemCat.includes('shoe') ||
              itemCat.includes('accessor') ||
              itemCat.includes('just dropped');

            const isLadiesOnly =
              (itemCat.includes('ladies') ||
                itemCat.includes('women') ||
                itemTitle.includes('ladies') ||
                itemTitle.includes('women') ||
                itemTitle.includes('dress') ||
                itemTitle.includes('skirt') ||
                itemCat.includes('dress') ||
                itemCat.includes('skirt')) &&
              !itemTitle.includes('men') &&
              !itemCat.includes('men');

            if (!isMenMatch || isLadiesOnly) {
              return false;
            }
          } else if (isLadiesActive) {
            const isLadiesMatch =
              itemCat === 'ladies' ||
              itemCat === 'women' ||
              itemCat.includes('ladies') ||
              itemCat.includes('women') ||
              itemTitle.includes('ladies') ||
              itemTitle.includes('women') ||
              itemDesc.includes('ladies') ||
              itemDesc.includes('women') ||
              itemCat.includes('female') ||
              itemTitle.includes('female') ||
              itemCat.includes('dress') ||
              itemTitle.includes('dress') ||
              itemCat.includes('skirt') ||
              itemTitle.includes('skirt') ||
              itemCat.includes('shirt') ||
              itemTitle.includes('shirt') ||
              itemCat.includes('trouser') ||
              itemTitle.includes('trouser') ||
              itemCat.includes('jean') ||
              itemTitle.includes('jean') ||
              itemCat.includes('hoodie') ||
              itemTitle.includes('hoodie') ||
              itemCat.includes('shoe') ||
              itemCat.includes('accessor') ||
              itemCat.includes('just dropped');

            if (!isLadiesMatch) {
              return false;
            }
          }
        }
      } else if (selectedCategory !== 'All') {
        const itemCat = (item.category || '').toLowerCase().trim();
        const sel = selectedCategory.toLowerCase().trim();
        if (itemCat !== sel && !itemCat.includes(sel) && !sel.includes(itemCat)) {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesLocation = item.location.toLowerCase().includes(q);
        const matchesDesc = item.description?.toLowerCase().includes(q);
        const matchesBrand = item.brand?.toLowerCase().includes(q);
        const matchesCategory = item.category?.toLowerCase().includes(q);
        const matchesMaterial = item.material?.toLowerCase().includes(q);
        const matchesProductInfo = (item as any).productInformation?.toLowerCase().includes(q);
        if (!matchesTitle && !matchesLocation && !matchesDesc && !matchesBrand && !matchesCategory && !matchesMaterial && !matchesProductInfo) {
          return false;
        }
      }

      // If user is searching text (e.g. "apple"), show any listing containing the word even if not in categories
      const hasExplicitCategories = filters.categories && filters.categories.length > 0;
      if (hasExplicitCategories || (!searchQuery.trim() && filters.category !== 'all')) {
        if (!matchFurnitureWithCategories(item, filters.categories, filters.category)) {
          return false;
        }
      }

      if (filters.location && filters.location.trim()) {
        const selectedLocs = filters.location
          .split(',')
          .map((l) => l.replace(/\(gauteng\)/i, '').trim().toLowerCase())
          .filter(Boolean);

        if (selectedLocs.length > 0) {
          const itemLoc = item.location.toLowerCase();
          const matchesAny = selectedLocs.some((loc) => itemLoc.includes(loc) || loc.includes(itemLoc));
          if (!matchesAny) {
            return false;
          }
        }
      }

      if (
        filters.locationQuery.trim() &&
        !item.location.toLowerCase().includes(filters.locationQuery.toLowerCase())
      ) {
        return false;
      }

      if (item.price < filters.minPrice) return false;
      if (filters.maxPrice && filters.maxPrice > 0 && item.price > filters.maxPrice) return false;

      if (filters.condition.length > 0 && !filters.condition.includes(item.condition)) {
        return false;
      }

      return true;
    });

    const nearbyCount = filtered.filter(
      (item) => item.distanceKm !== undefined && item.distanceKm <= 50
    ).length;

    if (hasLocationPermission && userCoords) {
      const nearbyItems = filtered
        .filter((item) => item.distanceKm !== undefined && item.distanceKm <= 50)
        .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));

      const otherItems = filtered
        .filter((item) => item.distanceKm === undefined || item.distanceKm > 50)
        .sort((a, b) => {
          if (a.distanceKm !== undefined && b.distanceKm !== undefined) {
            return a.distanceKm - b.distanceKm;
          }
          if (filters.sortBy === 'price-asc') return a.price - b.price;
          if (filters.sortBy === 'price-desc') return b.price - a.price;
          if (filters.sortBy === 'newest') return b.id.localeCompare(a.id);
          return 0;
        });

      return {
        filteredFurniture: [...nearbyItems, ...otherItems],
        nearbyListingsCount: nearbyCount,
      };
    }

    const sorted = [...filtered].sort((a, b) => {
      // If category filter is active, respect category_order first
      const isCatActive =
        (filters.categories && filters.categories.length > 0) ||
        (filters.category && filters.category !== 'all');
      if (isCatActive) {
        const orderA = typeof a.categoryOrder === 'number' ? a.categoryOrder : 999999;
        const orderB = typeof b.categoryOrder === 'number' ? b.categoryOrder : 999999;
        if (orderA !== orderB) {
          return orderA - orderB;
        }
      } else {
        // Home page feed: respect homePageOrder (e.g. 1, 2, 3, 4...) and showAtHomePage
        const isShowHomeA =
          a.showAtHomePage &&
          (a.showAtHomePage.toLowerCase().trim() === 'show at home page' ||
            a.showAtHomePage.toLowerCase().trim() === 'show');
        const isShowHomeB =
          b.showAtHomePage &&
          (b.showAtHomePage.toLowerCase().trim() === 'show at home page' ||
            b.showAtHomePage.toLowerCase().trim() === 'show');

        const orderA =
          typeof a.homePageOrder === 'number'
            ? a.homePageOrder
            : isShowHomeA
            ? 500000
            : 999999;
        const orderB =
          typeof b.homePageOrder === 'number'
            ? b.homePageOrder
            : isShowHomeB
            ? 500000
            : 999999;
        if (orderA !== orderB) {
          return orderA - orderB;
        }
      }

      if (filters.sortBy === 'price-asc') return a.price - b.price;
      if (filters.sortBy === 'price-desc') return b.price - a.price;
      if (filters.sortBy === 'newest') return b.id.localeCompare(a.id);
      return 0;
    });

    return {
      filteredFurniture: sorted,
      nearbyListingsCount: 0,
    };
  }, [furnitureList, selectedCategory, searchQuery, filters, hasLocationPermission, userCoords]);

  // Aliased for product catalog in results and search views
  const filteredProducts = filteredFurniture;

  // Keep signed-in user's gender synced with Supabase `profiles` table (including admin updates for existing accounts)
  useEffect(() => {
    if (!user.isLoggedIn || !user.id || user.id === 'guest' || user.id === 'guest_deleted') {
      return;
    }

    let isMounted = true;
    const refreshUserGenderFromDb = () => {
      fetchUserProfile(user.id)
        .then((dbProfile) => {
          if (!isMounted || !dbProfile) return;
          if (dbProfile.gender !== undefined) {
            setUser((prev) => {
              if (prev.id !== user.id || prev.gender === dbProfile.gender) return prev;
              const updated: UserAccount = { ...prev, gender: dbProfile.gender };
              syncStoredUserData(updated);
              return updated;
            });
          }
        })
        .catch(() => {});
    };

    refreshUserGenderFromDb();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshUserGenderFromDb();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    let profileChannel: ReturnType<typeof supabase.channel> | null = null;
    try {
      profileChannel = supabase
        .channel(`profile-gender-${user.id}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'profiles',
            filter: `id=eq.${user.id}`,
          },
          (payload) => {
            const nextGender =
              payload.new && (payload.new as any).gender !== undefined
                ? String((payload.new as any).gender || '').trim()
                : undefined;
            if (isMounted && nextGender !== undefined) {
              setUser((prev) => {
                if (prev.id !== user.id || prev.gender === nextGender) return prev;
                const updated: UserAccount = { ...prev, gender: nextGender };
                syncStoredUserData(updated);
                return updated;
              });
            }
          }
        )
        .subscribe();
    } catch {}

    return () => {
      isMounted = false;
      document.removeEventListener('visibilitychange', onVisibility);
      if (profileChannel) {
        try {
          supabase.removeChannel(profileChannel);
        } catch {}
      }
    };
  }, [user.isLoggedIn, user.id]);

  // Dedicated home page feed: ONLY show listings where showAtHomePage === 'show at home page'
  // When signed in and user has a gender set in Supabase `profiles.gender`, show ONLY listings
  // matching that gender ('men' for Male, 'ladies' for Female/Woman).
  // Sorted by homePageOrder ascending (e.g. 1, 2, 3...)
  const homeProducts = useMemo(() => {
    const normalizeGenderTarget = (raw?: string | null): 'men' | 'ladies' | '' => {
      const val = String(raw || '').toLowerCase().trim();
      if (!val) return '';
      if (
        val === 'male' ||
        val === 'men' ||
        val === 'man' ||
        val === 'mens' ||
        val === "men's" ||
        val === 'm' ||
        val === 'boy' ||
        val === 'boys'
      ) {
        return 'men';
      }
      if (
        val === 'female' ||
        val === 'ladies' ||
        val === 'lady' ||
        val === 'woman' ||
        val === 'women' ||
        val === 'womens' ||
        val === "women's" ||
        val === 'f' ||
        val === 'girl' ||
        val === 'girls'
      ) {
        return 'ladies';
      }
      return '';
    };

    const userGenderTarget = user.isLoggedIn ? normalizeGenderTarget(user.gender) : '';

    const forHome = furnitureList.filter((item) => {
      const showVal = String(item.showAtHomePage || '').toLowerCase().trim();
      if (showVal !== 'show at home page') return false;

      if (userGenderTarget) {
        const itemGenderTarget = normalizeGenderTarget(item.gender);
        return itemGenderTarget === userGenderTarget;
      }

      return true;
    });

    return [...forHome].sort((a, b) => {
      const orderA = typeof a.homePageOrder === 'number' ? a.homePageOrder : 999999;
      const orderB = typeof b.homePageOrder === 'number' ? b.homePageOrder : 999999;
      if (orderA !== orderB) {
        return orderA - orderB;
      }
      return b.id.localeCompare(a.id);
    });
  }, [furnitureList, user.isLoggedIn, user.gender]);

  // Active filter count for badge
  const appliedFiltersCount = useMemo(() => {
    let count = 0;
    if (filters.categories && filters.categories.length > 0) {
      count += filters.categories.length;
    } else if (filters.category && filters.category !== 'all') {
      count += 1;
    }
    if (filters.maxPrice && filters.maxPrice < 20000 && filters.maxPrice > 0) count += 1;
    if (filters.condition && filters.condition.length > 0) count += 1;
    if (filters.location && filters.location.trim()) count += 1;
    return count;
  }, [filters]);

  const activeCategoryObj = CATEGORIES.find((c) => c.id === filters.category);
  const activeCategoryDisplayName = useMemo(() => {
    if (filters.categories && filters.categories.length > 0) {
      if (filters.categories.length === 1) {
        return filters.categories[0].split('/')[0].trim();
      }
      return `${filters.categories.length} Categories`;
    }
    if (filters.category && filters.category !== 'all') {
      return activeCategoryObj?.name || filters.category.split('/')[0].trim();
    }
    return undefined;
  }, [filters.categories, filters.category, activeCategoryObj]);
  const [messagesBadgeCleared, setMessagesBadgeCleared] = useState(false);

  const unreadMessagesCount = useMemo(() => {
    // If not logged in, guest, or badge manually cleared, return 0
    if (!user.isLoggedIn || !user.id || user.id === 'guest' || messagesBadgeCleared) return 0;

    // If currently viewing messages page or in a chat room, clear badge
    if (location.pathname === '/' || location.pathname === '/messages' || location.pathname.startsWith('/messages/')) {
      return 0;
    }

    return conversations.filter((c) => {
      // Must be a conversation involving the current user
      const isMyConv =
        (c.buyerId && c.buyerId === user.id) ||
        (c.sellerId && c.sellerId === user.id) ||
        (user.name && c.sellerName && c.sellerName.trim().toLowerCase() === user.name.trim().toLowerCase()) ||
        (user.name && c.buyerName && c.buyerName.trim().toLowerCase() === user.name.trim().toLowerCase());

      if (!isMyConv) return false;

      if (c.messages && c.messages.length > 0) {
        const lastMsg = c.messages[c.messages.length - 1];
        // If the last message was sent by me, it's not unread for me
        const isFromMe = lastMsg.isMe || lastMsg.senderId === user.id;
        if (isFromMe) return false;

        const isUnread = (lastMsg as any).isRead === false || (lastMsg as any).is_read === false;
        return isUnread;
      }
      return false;
    }).length;
  }, [conversations, messagesBadgeCleared, user.id, user.isLoggedIn, user.name, location.pathname]);

  const unreadNotificationsCount = useMemo(() => {
    if (!user.isLoggedIn || !user.id || user.id === 'guest') return 0;
    return notifications.filter(
      (n) => !n.read && ['system', 'listing_submitted', 'listing_approved', 'listing_rejected'].includes(n.type)
    ).length;
  }, [notifications, user.isLoggedIn, user.id]);

  // Always refresh saved item images from Supabase `saved_listings` when entering Saved Items page
  useEffect(() => {
    if (location.pathname !== '/saved' || !user.isLoggedIn || !user.id || user.id === 'guest') return;
    let active = true;
    fetchUserSavedItems(user.id).then((savedItemsData) => {
      if (!active || !savedItemsData || !Array.isArray(savedItemsData)) return;
      const ids = savedItemsData.map((s) => s.listing_id).filter(Boolean);
      const imgMap: Record<string, string> = {};
      savedItemsData.forEach((s) => {
        if (s.listing_id && s.image_url) {
          imgMap[s.listing_id] = s.image_url;
        }
      });
      setUser((prev) => ({ ...prev, savedItemIds: ids }));
      setSavedItemImages((prev) => ({ ...prev, ...imgMap }));
    });
    return () => {
      active = false;
    };
  }, [location.pathname, user.isLoggedIn, user.id]);

  const savedFurnitureList = useMemo(() => {
    const byId = new Map<string, FurnitureItem>();
    furnitureList.forEach((item) => byId.set(item.id, item));

    const results: FurnitureItem[] = [];
    const seen = new Set<string>();

    for (const savedId of user.savedItemIds) {
      if (!savedId || seen.has(savedId)) continue;
      seen.add(savedId);

      const snapImg =
        savedItemImages[savedId] ||
        localStorage.getItem(`pinin_saved_img_${user.id}_${savedId}`) ||
        '';
      const existing = byId.get(savedId);

      if (existing) {
        results.push({
          ...existing,
          imageUrl: snapImg || existing.imageUrl || BLANK_WHITE_IMAGE,
        });
      } else {
        const meta = getLocalSavedListingMeta(user.id, savedId);
        if (snapImg || meta) {
          results.push({
            id: savedId,
            title: meta?.title || 'Saved item',
            price: Number(meta?.price) || 0,
            category: 'Clothing',
            location: 'Gauteng',
            condition: 'Good',
            imageUrl: snapImg || meta?.imageUrl || BLANK_WHITE_IMAGE,
            additionalImages: [],
            description: '',
            postedAt: '',
            seller: {
              id: '',
              name: 'PinIn',
              avatar: DEFAULT_AVATAR_IMAGE,
              rating: 5,
              reviewCount: 0,
              joinedDate: '',
              responseRate: '100%',
            },
          });
        }
      }
    }

    return results;
  }, [furnitureList, user.savedItemIds, savedItemImages, user.id]);

  const userListings = useMemo(() => {
    const listMap = new Map<string, FurnitureItem>();
    userOwnListings
      .filter((item) => item.status !== 'rejected')
      .forEach((item) => listMap.set(item.id, item));
    furnitureList
      .filter((item) => (item.seller.id === user.id || item.seller.name === user.name) && item.status !== 'rejected')
      .forEach((item) => listMap.set(item.id, item));
    return Array.from(listMap.values());
  }, [furnitureList, userOwnListings, user]);

  const allAppUsers = useMemo(() => {
    const userMap = new Map<string, { id: string; name: string; avatar: string; location?: string; role?: string }>();

    // 1. Only registered and active users from Supabase profiles
    registeredUsers.forEach((u) => {
      if (u.id !== user.id && (!user.email || u.email !== user.email)) {
        const lowerName = u.name.toLowerCase();
        if (!lowerName.includes('marcus') && !lowerName.includes('gray')) {
          userMap.set(u.id, {
            id: u.id,
            name: formatDisplayName(u.name),
            avatar: u.avatar || DEFAULT_AVATAR_IMAGE,
            location: u.location || 'Gauteng',
            role: u.role || 'Member',
          });
        }
      }
    });

    return Array.from(userMap.values());
  }, [registeredUsers, user.id, user.email]);

  // Active tab determination for BottomNav (Home, Cart, Account)
  const currentTab = useMemo(() => {
    if (location.pathname.startsWith('/cart')) return 'cart';
    if (location.pathname.startsWith('/account')) return 'account';
    return 'home';
  }, [location.pathname]);

  return (
    <div className="h-[100dvh] w-full bg-white flex flex-col font-sans text-gray-900 selection:bg-[#2D8EDE]/20 selection:text-[#2D8EDE] relative overflow-hidden overscroll-none">
      {/* Toast Feedback */}
      <Toast message={toastMessage} onClose={() => setToastMessage(null)} />

      {/* Pop-up Alert when Listing is Posted ("Submitted for Review") */}
      {showPostReviewPopup && (
        <div className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl p-6 max-w-xs sm:max-w-sm w-full text-center shadow-2xl border-2 border-blue-200 flex flex-col items-center animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 rounded-full bg-blue-50 text-[#2D8EDE] flex items-center justify-center mb-3.5 ring-8 ring-blue-50/50">
              <svg className="w-8 h-8 animate-spin-slow" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-blue-100 text-[#2D8EDE] text-[10px] font-extrabold tracking-wider uppercase mb-1.5">
              Submission Received
            </span>
            <h3 className="text-lg font-black text-gray-900 leading-tight mb-2">
              Listing Submitted for Review!
            </h3>
            <p className="text-xs text-gray-600 font-medium leading-relaxed mb-4">
              "{submittedListingTitle || 'Your item'}" has been submitted for review! Your listing is under moderation and will appear publicly on PinIn once approved.
            </p>
            <button
              type="button"
              onClick={() => setShowPostReviewPopup(false)}
              className="w-full py-2.5 px-4 rounded-xl bg-[#2D8EDE] hover:bg-[#2579BE] text-white font-extrabold text-xs shadow-md transition-all active:scale-95 mb-3 cursor-pointer"
            >
              Got it
            </button>
            {/* 4s countdown indicator */}
            <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-[#2D8EDE] h-full rounded-full"
                style={{
                  animation: 'shrinkWidth 4s linear forwards',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Offline Screen: ONLY when user opens app without internet connection */}
      {isInitialLaunchOffline && !isOnline && (
        <OfflineScreen
          onSuccess={() => {
            setIsOnline(true);
            setIsInitialLaunchOffline(false);
          }}
          onRetry={async () => {
            const success = await checkConnectivity();
            if (success) {
              setIsInitialLaunchOffline(false);
              await fetchAllListings(true);
            }
            return success;
          }}
        />
      )}

      {/* Offline Internet Banner at top when internet goes away while user is inside the app */}
      <InternetBanner isOnline={isOnline} isInitialLaunchOffline={isInitialLaunchOffline} />

      {/* Framer Motion Animated Routes */}
      <AnimatePresence initial={false} custom={direction} mode="popLayout">
        <motion.div
          key={location.pathname}
          custom={direction}
          variants={pageVariants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={pageTransition}
          className="w-full h-[100dvh] bg-white fixed inset-0 overflow-hidden"
        >
          <Routes location={location}>
            {/* 1. Home Marketplace Feed (App opens here by default) */}
            <Route
              path="/"
              element={
                <div className="h-[100dvh] max-h-[100dvh] flex flex-col font-sans text-gray-900 bg-white overflow-hidden overscroll-none">
                  {/* Pinned Top Header & Controls */}
                  <div className="shrink-0 z-30 bg-white border-b border-gray-200 shadow-2xs">
                    {/* Top Header: PinIn centered logo + sign in icon at top right */}
                    <Header
                      onGoHome={handleGoHome}
                      user={user}
                      onOpenAuth={handleOpenAuth}
                    />

                    {/* 3 = Search */}
                    <HeroSearch
                      searchQuery={searchQuery}
                      onSearchChange={setSearchQuery}
                      onClearSearch={() => setSearchQuery('')}
                      hasLocationPermission={false}
                      isLocating={false}
                      nearbyCount={0}
                      onOpenSearchPage={() => goTo('/search?type=clothes')}
                    />

                    {/* Clothing Department Pills: All, Men & Ladies */}
                    <CategoryPills
                      categories={categories}
                      selectedCategory={selectedCategory}
                      onSelectCategory={(cat) => {
                        const trimmed = cat.trim();
                        const lower = trimmed.toLowerCase();
                        if (lower === 'men' || lower === 'ladies' || lower === 'women') {
                          setSelectedCategory(trimmed);
                          setFilters((prev) => ({
                            ...prev,
                            category: trimmed,
                            categories: [trimmed],
                          }));
                          goTo(`/categories?gender=${lower}`);
                          return;
                        }
                        setSelectedCategory(cat);
                        setFilters((prev) => ({
                          ...prev,
                          category: cat === 'All' ? 'all' : cat,
                          categories: cat === 'All' ? [] : [cat],
                        }));
                      }}
                    />
                  </div>

                  {/* Scrollable Center Content Area */}
                  <main
                    id="home-main-scroll"
                    onScroll={handleHomeScroll}
                    className="flex-1 min-h-0 overflow-y-auto overscroll-none touch-pan-y bg-white flex flex-col"
                  >
                    <div className="flex-1 flex flex-col justify-between min-h-full">
                      <div className="flex-1">
                        <NotificationPermissionBanner className="mx-3 mt-3" />

                        {/* Ad Banner Space: size of first two listings, swipeable, no ad label, shows only if status = 'show' */}
                        <HomeAdBanner
                          onAdClick={(link) => {
                            if (link) {
                              if (link.startsWith('/') || link.startsWith('#')) {
                                goTo(link);
                              } else {
                                window.open(link, '_blank', 'noopener,noreferrer');
                              }
                            }
                          }}
                        />

                        <FurnitureGrid
                          items={homeProducts}
                          savedItemIds={user.savedItemIds}
                          onSelectItem={(item) => {
                            setSelectedItem(item);
                            goTo(`/item/${item.id}`);
                          }}
                          onToggleSave={handleToggleSave}
                          onShareItem={handleShareItem}
                          onMessageSeller={handleMessageSeller}
                          onResetFilters={() => {
                            setSelectedCategory('All');
                            handleGoHome();
                          }}
                          showDistance={hasLocationPermission && !!userCoords}
                          isLoading={isFeedLoading || isFeedRefreshing}
                        />
                      </div>
                    </div>
                  </main>

                  {/* Pinned Bottom Navigation Dock (Home, Cart, Account) */}
                  <footer className="shrink-0 z-30 bg-white border-t border-gray-200 shadow-lg">
                    <BottomNav
                      activeTab={currentTab}
                      onNavigate={(tab) => {
                        if (tab === 'home') {
                          handleGoHome();
                        } else if (tab === 'categories') {
                          goTo('/categories');
                        } else if (tab === 'cart') {
                          goTo('/cart');
                        } else if (tab === 'account') {
                          goTo('/account');
                        }
                      }}
                      cartCount={cartCount}
                    />
                  </footer>
                </div>
              }
            />
            <Route path="/home" element={<Navigate to="/" replace />} />
            <Route path="/marketplace" element={<Navigate to="/" replace />} />

            {/* Cart Page Route */}
            <Route
              path="/cart"
              element={
                <CartPage
                  isOpen={true}
                  onClose={handleGoHome}
                  user={user}
                  onGoHome={handleGoHome}
                  onOpenCategories={() => goTo('/categories')}
                  onOpenAccount={() => goTo('/account')}
                  onOpenAuth={handleOpenAuth}
                  onSelectItem={(item) => {
                    const match =
                      furnitureList.find((f) => f.id === item.id) ||
                      userOwnListings.find((f) => f.id === item.id);
                    setSelectedItem(match || item);
                    goTo(`/item/${item.id}`);
                  }}
                />
              }
            />

            {/* Item Detail Route */}
            <Route
              path="/item/:id"
              element={
                <ListingDetailView
                  selectedItem={selectedItem}
                  furnitureList={furnitureList}
                  userOwnListings={userOwnListings}
                  savedItemIds={user.savedItemIds}
                  unreadMessagesCount={unreadMessagesCount}
                  unreadNotificationsCount={unreadNotificationsCount}
                  onToggleSave={(itemId, e) => handleToggleSave(itemId, e)}
                  onShare={handleShareItem}
                  onReport={handleReportListing}
                  onOpenSearch={() => goTo('/search?type=furniture')}
                  onOpenCart={() => goTo('/cart')}
                  user={user}
                  onOpenAuth={handleOpenAuth}
                  onSelectItem={(related) => {
                    setSelectedItem(related);
                    goTo(`/item/${related.id}`);
                  }}
                  onClose={() => {
                    if (new URLSearchParams(location.search).get('from') === 'saved') {
                      goTo('/saved', -1);
                      return;
                    }
                    setDirection(-1);
                    if (window.history.state && typeof window.history.state.idx === 'number' && window.history.state.idx > 0) {
                      navigate(-1);
                    } else {
                      handleGoHome();
                    }
                  }}
                />
              }
            />

            {/* Product Detail Route Aliases */}
            <Route
              path="/product/:id"
              element={
                <ListingDetailView
                  selectedItem={selectedItem}
                  furnitureList={furnitureList}
                  userOwnListings={userOwnListings}
                  savedItemIds={user.savedItemIds}
                  unreadMessagesCount={unreadMessagesCount}
                  unreadNotificationsCount={unreadNotificationsCount}
                  onToggleSave={(itemId, e) => handleToggleSave(itemId, e)}
                  onShare={handleShareItem}
                  onReport={handleReportListing}
                  onOpenSearch={() => goTo('/search?type=furniture')}
                  onOpenCart={() => goTo('/cart')}
                  user={user}
                  onOpenAuth={handleOpenAuth}
                  onSelectItem={(related) => {
                    setSelectedItem(related);
                    goTo(`/item/${related.id}`);
                  }}
                  onClose={() => {
                    if (new URLSearchParams(location.search).get('from') === 'saved') {
                      goTo('/saved', -1);
                      return;
                    }
                    setDirection(-1);
                    if (window.history.state && typeof window.history.state.idx === 'number' && window.history.state.idx > 0) {
                      navigate(-1);
                    } else {
                      handleGoHome();
                    }
                  }}
                />
              }
            />
            <Route
              path="/listing/:id"
              element={
                <ListingDetailView
                  selectedItem={selectedItem}
                  furnitureList={furnitureList}
                  userOwnListings={userOwnListings}
                  savedItemIds={user.savedItemIds}
                  unreadMessagesCount={unreadMessagesCount}
                  unreadNotificationsCount={unreadNotificationsCount}
                  onToggleSave={(itemId, e) => handleToggleSave(itemId, e)}
                  onShare={handleShareItem}
                  onReport={handleReportListing}
                  onOpenSearch={() => goTo('/search?type=furniture')}
                  onOpenCart={() => goTo('/cart')}
                  user={user}
                  onOpenAuth={handleOpenAuth}
                  onSelectItem={(related) => {
                    setSelectedItem(related);
                    goTo(`/item/${related.id}`);
                  }}
                  onClose={() => {
                    if (new URLSearchParams(location.search).get('from') === 'saved') {
                      goTo('/saved', -1);
                      return;
                    }
                    setDirection(-1);
                    if (window.history.state && typeof window.history.state.idx === 'number' && window.history.state.idx > 0) {
                      navigate(-1);
                    } else {
                      handleGoHome();
                    }
                  }}
                />
              }
            />

            {/* Sell Route (Removed, redirects to home) */}
            <Route path="/sell" element={<Navigate to="/" replace />} />

            {/* 4. Categories Page */}
            <Route
              path="/categories"
              element={
                <CategoriesPage
                  isOpen={true}
                  fromSell={location.search.includes('from=sell')}
                  genderFilter={new URLSearchParams(location.search).get('gender')}
                  onClose={handleGoHome}
                  selectedCategory={
                    location.search.includes('from=sell')
                      ? sellFormData.categoryLabel || sellFormData.category
                      : filters.category
                  }
                  selectedCategories={
                    location.search.includes('from=sell')
                      ? sellFormData.categoryLabel ? [sellFormData.categoryLabel] : []
                      : filters.categories && filters.categories.length > 0
                      ? filters.categories
                      : filters.category !== 'all'
                      ? filters.category.split(',').map((s) => s.trim()).filter(Boolean)
                      : []
                  }
                  onSelectCategory={(groupId, subItem, allSelected) => {
                    if (location.search.includes('from=sell')) {
                      const catLabel = subItem ? subItem.split('/')[0].trim() : groupId;
                      let mappedCat = groupId;
                      if (groupId === 'living-room-dining') mappedCat = 'sofas';
                      else if (groupId === 'kitchen') mappedCat = 'storage';
                      else if (groupId === 'bedroom') mappedCat = 'beds';
                      else if (groupId === 'others') mappedCat = 'decor';

                      setSellFormData((prev) => ({
                        ...prev,
                        category: mappedCat,
                        categoryLabel: catLabel,
                      }));
                      showToast(`Category selected: ${catLabel}`);
                      const origin = location.search.includes('origin=account') ? '?from=account' : '';
                      goTo(`/sell${origin}`, -1);
                    } else if (location.search.includes('from=filters')) {
                      const chosenList = allSelected && allSelected.length > 0 ? allSelected : subItem ? [subItem] : [];
                      setFilters((prev) => ({
                        ...prev,
                        categories: chosenList,
                        category: chosenList.length === 0 ? 'all' : chosenList.join(', '),
                      }));
                      goTo('/results?from=categories');
                    } else {
                      const chosenList = allSelected && allSelected.length > 0 ? allSelected : subItem ? [subItem] : [];
                      const targetGender = (groupId || '').toLowerCase().trim();
                      if (targetGender === 'ladies' || targetGender === 'women') {
                        setSelectedCategory('Ladies');
                      } else if (targetGender === 'men') {
                        setSelectedCategory('Men');
                      }

                      if (chosenList.length === 0) {
                        setFilters((prev) => ({ ...prev, category: 'all', categories: [], gender: targetGender || undefined }));
                      } else if (chosenList.length === 1) {
                        setFilters((prev) => ({
                          ...prev,
                          categories: chosenList,
                          category: chosenList[0],
                          gender: targetGender || undefined,
                        }));
                      } else {
                        setFilters((prev) => ({
                          ...prev,
                          categories: chosenList,
                          category: chosenList.join(', '),
                          gender: targetGender || undefined,
                        }));
                      }
                      goTo('/results?from=categories');
                    }
                  }}
                  onOpenMessages={() => goTo('/messages')}
                  onOpenNotifications={handleOpenNotifications}
                  unreadMessagesCount={unreadMessagesCount}
                  unreadNotificationsCount={unreadNotificationsCount}
                  onGoHome={handleGoHome}
                  onOpenCart={() => goTo('/cart')}
                  onOpenAccount={() => goTo('/account')}
                  cartCount={cartCount}
                />
              }
            />

            {/* 5. Filters Page (Removed as requested) */}
            <Route path="/filters" element={<Navigate to="/categories" replace />} />

            {/* 6. Location Page (Removed from app) */}
            <Route path="/location" element={<Navigate to="/categories" replace />} />

            {/* 7. Filter Results Page */}
            <Route
              path="/results"
              element={
                <FilterResultsPage
                  isOpen={true}
                  onClose={() => {
                    const searchParams = new URLSearchParams(location.search);
                    if (searchParams.get('from') === 'categories') {
                      goTo('/categories', -1);
                    } else {
                      handleGoHome();
                    }
                  }}
                  items={filteredFurniture}
                  filters={filters}
                  appliedCount={appliedFiltersCount}
                  onSelectItem={(item) => {
                    setSelectedItem(item);
                    goTo(`/item/${item.id}`);
                  }}
                  savedItemIds={user.savedItemIds}
                  onToggleSave={handleToggleSave}
                  onOpenMessages={() => goTo('/messages')}
                  onOpenNotifications={handleOpenNotifications}
                  unreadMessagesCount={unreadMessagesCount}
                  unreadNotificationsCount={unreadNotificationsCount}
                  onOpenSell={() => requireAuth(() => goTo('/sell'))}
                />
              }
            />

            {/* 7b. Dedicated Mobile Search Page */}
            <Route
              path="/search"
              element={
                <SearchPageView
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  furnitureList={furnitureList}
                  savedItemIds={user.savedItemIds}
                  conversations={conversations}
                  allUsers={allAppUsers}
                  currentUser={user}
                  onClose={handleGoHome}
                  onSelectItem={(item) => {
                    setSelectedItem(item);
                    goTo(`/item/${item.id}`);
                  }}
                  onToggleSave={handleToggleSave}
                  onViewAllResults={() => goTo('/results')}
                  onSelectSearchOption={(term, gender, isCategory) => {
                    if (gender === 'ladies') {
                      setSelectedCategory('Ladies');
                    } else if (gender === 'men') {
                      setSelectedCategory('Men');
                    } else {
                      setSelectedCategory('All');
                    }

                    if (isCategory) {
                      setSearchQuery('');
                      setFilters((prev) => ({
                        ...prev,
                        category: term,
                        categories: [term],
                        gender,
                      }));
                    } else {
                      setSearchQuery(term);
                      setFilters((prev) => ({
                        ...prev,
                        category: 'all',
                        categories: [],
                        gender,
                      }));
                    }
                    goTo('/results');
                  }}
                  onSelectUserForChat={(targetUser) => {
                    requireAuth(() => {
                      const existing = conversations.find(
                        (c) =>
                          c.sellerName.toLowerCase() === targetUser.name.toLowerCase() ||
                          c.sellerAvatar === targetUser.avatar ||
                          c.id.includes(targetUser.id)
                      );
                      if (existing) {
                        goTo(`/messages/${existing.id}`);
                      } else {
                        const newId = handleStartNewConversationWithUser(targetUser);
                        goTo(`/messages/${newId}`);
                      }
                    });
                  }}
                  onRequireAuth={() => requireAuth(() => {})}
                  onSellItemWithTitle={handleSellWithTitle}
                />
              }
            />

            {/* Removed routes (messages, user profiles, notifications) redirect to home */}
            <Route path="/messages/:id" element={<Navigate to="/" replace />} />
            <Route path="/user/:id" element={<Navigate to="/" replace />} />
            <Route path="/profile/:id" element={<Navigate to="/" replace />} />
            <Route path="/notifications" element={<Navigate to="/" replace />} />

            {/* 10. Account Page */}
            <Route
              path="/account"
              element={
                <AccountPage
                  isOpen={true}
                  onClose={handleGoHome}
                  user={user}
                  onDeleteAccount={handleDeleteAccount}
                  onOpenDeleteAccount={() => goTo('/delete-account')}
                  onOpenEditProfile={() => goTo('/edit-profile')}
                  onOpenSavedItems={() => goTo('/saved')}
                  onOpenPolicies={() => goTo('/legal?from=account')}
                  onOpenPrivacyPolicy={() => goTo('/legal?from=account')}
                  onOpenContactUs={() => goTo('/contact?from=account')}
                  onOpenAuth={handleOpenAuth}
                  onSignOut={handleToggleAuth}
                  onOpenCart={() => goTo('/cart')}
                  onOpenCategories={() => goTo('/categories')}
                  onGoHome={handleGoHome}
                  onSelectItem={(item) => goTo('/listing/' + (item.id || item.listingId))}
                  initialModal={new URLSearchParams(location.search).get('modal') === 'settings' ? 'settings' : null}
                  onClearSettingsModal={() => {
                    if (new URLSearchParams(location.search).get('modal')) {
                      navigate('/account', { replace: true });
                    }
                  }}
                />
              }
            />

            {/* 10b. Edit Profile & Bio Page */}
            <Route
              path="/edit-profile"
              element={
                <EditProfilePage
                  isOpen={true}
                  onClose={() => {
                    const searchParams = new URLSearchParams(location.search);
                    if (searchParams.get('from') === 'sell' || editProfileSource === 'sell') {
                      setEditProfileSource(null);
                      goTo('/sell', -1);
                    } else {
                      goTo('/account?modal=settings', -1);
                    }
                  }}
                  user={user}
                  onSaveProfile={handleSaveProfileData}
                />
              }
            />

            {/* 11. Delete Account Page */}
            <Route
              path="/delete-account"
              element={
                <DeleteAccountPage
                  isOpen={true}
                  onClose={() => goTo('/account?modal=settings', -1)}
                  user={user}
                  onConfirmDeleteAccount={handleDeleteAccount}
                />
              }
            />

            {/* 12. Saved Items Page */}
            <Route
              path="/saved"
              element={
                <SavedItemsPage
                  isOpen={true}
                  onClose={() => goTo('/account', -1)}
                  savedItems={savedFurnitureList}
                  onSelectItem={(item) => {
                    setSelectedItem(item);
                    goTo(`/item/${item.id}?from=saved`);
                  }}
                  onRemoveSaved={handleToggleSave}
                  onOpenSearch={handleGoHome}
                  onOpenMessages={() => goTo('/messages')}
                  onOpenNotifications={handleOpenNotifications}
                  unreadMessagesCount={unreadMessagesCount}
                  unreadNotificationsCount={unreadNotificationsCount}
                />
              }
            />

            {/* 13. Privacy Policy Page */}
            <Route
              path="/privacy"
              element={
                <PrivacyPolicyPage
                  isOpen={true}
                  onClose={() => {
                    if (new URLSearchParams(location.search).get('from') === 'account') {
                      goTo('/account', -1);
                    } else {
                      goBack('/');
                    }
                  }}
                />
              }
            />

            {/* 13b. Legal Page */}
            <Route
              path="/legal"
              element={
                <LegalPage
                  isOpen={true}
                  onClose={() => {
                    if (new URLSearchParams(location.search).get('from') === 'account') {
                      goTo('/account', -1);
                    } else {
                      goBack('/');
                    }
                  }}
                />
              }
            />

            {/* 14. Contact Us Page */}
            <Route
              path="/contact"
              element={
                <ContactUsPage
                  isOpen={true}
                  onClose={() => {
                    if (new URLSearchParams(location.search).get('from') === 'account') {
                      goTo('/account', -1);
                    } else {
                      goBack('/');
                    }
                  }}
                  user={user}
                  showToast={showToast}
                />
              }
            />

            {/* 14b. Help & Support Page */}
            <Route
              path="/help"
              element={
                <HelpSupportPage
                  isOpen={true}
                  onClose={() => goTo('/account', -1)}
                  onOpenContactUs={() => goTo('/contact?from=account')}
                />
              }
            />

            {/* 15. Authentication Page (Sign In / Register) */}
            <Route
              path="/auth"
              element={
                <AuthPage
                  isOpen={true}
                  initialMode={authMode}
                  onBack={handleGoHome}
                  onSuccess={handleAuthSuccess}
                  onForgotPassword={() => goTo('/forgot-password')}
                />
              }
            />
            <Route
              path="/login"
              element={
                <AuthPage
                  isOpen={true}
                  initialMode="signin"
                  onBack={handleGoHome}
                  onSuccess={handleAuthSuccess}
                  onForgotPassword={() => goTo('/forgot-password')}
                />
              }
            />
            <Route
              path="/register"
              element={
                <AuthPage
                  isOpen={true}
                  initialMode="register"
                  onBack={handleGoHome}
                  onSuccess={handleAuthSuccess}
                  onForgotPassword={() => goTo('/forgot-password')}
                />
              }
            />

            {/* 16. Forgot Password Flow Pages */}
            <Route
              path="/forgot-password"
              element={
                <ForgotPasswordEmail
                  onBack={() => {
                    setDirection(-1);
                    navigate('/login', { replace: true });
                  }}
                  onNavigateToSignIn={() => {
                    setDirection(-1);
                    navigate('/login', { replace: true });
                  }}
                  onNavigateToRegister={() => goTo('/register', -1)}
                  onNavigateToVerify={(targetEmail) =>
                    goTo(`/verify-reset-code?email=${encodeURIComponent(targetEmail)}`)
                  }
                />
              }
            />
            <Route
              path="/verify-reset-code"
              element={
                <VerifyResetCode
                  onBack={() => {
                    setDirection(-1);
                    navigate('/forgot-password', { replace: true });
                  }}
                  onNavigateToSignIn={() => {
                    setDirection(-1);
                    navigate('/login', { replace: true });
                  }}
                  onNavigateToRegister={() => goTo('/register', -1)}
                  onNavigateToNewPassword={(targetEmail) =>
                    goTo(`/new-password?email=${encodeURIComponent(targetEmail)}`)
                  }
                />
              }
            />
            <Route
              path="/new-password"
              element={
                <NewPassword
                  onBack={() => {
                    setDirection(-1);
                    navigate('/login', { replace: true });
                  }}
                  onNavigateToSignIn={() => {
                    setDirection(-1);
                    navigate('/login', { replace: true });
                  }}
                  onNavigateToRegister={() => goTo('/register', -1)}
                  onSuccess={() => {
                    setDirection(-1);
                    navigate('/login', { replace: true });
                  }}
                />
              }
            />

            <Route
              path="/payment-success"
              element={
                <PaymentSuccessPage
                  onGoHome={handleGoHome}
                  onViewOrders={() => goTo('/account')}
                />
              }
            />

            {/* Fallback route */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
