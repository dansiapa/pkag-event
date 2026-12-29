import { forwardRef, useCallback, useLayoutEffect, useRef } from 'react';

export const Input = forwardRef(({ 
  label, 
  error, 
  hint,
  className = '', 
  ...props 
}, ref) => {
  let inputClass = 'w-full h-10 px-3.5 bg-white border rounded-lg text-gray-900 placeholder-gray-400 transition-colors duration-150 outline-none hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent';
  
  if (error) {
    inputClass += ' border-red-500';
  } else {
    inputClass += ' border-gray-300';
  }
  
  inputClass += ` ${className}`;
  
  return (
    <div className="w-full">
      {label && (
        <label className="block text-sm font-medium text-gray-700 mb-1.5 whitespace-pre-wrap break-words">
          {label}
        </label>
      )}
      <input ref={ref} className={inputClass} aria-invalid={error ? true : undefined} {...props} />
      {error && <p className="mt-1.5 text-sm text-red-600">{error}</p>}
      {hint && !error && <p className="mt-1.5 text-sm text-gray-500">{hint}</p>}
    </div>
  );
});

Input.displayName = 'Input';

export const Textarea = forwardRef(({ 
  label, 
  error, 
  hint,
  className = '', 
  rows = 4,
  ...props 
}, ref) => {
  let inputClass = 'w-full px-3.5 py-2.5 bg-white border rounded-lg text-gray-900 placeholder-gray-400 resize-none transition-colors duration-150 outline-none hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent';
  
  if (error) {
    inputClass += ' border-red-500';
  } else {
    inputClass += ' border-gray-300';
  }
  
  inputClass += ` ${className}`;
  
  return (
    <div className="w-full">
      {label && (
        <label className="block text-sm font-medium text-gray-700 mb-1.5 whitespace-pre-wrap break-words">
          {label}
        </label>
      )}
      <textarea ref={ref} rows={rows} className={inputClass} aria-invalid={error ? true : undefined} {...props} />
      {error && <p className="mt-1.5 text-sm text-red-600">{error}</p>}
      {hint && !error && <p className="mt-1.5 text-sm text-gray-500">{hint}</p>}
    </div>
  );
});

Textarea.displayName = 'Textarea';

/**
 * AutoTextarea
 * Textarea yang tinggi bodinya menyesuaikan isi — dipakai untuk field teks yang
 * boleh diisi bebas beberapa baris (judul/deskripsi form, judul section, label
 * pertanyaan, opsi pilihan, dsb). Tekan Enter untuk menambah baris baru.
 *
 * - `maxRows`: batas tinggi; setelah itu isi bisa di-scroll di dalam textarea.
 * - `rows`: tinggi awal (default 1 supaya tetap ringkas saat kosong).
 */
export const AutoTextarea = forwardRef(({
  label,
  error,
  hint,
  className = '',
  rows = 1,
  maxRows = 8,
  ...props
}, ref) => {
  const innerRef = useRef(null);

  // Gabungkan ref internal (untuk auto-resize) dengan ref yang diteruskan
  const setRef = useCallback((el) => {
    innerRef.current = el;
    if (typeof ref === 'function') ref(el);
    else if (ref) ref.current = el;
  }, [ref]);

  const resize = useCallback(() => {
    const el = innerRef.current;
    if (!el) return;
    const cs = window.getComputedStyle(el);
    const border = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    const padding = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const lineHeight = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 14) * 1.5;
    // Kembalikan dulu ke 'auto' supaya scrollHeight mengukur seluruh isi
    el.style.height = 'auto';
    const needed = el.scrollHeight + border;
    const capped = Math.min(needed, lineHeight * maxRows + padding + border);
    el.style.height = `${capped}px`;
    el.style.overflowY = needed > capped ? 'auto' : 'hidden';
  }, [maxRows]);

  // Resize saat nilai berubah (termasuk isi dari pemanggil) & saat maxRows berubah
  useLayoutEffect(resize, [props.value, resize]);

  let inputClass = 'w-full px-3.5 py-2 bg-white border rounded-lg text-gray-900 placeholder-gray-400 resize-none overflow-y-hidden transition-colors duration-150 outline-none hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent';

  if (error) {
    inputClass += ' border-red-500';
  } else {
    inputClass += ' border-gray-300';
  }

  inputClass += ` ${className}`;

  return (
    <div className="w-full">
      {label && (
        <label className="block text-sm font-medium text-gray-700 mb-1.5 whitespace-pre-wrap break-words">
          {label}
        </label>
      )}
      <textarea ref={setRef} rows={rows} className={inputClass} aria-invalid={error ? true : undefined} {...props} />
      {error && <p className="mt-1.5 text-sm text-red-600">{error}</p>}
      {hint && !error && <p className="mt-1.5 text-sm text-gray-500">{hint}</p>}
    </div>
  );
});

AutoTextarea.displayName = 'AutoTextarea';

export const Select = forwardRef(({ 
  label, 
  error, 
  children,
  className = '', 
  ...props 
}, ref) => {
  let inputClass = 'w-full h-10 px-3.5 bg-white border rounded-lg text-gray-900 cursor-pointer transition-colors duration-150 outline-none hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent';
  
  if (error) {
    inputClass += ' border-red-500';
  } else {
    inputClass += ' border-gray-300';
  }
  
  inputClass += ` ${className}`;
  
  return (
    <div className="w-full">
      {label && (
        <label className="block text-sm font-medium text-gray-700 mb-1.5 whitespace-pre-wrap break-words">
          {label}
        </label>
      )}
      <select ref={ref} className={inputClass} aria-invalid={error ? true : undefined} {...props}>
        {children}
      </select>
      {error && <p className="mt-1.5 text-sm text-red-600">{error}</p>}
    </div>
  );
});

Select.displayName = 'Select';
