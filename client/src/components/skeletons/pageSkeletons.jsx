import { Skeleton } from '../common/Skeleton.jsx';
import {
  SkBadges, SkCard, SkCardGrid, SkChart, SkFilters, SkHeader, SkList, SkMap, SkPagination, SkStats, SkTable, SkTabs, box,
} from './blocks.jsx';

/**
 * One skeleton per page (2026-12-02), drawn like the page that arrives (docs: specs/2026-12-02-skeletons-design.md).
 *   full    while the page's code or first data loads (route Suspense, PageLoader)
 *   region  the part a page shows below its own header / filters while its data loads (PageLoader withHeader={false})
 * Both draw the same blocks, so the loading state never switches shape. The sidebar and header are never included.
 */
const S = Skeleton;

/* ---------------------------------------------------------------- public */
const PortalHomeRegion = () => <SkCardGrid n={6} pagination />;
function PortalHome() {
  return (
    <>
      <div className={`${box} mb-6 space-y-4 bg-brand-900/90 p-8`}>
        <S className="h-8 w-2/3 bg-white/20" />
        <S className="h-4 w-1/2 bg-white/15" />
        <S className="h-11 w-full max-w-xl rounded-lg bg-white/20" />
      </div>
      <SkStats />
      <S className="mb-2 h-5 w-40" />
      <S className="mb-4 h-3 w-80 max-w-full" />
      <SkMap className="mb-8" />
      <S className="mb-4 h-5 w-32" />
      <SkFilters controls={2} cols="sm:grid-cols-2" />
      <PortalHomeRegion />
    </>
  );
}
const PublicProjectsRegion = () => (
  <>
    <S className="mb-3 h-3 w-28" />
    <SkCardGrid n={9} pagination />
  </>
);
const PublicProjects = () => (
  <>
    <SkHeader eyebrow={false} />
    <SkFilters controls={3} cols="sm:grid-cols-[2fr_1fr_1fr]" />
    <PublicProjectsRegion />
  </>
);
const PublicMap = () => (
  <>
    <SkHeader eyebrow={false} />
    <SkMap height="h-[calc(100vh-15rem)] min-h-[420px]" />
  </>
);
const About = () => (
  <div className="mx-auto max-w-4xl">
    <SkHeader actions={1} />
    <div className="mb-6 space-y-2">{[0, 1, 2].map((i) => <S key={i} className="h-3.5 w-full" />)}</div>
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">{[0, 1, 2].map((i) => <SkCard key={i} lines={3} />)}</div>
    <div className="space-y-4">{[0, 1, 2].map((i) => <SkCard key={i} lines={4} />)}</div>
  </div>
);
const Guide = () => (
  <div className="mx-auto max-w-5xl">
    <SkHeader actions={2} />
    <div className={`${box} mb-6 flex flex-wrap gap-2 p-4`}>{[0, 1, 2, 3, 4].map((i) => <S key={i} className="h-7 w-32 rounded-full" />)}</div>
    <div className="space-y-4">{[0, 1, 2].map((i) => <SkCard key={i} lines={5} />)}</div>
  </div>
);
const CheckReport = () => (
  <div className="mx-auto max-w-xl">
    <SkHeader eyebrow={false} />
    <SkCard fields={1} cols="" button />
  </div>
);

/* ---------------------------------------------------------------- staff */
function DashboardCharts() {
  return (
    <>
      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SkChart kind="donut" />
        <SkChart kind="bar" />
        <SkChart kind="text" />
      </div>
      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SkChart kind="bar" />
        <SkChart kind="bar" />
      </div>
      <SkChart kind="bar" className="mb-6" />
    </>
  );
}
const StaffDashboard = () => (
  <>
    <SkHeader />
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className={`${box} flex items-center gap-3 p-4`}>
          <S className="h-10 w-10 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2"><S className="h-4 w-2/3" /><S className="h-3 w-1/2" /></div>
        </div>
      ))}
    </div>
    <SkStats />
    <DashboardCharts />
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <SkList rows={6} title className="lg:col-span-2" />
      <SkChart kind="text" />
    </div>
  </>
);
export { DashboardCharts };

