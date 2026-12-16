import type { SearchSuggestion } from '@sonara/shared';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Artwork } from '@/components/ui/artwork';
import { cn } from '@/lib/cn';
import { useDebouncedValue } from '@/lib/hooks/use-debounced-value';
import { catalogApi, catalogKeys } from '../catalog/api';

export interface SearchBoxProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (query: string) => void;
  onPick: (s: SearchSuggestion) => void;
  /** Query whose full results are already on screen — suggestions step aside for it. */
  settledQuery?: string;
  autoFocus?: boolean;
}

/** WAI-ARIA combobox with type-ahead suggestions (keyboard: ↑ ↓ Enter Esc). */
export function SearchBox({
  value,
  onChange,
  onSubmit,
  onPick,
  settledQuery,
  autoFocus,
}: SearchBoxProps) {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  /** Arrow Down re-opens suggestions even when results are already showing. */
  const [forced, setForced] = useState(false);
  const q = useDebouncedValue(value.trim(), 150);

  const { data: suggestions = [] } = useQuery({
    queryKey: catalogKeys.suggest(q),
    queryFn: ({ signal }) => catalogApi.suggest(q, signal),
    enabled: open && q.length > 0,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const settled = settledQuery !== undefined && value.trim() === settledQuery.trim();
  const visible = open && value.trim().length > 0 && suggestions.length > 0 && (forced || !settled);

  const choose = (s: SearchSuggestion) => {
    setOpen(false);
    setForced(false);
    setActive(-1);
    onPick(s);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && suggestions.length) {
      e.preventDefault();
      setOpen(true);
      setForced(true);
      setActive((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp' && suggestions.length) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const s = visible && active >= 0 ? suggestions[active] : undefined;
      if (s) choose(s);
      else if (value.trim()) {
        setOpen(false);
        onSubmit(value.trim());
      }
    } else if (e.key === 'Escape') {
      if (visible) {
        e.preventDefault();
        setOpen(false);
        setForced(false);
        setActive(-1);
      } else if (value) {
        e.preventDefault();
        onChange('');
      }
    }
  };

  return (
    <div className="relative w-full max-w-xl">
      <Search
        aria-hidden
        className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted"
      />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-label="What do you want to play?"
        aria-expanded={visible}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={visible && active >= 0 ? `${id}-opt-${active}` : undefined}
        placeholder="What do you want to play?"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setForced(false);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
        className="h-12 w-full rounded-full border border-transparent bg-elevated pl-12 pr-12 text-base text-foreground placeholder:text-muted focus-visible:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          className="absolute right-2 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted can-hover:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X aria-hidden className="size-5" />
        </button>
      )}
      <ul
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!visible}
        className="absolute inset-x-0 top-14 z-30 overflow-hidden rounded-xl bg-elevated p-1 shadow-lift"
      >
        {suggestions.map((s, i) => (
          <li
            key={`${s.type}:${s.id}`}
            id={`${id}-opt-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(s)}
            className={cn(
              'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5',
              i === active ? 'bg-foreground/10' : 'can-hover:hover:bg-foreground/[0.06]',
            )}
          >
            <Artwork
              src={s.imageUrl}
              alt=""
              shape={s.type === 'artist' ? 'round' : 'rounded'}
              className="size-10 shrink-0 rounded-md"
            />
            <span className="min-w-0">
              <span className="block truncate font-medium">{s.label}</span>
              <span className="block truncate text-sm text-muted">
                {s.type === 'track'
                  ? `Song • ${s.sublabel ?? ''}`
                  : s.type === 'album'
                    ? `Album • ${s.sublabel ?? ''}`
                    : s.sublabel}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
