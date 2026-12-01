import { Check, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApi } from '../../hooks/useApi.js';

/**
 * Pick one project by searching the server as you type (Project ID or name), so the list is never capped at the first
 * 100 projects (2026-12-02). Shows up to 20 matches; the chosen project stays shown until it is cleared.
 */
export default function ProjectPicker({ value, onChange, id }) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(null);
  const [open, setOpen] = useState(false);

  // wait for a short pause in typing before asking the server
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    if (!value) setChosen(null);
  }, [value]);

  const list = useApi('/projects', { search: query || undefined, pageSize: 20, sort: 'project_code', order: 'asc' }, { select: (r) => r.data, enabled: open || !value });
  const pick = (p) => {
    setChosen(p);
    setText('');
    setOpen(false);
    onChange(p.id, p);
  };

  if (value && chosen) {
    return (
      <div className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm ring-1 ring-brand-200">
        <Check className="h-4 w-4 shrink-0 text-brand-700" aria-hidden />
        <span className="min-w-0 flex-1 truncate"><span className="font-mono font-semibold">{chosen.project_code}</span> – {chosen.name}</span>
        <button type="button" onClick={() => onChange('', null)} className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-800" aria-label="Choose another project">
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
      <input
        id={id}
        type="search"
        value={text}
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Search by Project ID or name…"
        aria-label="Search by Project ID or name"
        className="w-full rounded-lg border-0 py-2 pl-9 pr-3 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-600"
      />
      {open && (
        <ul className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg bg-white py-1 text-sm shadow-lg ring-1 ring-slate-200" role="listbox">
          {list.loading && !list.data && <li className="px-3 py-2 text-slate-500">Searching…</li>}
          {list.data?.length === 0 && <li className="px-3 py-2 text-slate-500">No project matches “{query}”.</li>}
          {(list.data || []).map((p) => (
            <li key={p.id}>
              <button type="button" role="option" aria-selected={p.id === value} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)} className="w-full truncate px-3 py-2 text-left hover:bg-brand-50">
                <span className="font-mono font-semibold">{p.project_code}</span> – {p.name}
              </button>
            </li>
          ))}
          {list.data?.length === 20 && <li className="px-3 py-1.5 text-xs text-slate-400">Showing the first 20 matches. Type more to narrow down.</li>}
        </ul>
      )}
    </div>
  );
}