const ProjectsRegion = () => <SkTable cols={7} rows={10} pagination />;
const Projects = () => (
  <>
    <SkHeader actions={1} />
    <SkFilters controls={6} cols="sm:grid-cols-2 lg:grid-cols-6" search />
    <ProjectsRegion />
  </>
);
const ProjectForm = () => (
  <>
    <SkHeader actions={1} back />
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <SkCard fields={6} />
        <SkCard fields={4}>
          <S className="mt-4 h-64 w-full rounded-lg" />
        </SkCard>
      </div>
      <div className="space-y-6">
        <SkCard fields={3} cols="" />
        <SkCard fields={3} cols="" />
        <S className="h-10 w-full rounded-lg" />
      </div>
    </div>
  </>
);

/* project tabs */
const OverviewTab = () => (
  <>
    <SkStats cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" />
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <SkCard key={i} lines={5} />)}</div>
  </>
);
const ProgressTab = () => (
  <>
    <SkStats />
    <SkTable cols={5} rows={5} title className="mb-6" />
    <SkTable cols={4} rows={4} title />
  </>
);
export const FinanceSectionSkeleton = () => (
  <>
    <SkStats />
    <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-5">
      <SkCard lines={4} className="lg:col-span-3" />
      <SkCard lines={4} className="lg:col-span-2" />
    </div>
    <SkCard lines={3} className="mb-6" />
  </>
);
export const PhaseCardsSkeleton = ({ n = 2 }) => (
  <div className="space-y-4">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className={`${box} overflow-hidden`}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="space-y-2"><S className="h-4 w-44" /><S className="h-3 w-28" /></div>
          <S className="h-8 w-28 rounded-lg" />
        </div>
        <div className="space-y-2 bg-slate-50/60 px-5 py-4">
          <S className="h-2 w-48" />
          {[0, 1, 2].map((r) => <div key={r} className="flex items-center gap-3 rounded-lg bg-white p-3"><S className="h-5 w-5 rounded-full" /><S className="h-3.5 flex-1" /><S className="h-8 w-24 rounded-lg" /></div>)}
        </div>
      </div>
    ))}
  </div>
);
const LiquidationTab = () => (
  <>
    <FinanceSectionSkeleton />
    <PhaseCardsSkeleton />
    <SkTable cols={6} rows={4} title className="mt-6" />
  </>
);
const ImagesTab = () => (
  <>
    <div className={`${box} mb-6 overflow-hidden`}>
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><S className="h-4 w-40" /><S className="h-8 w-32 rounded-lg" /></div>
      <S className="h-80 w-full rounded-none sm:h-[28rem]" />
    </div>
    <div className={`${box} p-5`}>
      <S className="mb-4 h-4 w-32" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <S key={i} className="aspect-[2/1] w-full rounded-lg" />)}</div>
    </div>
  </>
);
const FlagsTab = () => (
  <>
    <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <SkCard lines={5} className="lg:col-span-2" button />
      <SkCard lines={5} />
    </div>
    <SkCard lines={3} className="mb-6" />
    <SkList rows={3} title className="mb-6" />
    <SkList rows={3} title />
  </>
);
const DocumentsTab = () => <SkList rows={5} avatar title />;
const TAB_REGIONS = { '': OverviewTab, progress: ProgressTab, liquidation: LiquidationTab, images: ImagesTab, flags: FlagsTab, documents: DocumentsTab };
const projectTab = (tab) => TAB_REGIONS[tab] || OverviewTab;
const ProjectPage = ({ tab }) => {
  const Tab = projectTab(tab);
  return (
    <>
      <SkHeader actions={1} back />
      <SkBadges />
      <SkTabs n={6} />
      <Tab />
    </>
  );
};

