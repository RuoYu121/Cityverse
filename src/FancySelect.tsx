import {useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

export type SelectOption<T extends string | number = string> = {
  value: T;
  label: string;
  disabled?: boolean;
};

type FancySelectProps<T extends string | number = string> = {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  pill?: boolean;
  searchable?: boolean;
  className?: string;
};

export default function FancySelect<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = '请选择',
  disabled = false,
  compact = false,
  pill = false,
  searchable,
  className = '',
}: FancySelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    above: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const showSearch = searchable ?? options.length >= 12;
  const selectedOption = useMemo(() => options.find(opt => opt.value === value), [options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(opt => opt.label.toLowerCase().includes(q));
  }, [options, query]);

  const updatePosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const desiredMin = options.length >= 10 ? 228 : Math.max(rect.width, 136);
    const width = Math.min(vw - 24, Math.max(rect.width, desiredMin));
    const left = Math.max(12, Math.min(rect.left, vw - width - 12));
    const spaceBelow = vh - rect.bottom - gap - 12;
    const spaceAbove = rect.top - gap - 12;
    const above = spaceBelow < 240 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(280, above ? spaceAbove : spaceBelow));
    const top = above ? rect.top - gap : rect.bottom + gap;
    setCoords({top, left, width, maxHeight, above});
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const selIdx = filtered.findIndex(opt => opt.value === value && !opt.disabled);
    setHighlightIndex(selIdx >= 0 ? selIdx : filtered.findIndex(opt => !opt.disabled));
  }, [open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const raf = requestAnimationFrame(() => {
      if (showSearch) {
        searchRef.current?.focus({preventScroll: true});
      }
      const list = listRef.current;
      const activeEl = list?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (activeEl && list) {
        activeEl.scrollIntoView({block: 'nearest'});
      }
    });

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus({preventScroll: true});
      }
    };
    const onResize = () => updatePosition();
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      updatePosition();
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, showSearch]);

  const moveHighlight = (dir: 1 | -1) => {
    if (!filtered.length) return;
    let idx = highlightIndex;
    for (let step = 0; step < filtered.length; step++) {
      idx = (idx + dir + filtered.length) % filtered.length;
      if (!filtered[idx].disabled) {
        setHighlightIndex(idx);
        const btn = listRef.current?.children[idx] as HTMLElement | undefined;
        btn?.scrollIntoView({block: 'nearest'});
        break;
      }
    }
  };

  const commitOption = (opt: SelectOption<T>) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus({preventScroll: true});
  };

  const handleKeyNav = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveHighlight(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveHighlight(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const candidate = filtered[highlightIndex];
      if (candidate && !candidate.disabled) commitOption(candidate);
    }
  };

  const triggerClasses = [
    'fancy-select-trigger',
    compact ? 'is-compact' : '',
    pill ? 'is-pill' : '',
    open ? 'is-open' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="fancy-select">
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        className={triggerClasses}
        onClick={() => {
          if (!disabled) setOpen(v => !v);
        }}
        onKeyDown={handleKeyNav}
      >
        <span className="fancy-select-value">{selectedOption?.label ?? placeholder}</span>
        <svg className="fancy-select-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            className={`fancy-select-menu${coords.above ? ' is-above' : ''}`}
            style={{
              top: coords.top,
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight,
              transform: coords.above ? 'translateY(-100%)' : undefined,
            }}
            onKeyDown={handleKeyNav}
          >
            {showSearch && (
              <div className="fancy-select-search-wrap">
                <input
                  ref={searchRef}
                  type="search"
                  className="fancy-select-search"
                  placeholder="搜索选项..."
                  aria-label={ariaLabel ? `搜索 ${ariaLabel}` : '搜索选项'}
                  value={query}
                  onChange={e => {
                    setQuery(e.target.value);
                    setHighlightIndex(0);
                  }}
                />
              </div>
            )}
            <div ref={listRef} id={listboxId} role="listbox" aria-label={ariaLabel} className="fancy-select-list">
              {filtered.length === 0 ? (
                <div className="fancy-select-empty">无匹配选项</div>
              ) : (
                filtered.map((opt, idx) => {
                  const selected = opt.value === value;
                  const active = idx === highlightIndex;
                  return (
                    <button
                      key={`${String(opt.value)}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      disabled={opt.disabled}
                      className={`fancy-select-option${selected ? ' is-selected' : ''}${active ? ' is-highlighted' : ''}`}
                      onMouseEnter={() => setHighlightIndex(idx)}
                      onClick={() => commitOption(opt)}
                    >
                      <span className="fancy-select-option-label">{opt.label}</span>
                      {selected && (
                        <svg className="fancy-select-check" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path d="M3.5 8.5l3 3 6-6.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
