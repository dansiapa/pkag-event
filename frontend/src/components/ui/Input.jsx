import { forwardRef } from 'react';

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
        <label className="block text-sm font-medium text-gray-700 mb-1.5">
          {label}
        </label>
      )}
      <input ref={ref} className={inputClass} {...props} />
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
        <label className="block text-sm font-medium text-gray-700 mb-1.5">
          {label}
        </label>
      )}
      <textarea ref={ref} rows={rows} className={inputClass} {...props} />
      {error && <p className="mt-1.5 text-sm text-red-600">{error}</p>}
      {hint && !error && <p className="mt-1.5 text-sm text-gray-500">{hint}</p>}
    </div>
  );
});

Textarea.displayName = 'Textarea';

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
        <label className="block text-sm font-medium text-gray-700 mb-1.5">
          {label}
        </label>
      )}
      <select ref={ref} className={inputClass} {...props}>
        {children}
      </select>
      {error && <p className="mt-1.5 text-sm text-red-600">{error}</p>}
    </div>
  );
});

Select.displayName = 'Select';
