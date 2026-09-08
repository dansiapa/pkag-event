export function Card({ children, className = '', hover = false, ...props }) {
  let classes = 'bg-white rounded-lg';
  classes += ' shadow-[0_1px_3px_rgba(0,43,92,0.08),0_4px_12px_rgba(0,43,92,0.05)]';
  
  if (hover) {
    classes += ' transition-all duration-300 cursor-pointer hover:shadow-[0_4px_12px_rgba(0,43,92,0.12),0_8px_24px_rgba(0,43,92,0.08)] hover:-translate-y-1';
  }
  
  return (
    <div className={`${classes} ${className}`} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({ children, className = '' }) {
  return (
    <div className={`px-6 py-4 border-b border-gray-100 ${className}`}>
      {children}
    </div>
  );
}

export function CardContent({ children, className = '' }) {
  return (
    <div className={`px-6 py-5 ${className}`}>
      {children}
    </div>
  );
}

export function CardFooter({ children, className = '' }) {
  return (
    <div className={`px-6 py-4 border-t border-gray-100 bg-gray-50 rounded-b-lg ${className}`}>
      {children}
    </div>
  );
}
