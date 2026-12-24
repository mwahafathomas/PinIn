import { FurnitureItem } from '../types/furniture';
import { supabase } from '../supabaseClient';

export interface SupabaseReportRow {
  id: string;
  listing_id: string;
  listing_title: string;
  listing_price: number;
  listing_image: string;
  seller_id: string;
  seller_name: string;
  reporter_id?: string | null;
  reporter_name?: string | null;
  reporter_email?: string | null;
  reason: string;
  details?: string | null;
  status: 'pending' | 'reviewed' | 'resolved' | 'dismissed' | 'listing_removed';
  action_taken?: string | null;
  created_at?: string;
}

// Submit a report for a listing
export async function submitListingReport(
  item: FurnitureItem,
  reason: string,
  reporter?: { id?: string; name?: string; email?: string },
  customDetails?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const listing_id = item.id;
    const listing_title = item.title;
    const listing_price = item.price;
    const listing_image = item.imageUrl || '';
    const seller_id = item.seller?.id || '';
    const seller_name = item.seller?.name || '';
    const reporter_name = reporter?.name || 'PinIn User';
    const reporter_email = reporter?.email || '';
    const details = customDetails?.trim() || '';

    const reportPayload = {
      listing_id,
      listing_title,
      listing_price,
      listing_image,
      seller_id,
      seller_name,
      reporter_name,
      reporter_email,
      reason,
      details,
    };

    const { error } = await supabase.from('reports').insert([reportPayload]);

    if (error) {
      console.warn('Supabase report submission note:', error.message);
      return { success: false, error: error.message };
    }

    try {
      const { error: fnError } = await supabase.functions.invoke('smooth-responder', {
        body: {
          listing_id,
          listing_title,
          listing_price,
          listing_image,
          seller_id,
          seller_name,
          reporter_name,
          reporter_email,
          reason,
          details,
        },
      });
      if (fnError) {
        console.warn('Supabase smooth-responder note:', fnError.message);
      }
    } catch (fnErr) {
      console.warn('Supabase smooth-responder invoke error:', fnErr);
    }

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to submit report';
    return { success: false, error: msg };
  }
}

// Fetch all reports (for Admin / Moderation overview)
export async function fetchAllReports(): Promise<SupabaseReportRow[]> {
  try {
    const { data, error } = await supabase
      .from('reports')
      .select('*')
      .order('created_at', { ascending: false });

    if (error || !data) return [];
    return data as SupabaseReportRow[];
  } catch {
    return [];
  }
}

// Update report status & take moderation action
export async function updateReportStatus(
  reportId: string,
  status: 'reviewed' | 'resolved' | 'dismissed' | 'listing_removed',
  actionTaken?: string
): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('reports')
      .update({
        status,
        action_taken: actionTaken || `Marked as ${status}`,
      })
      .eq('id', reportId);

    return !error;
  } catch {
    return false;
  }
}