const Account = () => (
  <div className="mx-auto max-w-3xl">
    <SkHeader />
    <div className={`${box} mb-6 flex items-center gap-4 p-5`}><S className="h-16 w-16 rounded-full" /><div className="flex-1 space-y-2"><S className="h-4 w-40" /><S className="h-3 w-56" /></div><S className="h-9 w-28 rounded-lg" /></div>
    <SkCard fields={4} className="mb-6" button />
    <SkCard fields={2} button />
  </div>
);
const StaffMap = () => (
  <>
    <SkHeader extra={<div className="flex gap-3">{[0, 1, 2, 3].map((i) => <S key={i} className="h-3 w-16" />)}</div>} />
    <SkFilters controls={7} cols="sm:grid-cols-2 lg:grid-cols-7" />
    <SkMap height="h-[calc(100vh-17rem)] min-h-[28rem]" legend={false} />
  </>
);
const AuditRegion = () => (
  <>
    <SkStats />
    <SkFilters controls={3} />
    <div className="space-y-4">{[0, 1, 2, 3].map((i) => <SkCard key={i} lines={3} />)}</div>
  </>
);
const Audit = () => (
  <>
    <SkHeader />
    <SkTabs n={2} pill />
    <AuditRegion />
  </>
);
const Reports = () => (
  <>
    <SkHeader />
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <SkCard fields={4} cols="sm:grid-cols-2 lg:grid-cols-4" className="lg:col-span-2" button />
      <SkCard fields={1} cols="" button />
      <SkCard fields={4} cols="sm:grid-cols-2 lg:grid-cols-4" className="lg:col-span-2" button />
      <SkTable cols={4} rows={4} title className="lg:col-span-2" />
    </div>
  </>
);
const Progress = () => (
  <>
    <SkHeader />
    <SkFilters controls={2} cols="grid-cols-2" width="sm:w-1/2" />
    <SkList rows={8} bar pagination />
  </>
);
const Finance = () => (
  <>
    <SkHeader />
    <SkStats />
    <SkCard lines={2} className="mb-6" />
    <SkFilters controls={4} cols="sm:grid-cols-2 lg:grid-cols-4" />
    <SkTable cols={8} rows={8} footer />
  </>
);
const ContractorsRegion = () => (
  <>
    <div className="mb-4 flex flex-wrap gap-2">{[0, 1, 2, 3, 4].map((i) => <S key={i} className="h-8 w-28 rounded-full" />)}</div>
    <SkTable cols={7} rows={8} />
  </>
);
const Contractors = () => (
  <>
    <SkHeader actions={1} />
    <ContractorsRegion />
  </>
);
const AgenciesRegion = () => <SkTable cols={6} rows={8} />;
const Agencies = () => (
  <>
    <SkHeader actions={1} />
    <AgenciesRegion />
  </>
);
const ActivityRegion = () => <SkList rows={10} dot pagination />;
const Activity = () => (
  <>
    <SkHeader />
    <SkFilters controls={5} cols="sm:grid-cols-[2fr_1fr_1fr_1fr_1fr]" />
    <ActivityRegion />
  </>
);
const UsersRegion = () => <SkTable cols={7} rows={8} pagination />;
const Users = () => (
  <>
    <SkHeader actions={1} />
    <SkTabs n={4} pill className="mb-4" />
    <SkFilters controls={2} cols="sm:grid-cols-[2fr_auto]" />
    <UsersRegion />
  </>
);
const Settings = () => (
  <>
    <SkHeader actions={2} />
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <SkCard fields={3} cols="" />
      <SkCard fields={4} cols="" />
      <SkCard fields={2} cols="" />
    </div>
  </>
);

