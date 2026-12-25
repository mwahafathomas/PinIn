import { supabase } from '../supabaseClient';
import { UserAccount } from '../types/furniture';
import { formatDisplayName } from '../utils/formatUtils';

export interface SupabaseProfileRow {
  id: string;
  name: string | null;
  surname: string | null;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
  profile_picture?: string | null;
  avatar?: string | null;
  phone: string | null;
  location: string | null;
  bio: string | null;
  gender?: string | null;
  refunds?: number | null;
  created_at?: string;
  updated_at?: string;
}

const LOCAL_PROFILE_PREFIX = 'pinin_user_profile_';

export function markUserProfileUpdated(userId: string) {
  if (!userId) return;
  try {
    localStorage.setItem(`pinin_profile_completed_${userId}`, 'true');
  } catch {}
}

export function isUserProfileUpdated(userId: string): boolean {
  if (!userId) return false;
  try {
    return localStorage.getItem(`pinin_profile_completed_${userId}`) === 'true';
  } catch {
    return false;
  }
}

export function getLocalUserProfile(userId: string): Partial<UserAccount> | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(`${LOCAL_PROFILE_PREFIX}${userId}`);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function setLocalUserProfile(userId: string, profile: Partial<UserAccount>) {
  if (!userId) return;
  try {
    localStorage.setItem(`${LOCAL_PROFILE_PREFIX}${userId}`, JSON.stringify(profile));
  } catch {}
}

// Fetch user profile from Supabase 'profiles' table
export async function fetchUserProfile(userId: string): Promise<Partial<UserAccount> | null> {
  if (!userId) return null;
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), 5000);
    });

    const fetchPromise = supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    const res = await Promise.race([fetchPromise, timeoutPromise]);
    if (timer) clearTimeout(timer);

    if (!res || res.error || !res.data) {
      return getLocalUserProfile(userId);
    }

    const row = res.data as SupabaseProfileRow;
    let cleanSurname = (row.surname || '').trim();
    let firstName = (row.name || '').trim();

    if (cleanSurname && firstName.toLowerCase().endsWith(cleanSurname.toLowerCase())) {
      firstName = firstName.slice(0, firstName.length - cleanSurname.length).trim();
    }

    if (!firstName && row.full_name) {
      const fn = row.full_name.trim();
      if (cleanSurname && fn.toLowerCase().endsWith(cleanSurname.toLowerCase())) {
        firstName = fn.slice(0, fn.length - cleanSurname.length).trim();
      } else {
        const parts = fn.split(/\s+/);
        firstName = parts[0] || '';
        if (!cleanSurname && parts.length > 1) {
          cleanSurname = parts.slice(1).join(' ');
        }
      }
    }

    if (!firstName) {
      firstName = row.email?.split('@')[0] || 'Member';
    }

    const avatarUrl =
      (row as any).profile_picture || row.avatar_url || (row as any).avatar || '';

    const result: Partial<UserAccount> = {
      id: row.id,
      name: firstName,
      surname: cleanSurname,
      email: row.email || '',
      avatar: avatarUrl,
      phone: row.phone || '',
      location: row.location || '',
      bio: row.bio || '',
      gender: row.gender ? String(row.gender).trim() : '',
      refunds: typeof row.refunds === 'number' ? row.refunds : Number(row.refunds) || 0,
    };

    setLocalUserProfile(userId, result);
    return result;
  } catch (err) {
    console.warn('fetchUserProfile exception:', err);
    return getLocalUserProfile(userId);
  }
}

