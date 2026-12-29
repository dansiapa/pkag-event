/**
 * Scroll ke field pertama yang error di dalam `root`, lalu fokuskan.
 * Field error ditandai `aria-invalid="true"` (Input/Select/Textarea otomatis)
 * atau `data-error="true"` untuk blok non-input (mis. daftar peserta).
 * Panggil dari useEffect SETELAH error dirender.
 */
export function scrollToFirstError(root) {
  if (!root) return;
  const el = root.querySelector('[aria-invalid="true"], [data-error="true"]');
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (typeof el.focus === 'function') el.focus({ preventScroll: true });
}