/* ---------------------------------------------------------------- PACC */
const PaccDashboardRegion = () => (
  <>
    <SkStats />
    <SkCard lines={2} className="mb-6"><S className="mt-4 h-6 w-full rounded-full" /></SkCard>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <SkList rows={5} title />
      <SkList rows={5} title />
    </div>
  </>
);
const PaccDashboard = () => (
  <>
    <SkHeader />
    <PaccDashboardRegion />
  </>
);
const ListRegion = () => <SkList rows={8} pagination />;
const PaccAlerts = () => (
  <>
    <SkHeader />
    <SkFilters controls={1} cols="" width="sm:w-72" />
    <ListRegion />
  </>
);
const PaccInboxRegion = () => (
  <>
    <SkStats />
    <SkFilters controls={1} cols="" width="sm:w-72" />
    <SkTable cols={8} rows={8} />
  </>
);
const PaccInbox = () => (
  <>
    <SkHeader />
    <PaccInboxRegion />
  </>
);
const PaccProjectsRegion = () => <SkTable cols={9} rows={10} />;
const PaccProjects = () => (
  <>
    <SkHeader />
    <SkFilters controls={5} cols="sm:grid-cols-2 lg:grid-cols-5" />
    <PaccProjectsRegion />
  </>
);
const PaccProject = () => (
  <>
    <SkHeader actions={1} back />
    <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <SkCard lines={6} className="lg:col-span-2" />
      <SkCard lines={5} />
    </div>
    <SkCard lines={3} className="mb-6" />
    <SkList rows={3} title className="mb-6" />
    <SkList rows={2} title className="mb-6" />
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <SkTable cols={3} rows={4} title />
      <SkTable cols={3} rows={4} title />
    </div>
  </>
);
const PaccReports = () => (
  <>
    <SkHeader />
    <SkFilters controls={2} cols="grid-cols-2" width="lg:w-2/3" />
    <ListRegion />
  </>
);
const PaccCasesRegion = () => (
  <>
    <SkFilters controls={1} cols="" width="sm:w-72" />
    <SkTable cols={6} rows={8} />
  </>
);
const PaccCases = () => (
  <>
    <SkHeader />
    <PaccCasesRegion />
  </>
);
const PaccCase = () => (
  <>
    <SkHeader actions={2} back />
    <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <SkCard lines={4} />
      <SkCard lines={5} className="lg:col-span-2" />
    </div>
    <div className="space-y-6">
      <SkList rows={3} title />
      <SkList rows={2} title />
      <SkCard lines={4} button />
    </div>
  </>
);
const TableRegion = (cols) => () => <SkTable cols={cols} rows={8} />;
const PaccMembers = () => (
  <>
    <SkHeader actions={1} />
    <SkTable cols={5} rows={6} />
  </>
);
const PaccActivity = () => (
  <>
    <SkHeader />
    <SkFilters controls={3} cols="sm:grid-cols-[2fr_1fr_1fr]" />
    <SkTable cols={5} rows={10} />
  </>
);

/* ---------------------------------------------------------------- sign-in pages (AuthShell: photo panel + form) */
const authForm = (fields, wide = false) =>
  function AuthPage() {
    return (
      <div className="grid min-h-screen grid-cols-1 lg:grid-cols-2">
        <div className="hidden bg-brand-950 lg:block" />
        <div className="flex items-center justify-center bg-white px-4 py-12 sm:px-8">
          <div className={`w-full ${wide ? 'max-w-2xl' : 'max-w-sm'} space-y-5`}>
            <S className="h-12 w-12 rounded-full" />
            <S className="h-7 w-48" />
            <S className="h-4 w-64 max-w-full" />
            <div className={`grid grid-cols-1 gap-4 ${wide ? 'sm:grid-cols-2' : ''}`}>
              {Array.from({ length: fields }, (_, i) => <div key={i} className="space-y-2"><S className="h-3 w-24" /><S className="h-10 w-full rounded-lg" /></div>)}
            </div>
            <S className="h-10 w-full rounded-lg" />
          </div>
        </div>
      </div>
    );
  };
const Login = authForm(2);
const Register = authForm(6, true);
const SetPassword = authForm(2);
const AccountPending = authForm(1);

/* ---------------------------------------------------------------- generic fallback */
const Generic = () => (
  <>
    <SkHeader />
    <SkTable cols={5} rows={8} />
  </>
);
const GenericRegion = () => <SkTable cols={5} rows={8} />;

