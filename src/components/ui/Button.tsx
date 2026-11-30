import React from 'react';
import { motion, HTMLMotionProps } from 'framer-motion';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Loader2 } from 'lucide-react';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'disabled' | 'children'> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', isLoading, disabled, children, ...props }, ref) => {
    const variants = {
      primary: 'jelly-btn-primary text-white',
      secondary: 'jelly-btn-secondary text-[#3E2149]',
      ghost: 'jelly-btn-ghost text-gray-600 hover:bg-gray-100 hover:text-gray-900',
      danger: 'jelly-btn-danger text-white',
    };

    const sizes = {
      sm: 'px-4 py-1.5 text-xs font-bold rounded-full',
      md: 'px-5 py-2.5 text-sm font-bold rounded-full',
      lg: 'px-7 py-3 text-base font-extrabold rounded-full',
    };
    const isDisabled = Boolean(disabled || isLoading);

    return (
      <motion.button
        ref={ref}
        whileHover={!isDisabled ? { y: -1.5 } : {}}
        whileTap={!isDisabled ? { scale: 0.97, y: 1 } : {}}
        disabled={isDisabled}
        onClick={(e) => {
          if (isDisabled) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (props.onClick) {
            props.onClick(e);
          }
        }}
        className={cn(
          'relative inline-flex items-center justify-center transition-all focus:outline-none focus:ring-2 focus:ring-[#522D60]/25 select-none shrink-0 cursor-pointer',
          variants[variant],
          sizes[size],
          isDisabled && 'opacity-50 cursor-not-allowed pointer-events-none',
          className
        )}
        {...props}
      >
        {isLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin shrink-0 relative z-10" />}
        <span className="relative z-10 inline-flex items-center justify-center">
          {children}
        </span>
      </motion.button>
    );
  }
);
Button.displayName = 'Button';
