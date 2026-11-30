import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * Accessible modal dialog (Esc closes, focus moves inside, scroll locked).
 * `dismissible={false}`: Esc, a click outside and the corner X do nothing; only the footer's buttons close it.
 */
export default function Modal({ open, onClose, title, description, children, footer, size = 'md', dismissible = true, centered = false, variant = 'default', titleIcon }) {
  const panel = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const widths = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };
  const successStyle = variant === 'success';

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    const onKey = (e) => dismissible && e.key === 'Escape' && onCloseRef.current?.();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const first = panel.current?.querySelector('input, select, textarea, button:not([data-close])');
    (first || panel.current)?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [open, dismissible]);

  if (!open) return null;
  return createPortal(
    <div className={`fixed inset-0 z-[1500] flex animate-fade-in justify-center bg-slate-900/50 backdrop-blur-[2px] ${centered ? 'items-center p-4' : 'items-end p-0 sm:items-center sm:p-4'}`} onMouseDown={(e) => dismissible && e.target === e.currentTarget && onCloseRef.current?.()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex={-1}
        className={`flex max-h-[92vh] w-full ${widths[size]} ${centered ? `animate-scale-in ${successStyle ? 'rounded-3xl' : 'rounded-xl'}` : 'animate-slide-up rounded-t-xl sm:animate-scale-in sm:rounded-xl'} flex-col bg-white shadow-panel outline-none`}
      >
        <div className={successStyle ? 'relative px-7 pb-0 pt-8 text-center' : 'flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4'}>
          <div className={successStyle ? 'w-full' : ''}>
            {titleIcon && <div className={successStyle ? 'mb-3 flex justify-center' : 'mb-2'}>{titleIcon}</div>}
            <h2 id="modal-title" className={successStyle ? 'text-3xl font-bold tracking-tight text-slate-900' : 'text-base font-semibold text-slate-900'}>
              {title}
            </h2>
            {description && <p className={successStyle ? 'mx-auto mt-3 max-w-sm text-lg leading-relaxed text-slate-600' : 'mt-0.5 text-sm text-slate-500'}>{description}</p>}
          </div>
          {dismissible && (
            <button type="button" data-close onClick={() => onCloseRef.current?.()} className={`rounded-md p-1 text-slate-400 transition-all duration-150 hover:rotate-90 hover:bg-slate-100 hover:text-slate-700 ${successStyle ? 'absolute right-5 top-5' : ''}`} aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
        {children && <div className={successStyle ? 'px-7 pb-6 pt-3 text-center' : 'overflow-y-auto px-5 py-4'}>{children}</div>}
        {footer && <div className={`flex flex-wrap gap-2 ${successStyle ? 'justify-center px-7 pb-7 pt-0' : 'justify-end border-t border-slate-100 px-5 py-3'}`}>{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
