import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, AlertCircle, CheckCircle2 } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { ProductReview } from '../services/reviewsService';
import { UserAccount } from '../types/furniture';

const DEFAULT_REPORT_REVIEW_REASONS: string[] = [
  'It is fake or misleading',
  'It contains hate speech or discrimination',
  'It contains personal information',
  'It is inappropriate',
  'It is not about this item',
];

const MAX_DESCRIPTION_LENGTH = 150;

interface ReportReviewModalProps {
  review: ProductReview | null;
  onClose: () => void;
  user?: UserAccount;
}

export const ReportReviewModal: React.FC<ReportReviewModalProps> = ({
  review,
  onClose,
  user,
}) => {
  const [reportReasons, setReportReasons] = useState<string[]>(DEFAULT_REPORT_REVIEW_REASONS);
  const [selectedReason, setSelectedReason] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittedNotice, setSubmittedNotice] = useState(false);

  useEffect(() => {
    if (!review) return;

    setSelectedReason('');
    setDescription('');
    setIsSubmitting(false);
    setFormError('');
    setSubmittedNotice(false);

    let isMounted = true;
    const loadReasons = async () => {
      try {
        const { data, error } = await supabase
          .from('review_report')
          .select('id, content, display_order')
          .order('display_order', { ascending: true })
          .order('id', { ascending: true });

        if (!isMounted || error || !Array.isArray(data)) return;

        const fetched = data
          .map((row: any) => (typeof row?.content === 'string' ? row.content.trim() : ''))
          .filter(Boolean);

        if (fetched.length > 0) {
          setReportReasons(fetched);
        }
      } catch {
        // Fallback to default reasons if table is unavailable
      }
    };

    loadReasons();
    return () => {
      isMounted = false;
    };
  }, [review?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!review || isSubmitting || submittedNotice) return;

    if (!selectedReason) {
      setFormError('Please select a reason for reporting this review.');
      return;
    }

    setFormError('');
    setIsSubmitting(true);

    try {
      let resolvedUserId = user?.id && user.id !== 'guest' ? user.id.trim() : null;
      let resolvedEmail = user?.email ? user.email.trim() : null;

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.user) {
          resolvedUserId = sessionData.session.user.id || resolvedUserId;
          resolvedEmail = sessionData.session.user.email || resolvedEmail;
        }
      } catch {
        // Fallback to passed user account details
      }

      const { error } = await supabase.from('review_reports').insert([
        {
          review_id: review.id,
          listing_id: review.listing_id || '',
          reviewer_name: review.first_name || '',
          review_text: review.your_review || '',
          reason: selectedReason,
          description: description.trim().slice(0, MAX_DESCRIPTION_LENGTH),
          reporter_user_id: resolvedUserId,
          reporter_email: resolvedEmail,
        },
      ]);

      if (error) {
        setFormError(error.message || 'Could not submit report. Please try again.');
        setIsSubmitting(false);
        return;
      }

      setSubmittedNotice(true);
      setIsSubmitting(false);
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (err: any) {
      setFormError(err?.message || 'Could not submit report. Please try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {review && (
        <motion.div
          key="report-review-page"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
          className="fixed inset-0 z-[75] bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans select-none"
        >
          {/* 1 & 2: Top Header Bar (1: Blue go back button, 2: "Report review" centered) */}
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
                  Report review
                </span>
              </div>

              <div className="w-6" />
            </div>
          </header>

          {/* 3: Prompt bar ("What is wrong with this review") */}
          <div className="shrink-0 w-full bg-white border-b border-gray-300">
            <div className="w-full max-w-md md:max-w-3xl mx-auto px-4 py-3">
              <p className="text-xs sm:text-sm font-extrabold text-gray-900 text-left">
                What is wrong with this review
              </p>
            </div>
          </div>

          {/* Scrollable Form Body */}
          <form
            onSubmit={handleSubmit}
            className="flex-1 flex flex-col overflow-hidden w-full max-w-md md:max-w-3xl mx-auto bg-white"
          >
            <main className="flex-1 overflow-y-auto bg-white">
              {/* 4: Reason selection boxes */}
              <div className="px-4 py-4 space-y-2.5">
                {reportReasons.map((reason, idx) => {
                  const isSelected = selectedReason === reason;
                  return (
                    <label
                      key={`${reason}-${idx}`}
                      className={`flex items-center gap-3 px-4 py-3.5 rounded-2xl border text-xs sm:text-sm font-bold cursor-pointer transition-all ${
                        isSelected
                          ? 'border-[#2D8EDE] bg-blue-50/50 text-gray-900'
                          : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="reportReviewReason"
                        value={reason}
                        checked={isSelected}
                        onChange={() => {
                          setSelectedReason(reason);
                          if (formError) setFormError('');
                        }}
                        className="w-4 h-4 accent-[#2D8EDE] shrink-0 cursor-pointer"
                      />
                      <span className="text-left leading-snug">{reason}</span>
                    </label>
                  );
                })}
              </div>

              {/* Horizontal divider above description box */}
              <div className="border-t border-gray-300 px-4 pt-4 pb-5 space-y-1.5">
                {/* 6: Write a description textarea */}
                <textarea
                  value={description}
                  onChange={(e) => {
                    const nextVal = e.target.value.slice(0, MAX_DESCRIPTION_LENGTH);
                    setDescription(nextVal);
                  }}
                  maxLength={MAX_DESCRIPTION_LENGTH}
                  rows={4}
                  placeholder="Write a description"
                  className="w-full px-3.5 py-3 text-xs sm:text-sm font-medium text-gray-900 bg-white border border-gray-300 rounded-xl focus:outline-none focus:border-[#2D8EDE] focus:ring-1 focus:ring-[#2D8EDE] placeholder:text-gray-400 resize-none select-text"
                />

                {/* 7: Character count 0/150 */}
                <div className="flex justify-end">
                  <span
                    className={`text-xs font-bold ${
                      description.length >= MAX_DESCRIPTION_LENGTH
                        ? 'text-red-500'
                        : 'text-gray-500'
                    }`}
                  >
                    {description.length}/{MAX_DESCRIPTION_LENGTH}
                  </span>
                </div>

                {formError && (
                  <div className="pt-1">
                    <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  </div>
                )}

                {submittedNotice && (
                  <div className="pt-1">
                    <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Report submitted. Thank you.</span>
                    </div>
                  </div>
                )}
              </div>
            </main>

            {/* 5: Bottom Pinned "Submit report" button */}
            <footer className="shrink-0 bg-white border-t border-gray-200 px-4 py-4">
              <div className="w-full max-w-xs mx-auto">
                <button
                  type="submit"
                  disabled={isSubmitting || submittedNotice}
                  className="w-full py-3 px-5 bg-[#2D8EDE] hover:bg-[#2579BE] disabled:opacity-60 text-white font-black text-sm rounded-full shadow-sm transition-all active:scale-[0.98] cursor-pointer"
                >
                  {isSubmitting ? 'Submitting...' : 'Submit report'}
                </button>
              </div>
            </footer>
          </form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
