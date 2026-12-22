import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { Icon } from '../theme/icons';

/*
 * The "Add dependency" button and its popup (add-work-order D8): a search field over the changes
 * that can be chosen, active ones first because only those hold Implement back. The focus stays
 * in the field; the arrow keys move the highlighted option, Enter chooses it, Escape closes.
 */

/** The popup's width (`w-72`), to open it leftwards when it would pass the section's edge. */
const PANEL_WIDTH = 288;

export function DependencyPicker({
  change,
  choices,
  active,
  onChoose,
}: {
  change: string;
  choices: string[];
  /** Names of the active changes; every other choice is archived. */
  active: string[];
  onChoose: (name: string) => void;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [leftwards, setLeftwards] = useState(false);
  const [text, setText] = useState('');
  const [index, setIndex] = useState(0);

  const query = text.trim().toLowerCase();
  const matches = choices.filter((name) => name.toLowerCase().includes(query));
  const groups = [
    { label: 'Active', names: matches.filter((name) => active.includes(name)) },
    { label: 'Archived', names: matches.filter((name) => !active.includes(name)) },
  ].filter((group) => group.names.length > 0);
  const options = groups.flatMap((group) => group.names);
  // The list can get shorter while open, when a change is archived or removed.
  const current = Math.min(index, options.length - 1);
  const optionId = (name: string) => `${id}-${options.indexOf(name)}`;

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    panel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);
  useEffect(() => {
    if (open) document.getElementById(`${id}-${current}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, id, current]);

  const show = () => {
    const left = button.current?.getBoundingClientRect().left ?? 0;
    const edge = button.current?.closest('section')?.getBoundingClientRect().right ?? Infinity;
    setLeftwards(left + PANEL_WIDTH > edge);
    setText('');
    setIndex(0);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const choose = (name: string | undefined) => {
    if (name === undefined) return;
    close();
    onChoose(name);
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
    // On a narrow screen the popup takes the width of the row, which is then its anchor.
    <div
      class="sm:relative"
      onFocusOut={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-label={`Add a dependency to ${change}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close() : show())}
        class="inline-flex items-center gap-1 rounded-md border border-border-subtle px-2 py-0.5 text-text-muted hover:border-border hover:text-text"
      >
        <Icon name="plus" size={12} />
        Add dependency
      </button>
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={`Add a dependency to ${change}`}
          class={`absolute left-0 top-full z-10 mt-1 w-full overflow-hidden rounded-md border border-border bg-surface shadow-md sm:w-72 ${
            leftwards ? 'sm:left-auto sm:right-0' : ''
          }`}
        >
          <div class="border-b border-border-subtle p-2">
            <input
              ref={input}
              type="search"
              role="combobox"
              // The types require it with this role; the list is the listbox below.
              list={undefined}
              placeholder="Search changes"
              aria-label="Search changes"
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
            aria-label="Changes"
            // A click in the list must not take the focus from the field, which would close it.
            onMouseDown={(event) => event.preventDefault()}
            class="max-h-64 overflow-y-auto py-1"
          >
            {groups.map(({ label, names }) => (
              <div key={label} role="group" aria-label={label}>
                <div aria-hidden="true" class="px-3 py-1 text-xs font-semibold text-text-muted">
                  {label}
                </div>
                {names.map((name) => (
                  <div
                    key={name}
                    id={optionId(name)}
                    role="option"
                    aria-selected={name === options[current]}
                    onMouseMove={() => setIndex(options.indexOf(name))}
                    onClick={() => choose(name)}
                    class={`cursor-pointer break-words px-3 py-1 ${
                      name === options[current] ? 'bg-surface-muted font-medium' : ''
                    }`}
                  >
                    {name}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {options.length === 0 && (
            <p role="status" class="px-3 pb-3 text-text-muted">
              No changes match this search.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
