import { Link } from 'wouter-preact';

/*
 * Where the page sits: `Changes › add-login › design.md`. Each earlier level links to its
 * page; the last one is the page itself.
 */

export interface Crumb {
  label: string;
  href?: string;
  /** Names, paths and ids are shown in the monospace font. */
  mono?: boolean;
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol class="flex flex-wrap items-center gap-1.5 text-sm text-text-muted">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          const font = item.mono ? 'font-mono' : '';
          return (
            <li key={index} class="flex items-center gap-1.5">
              {index > 0 && <span aria-hidden="true">›</span>}
              {last || !item.href ? (
                <span
                  class={`${font} ${last ? 'text-text' : ''}`}
                  aria-current={last ? 'page' : undefined}
                >
                  {item.label}
                </span>
              ) : (
                <Link href={item.href} class={font}>
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
