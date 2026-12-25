import React, { useState, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  Plus,
  Minus,
  ShoppingCart,
  CheckCircle,
  Check,
  AlertCircle,
  Home,
  LayoutGrid,
  User,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  getCartItems,
  fetchCartItemsFromSupabase,
  removeFromCart,
  updateCartQuantity,
  clearCart,
  subscribeToCart,
  CartItem,
} from '../services/cartService';
import { createOrder, OrderRecord } from '../services/ordersService';
import { isListingInStock } from '../services/listingStockService';
import {
  fetchDeliveryMethods,
  DEFAULT_DELIVERY_METHODS,
  DeliveryMethodOption,
} from '../services/deliveryMethodsService';
import { UserAccount, DeliveryAddress } from '../types/furniture';
import { getOptimizedImageUrl, BLANK_WHITE_IMAGE } from '../utils/imageOptimizer';
import {
  DeliveryAddressPage,
  getSavedDeliveryAddress,
} from './DeliveryAddressPage';
import { CheckoutPage } from './CheckoutPage';
import { getUserScopedKey } from '../utils/userStorage';
import { loadUserDeliveryAddresses } from '../services/userDeliveryAddressesService';

interface CartPageProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserAccount;
  onGoHome: () => void;
  onOpenCategories?: () => void;
  onOpenAccount: () => void;
  onOpenAuth?: (mode?: 'signin' | 'register') => void;
  onSelectItem?: (item: any) => void;
}