// Upsert (insert or update) profile to Supabase 'profiles' table with strictly valid columns
export async function upsertUserProfile(profile: {
  id: string;
  name?: string;
  surname?: string;
  email?: string;
  avatar?: string;
  phone?: string;
  location?: string;
  province?: string;
  bio?: string;
  gender?: string;
}): Promise<boolean> {
  if (!profile.id) return false;
  try {
    let cleanName = (profile.name || '').trim();
    const cleanSurname = (profile.surname || '').trim();
    const cleanGender = profile.gender !== undefined ? profile.gender.trim() : undefined;

    if (cleanSurname && cleanName.toLowerCase().endsWith(cleanSurname.toLowerCase())) {
      cleanName = cleanName.slice(0, cleanName.length - cleanSurname.length).trim();
    }

    const fullName = cleanName && cleanSurname
      ? `${cleanName} ${cleanSurname}`.trim()
      : (cleanName || profile.email?.split('@')[0] || '');

    const existingCached = getLocalUserProfile(profile.id);
    const resolvedGender =
      cleanGender !== undefined ? cleanGender : existingCached?.gender;

    // Cache local profile with all fields including bio, surname, and gender
    markUserProfileUpdated(profile.id);
    setLocalUserProfile(profile.id, {
      id: profile.id,
      name: cleanName || fullName,
      surname: cleanSurname,
      email: profile.email,
      avatar: profile.avatar,
      phone: profile.phone,
      location: profile.location,
      bio: profile.bio,
      ...(resolvedGender !== undefined ? { gender: resolvedGender } : {}),
    });

    // Update Supabase Auth user metadata only when an authenticated session exists
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session?.user?.id === profile.id) {
        await supabase.auth.updateUser({
          data: {
            name: cleanName || fullName,
            first_name: cleanName || fullName,
            surname: cleanSurname,
            last_name: cleanSurname,
            full_name: fullName,
            ...(profile.bio !== undefined ? { bio: profile.bio } : {}),
            ...(profile.location !== undefined ? { location: profile.location } : {}),
            ...(profile.phone !== undefined ? { phone: profile.phone } : {}),
            ...(cleanGender ? { gender: cleanGender } : {}),
          },
        });
      }
    } catch (authErr) {
      console.warn('supabase.auth.updateUser notice:', authErr);
    }

    // Also sync to localStorage user_data if it belongs to this same user
    try {
      const stored = localStorage.getItem('user_data');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.id === profile.id) {
          localStorage.setItem(
            'user_data',
            JSON.stringify({
              ...parsed,
              name: cleanName || parsed.name,
              surname: cleanSurname,
              full_name: fullName,
              ...(resolvedGender !== undefined ? { gender: resolvedGender } : {}),
            })
          );
        }
      }
    } catch {}

    // Build payload using valid columns of public.profiles:
    // id, email, full_name, phone, location, avatar_url, updated_at, province, refunds, gender
    const payload: Record<string, unknown> = {
      id: profile.id,
      updated_at: new Date().toISOString(),
    };

    if (profile.email !== undefined && profile.email.trim()) {
      payload.email = profile.email.trim();
    }
    if (fullName) {
      payload.full_name = fullName;
    }
    if (profile.phone !== undefined) {
      payload.phone = profile.phone;
    }
    if (profile.location !== undefined) {
      payload.location = profile.location;
    }
    if (profile.avatar !== undefined) {
      payload.avatar_url = profile.avatar;
    }
    if (profile.province !== undefined) {
      payload.province = profile.province;
    }
    if (cleanGender) {
      payload.gender = cleanGender;
    }

    let { error } = await supabase
      .from('profiles')
      .upsert(payload, { onConflict: 'id' });

    // Resilient retry: strip any unknown column reported by PostgREST schema cache
    let attempts = 0;
    while (error && error.message && attempts < 6) {
      const match = error.message.match(/Could not find the '([^']+)' column/i);
      if (match && match[1] && match[1] in payload && match[1] !== 'id') {
        delete payload[match[1]];
        const retry = await supabase.from('profiles').upsert(payload, { onConflict: 'id' });
        error = retry.error;
        attempts += 1;
      } else {
        break;
      }
    }

    // Final minimal fallback if full payload failed (e.g., payload size / column constraint)
    if (error) {
      const minimalPayload: Record<string, unknown> = {
        id: profile.id,
        ...(profile.email ? { email: profile.email.trim() } : {}),
        ...(fullName ? { full_name: fullName } : {}),
        ...(cleanGender ? { gender: cleanGender } : {}),
      };
      let minimalRetry = await supabase
        .from('profiles')
        .upsert(minimalPayload, { onConflict: 'id' });
      if (
        minimalRetry.error &&
        minimalRetry.error.message?.toLowerCase().includes('gender') &&
        'gender' in minimalPayload
      ) {
        delete minimalPayload.gender;
        minimalRetry = await supabase
          .from('profiles')
          .upsert(minimalPayload, { onConflict: 'id' });
      }
      error = minimalRetry.error;
    }

    if (error) {
      console.warn('upsertUserProfile error (handled):', error.message);
      return false;
    }

    // Also record in known users list for search
    recordKnownUser({
      id: profile.id,
      name: fullName || profile.email?.split('@')[0] || 'User',
      avatar: profile.avatar || '',
      email: profile.email,
      location: profile.location,
    });

    return true;
  } catch (err) {
    console.warn('upsertUserProfile exception:', err);
    return false;
  }
}

