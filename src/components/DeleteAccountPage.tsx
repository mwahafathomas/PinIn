import React, { useState, useEffect } from 'react';
import {
  ChevronLeft,
  Trash2,
  XCircle,
  Eye,
  EyeOff,
  ShieldAlert,
} from 'lucide-react';
import { UserAccount } from '../types/furniture';
import { supabase } from '../supabaseClient';
import { registerBackHandler } from '../utils/backNavigation';

export interface DeleteAccountInfoItem {
  id?: string | number;
  title: string;
  description?: string;
  display_order?: number;
}

interface DeleteAccountPageProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserAccount;
  onConfirmDeleteAccount: () => void;
}

export const DeleteAccountPage: React.FC<DeleteAccountPageProps> = ({
  isOpen,
  onClose,
  user,
  onConfirmDeleteAccount,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoItems, setInfoItems] = useState<DeleteAccountInfoItem[]>([]);
  const [isLoadingInfo, setIsLoadingInfo] = useState(true);

  useEffect(() => {
    if (isOpen) {
      setIsLoadingInfo(true);
      (async () => {
        try {
          const { data, error } = await supabase
            .from('delete_account_info')
            .select('*')
            .order('display_order', { ascending: true });

          if (!error && data && data.length > 0) {
            setInfoItems(data);
          } else {
            setInfoItems([]);
          }
        } catch {
          setInfoItems([]);
        } finally {
          setIsLoadingInfo(false);
        }
      })();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isConfirmModalOpen) return;
    return registerBackHandler(() => {
      setIsConfirmModalOpen(false);
      return true;
    });
  }, [isOpen, isConfirmModalOpen]);

  if (!isOpen) return null;

  const handleDeleteClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setErrorMsg('Please enter your password to confirm account deletion.');
      return;
    }
    if (password.length < 4) {
      setErrorMsg('Password must be at least 4 characters.');
      return;
    }
    setErrorMsg('');
    setIsConfirmModalOpen(true);
  };

  const handleFinalDelete = () => {
    setIsConfirmModalOpen(false);
    onConfirmDeleteAccount();
  };

  return (
    <div className="fixed inset-0 z-50 bg-white overflow-y-auto flex flex-col font-sans select-none">
      {/* Top Header Bar (White): 1. Go back (<) on left, 2. App name (PinIn) in middle */}
      <header className="sticky top-0 z-30 w-full bg-white border-b border-gray-200">
        <div className="w-full max-w-md md:max-w-2xl mx-auto px-4 md:px-6 h-14 flex items-center justify-between relative">
          {/* 1: Go back option (<) */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Go back"
            className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50/50 active:scale-95 transition-transform flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2D8EDE] cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
          </button>

          {/* 2: App Name (PinIn) right in the middle */}
          <div className="absolute left-1/2 -translate-x-1/2">
            <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans">
              Delete account
            </span>
          </div>

          <div className="w-8" />
        </div>
      </header>

      {/* Main Content Area - Clean text list with dividers, no boxes or cards */}
      <main className="flex-1 w-full max-w-md md:max-w-2xl mx-auto pb-16 flex flex-col px-4 md:px-6 py-6 space-y-6">
        {/* Title & Account Email */}
        <div className="pb-1">
          <p className="text-xs text-gray-500 font-medium">
            Account: <span className="font-bold text-gray-800">{user.email}</span>
          </p>
        </div>

        {/* Clean text list of consequences with grey dividers (no card, no box, no background) */}
        <div>
          <h2 className="text-xs font-bold text-gray-900 uppercase tracking-wider mb-2">
            What happens when you delete your account:
          </h2>

          <div className="divide-y divide-gray-200 border-t border-b border-gray-200 min-h-[60px]">
            {isLoadingInfo ? (
              <div className="py-4 text-center text-xs text-gray-400 animate-pulse">
                Loading information...
              </div>
            ) : infoItems.length > 0 ? (
              infoItems.map((item, index) => (
                <div key={item.id || index} className="py-3.5 space-y-0.5">
                  <p className="text-xs font-bold text-gray-900">
                    {item.title}
                  </p>
                  {item.description && (
                    <p className="text-[11px] text-gray-500">
                      {item.description}
                    </p>
                  )}
                </div>
              ))
            ) : null}
          </div>

          <p className="text-xs text-gray-500 font-medium pt-3">
            This action is permanent and cannot be undone.
          </p>
        </div>

        {/* Password confirmation requirement - clean form, no card */}
        <div className="pt-2 space-y-3">
          <div>
            <h2 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
              Confirm with your password
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Please enter your password to confirm that you want to delete your account.
            </p>
          </div>

          <form onSubmit={handleDeleteClick} className="space-y-4 pt-1">
            <div className="relative border-b border-gray-200 focus-within:border-gray-900 transition-colors">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Enter your password..."
                aria-label="Enter your password"
                className="w-full bg-transparent py-2.5 pr-10 text-xs sm:text-sm font-semibold text-gray-900 outline-none placeholder:text-gray-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-1 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>

            {errorMsg && (
              <p className="text-xs font-bold text-red-600 flex items-center gap-1.5">
                <XCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </p>
            )}

            <div className="pt-4 space-y-3">
              <button
                type="submit"
                disabled={!password.trim()}
                className={`w-full py-3.5 px-4 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  password.trim()
                    ? 'bg-[#2D8EDE] hover:bg-[#2579BE] active:scale-98'
                    : 'bg-gray-900 opacity-40 cursor-not-allowed'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Account</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 px-4 text-gray-600 hover:text-gray-900 font-bold text-xs transition-colors text-center cursor-pointer"
              >
                Keep Account
              </button>

              <div className="pt-2 text-center">
                <p className="text-xs font-semibold text-[#2D8EDE]">
                  Learn more about our{' '}
                  <a
                    href="https://www.pinin.co.za/terms-conditions"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#2D8EDE] hover:underline cursor-pointer"
                  >
                    Terms &amp; Conditions
                  </a>{' '}
                  and{' '}
                  <a
                    href="https://www.pinin.co.za/privacy-policy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#2D8EDE] hover:underline cursor-pointer"
                  >
                    privacy policy
                  </a>
                </p>
              </div>
            </div>
          </form>
        </div>
      </main>

      {/* Are You Sure Confirmation Modal */}
      {isConfirmModalOpen && (
        <div
          className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsConfirmModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border-2 border-red-200 text-center space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-14 h-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto shadow-inner">
              <ShieldAlert className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-lg font-black text-gray-900 tracking-tight">
                Are you sure?
              </h3>
              <p className="text-xs text-gray-600 mt-1.5 leading-relaxed font-medium">
                This will permanently delete your profile, listings, and conversations. This action cannot be reversed.
              </p>
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsConfirmModalOpen(false)}
                className="flex-1 py-3 px-4 rounded-2xl border-2 border-gray-200 font-bold text-xs text-gray-700 hover:bg-gray-100 active:scale-95 transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleFinalDelete}
                className="flex-1 py-3 px-4 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-xs shadow-md active:scale-95 transition-all"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
