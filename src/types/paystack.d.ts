declare module '@paystack/inline-js' {
  export interface PaystackTransaction {
    id?: string;
    reference?: string;
    status?: string;
    message?: string;
    trans?: string;
    trxref?: string;
    redirecturl?: string;
  }

  export interface PaystackResumeCallbacks {
    onSuccess?: (transaction: PaystackTransaction) => void;
    onCancel?: () => void;
    onLoad?: (response: { id?: string; accessCode?: string; customer?: unknown }) => void;
    onError?: (error: { type?: string; message?: string }) => void;
  }

  export default class PaystackPop {
    resumeTransaction(
      accessCode: string,
      callbacks?: PaystackResumeCallbacks
    ): { id?: string; isActive?: boolean; cancel?: () => void };
    activeTransaction(): { id?: string; isActive?: boolean; cancel?: () => void } | null;
    cancelTransaction(id?: string): void;
  }
}
