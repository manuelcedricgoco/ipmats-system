import { useEffect, useRef, useState } from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { clampMonth, formatDisplayDate, monthInRange, parseIsoDate, toIsoDate, yearsBetween } from '../../lib/dateUtils.js';
import { changeEvent, widthClass } from '../../lib/selectOptions.js';

const monthName = (i, month) => new Date(2000, i, 1).toLocaleDateString('en-PH', { month });
const MONTHS_LONG = Array.from({ length: 12 }, (_, i) => monthName(i, 'long'));
const MONTHS_SHORT = Array.from({ length: 12 }, (_, i) => monthName(i, 'short'));

/**
 * Calendar date picker with the same API as <input type="date">:
 *   value / min / max are 'YYYY-MM-DD'; onChange(e) receives e.target.value.
 */
export default function DatePicker({
  value,
  onChange,
  min,
  max,
  required = false,
  disabled = false,
  className = '',
  id,
  name,
  placeholder = 'Select a date',
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}) {
  const selected = parseIsoDate(value);
  const minDate = parseIsoDate(min);
  const maxDate = parseIsoDate(max);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayAllowed = (!minDate || today >= minDate) && (!maxDate || today <= maxDate);
  const emit = (iso) => onChange?.(changeEvent(iso, name, 'date'));

  return (
    <div className={`relative ${widthClass(className)} ${className}`}>
      <Popover>
        <PopoverButton
          id={id}
          disabled={disabled}
          aria-label={ariaLabel ? `${ariaLabel}${selected ? `: ${formatDisplayDate(selected)}` : ''}` : undefined}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedBy}
          aria-haspopup="dialog"
          className="group relative flex w-full items-center gap-2 rounded-md bg-white py-2 pl-3 pr-3 text-left text-sm text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 transition-[box-shadow] duration-150 hover:ring-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 data-[open]:ring-2 data-[open]:ring-brand-600 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
        >
          <CalendarDays className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-brand-600 group-data-[open]:text-brand-600" aria-hidden />
          <span className={`truncate ${selected ? '' : 'text-slate-400'}`}>{selected ? formatDisplayDate(selected) : placeholder}</span>
        </PopoverButton>
        <PopoverPanel
          anchor="bottom start"
          transition
          focus
          className="z-[1600] rounded-xl border border-slate-200 bg-white p-3 shadow-popover [--anchor-gap:6px] [--anchor-padding:8px] origin-top-left transition duration-150 ease-out data-[closed]:scale-95 data-[closed]:opacity-0"
        >
          {({ close }) => (
            <div className="dpwh-calendar">
              <Calendar
                selected={selected}
                today={today}
                minDate={minDate}
                maxDate={maxDate}
                onPick={(d) => {
                  emit(toIsoDate(d));
                  close();
                }}
              />
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                <button
                  type="button"
                  disabled={!todayAllowed}
                  onClick={() => {
                    emit(toIsoDate(today));
                    close();
                  }}
                  className="rounded-md px-2.5 py-1.5 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Today
                </button>
                {!required && selected && (
                  <button
                    type="button"
                    onClick={() => {
                      emit('');
                      close();
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden /> Clear
                  </button>
                )}
              </div>
            </div>
          )}
        </PopoverPanel>
      </Popover>
      {required && (
        <input tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute bottom-0 left-1/2 h-px w-px opacity-0" required value={value || ''} onChange={() => {}} />
      )}
    </div>
  );
}

/**
 * The calendar inside the popover. The month and year in the header are buttons: each opens a
 * grid (12 months / every allowed year) over the days, and picking one returns to the days.
 * The panel unmounts when the popover closes, so every open starts on the day view.
 */
export function Calendar({ selected, today, minDate, maxDate, onPick }) {
  const startMonth = minDate ?? new Date(2015, 0, 1);
  const endMonth = maxDate ?? new Date(today.getFullYear() + 5, 11, 1);
  const [view, setView] = useState('days'); // 'days' | 'months' | 'years'
  const [month, setMonth] = useState(() => clampMonth(selected ?? today, startMonth, endMonth));
  const y = month.getFullYear();
  const m = month.getMonth();

  const monthBtn = useRef(null);
  const yearBtn = useRef(null);
  const gridRef = useRef(null);
  const lastView = useRef(view);

  // Move focus with the view: into the grid when it opens, back to its header button when it closes.
  useEffect(() => {
    const from = lastView.current;
    lastView.current = view;
    if (from === view) return;
    if (view === 'days') {
      (from === 'months' ? monthBtn : yearBtn).current?.focus();
      return;
    }
    const grid = gridRef.current;
    const target = grid?.querySelector('[tabindex="0"]');
    if (!target) return;
    if (view === 'years') grid.scrollTop = target.offsetTop - grid.clientHeight / 2 + target.offsetHeight / 2;
    target.focus({ preventScroll: true });
  }, [view]);

  const toggle = (v) => setView((cur) => (cur === v ? 'days' : v));
  const goTo = (date) => setMonth(clampMonth(date, startMonth, endMonth));

  // Arrows step a month on the day view and a year on the month view.
  const byYear = view === 'months';
  const prev = byYear ? new Date(y - 1, m, 1) : new Date(y, m - 1, 1);
  const next = byYear ? new Date(y + 1, m, 1) : new Date(y, m + 1, 1);
  const canPrev = byYear ? y > startMonth.getFullYear() : monthInRange(prev.getFullYear(), prev.getMonth(), startMonth, endMonth);
  const canNext = byYear ? y < endMonth.getFullYear() : monthInRange(next.getFullYear(), next.getMonth(), startMonth, endMonth);
  const unit = byYear ? 'year' : 'month';

  const disabledDays = [minDate && { before: minDate }, maxDate && { after: maxDate }].filter(Boolean);

  return (
    <div
      onKeyDown={(e) => {
        // Esc on a month/year grid goes back to the days instead of closing the whole picker.
        if (e.key === 'Escape' && view !== 'days') {
          e.preventDefault();
          e.stopPropagation();
          setView('days');
        }
      }}
    >
      <div className="mb-1 flex h-9 items-center justify-between gap-1">
        <div className="flex items-center gap-0.5">
          <HeaderToggle buttonRef={monthBtn} active={view === 'months'} onClick={() => toggle('months')} label={`Choose month, ${MONTHS_LONG[m]}`}>
            {MONTHS_LONG[m]}
          </HeaderToggle>
          <HeaderToggle buttonRef={yearBtn} active={view === 'years'} onClick={() => toggle('years')} label={`Choose year, ${y}`}>
            {y}
          </HeaderToggle>
        </div>
        {view !== 'years' && (
          <div className="flex items-center">
            <NavButton disabled={!canPrev} onClick={() => goTo(prev)} label={`Previous ${unit}`}>
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </NavButton>
            <NavButton disabled={!canNext} onClick={() => goTo(next)} label={`Next ${unit}`}>
              <ChevronRight className="h-4 w-4" aria-hidden />
            </NavButton>
          </div>
        )}
      </div>

      <div className="relative">
        {/* The day grid stays mounted (hidden) under the month/year grids so the panel never changes size. */}
        <div className={view === 'days' ? '' : 'invisible'}>
          <DayPicker
            mode="single"
            required
            selected={selected ?? undefined}
            month={month}
            onMonthChange={goTo}
            onSelect={(d) => d && onPick(d)}
            startMonth={startMonth}
            endMonth={endMonth}
            disabled={disabledDays}
            hideNavigation
            classNames={{ month_caption: 'sr-only' }}
            showOutsideDays
            fixedWeeks
          />
        </div>

        {view === 'months' && (
          <div
            ref={gridRef}
            role="group"
            aria-label={`Months of ${y}`}
            onKeyDown={(e) => moveFocus(e, 3)}
            className="absolute inset-0 grid animate-scale-in grid-cols-3 grid-rows-4 gap-1.5 bg-white pt-1"
          >
            {MONTHS_SHORT.map((label, i) => (
              <GridCell
                key={label}
                current={i === m}
                today={y === today.getFullYear() && i === today.getMonth()}
                hasValue={selected && selected.getFullYear() === y && selected.getMonth() === i}
                disabled={!monthInRange(y, i, startMonth, endMonth)}
                onClick={() => {
                  goTo(new Date(y, i, 1));
                  setView('days');
                }}
                label={`${MONTHS_LONG[i]} ${y}`}
              >
                {label}
              </GridCell>
            ))}
          </div>
        )}

        {view === 'years' && (
          <div
            ref={gridRef}
            role="group"
            aria-label="Years"
            onKeyDown={(e) => moveFocus(e, 3)}
            className="absolute inset-0 grid animate-scale-in auto-rows-[2.5rem] grid-cols-3 content-start gap-1.5 overflow-y-auto overscroll-contain bg-white p-0.5 pt-1"
          >
            {yearsBetween(startMonth, endMonth).map((yr) => (
              <GridCell
                key={yr}
                current={yr === y}
                today={yr === today.getFullYear()}
                hasValue={selected && selected.getFullYear() === yr}
                onClick={() => {
                  goTo(new Date(yr, m, 1));
                  setView('days');
                }}
              >
                {yr}
              </GridCell>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function HeaderToggle({ buttonRef, active, onClick, label, children }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-expanded={active}
      className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
        active ? 'bg-brand-50 text-brand-800' : 'text-slate-900 hover:bg-slate-100'
      }`}
    >
      {children}
      <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${active ? 'rotate-180 text-brand-700' : 'text-slate-400'}`} aria-hidden />
    </button>
  );
}

function NavButton({ disabled, onClick, label, children }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-brand-700 transition-colors hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

/** One month or year tile. `current` = the one being viewed; `today` gets the amber ring like today's day; a dot marks the saved date. */
function GridCell({ current, today, hasValue, disabled = false, onClick, label, children }) {
  const tone = disabled
    ? 'cursor-not-allowed text-slate-300'
    : current
      ? 'bg-brand-700 font-semibold text-white shadow-sm hover:bg-brand-800'
      : `text-slate-700 hover:bg-brand-50 hover:text-brand-900 ${today ? 'font-bold text-slate-900 ring-1 ring-inset ring-accent-400' : ''}`;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      aria-current={current ? 'true' : undefined}
      tabIndex={current ? 0 : -1}
      className={`relative flex items-center justify-center rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1 ${tone}`}
    >
      {children}
      {hasValue && !current && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-brand-600" aria-hidden />}
    </button>
  );
}

/** Arrow keys move between tiles (skipping disabled ones); `cols` tiles per row. */
function moveFocus(e, cols) {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
  if (!step) return;
  const tiles = [...e.currentTarget.querySelectorAll('button')];
  const at = tiles.indexOf(document.activeElement);
  if (at < 0) return;
  e.preventDefault();
  for (let i = at + step; i >= 0 && i < tiles.length; i += step) {
    if (!tiles[i].disabled) {
      tiles[i].focus();
      tiles[i].scrollIntoView({ block: 'nearest' });
      return;
    }
  }
}