const SwipeableCartCard: React.FC<{
  item: CartItem;
  isSelected: boolean;
  onToggleSelect: (id: string) => void;
  onSelectItem?: (item: any) => void;
  onUpdateQuantity: (listingId: string, qty: number) => void;
  onRemove: (listingId: string) => void;
}> = ({ item, isSelected, onToggleSelect, onSelectItem, onUpdateQuantity, onRemove }) => {
  const [isOpen, setIsOpen] = useState(false);

  const handleDragEnd = (_: unknown, info: { offset: { x: number }; velocity: { x: number } }) => {
    if (info.offset.x < -35 || info.velocity.x < -250) {
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  const itemId = item.listingId || item.id;
  const inStock = isListingInStock({ id: item.listingId, title: item.title });
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

  return (
    <div className="relative overflow-hidden rounded-2xl group select-none">
      {/* Background Revealed Action: Red Delete option on the right */}
      <div className="absolute inset-y-0 right-0 w-20 bg-red-600 rounded-2xl flex items-center justify-center z-0">
        <button
          type="button"
          onClick={() => onRemove(item.listingId)}
          className="w-full h-full flex items-center justify-center text-white active:scale-95 transition-transform p-2 cursor-pointer font-black text-xs uppercase tracking-wider"
          aria-label="Delete item"
        >
          Delete
        </button>
      </div>

      {/* Foreground Swipeable Card */}
      <motion.div
        drag="x"
        dragConstraints={{ left: -80, right: 0 }}
        dragElastic={0.15}
        onDragEnd={handleDragEnd}
        animate={{ x: isOpen ? -80 : 0 }}
        transition={{ type: 'spring', stiffness: 450, damping: 35 }}
        onClick={() => {
          if (isOpen) {
            setIsOpen(false);
          }
        }}
        className="relative z-10 bg-white py-3 border-b border-gray-200 last:border-b-0 flex items-center gap-2.5 cursor-grab active:cursor-grabbing touch-pan-y"
      >
        {/* Selection Checkbox on left side next to each item picture */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(itemId);
          }}
          className="cursor-pointer shrink-0 p-1 -ml-1 text-gray-500 hover:text-[#2D8EDE] focus:outline-none flex items-center justify-center"
          aria-label={isSelected ? `Deselect ${item.title}` : `Select ${item.title}`}
        >
          <div
            className={`w-5 h-5 rounded-md flex items-center justify-center transition-all ${
              isSelected
                ? 'bg-[#2D8EDE] text-white shadow-xs'
                : 'border-2 border-gray-300 bg-white hover:border-[#2D8EDE]'
            }`}
          >
            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
          </div>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (onSelectItem) {
              const targetListingId = item.listingId || item.id;
              onSelectItem({
                id: targetListingId,
                title: item.title,
                price: item.price,
                imageUrl: item.imageUrl,
                location: item.location,
                category: item.category || 'Clothing',
                condition: item.condition || 'New',
                sellerName: item.sellerName,
                sellerId: item.sellerId,
              });
            }
          }}
          className="cursor-pointer shrink-0 focus-visible:outline-none group/img"
          aria-label={`View listing for ${item.title}`}
        >
          <img
            src={isOffline ? BLANK_WHITE_IMAGE : getOptimizedImageUrl(item.imageUrl, { width: 140, quality: 75, format: 'webp' })}
            alt={item.title}
            onError={(e) => {
              e.currentTarget.src = BLANK_WHITE_IMAGE;
            }}
            className="w-18 h-18 rounded-none object-cover border border-gray-200 hover:opacity-90 active:scale-95 transition-all"
          />
        </button>

        <div className="flex-1 min-w-0">
          <h3
            onClick={(e) => {
              e.stopPropagation();
              const targetListingId = item.listingId || item.id;
              if (onSelectItem) {
                onSelectItem({
                  id: targetListingId,
                  title: item.title,
                  price: item.price,
                  imageUrl: item.imageUrl,
                  location: item.location,
                  category: item.category || 'Clothing',
                  condition: item.condition || 'New',
                  sellerName: item.sellerName,
                  sellerId: item.sellerId,
                });
              }
            }}
            className="font-extrabold text-xs sm:text-sm text-gray-900 truncate cursor-pointer hover:text-[#2D8EDE] transition-colors"
          >
            {item.title}
          </h3>

          {item.size && (
            <p className="text-[11px] font-bold text-gray-500 mt-0.5">
              Size: {item.size}
            </p>
          )}

          {/* Out of stock warning below item */}
          {!inStock && (
            <p className="text-[11px] font-black text-red-600 mt-0.5">
              Out of stock
            </p>
          )}

          <div className="flex items-center justify-between mt-1.5">
            <span className="text-sm font-black text-[#2D8EDE]">
              R{item.price * item.quantity}
            </span>

            {/* Quantity controls without trash icon */}
            <div
              className="flex items-center border border-gray-200 rounded-lg bg-gray-50"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => onUpdateQuantity(item.listingId, item.quantity - 1)}
                className="p-1 hover:bg-gray-200 text-gray-700 rounded-l cursor-pointer"
                aria-label="Decrease quantity"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="px-2 text-xs font-bold text-gray-800">
                {item.quantity}
              </span>
              <button
                type="button"
                onClick={() => onUpdateQuantity(item.listingId, Math.min(5, item.quantity + 1))}
                disabled={item.quantity >= 5}
                className={`p-1 text-gray-700 rounded-r ${
                  item.quantity >= 5 ? 'opacity-30 cursor-not-allowed' : 'hover:bg-gray-200 cursor-pointer'
                }`}
                aria-label="Increase quantity"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export const CartPage: React.FC<CartPageProps> = ({
  isOpen,
  onClose,
  user,
  onGoHome,
  onOpenCategories,
  onOpenAccount,
  onOpenAuth,
  onSelectItem,
}) => {
  const [items, setItems] = useState<CartItem[]>(getCartItems());
  const [deliveryMethods, setDeliveryMethods] = useState<DeliveryMethodOption[]>(DEFAULT_DELIVERY_METHODS);
  const [selectedDeliveryMethod, setSelectedDeliveryMethod] = useState<string>('Door to door');
  const [deliveryAddress, setDeliveryAddress] = useState(user?.location || '');
  const [isAddressPageOpen, setIsAddressPageOpen] = useState(false);
  const [currentAddress, setCurrentAddress] = useState<DeliveryAddress | null>(() => getSavedDeliveryAddress());
  const [buyerName, setBuyerName] = useState(
    user?.isLoggedIn ? (user.surname ? `${user.name} ${user.surname}` : user.name) : ''
  );
  const [buyerEmail, setBuyerEmail] = useState(user?.email || '');
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<OrderRecord | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Selected items state for checkboxes (default all selected)
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>(() =>
    getCartItems().map((i) => i.listingId || i.id)
  );

  useEffect(() => {
    const currentItems = getCartItems();
    setItems(currentItems);
    setSelectedItemIds(currentItems.map((i) => i.listingId || i.id));

    const savedAddr = user?.isLoggedIn ? getSavedDeliveryAddress() : null;
    setCurrentAddress(savedAddr);
    if (savedAddr) {
      setDeliveryAddress(
        `${savedAddr.streetAddressLine1}${savedAddr.streetAddressLine2 ? `, ${savedAddr.streetAddressLine2}` : ''}, ${savedAddr.cityTown}, ${savedAddr.province}`
      );
    } else {
      setDeliveryAddress(user?.location || '');
    }

    setBuyerName(
      user?.isLoggedIn ? (user.surname ? `${user.name} ${user.surname}` : user.name) : ''
    );
    setBuyerEmail(user?.isLoggedIn ? user.email || '' : '');
    setPlacedOrder(null);

    if (isOpen) {
      let isMounted = true;
      setIsLoading(true);
      fetchDeliveryMethods().then((res) => {
        if (isMounted && res && res.length > 0) {
          setDeliveryMethods(res);
        }
      });

      if (user?.isLoggedIn) {
        fetchCartItemsFromSupabase(user.id, user.email)
          .then((remoteCartItems) => {
            if (!isMounted) return;
            setItems(remoteCartItems);
            setSelectedItemIds((prev) => {
              const validIds = new Set(remoteCartItems.map((i) => i.listingId || i.id));
              const kept = prev.filter((id) => validIds.has(id));
              return kept.length > 0 ? kept : remoteCartItems.map((i) => i.listingId || i.id);
            });
          })
          .finally(() => {
            if (isMounted) setIsLoading(false);
          });
      }

      if (user?.isLoggedIn && user?.email) {
        loadUserDeliveryAddresses(user.email).then((remoteList) => {
          if (!isMounted) return;
          if (remoteList.length > 0) {
            const topAddr = remoteList[0];
            setCurrentAddress(topAddr);
            setDeliveryAddress(
              `${topAddr.streetAddressLine1}${topAddr.streetAddressLine2 ? `, ${topAddr.streetAddressLine2}` : ''}, ${topAddr.cityTown}, ${topAddr.province}`
            );
            if (topAddr.recipientName) {
              setBuyerName(topAddr.recipientName);
            }
          }
        });
      }

      const timer = setTimeout(() => {
        if (isMounted) setIsLoading(false);
      }, 600);
      return () => {
        isMounted = false;
        clearTimeout(timer);
      };
    }
  }, [isOpen, user?.isLoggedIn, user?.id, user?.email, user?.name, user?.surname, user?.location]);

  useEffect(() => {
    const unsub = subscribeToCart(() => {
      const currentItems = getCartItems();
      setItems(currentItems);
      setSelectedItemIds((prev) => {
        const currentIds = new Set(currentItems.map((i) => i.listingId || i.id));
        const filteredPrev = prev.filter((id) => currentIds.has(id));
        if (filteredPrev.length === 0 && currentItems.length > 0) {
          return currentItems.map((i) => i.listingId || i.id);
        }
        return filteredPrev;
      });
    });
    return unsub;
  }, []);

  if (!isOpen) return null;

  const handleToggleSelect = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const selectedItems = items.filter((i) => selectedItemIds.includes(i.listingId || i.id));
  const allSelected = selectedItems.length === items.length && items.length > 0;

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedItemIds([]);
    } else {
      setSelectedItemIds(items.map((i) => i.listingId || i.id));
    }
  };

  const selectedSubtotal = selectedItems.reduce(
    (sum, item) => sum + (Number(item.price) || 0) * (item.quantity || 1),
    0
  );

  const matchedMethodObj =
    deliveryMethods.find(
      (m) => (m.name || '').trim().toLowerCase() === (selectedDeliveryMethod || '').trim().toLowerCase()
    ) || deliveryMethods[0];
  const deliveryFee = matchedMethodObj ? Number(matchedMethodObj.price) || 0 : 0;
  const hasAddress = Boolean(currentAddress && currentAddress.streetAddressLine1);

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans select-none">
      {/* Top Header Bar */}
      <header className="shrink-0 z-30 w-full bg-white border-b border-gray-200">
        <div className="w-full max-w-md md:max-w-3xl mx-auto px-4 h-14 flex items-center justify-between relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Go back"
            className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
          </button>

          <div className="absolute left-1/2 -translate-x-1/2">
            <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans">
              Cart
            </span>
          </div>

          <div className="flex items-center gap-1 text-xs font-bold text-gray-700">
            <ShoppingCart className="w-4 h-4 text-[#2D8EDE]" />
          </div>
        </div>
      </header>

      {/* Main Body */}
      <main className="flex-1 w-full max-w-md md:max-w-3xl mx-auto overflow-y-auto px-4 md:px-6 py-4 pb-12 flex flex-col">
        {placedOrder ? (
          /* Order Success View */
          <div className="p-4 md:p-6 text-center space-y-6 animate-in zoom-in-95 duration-200 my-auto w-full max-w-sm mx-auto">
            <div className="w-20 h-20 rounded-full bg-blue-50 text-[#2D8EDE] flex items-center justify-center mx-auto shadow-xs">
              <CheckCircle className="w-12 h-12 stroke-[2.5]" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-xl md:text-2xl font-black text-black">
                Order placed successfully
              </h1>
              <p className="text-sm font-semibold text-gray-600">
                Thank you for your order
              </p>
            </div>

            <div className="flex flex-col gap-2.5 pt-4 max-w-xs mx-auto w-full">
              <button
                type="button"
                onClick={() => {
                  setPlacedOrder(null);
                  onGoHome();
                }}
                className="w-full py-3.5 px-4 bg-[#2D8EDE] hover:bg-[#2579BE] text-white font-extrabold text-sm rounded-xl shadow-md transition-all active:scale-95 cursor-pointer"
              >
                Continue shopping
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlacedOrder(null);
                  if (typeof window !== 'undefined') {
                    window.location.href = '/account?modal=my-orders';
                  } else {
                    onOpenAccount();
                  }
                }}
                className="w-full py-3.5 px-4 bg-white border border-gray-300 text-gray-900 font-extrabold text-sm rounded-xl hover:bg-gray-50 transition-colors cursor-pointer"
              >
                Track order
              </button>
            </div>
          </div>
        ) : isLoading ? (
          <div className="space-y-4 animate-pulse mt-2">
            <div className="h-12 w-full bg-gray-200 rounded-2xl" />
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div key={i} className="bg-white rounded-2xl border border-gray-200 p-3 flex gap-3 items-center">
                  <div className="w-18 h-18 bg-gray-200 rounded-xl shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-3/4 bg-gray-200 rounded" />
                    <div className="h-3 w-1/3 bg-gray-200 rounded" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : items.length === 0 ? (
          /* Empty Cart State */
          <div className="p-8 text-center space-y-4 mt-6 my-auto">
            <div className="w-16 h-16 rounded-full bg-blue-50 text-[#2D8EDE] flex items-center justify-center mx-auto">
              <ShoppingCart className="w-8 h-8 stroke-[1.8]" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-gray-900">Your Cart is Empty</h2>
              <p className="text-xs text-gray-500 max-w-xs mx-auto mt-1 leading-relaxed">
                Discover clothes, shoes, accessories, and new arrivals on PinIn.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoHome}
              className="py-2.5 px-6 bg-[#2D8EDE] hover:bg-[#2579BE] text-white font-black text-xs rounded-xl shadow-md transition-all active:scale-95 cursor-pointer"
            >
              Browse Clothing
            </button>
          </div>
        ) : (
          /* Active Cart Form */
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto px-1 py-2 space-y-5">
              <div className="space-y-3 pb-3 border-b border-gray-200">
                <div className="flex items-center justify-between pb-2 border-b border-gray-200">
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    className="flex items-center gap-2 cursor-pointer focus:outline-none text-left select-none"
                    aria-label={allSelected ? 'Deselect all items' : 'Select all items'}
                  >
                    <div
                      className={`w-5 h-5 rounded-md flex items-center justify-center transition-all ${
                        allSelected
                          ? 'bg-[#2D8EDE] text-white shadow-xs'
                          : 'border-2 border-gray-300 bg-white hover:border-[#2D8EDE]'
                      }`}
                    >
                      {allSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                    <span className="text-xs font-black text-gray-900 uppercase tracking-wider">
                      Select All ({items.length})
                    </span>
                  </button>
                </div>

                {items.map((item, idx) => {
                  const itemId = item.listingId || item.id;
                  const isSelected = selectedItemIds.includes(itemId);
                  return (
                    <SwipeableCartCard
                      key={`${item.id || itemId}-${idx}`}
                      item={item}
                      isSelected={isSelected}
                      onToggleSelect={handleToggleSelect}
                      onSelectItem={onSelectItem}
                      onUpdateQuantity={(listingId, qty) => updateCartQuantity(listingId, qty)}
                      onRemove={(listingId) => removeFromCart(listingId)}
                    />
                  );
                })}
              </div>

              {/* Delivery Address Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-gray-900 uppercase tracking-wider">
                    Delivery Address
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!user?.isLoggedIn) {
                        onOpenAuth?.('signin');
                        return;
                      }
                      setIsAddressPageOpen(true);
                    }}
                    className="text-xs font-bold text-[#2D8EDE] hover:underline cursor-pointer"
                  >
                    {currentAddress ? 'Change Address' : 'Add Address'}
                  </button>
                </div>

                {currentAddress ? (
                  <div className="p-3 bg-blue-50/40 border border-blue-100 rounded-xl text-xs space-y-1">
                    <p className="font-bold text-gray-900">{currentAddress.recipientName}</p>
                    <p className="text-gray-700">{currentAddress.recipientPhone}</p>
                    <p className="text-gray-700">
                      {currentAddress.streetAddressLine1}
                      {currentAddress.streetAddressLine2 ? `, ${currentAddress.streetAddressLine2}` : ''}
                    </p>
                    <p className="text-gray-700">
                      {currentAddress.cityTown}, {currentAddress.province} {currentAddress.postalCode}
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (!user?.isLoggedIn) {
                        onOpenAuth?.('signin');
                        return;
                      }
                      setIsAddressPageOpen(true);
                    }}
                    className="w-full py-3 border border-dashed border-gray-300 rounded-xl text-xs font-bold text-gray-600 hover:border-[#2D8EDE] hover:text-[#2D8EDE] bg-gray-50/50 transition-colors cursor-pointer"
                  >
                    + Add Delivery Address
                  </button>
                )}
              </div>

              {/* Delivery Method */}
              <div className="space-y-3">
                <span className="text-xs font-black text-gray-900 uppercase tracking-wider">
                  Delivery Method
                </span>
                <div className="space-y-2">
                  {deliveryMethods.map((method) => {
                    const isSelected = selectedDeliveryMethod === method.name;
                    return (
                      <div
                        key={method.name}
                        onClick={() => setSelectedDeliveryMethod(method.name)}
                        className={`p-3 border rounded-xl flex items-center justify-between cursor-pointer transition-all ${
                          isSelected
                            ? 'border-[#2D8EDE] bg-blue-50/40 text-gray-900'
                            : 'border-gray-200 hover:border-gray-300 bg-white text-gray-800'
                        }`}
                      >
                        <div>
                          <p className="text-xs font-bold">{method.name}</p>
                          <p className="text-[11px] text-gray-500">{method.estimation || 'Standard delivery'}</p>
                        </div>
                        <span className="text-xs font-black text-[#2D8EDE]">
                          R{method.price}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Price Summary */}
              <div className="p-4 bg-white border border-gray-200 rounded-2xl space-y-2 text-xs font-bold text-gray-700">
                <div className="flex justify-between">
                  <span>Subtotal ({selectedItems.length} items)</span>
                  <span>R{selectedSubtotal}</span>
                </div>
                <div className="flex justify-between">
                  <span>Delivery Fee</span>
                  <span>R{matchedMethodObj ? matchedMethodObj.price : 0}</span>
                </div>
                <div className="pt-2 border-t border-gray-200 flex justify-between text-sm font-black text-gray-900">
                  <span>Total</span>
                  <span className="text-[#2D8EDE]">R{selectedSubtotal + (matchedMethodObj ? matchedMethodObj.price : 0)}</span>
                </div>
              </div>

              {errorMessage && (
                <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Pinned "Proceed to check out" Bottom Box (Allowed even without address) */}
      {items.length > 0 && !placedOrder && (
        <div className="shrink-0 z-30 bg-white border-t border-gray-200 px-4 py-3 shadow-[0_-3px_10px_rgba(0,0,0,0.04)]">
          <button
            type="button"
            disabled={selectedItems.length === 0}
            onClick={(e) => {
              if (selectedItems.length === 0) {
                return;
              }

              if (!user?.isLoggedIn) {
                e.preventDefault();
                if (onOpenAuth) {
                  onOpenAuth('signin');
                }
                return;
              }

              const outOfStockSelected = selectedItems.filter(
                (item) => !isListingInStock({ id: item.listingId, title: item.title })
              );
              if (outOfStockSelected.length > 0) {
                setErrorMessage(
                  `Some selected items are out of stock: ${outOfStockSelected.map((i) => i.title).join(', ')}. Please unselect or remove them to proceed.`
                );
                return;
              }

              setErrorMessage('');
              setIsCheckoutOpen(true);
            }}
            className="w-full py-3.5 px-4 bg-[#2D8EDE] hover:bg-[#2579BE] disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-black text-sm rounded-xl shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center capitalize"
          >
            <span>
              proceed to check out {selectedItems.length > 0 ? `(${selectedItems.length})` : ''}
            </span>
          </button>
        </div>
      )}

      {/* Show Bottom Icons ONLY when the cart is empty */}
      {items.length === 0 && !placedOrder && !isLoading && (
        <footer className="shrink-0 z-40 bg-white border-t border-gray-200 shadow-lg">
          <div className="w-full max-w-md md:max-w-7xl mx-auto px-2 md:px-8 h-16 grid grid-cols-4 items-center">
            <button
              type="button"
              onClick={onGoHome}
              className="flex flex-col items-center justify-center h-full text-gray-600 hover:text-[#2D8EDE] active:scale-95 transition-all group relative cursor-pointer"
            >
              <Home className="w-5 h-5 stroke-[2.2] text-gray-600 group-hover:text-[#2D8EDE]" />
              <span className="text-[11px] font-bold mt-1 leading-none text-gray-600 group-hover:text-[#2D8EDE]">Home</span>
            </button>
            <button
              type="button"
              onClick={onOpenCategories}
              className="flex flex-col items-center justify-center h-full text-gray-600 hover:text-[#2D8EDE] active:scale-95 transition-all relative cursor-pointer group"
            >
              <LayoutGrid className="w-5 h-5 stroke-[2.2] text-gray-600 group-hover:text-[#2D8EDE]" />
              <span className="text-[11px] font-bold mt-1 leading-none text-gray-600 group-hover:text-[#2D8EDE]">Category</span>
            </button>
            <button
              type="button"
              className="flex flex-col items-center justify-center h-full active:scale-95 transition-all relative cursor-pointer text-[#2D8EDE]"
            >
              <ShoppingCart className="w-5 h-5 stroke-[2.2] text-[#2D8EDE]" />
              <span className="text-[11px] font-bold mt-1 leading-none text-[#2D8EDE]">Cart</span>
            </button>
            <button
              type="button"
              onClick={onOpenAccount}
              className="flex flex-col items-center justify-center h-full text-gray-600 hover:text-[#2D8EDE] active:scale-95 transition-all group relative cursor-pointer"
            >
              <User className="w-5 h-5 stroke-[2] text-gray-600 group-hover:text-[#2D8EDE]" />
              <span className="text-[11px] font-bold mt-1 leading-none text-gray-600 group-hover:text-[#2D8EDE]">Account</span>
            </button>
          </div>
        </footer>
      )}

      {/* Delivery Address Page */}
      <DeliveryAddressPage
        isOpen={isAddressPageOpen}
        onClose={() => setIsAddressPageOpen(false)}
        userEmail={user?.email}
        onSaveAddress={(addr) => {
          setCurrentAddress(addr);
          setDeliveryAddress(
            `${addr.streetAddressLine1}${addr.streetAddressLine2 ? `, ${addr.streetAddressLine2}` : ''}, ${addr.cityTown}, ${addr.province}`
          );
          if (addr.recipientName) {
            setBuyerName(addr.recipientName);
          }
        }}
        title="Delivery Address"
      />

      {/* Checkout Page sliding in from right to left */}
      <AnimatePresence>
        {isCheckoutOpen && (
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
            className="fixed inset-0 z-50 bg-white flex flex-col"
          >
            <CheckoutPage
              isOpen={isCheckoutOpen}
              onClose={() => setIsCheckoutOpen(false)}
              items={selectedItems}
              deliveryAddress={currentAddress}
              deliveryMethodName={selectedDeliveryMethod}
              deliveryFee={deliveryFee}
              onUpdateDeliveryAddress={(addr) => {
                setCurrentAddress(addr);
                setDeliveryAddress(
                  `${addr.streetAddressLine1}${addr.streetAddressLine2 ? `, ${addr.streetAddressLine2}` : ''}, ${addr.cityTown}, ${addr.province}`
                );
                if (addr.recipientName) {
                  setBuyerName(addr.recipientName);
                }
              }}
              user={user}
              onOrderSuccess={(order) => {
                try {
                  const orderedKey = getUserScopedKey('pinin_has_ever_ordered_v2', user?.id || user?.email);
                  if (orderedKey) {
                    localStorage.setItem(orderedKey, 'true');
                  }
                } catch {}
                setIsCheckoutOpen(false);
                setPlacedOrder(order);
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
