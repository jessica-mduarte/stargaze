import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { Icon } from '../theme/icons';

/*
 * A button and its popup with a search field over a grouped list: "Add dependency" in the Work
 * order (add-work-order D8) and the model of a lane (add-lane-models D5). The focus stays in the
 * field; the arrow keys move the highlighted option, Enter chooses it, Escape closes.
 */

export interface PickerGroup {
  /** Without it the options stand alone. */
  label?: string;
  options: { value: string; name: string }[];
}

export function SearchPicker({
  label,
  search,
  list,
  icon,
  text: caption,
  groups: all,
  value,
  note,
  wrapper = '',
  popup,
  height = 'max-h-64',
  onOpen,
  onChoose,
}: {
  /** Names the button and its popup. */
  label: string;
  /** Names the search field. */
  search: string;
  /** Names the list; also said when nothing matches. */
  list: string;
  icon: 'plus' | 'chevron-down';
  /** The button's text. */
  text: string;
  groups: PickerGroup[];
  /** The current choice, highlighted when the popup opens. */
  value?: string;
  /** Said under the list. */
  note?: string | undefined;
  /** Classes that place the popup: the wrapper's and its own. */
  wrapper?: string;
  popup: string;
  /** The list's greatest height. */
  height?: string;
  onOpen?: (button: HTMLElement) => void;
  onChoose: (value: string) => void;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [index, setIndex] = useState(0);

  const query = text.trim().toLowerCase();
  const groups = all
    .map((group) => ({
      ...group,
      options: group.options.filter(({ name }) => name.toLowerCase().includes(query)),
    }))
    .filter((group) => group.options.length > 0);
  const options = groups.flatMap((group) => group.options);
  // The list can change while open, when a change is archived or the models arrive.
  const current = Math.min(index, options.length - 1);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    panel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);
  useEffect(() => {
    if (open) document.getElementById(`${id}-${current}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, id, current]);

  const show = () => {
    onOpen?.(button.current!);
    setText('');
    const every = all.flatMap((group) => group.options);
    setIndex(
      Math.max(
        0,
        every.findIndex((option) => option.value === value),
      ),
    );
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const choose = (option: { value: string } | undefined) => {
    if (!option) return;
    close();
    onChoose(option.value);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown') setIndex(Math.min(current + 1, options.length - 1));
    else if (event.key === 'ArrowUp') setIndex(Math.max(current - 1, 0));
    else if (event.key === 'Enter') choose(options[current]);
    else if (event.key === 'Escape') close();
    else return;
    event.preventDefault();
  };

  return (
    <div
      class={wrapper}
      onFocusOut={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close() : show())}
        class="inline-flex max-w-full items-center gap-1 rounded-md border border-border-subtle px-2 py-0.5 text-text-muted hover:border-border hover:text-text"
      >
        {icon === 'plus' && <Icon name="plus" size={12} />}
        <span class="truncate">{caption}</span>
        {icon !== 'plus' && <Icon name={icon} size={12} />}
      </button>
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={label}
          class={`absolute left-0 z-10 overflow-hidden rounded-md border border-border bg-surface shadow-md ${popup}`}
        >
          <div class="border-b border-border-subtle p-2">
            <input
              ref={input}
              type="search"
              role="combobox"
              // The types require it with this role; the list is the listbox below.
              list={undefined}
              placeholder={search}
              aria-label={search}
              aria-autocomplete="list"
              aria-expanded={options.length > 0}
              aria-controls={`${id}-list`}
              aria-activedescendant={current >= 0 ? `${id}-${current}` : undefined}
              autocomplete="off"
              value={text}
              onInput={(event) => {
                setText(event.currentTarget.value);
                setIndex(0);
              }}
              onKeyDown={onKeyDown}
              class="w-full rounded-md border border-border bg-surface px-2 py-1 text-sm"
            />
          </div>
          <div
            id={`${id}-list`}
            role="listbox"
            aria-label={list}
            // A click in the list must not take the focus from the field, which would close it.
            onMouseDown={(event) => event.preventDefault()}
            class={`overflow-y-auto py-1 ${height}`}
          >
            {groups.map(({ label: heading, options: items }) => (
              <div key={heading ?? ''} role="group" aria-label={heading}>
                {heading && (
                  <div aria-hidden="true" class="px-3 py-1 text-xs font-semibold text-text-muted">
                    {heading}
                  </div>
                )}
                {items.map((option) => {
                  const place = options.indexOf(option);
                  return (
                    <div
                      key={option.value}
                      id={`${id}-${place}`}
                      role="option"
                      aria-selected={place === current}
                      onMouseMove={() => setIndex(place)}
                      onClick={() => choose(option)}
                      class={`cursor-pointer break-words px-3 py-1 ${
                        place === current ? 'bg-surface-muted font-medium' : ''
                      }`}
                    >
                      {option.name}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {(note || options.length === 0) && (
            <p role="status" class="px-3 pb-2 text-text-muted">
              {note ?? `No ${list.toLowerCase()} match this search.`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
