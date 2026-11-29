import { Link } from 'react-router-dom';

/** InfraWatch PH logo + product name. `light` = for dark (navy) backgrounds. */
export default function Logo({ to = '/', light = false, subtitle = true, size = 'md', compact = false, className = '' }) {
  const img = compact ? 'h-8 w-8' : size === 'lg' ? 'h-14 w-14' : 'h-10 w-10';
  return (
    <Link
      to={to}
      aria-label={compact ? 'InfraWatch PH' : undefined}
      className={`group flex items-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${compact ? 'self-center justify-center' : 'gap-2.5'} ${className}`}
    >
      <img
        src="/infrawatch-logo.png"
        alt=""
        width="40"
        height="40"
        className={`${img} shrink-0 rounded-full bg-white object-contain p-0.5 shadow-sm ring-2 ring-white/70 transition-transform duration-500 ease-out group-hover:scale-110`}
      />
      <span className={`leading-tight ${compact ? 'sr-only' : ''}`}>
        <span className={`block text-base font-bold tracking-tight ${light ? 'text-white' : 'text-brand-900'}`}>InfraWatch PH</span>
        {subtitle && <span className={`hidden text-[11px] sm:block ${light ? 'text-brand-200' : 'text-slate-500'}`}>Occidental Mindoro · Project Transparency</span>}
      </span>
    </Link>
  );
}
