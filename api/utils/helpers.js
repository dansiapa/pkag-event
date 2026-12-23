import { stripMfaFields } from './mfaColumns.js';

// Generate slug from text
export function generateSlug(text) {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 100);
}

// Paginate results
export function paginate(items, page = 1, limit = 10) {
  const startIndex = (page - 1) * limit;
  const endIndex = page * limit;
  
  return {
    data: items.slice(startIndex, endIndex),
    pagination: {
      currentPage: page,
      totalPages: Math.ceil(items.length / limit),
      totalItems: items.length,
      itemsPerPage: limit,
      hasNext: endIndex < items.length,
      hasPrev: startIndex > 0
    }
  };
}

// Sanitize user output
export function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, login_attempts, locked_until, ...safe } = user;
  return stripMfaFields(safe);
}

// Format date
export function formatDate(date, locale = 'id') {
  const d = new Date(date);
  return d.toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}