/** [pattern, { full, region }] — the first match wins. Paths are without query or trailing slash. */
const PAGES = [
  [/^\/login$/, { full: Login, region: Login }],
  [/^\/register$/, { full: Register, region: Register }],
  [/^\/set-password$/, { full: SetPassword, region: SetPassword }],
  [/^\/account-pending$/, { full: AccountPending, region: AccountPending }],
  [/^\/$/, { full: PortalHome, region: PortalHomeRegion }],
  [/^\/projects$/, { full: PublicProjects, region: PublicProjectsRegion }],
  [/^\/map$/, { full: PublicMap, region: () => <SkMap height="h-[calc(100vh-15rem)] min-h-[420px]" /> }],
  [/^\/about$/, { full: About, region: About }],
  [/^\/(app\/|pacc\/)?guide$/, { full: Guide, region: Guide }],
  [/^\/report-status$/, { full: CheckReport, region: CheckReport }],
  [/^\/app$/, { full: StaffDashboard, region: DashboardCharts }],
  [/^\/app\/projects$/, { full: Projects, region: ProjectsRegion }],
  [/^\/app\/projects\/(new|[^/]+\/edit)$/, { full: ProjectForm, region: ProjectForm }],
  [/^\/app\/projects\/[^/]+(\/[^/]+)?$/, 'project'], // any tab (old addresses such as /finance open a tab too)
  [/^\/(app|pacc)\/account$/, { full: Account, region: Account }],
  [/^\/(app|pacc)\/map$/, { full: StaffMap, region: () => <SkMap height="h-[calc(100vh-17rem)] min-h-[28rem]" legend={false} /> }],
  [/^\/app\/audit$/, { full: Audit, region: AuditRegion }],
  [/^\/app\/reports$/, { full: Reports, region: () => <SkTable cols={4} rows={4} /> }],
  [/^\/app\/progress$/, { full: Progress, region: () => <SkList rows={8} bar pagination /> }],
  [/^\/app\/finance$/, { full: Finance, region: Finance }],
  [/^\/app\/contractors$/, { full: Contractors, region: ContractorsRegion }],
  [/^\/app\/agencies$/, { full: Agencies, region: AgenciesRegion }],
  [/^\/app\/activity$/, { full: Activity, region: ActivityRegion }],
  [/^\/app\/users$/, { full: Users, region: UsersRegion }],
  [/^\/app\/settings$/, { full: Settings, region: Settings }],
  [/^\/pacc$/, { full: PaccDashboard, region: PaccDashboardRegion }],
  [/^\/pacc\/alerts$/, { full: PaccAlerts, region: ListRegion }],
  [/^\/pacc\/inbox$/, { full: PaccInbox, region: PaccInboxRegion }],
  [/^\/pacc\/projects$/, { full: PaccProjects, region: PaccProjectsRegion }],
  [/^\/pacc\/projects\/[^/]+$/, { full: PaccProject, region: PaccProject }],
  [/^\/pacc\/reports$/, { full: PaccReports, region: ListRegion }],
  [/^\/pacc\/cases$/, { full: PaccCases, region: PaccCasesRegion }],
  [/^\/pacc\/cases\/[^/]+$/, { full: PaccCase, region: PaccCase }],
  [/^\/pacc\/members$/, { full: PaccMembers, region: TableRegion(5) }],
  [/^\/pacc\/activity$/, { full: PaccActivity, region: TableRegion(5) }],
];

const clean = (pathname = '') => (pathname.split(/[?#]/)[0].replace(/\/+$/, '') || '/');

/**
 * The skeletons of a page: `{ full, region, key }` (components). Unknown pages get a header and a table.
 * A project page's `full` includes its header, badges and tabs; its `region` is the open tab's content.
 */
export function pageSkeleton(pathname = '') {
  const path = clean(pathname);
  for (const [re, entry] of PAGES) {
    if (!re.test(path)) continue;
    if (entry === 'project') {
      const part = path.split('/')[4] || '';
      const tab = TAB_REGIONS[part] ? part : '';
      return { key: `project-${tab || 'overview'}`, full: () => <ProjectPage tab={tab} />, region: projectTab(tab) };
    }
    // the page's skeleton name (data-skeleton, used by the tests)
    return { key: entry.full.name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase(), ...entry };
  }
  return { key: 'generic', full: Generic, region: GenericRegion };
}

export { SkPagination };
