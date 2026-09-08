export function Button({ 
  children, 
  variant = 'primary', 
  size = 'md',
  loading = false,
  disabled = false,
  className = '',
  ...props 
}) {
  const base = 'inline-flex items-center justify-center font-semibold rounded-lg transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed';
  
  const variants = {
    primary: 'bg-[#002B5C] text-white hover:bg-[#003d7a] focus:ring-[#002B5C] shadow-md hover:shadow-lg',
    accent: 'bg-[#E31937] text-white hover:bg-[#c41530] focus:ring-[#E31937] shadow-md hover:shadow-lg',
    secondary: 'bg-white text-[#002B5C] border-2 border-gray-200 hover:border-[#002B5C] hover:bg-gray-50 focus:ring-[#002B5C]',
    ghost: 'text-[#002B5C] hover:bg-[#002B5C]/10 focus:ring-[#002B5C]',
    danger: 'bg-[#E31937] text-white hover:bg-[#c41530] focus:ring-[#E31937] shadow-md',
    success: 'bg-green-600 text-white hover:bg-green-700 focus:ring-green-500 shadow-md',
  };
  
  const sizes = {
    xs: 'h-8 px-3 text-xs gap-1.5',
    sm: 'h-9 px-4 text-sm gap-2',
    md: 'h-11 px-5 text-sm gap-2',
    lg: 'h-12 px-6 text-base gap-2',
    xl: 'h-14 px-8 text-lg gap-3',
  };
  
  return (
    <button
      className={`${base} ${variants[variant] || variants.primary} ${sizes[size] || sizes.md} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading && (
        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3"/>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/>
        </svg>
      )}
      {children}
    </button>
  );
}
