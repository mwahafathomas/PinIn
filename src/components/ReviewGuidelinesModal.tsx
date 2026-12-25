import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft } from 'lucide-react';
import { supabase } from '../supabaseClient';

interface ReviewGuidelinesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ReviewGuidelinesModal: React.FC<ReviewGuidelinesModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [guidelinesText, setGuidelinesText] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    setIsLoading(true);

    const loadGuidelines = async () => {
      try {
        const { data, error } = await supabase
          .from('review_guidelines')
          .select('content')
          .order('id', { ascending: true });

        if (!isMounted) return;
        if (!error && Array.isArray(data)) {
          const combined = data
            .map((row: any) => (typeof row?.content === 'string' ? row.content.trim() : ''))
            .filter(Boolean)
            .join('\n\n');
          setGuidelinesText(combined);
        } else {
          setGuidelinesText('');
        }
      } catch {
        if (isMounted) setGuidelinesText('');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadGuidelines();
    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="review-guidelines-page"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
          className="fixed inset-0 z-[80] bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans select-none"
        >
          {/* Header: Blue go back button at top left + "Guidelines" centered */}
          <header className="shrink-0 z-30 w-full bg-white border-b border-gray-300">
            <div className="w-full max-w-md md:max-w-3xl mx-auto px-4 h-14 flex items-center justify-between relative">
              <button
                type="button"
                onClick={onClose}
                aria-label="Go back"
                className="p-2 -ml-2 rounded-lg text-[#2D8EDE] hover:bg-blue-50/50 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
              </button>

              <div className="absolute left-1/2 -translate-x-1/2">
                <span className="font-extrabold text-sm sm:text-base tracking-tight text-gray-900 font-sans whitespace-nowrap">
                  Guidelines
                </span>
              </div>

              <div className="w-6" />
            </div>
          </header>

          {/* Plain text content directly on page (no boxes/cards) */}
          <main className="flex-1 w-full max-w-md md:max-w-3xl mx-auto overflow-y-auto px-5 py-6 bg-white text-left">
            {isLoading ? (
              <p className="text-xs font-semibold text-gray-400">Loading guidelines...</p>
            ) : guidelinesText ? (
              <p className="text-sm text-gray-800 font-medium leading-relaxed whitespace-pre-line select-text">
                {guidelinesText}
              </p>
            ) : (
              <p className="text-sm text-gray-500 font-medium leading-relaxed">
                No guidelines available yet.
              </p>
            )}
          </main>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
