import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { ChevronDown, Check, Search, X } from 'lucide-react';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

export interface SelectProps {
  label?: string;
  error?: string;
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (e: { target: { value: string; name?: string } }) => void;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  searchable?: boolean;
}

export const Select = React.forwardRef<HTMLButtonElement, SelectProps>(
  (
    {
      className,
      label,
      error,
      options,
      value,
      defaultValue,
      onChange,
      onValueChange,
      placeholder = 'Select an option',
      disabled = false,
      required = false,
      name,
      id,
      searchable,
    },
    ref
  ) => {
    const [isOpen, setIsOpen] = useState(false);
    const [internalValue, setInternalValue] = useState<string>(
      value !== undefined ? String(value) : defaultValue !== undefined ? String(defaultValue) : options[0]?.value ?? ''
    );
    const [searchQuery, setSearchQuery] = useState('');
    const [menuStyle, setMenuStyle] = useState<{
      top: number;
      left: number;
      width: number;
      openUpward: boolean;
      maxHeight: number;
    }>({
      top: 0,
      left: 0,
      width: 240,
      openUpward: false,
      maxHeight: 280,
    });

    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const menuRef = useRef<HTMLDivElement | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);

    const currentValue = value !== undefined ? String(value) : internalValue;
    const selectedOption = options.find((opt) => String(opt.value) === currentValue);

    // Show quick search automatically if there are more than 8 options or explicitly requested
    const showSearch = searchable !== undefined ? searchable : options.length > 8;

    const filteredOptions = showSearch && searchQuery.trim()
      ? options.filter((opt) =>
          opt.label.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
          (opt.sublabel && opt.sublabel.toLowerCase().includes(searchQuery.trim().toLowerCase()))
        )
      : options;

    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      const viewportWidth = window.innerWidth;
      const spaceBelow = viewportHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;

      const desiredHeight = Math.min(300, options.length * 42 + (showSearch ? 56 : 16));
      const openUpward = spaceBelow < Math.min(200, desiredHeight) && spaceAbove > spaceBelow;
      const maxHeight = Math.max(160, Math.min(300, openUpward ? spaceAbove - 8 : spaceBelow - 8));

      const minWidth = Math.max(rect.width, 190);
      const maxLeft = Math.max(8, viewportWidth - minWidth - 8);
      const left = Math.min(Math.max(8, rect.left), maxLeft);

      setMenuStyle({
        top: openUpward ? rect.top - 6 : rect.bottom + 6,
        left,
        width: minWidth,
        openUpward,
        maxHeight,
      });
    };

    useLayoutEffect(() => {
      if (isOpen) {
        updatePosition();
      }
    }, [isOpen, options.length, showSearch]);

    useEffect(() => {
      if (!isOpen) {
        setSearchQuery('');
        return;
      }

      const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
        const target = event.target as Node;
        if (
          triggerRef.current &&
          !triggerRef.current.contains(target) &&
          menuRef.current &&
          !menuRef.current.contains(target)
        ) {
          setIsOpen(false);
        }
      };

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          setIsOpen(false);
          triggerRef.current?.focus();
        }
      };

      const handleWindowEvents = () => {
        updatePosition();
      };

      document.addEventListener('mousedown', handleOutsideClick);
      document.addEventListener('touchstart', handleOutsideClick);
      document.addEventListener('keydown', handleKeyDown);
      window.addEventListener('resize', handleWindowEvents);
      window.addEventListener('scroll', handleWindowEvents, true);

      if (showSearch) {
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
        });
      }

      return () => {
        document.removeEventListener('mousedown', handleOutsideClick);
        document.removeEventListener('touchstart', handleOutsideClick);
        document.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('resize', handleWindowEvents);
        window.removeEventListener('scroll', handleWindowEvents, true);
      };
    }, [isOpen, showSearch]);

    const handleSelectOption = (nextVal: string) => {
      if (value === undefined) {
        setInternalValue(nextVal);
      }
      onChange?.({ target: { value: nextVal, name } });
      onValueChange?.(nextVal);
      setIsOpen(false);
    };

    return (
      <div className="w-full relative">
        {label && (
          <label
            htmlFor={id}
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            {label}
            {required && <span className="text-rose-500 ml-0.5">*</span>}
          </label>
        )}

        {/* Hidden native input for HTML form required validation compatibility */}
        {required && (
          <input
            tabIndex={-1}
            aria-hidden="true"
            required={required}
            value={currentValue}
            onChange={() => {}}
            className="sr-only pointer-events-none opacity-0 h-0 w-0 absolute"
          />
        )}

        <button
          ref={(node) => {
            triggerRef.current = node;
            if (typeof ref === 'function') {
              ref(node);
            } else if (ref) {
              ref.current = node;
            }
          }}
          id={id}
          name={name}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          onClick={() => !disabled && setIsOpen((prev) => !prev)}
          className={cn(
            'w-full min-h-[42px] rounded-xl border bg-white px-3.5 py-2 text-left text-xs sm:text-sm font-semibold text-slate-900 outline-none transition-all flex items-center justify-between gap-2 cursor-pointer select-none shadow-2xs',
            isOpen
              ? 'border-[#522D60] ring-2 ring-[#522D60]/15 bg-white'
              : 'border-slate-200 hover:border-[#522D60]/40 hover:bg-slate-50/50',
            disabled && 'opacity-50 cursor-not-allowed bg-slate-100',
            error && 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20',
            className
          )}
        >
          <span
            className={cn(
              'truncate block',
              !selectedOption || (selectedOption.value === '' && options[0]?.value === '' && currentValue === '')
                ? 'text-slate-700'
                : 'text-slate-900'
            )}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>

          <span
            className={cn(
              'w-5 h-5 rounded-lg flex items-center justify-center shrink-0 transition-all',
              isOpen
                ? 'bg-[#FAF5FC] text-[#522D60]'
                : 'text-slate-400 group-hover:text-slate-600'
            )}
          >
            <ChevronDown
              className={cn(
                'w-4 h-4 transition-transform duration-200',
                isOpen && 'rotate-180 text-[#522D60]'
              )}
            />
          </span>
        </button>

        {error && <p className="mt-1 text-xs font-medium text-rose-600">{error}</p>}

        {isOpen &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={menuRef}
              role="listbox"
              style={{
                position: 'fixed',
                top: menuStyle.openUpward ? undefined : menuStyle.top,
                bottom: menuStyle.openUpward
                  ? window.innerHeight - menuStyle.top
                  : undefined,
                left: menuStyle.left,
                width: menuStyle.width,
                zIndex: 9999,
              }}
              className="bg-white rounded-2xl border border-slate-200/90 shadow-xl ring-1 ring-slate-950/5 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            >
              {/* Search Header for long lists (e.g. Companies, Customers, Suppliers, Mobiles) */}
              {showSearch && (
                <div className="p-2 border-b border-slate-100 bg-slate-50/70">
                  <div className="relative flex items-center">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Quick search..."
                      className="w-full h-8 pl-8 pr-7 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#522D60] focus:ring-2 focus:ring-[#522D60]/10"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2 text-slate-400 hover:text-slate-600 p-0.5"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Options List */}
              <div
                style={{ maxHeight: menuStyle.maxHeight }}
                className="overflow-y-auto p-1.5 space-y-0.5 overscroll-contain"
              >
                {filteredOptions.length === 0 ? (
                  <div className="py-5 px-3 text-center text-xs text-slate-400 font-medium">
                    No matching options found
                  </div>
                ) : (
                  filteredOptions.map((opt) => {
                    const isSelected = String(opt.value) === currentValue;
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => handleSelectOption(String(opt.value))}
                        className={cn(
                          'w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs sm:text-sm transition-all cursor-pointer',
                          isSelected
                            ? 'bg-[#FAF5FC] text-[#522D60] font-bold'
                            : 'text-slate-700 font-medium hover:bg-slate-100/80 hover:text-slate-900'
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <span className="block truncate">{opt.label}</span>
                          {opt.sublabel && (
                            <span className="block text-[11px] text-slate-400 font-normal truncate mt-0.5">
                              {opt.sublabel}
                            </span>
                          )}
                        </div>

                        {isSelected && (
                          <span className="w-5 h-5 rounded-full bg-[#522D60] text-white flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3 stroke-[2.5]" />
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>,
            document.body
          )}
      </div>
    );
  }
);
Select.displayName = 'Select';
