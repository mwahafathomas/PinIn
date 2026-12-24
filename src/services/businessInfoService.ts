import { supabase } from '../supabaseClient';

export interface BusinessInfo {
  id?: string;
  app_icon_url?: string;
  business_name: string;
  address: string;
  telephone_number: string;
  vat_no: string;
  reg_no: string;
  website: string;
  updated_at?: string;
}

const BUSINESS_INFO_STORAGE_KEY = 'pinin_business_info_cache_v1';

export const DEFAULT_BUSINESS_INFO: BusinessInfo = {
  app_icon_url: '/PinIn_app_icon_cfebe3e1.png',
  business_name: 'PinIn (Pty) Ltd',
  address: '100 West Street, Sandton, Johannesburg, 2196',
  telephone_number: '+27 (0) 11 883 0000',
  vat_no: '4920192834',
  reg_no: '2023/123456/07',
  website: 'www.pinin.co.za',
};

export function getCachedBusinessInfo(): BusinessInfo {
  try {
    const raw = localStorage.getItem(BUSINESS_INFO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return { ...DEFAULT_BUSINESS_INFO, ...parsed };
      }
    }
  } catch {}
  return DEFAULT_BUSINESS_INFO;
}

export function saveCachedBusinessInfo(info: BusinessInfo): void {
  try {
    localStorage.setItem(BUSINESS_INFO_STORAGE_KEY, JSON.stringify(info));
  } catch {}
}

const APP_ICON_BUCKET_CANDIDATES = ['App icon', 'app-icon', 'app_icon', 'app icon'];

function appendCacheBuster(url: string, version?: string | number): string {
  if (!url || !/^https?:\/\//i.test(url)) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('v', String(version ?? Date.now()));
    return parsed.toString();
  } catch {
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}v=${encodeURIComponent(String(version ?? Date.now()))}`;
  }
}

export async function fetchLatestAppIconFromBucket(): Promise<string | null> {
  for (const bucketName of APP_ICON_BUCKET_CANDIDATES) {
    try {
      const { data: files, error } = await supabase.storage
        .from(bucketName)
        .list('', {
          limit: 20,
          sortBy: { column: 'updated_at', order: 'desc' },
        });

      if (error || !Array.isArray(files) || files.length === 0) {
        continue;
      }

      const imageFiles = files.filter((file) => {
        if (!file?.name) return false;
        const lower = file.name.toLowerCase();
        if (lower === '.emptyfolderplaceholder' || lower.startsWith('.')) return false;
        // Skip folder placeholders (folders have null/empty id in Supabase Storage list)
        if (!file.id && !/\.(png|jpe?g|webp|gif|svg|avif)$/i.test(lower)) return false;
        return /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(lower) || Boolean(file.metadata?.mimetype?.startsWith('image/'));
      });

      const targetFile = imageFiles[0] || files.find((f) => f?.name && f.name !== '.emptyfolderplaceholder' && Boolean(f.id));
      if (!targetFile?.name) {
        continue;
      }

      const { data: publicUrlData } = supabase.storage
        .from(bucketName)
        .getPublicUrl(targetFile.name);

      if (publicUrlData?.publicUrl) {
        const version = targetFile.updated_at || targetFile.created_at || Date.now();
        return appendCacheBuster(publicUrlData.publicUrl, version);
      }
    } catch (err) {
      console.warn(`[BusinessInfo] Could not list bucket "${bucketName}":`, err);
    }
  }

  return null;
}

export async function fetchBusinessInfo(): Promise<BusinessInfo> {
  const cached = getCachedBusinessInfo();

  try {
    const [infoRes, bucketIconUrl] = await Promise.all([
      supabase
        .from('business_info')
        .select('*')
        .limit(1)
        .maybeSingle(),
      fetchLatestAppIconFromBucket(),
    ]);

    const { data, error } = infoRes;
    const tableIconUrl =
      !error && data?.app_icon_url
        ? appendCacheBuster(data.app_icon_url, data.updated_at || Date.now())
        : undefined;

    const resolvedIconUrl =
      bucketIconUrl ||
      tableIconUrl ||
      cached.app_icon_url ||
      DEFAULT_BUSINESS_INFO.app_icon_url;

    // Keep business_info.app_icon_url in sync when a newer file is found in the App icon bucket
    if (bucketIconUrl && !error && data) {
      const cleanBucketUrl = bucketIconUrl.split('?')[0];
      if (data.app_icon_url !== cleanBucketUrl) {
        supabase
          .from('business_info')
          .update({ app_icon_url: cleanBucketUrl, updated_at: new Date().toISOString() })
          .eq('id', data.id || 'default')
          .then(() => {}, () => {});
      }
    }

    if (!error && data) {
      const resolved: BusinessInfo = {
        app_icon_url: resolvedIconUrl,
        business_name: data.business_name || cached.business_name || DEFAULT_BUSINESS_INFO.business_name,
        address: data.address || cached.address || DEFAULT_BUSINESS_INFO.address,
        telephone_number: data.telephone_number || cached.telephone_number || DEFAULT_BUSINESS_INFO.telephone_number,
        vat_no: data.vat_no || cached.vat_no || DEFAULT_BUSINESS_INFO.vat_no,
        reg_no: data.reg_no || cached.reg_no || DEFAULT_BUSINESS_INFO.reg_no,
        website: data.website || cached.website || DEFAULT_BUSINESS_INFO.website,
      };
      saveCachedBusinessInfo(resolved);
      return resolved;
    }

    if (bucketIconUrl) {
      const resolved: BusinessInfo = {
        ...cached,
        app_icon_url: bucketIconUrl,
      };
      saveCachedBusinessInfo(resolved);
      return resolved;
    }
  } catch (e) {
    console.warn('[BusinessInfo] Notice loading business info:', e);
  }

  return cached;
}