// Ensure a registered/signed-in user has a row in Supabase 'profiles' without overwriting existing data
export async function ensureUserProfileExists(profile: {
  id: string;
  name?: string;
  surname?: string;
  email?: string;
  avatar?: string;
  phone?: string;
  location?: string;
  bio?: string;
  gender?: string;
}): Promise<boolean> {
  if (!profile.id) return false;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, full_name, gender')
      .eq('id', profile.id)
      .maybeSingle();

    if (!error && data?.id) {
      // Row already exists — only fill in missing email/full_name/gender if blank
      const cleanGender = (profile.gender || '').trim();
      if (
        (!data.email && profile.email) ||
        (!data.full_name && (profile.name || profile.surname)) ||
        (!data.gender && cleanGender)
      ) {
        const cleanName = (profile.name || '').trim();
        const cleanSurname = (profile.surname || '').trim();
        const fullName = cleanName && cleanSurname ? `${cleanName} ${cleanSurname}`.trim() : cleanName;
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (!data.email && profile.email) patch.email = profile.email.trim();
        if (!data.full_name && fullName) patch.full_name = fullName;
        if (!data.gender && cleanGender) patch.gender = cleanGender;
        await supabase.from('profiles').update(patch).eq('id', profile.id);
      }
      return true;
    }

    return await upsertUserProfile(profile);
  } catch (err) {
    console.warn('ensureUserProfileExists exception:', err);
    return await upsertUserProfile(profile);
  }
}

export interface AppUserOption {
  id: string;
  name: string;
  avatar: string;
  email?: string;
  location?: string;
  role?: string;
}

const KNOWN_USERS_KEY = 'pinin_known_users_v2';

export function recordKnownUser(user: { id: string; name: string; avatar?: string; email?: string; location?: string; role?: string }) {
  if (!user || !user.id || !user.name) return;
  try {
    const raw = localStorage.getItem(KNOWN_USERS_KEY);
    const existing: AppUserOption[] = raw ? JSON.parse(raw) : [];
    const index = existing.findIndex((u) => u.id === user.id || u.name.toLowerCase() === user.name.toLowerCase());
    const entry: AppUserOption = {
      id: user.id,
      name: user.name,
      avatar: user.avatar || '',
      email: user.email,
      location: user.location,
      role: user.role || 'Member',
    };
    if (index >= 0) {
      existing[index] = { ...existing[index], ...entry };
    } else {
      existing.push(entry);
    }
    localStorage.setItem(KNOWN_USERS_KEY, JSON.stringify(existing));
  } catch {}
}

