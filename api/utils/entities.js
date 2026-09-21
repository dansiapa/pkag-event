/**
 * Decode HTML entity satu lapis.
 *
 * Middleware `sanitizeAll` (paket xss, whitelist kosong) menyandikan teks
 * input menjadi entitas HTML (& < > " ') sebelum disimpan. Pencarian React
 * otomatis meng-escape saat render, jadi nilai yang benar untuk DITAMPILKAN
 * adalah hasil decode satu lapis (bukan berulang, agar teks "&gt;" yang
 * memang diketik admin tidak berubah jadi ">").
 */
const MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  '#x27': "'",
  '#x2F': '/',
  '#47': '/',
};

export function decodeHtml(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/&(amp|lt|gt|quot|apos|#39|#x27|#x2F|#47);/g, (m, name) => (name in MAP ? MAP[name] : m));
}

/** Decode rekursif untuk array/object (mis. array opsi dropdown). */
export function decodeDeep(value) {
  if (Array.isArray(value)) return value.map(decodeDeep);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) out[key] = decodeDeep(value[key]);
    return out;
  }
  return decodeHtml(value);
}

/** Decode field form untuk ditampilkan (label/placeholder/opsi/kondisi). */
export function decodeFormField(f) {
  return {
    ...f,
    label_id: decodeHtml(f.label_id),
    label_en: decodeHtml(f.label_en),
    placeholder_id: decodeHtml(f.placeholder_id),
    placeholder_en: decodeHtml(f.placeholder_en),
    help_text_id: decodeHtml(f.help_text_id),
    help_text_en: decodeHtml(f.help_text_en),
    options: f.options ? decodeDeep(JSON.parse(f.options)) : null,
    condition_value: decodeHtml(f.condition_value),
    validation_rules: f.validation_rules ? JSON.parse(f.validation_rules) : null,
  };
}
