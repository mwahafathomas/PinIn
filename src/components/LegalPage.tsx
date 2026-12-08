import React, { useEffect } from 'react';
import { ChevronLeft, FileText, Shield, Cookie, BookOpen } from 'lucide-react';
import { registerBackHandler } from '../utils/backNavigation';

interface LegalPageProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LegalPage: React.FC<LegalPageProps> = ({ isOpen, onClose }) => {
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    return registerBackHandler(() => {
      onCloseRef.current();
      return true;
    });
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTermsClick = (e: React.MouseEvent) => {
    e.preventDefault();
    window.open('https://www.pinin.co.za/terms-conditions', '_blank', 'noopener,noreferrer');
  };

  const handlePrivacyClick = (e: React.MouseEvent) => {
    e.preventDefault();
    window.open('https://www.pinin.co.za/privacy-policy', '_blank', 'noopener,noreferrer');
  };

  const handleReturnsClick = (e: React.MouseEvent) => {
    e.preventDefault();
    window.open('https://www.pinin.co.za/returns-refunds', '_blank', 'noopener,noreferrer');
  };

  const legalItems = [
    { title: 'Terms & conditions', icon: FileText, onClick: handleTermsClick },
    { title: 'Privacy policy', icon: Shield, onClick: handlePrivacyClick },
    { title: 'Returns & refunds', icon: Cookie, onClick: handleReturnsClick },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans select-none">
      {/* Header */}
      <header className="shrink-0 z-30 w-full bg-white border-b border-gray-300">
        <div className="w-full max-w-md md:max-w-7xl mx-auto px-4 h-14 flex items-center justify-between relative">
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
              Legal
            </span>
          </div>

          <div className="w-6" />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-md md:max-w-3xl mx-auto overflow-y-auto px-4 py-4">
        <div className="divide-y divide-gray-100">
          {legalItems.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={item.onClick}
              className="w-full flex items-center justify-between py-3.5 px-2 hover:bg-gray-50 text-gray-800 text-left transition-colors cursor-pointer group"
            >
              <p className="text-xs sm:text-sm font-bold text-gray-900 group-hover:text-[#2D8EDE] transition-colors">
                {item.title}
              </p>
            </button>
          ))}
        </div>
      </main>
    </div>
  );
};