// Fetch all registered users strictly from Supabase profiles table
export async function fetchAllRegisteredUsers(): Promise<AppUserOption[]> {
  const userMap = new Map<string, AppUserOption>();

  // 1. Fetch from Supabase 'profiles' table (the authoritative source for registered users)
  try {
    const { data: profiles, error } = await supabase
      .from('profiles')
      .select('*');

    if (!error && Array.isArray(profiles)) {
      profiles.forEach((p) => {
        if (p.id) {
          const rawName = p.full_name || (p.name ? `${p.name} ${p.surname || ''}`.trim() : p.email?.split('@')[0] || 'Member');
          const displayName = formatDisplayName(rawName);
          const lower = displayName.toLowerCase();
          if (!lower.includes('marcus') && !lower.includes('gray')) {
            const avatarImg = (p as any).profile_picture || p.avatar_url || (p as any).avatar || '';
            userMap.set(p.id, {
              id: p.id,
              name: displayName,
              avatar: avatarImg,
              email: p.email || undefined,
              location: p.location || undefined,
              role: 'Member',
            });
          }
        }
      });
    }
  } catch (err) {
    console.warn('Could not fetch profiles for user search:', err);
  }

  // 2. If Supabase request had an issue, fallback to cached registered users (filtering any mock accounts)
  if (userMap.size === 0) {
    try {
      const raw = localStorage.getItem(KNOWN_USERS_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as AppUserOption[];
        if (Array.isArray(cached)) {
          cached.forEach((u) => {
            if (u && u.id && u.name) {
              const lower = u.name.toLowerCase();
              if (!lower.includes('marcus') && !lower.includes('gray') && !u.id.startsWith('mock-') && !u.id.startsWith('seller-')) {
                userMap.set(u.id, {
                  ...u,
                  name: formatDisplayName(u.name),
                });
              }
            }
          });
        }
      }
    } catch {}
  }

  const allUsers = Array.from(userMap.values());
  try {
    localStorage.setItem(KNOWN_USERS_KEY, JSON.stringify(allUsers));
  } catch {}

  return allUsers;
}

// Fetch a single user's profile picture from the Supabase profiles table
export async function fetchUserProfilePicture(userId: string): Promise<string | null> {
  if (!userId) return null;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      const picture = (data as any).profile_picture || data.avatar_url || (data as any).avatar || null;
      return picture;
    }
  } catch (err) {
    console.warn('fetchUserProfilePicture failed:', err);
  }
  return null;
}

/**
 * Fetch user's current refunds / wallet balance from Supabase 'profiles' table.
 */
export async function fetchUserRefunds(userId: string): Promise<number> {
  if (!userId) return 0;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('refunds')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data && data.refunds !== undefined && data.refunds !== null) {
      const val = Number(data.refunds) || 0;
      try {
        localStorage.setItem(`pinin_refunds_${userId}`, String(val));
      } catch {}
      return val;
    }
  } catch (err) {
    console.warn('fetchUserRefunds error:', err);
  }

  try {
    const cached = localStorage.getItem(`pinin_refunds_${userId}`);
    if (cached !== null) return Number(cached) || 0;
  } catch {}

  return 0;
}

/**
 * Withdraw user's wallet balance: turns amount to zero in Supabase profiles and local state.
 */
export async function withdrawUserRefunds(
  userId: string
): Promise<{ success: boolean; amount: number; error?: string }> {
  if (!userId) return { success: false, amount: 0, error: 'User not logged in' };
  try {
    const currentBalance = await fetchUserRefunds(userId);

    // Update refunds to 0 in Supabase profiles table
    const { error } = await supabase
      .from('profiles')
      .update({ refunds: 0 })
      .eq('id', userId);

    if (error) {
      console.warn('Supabase withdraw update error:', error);
    }

    try {
      localStorage.setItem(`pinin_refunds_${userId}`, '0');
    } catch {}

    return { success: true, amount: currentBalance };
  } catch (err: any) {
    console.error('withdrawUserRefunds exception:', err);
    return { success: false, amount: 0, error: err?.message || 'Withdrawal failed' };
  }
}

