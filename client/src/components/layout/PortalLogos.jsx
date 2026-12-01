/**
 * The seals shown with InfraWatch PH in each portal (2026-12-02):
 *   DPWH Personnel  DPWH + InfraWatch
 *   Auditor         InfraWatch + Commission on Audit
 *   PACC            InfraWatch + Presidential Anti-Corruption Commission
 *   Admin, public   all of them (DPWH, InfraWatch, Province of Occidental Mindoro, COA, PACC)
 */
export const LOGOS = {
  dpwh: { src: '/dpwh-logo.png', alt: 'Department of Public Works and Highways' },
  infrawatch: { src: '/infrawatch-logo.png', alt: 'InfraWatch PH' },
  occidental: { src: '/occidental-seal.png', alt: 'Province of Occidental Mindoro' },
  coa: { src: '/coa-seal.png', alt: 'Commission on Audit' },
  pacc: { src: '/pacc-seal.png', alt: 'Presidential Anti-Corruption Commission' },
};

const ALL = ['dpwh', 'infrawatch', 'occidental', 'coa', 'pacc'];
const SETS = {
  dpwh_personnel: ['dpwh', 'infrawatch'],
  auditor: ['infrawatch', 'coa'],
  pacc: ['infrawatch', 'pacc'],
  admin: ALL,
  public: ALL,
};

/** The seal keys of a portal (a role, or 'public'); InfraWatch alone for anything else. */
export const logoSetFor = (role) => SETS[role] ?? ['infrawatch'];

/**
 * A row of round, white-backed seals. `size`: 'sm' (5 seals fit the sidebar) or 'md'. The first seal of the pair is
 * separated from the second by a thin divider, so "partner + InfraWatch" reads as two marks, not one.
 */
export default function PortalLogos({ set = 'public', size = 'md', className = '' }) {
  const keys = logoSetFor(set);
  const dim = size === 'sm' ? 'h-8 w-8' : keys.length > 2 ? 'h-9 w-9' : 'h-10 w-10';
  return (
    <div className={`flex items-center ${keys.length > 2 ? 'gap-1.5' : 'gap-2'} ${className}`}>
      {keys.map((k, i) => (
        <span key={k} className="flex items-center gap-2">
          {i > 0 && keys.length === 2 && <span className="h-6 w-px bg-current opacity-25" aria-hidden />}
          <img
            src={LOGOS[k].src}
            alt={LOGOS[k].alt}
            title={LOGOS[k].alt}
            width="40"
            height="40"
            loading="eager"
            className={`${dim} shrink-0 rounded-full bg-white object-contain p-0.5 shadow-sm ring-2 ring-white/70`}
          />
        </span>
      ))}
    </div>
  );
}
