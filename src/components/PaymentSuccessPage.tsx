import React from 'react';
import { CheckCircle2 } from 'lucide-react';

interface PaymentSuccessPageProps {
  onGoHome: () => void;
  onViewOrders?: () => void;
}

export const PaymentSuccessPage: React.FC<PaymentSuccessPageProps> = ({
  onGoHome,
  onViewOrders,
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden font-sans">
      <header className="shrink-0 w-full bg-white border-b border-gray-200">
        <div className="w-full max-w-md md:max-w-7xl mx-auto px-4 h-14 flex items-center justify-center">
          <span className="font-extrabold text-2xl tracking-tight text-gray-900 font-sans">
            Pin<span className="text-[#2D8EDE]">In</span>
          </span>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <div className="max-w-sm w-full space-y-5">
          <div className="w-20 h-20 rounded-full bg-blue-50 text-[#2D8EDE] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-12 h-12 stroke-[2.5]" />
          </div>

          <h1 className="text-2xl font-black text-gray-900 tracking-tight">
            Payment Successful
          </h1>

          <div className="pt-4 space-y-2.5">
            <button
              type="button"
              onClick={onGoHome}
              className="w-full py-3.5 px-4 bg-[#2D8EDE] hover:bg-[#2579BE] active:scale-95 text-white font-extrabold text-sm rounded-xl shadow-md transition-all cursor-pointer"
            >
              Continue shopping
            </button>

            {onViewOrders && (
              <button
                type="button"
                onClick={onViewOrders}
                className="w-full py-3.5 px-4 bg-white border border-gray-300 text-gray-900 font-extrabold text-sm rounded-xl hover:bg-gray-50 transition-colors cursor-pointer"
              >
                View Orders
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
