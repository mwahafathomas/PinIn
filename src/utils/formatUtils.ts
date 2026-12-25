// Name and text formatting utilities for PinIn

export function formatDisplayName(name?: string | null): string {
  if (!name) return 'User';
  return name
    .trim()
    .split(/\s+/)
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : ''))
    .join(' ');
}

export function formatDisplayCategory(category?: string | null, title?: string | null): string {
  const raw = (category || '').trim();
  if (!raw) return '';

  const parts = raw
    .split(/[,/&]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length <= 1) {
    return parts[0] || raw;
  }

  const titleLower = (title || '').toLowerCase();
  if (titleLower) {
    const isTshirt = /\b(tee|tees|t-shirt|t-shirts|tshirt|tshirts)\b/.test(titleLower);
    const matched = parts.find((part) => {
      const p = part.toLowerCase();
      if (p.includes('tee')) {
        return isTshirt;
      }
      if (p.includes('shirt')) {
        return !isTshirt && /\bshirts?\b/.test(titleLower);
      }
      if (p.includes('hoodie')) {
        return /\b(hoodie|hoodies|hoody|sweatshirt|sweatshirts)\b/.test(titleLower);
      }
      if (p.includes('jacket')) {
        return /\b(jacket|jackets|coat|coats|blazer|blazers|bomber|parka)\b/.test(titleLower);
      }
      const stem = p.endsWith('es')
        ? p.slice(0, -2)
        : p.endsWith('s') && p.length > 2
        ? p.slice(0, -1)
        : p;
      return stem.length >= 3 && titleLower.includes(stem);
    });
    if (matched) {
      return matched;
    }
  }

  return parts[0];
}
