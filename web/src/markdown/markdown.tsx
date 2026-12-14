import { Lexer, type MarkedToken, type Token, type Tokens } from 'marked';
import type { ComponentChildren, JSX } from 'preact';
import { Link } from 'wouter-preact';
import { groupSpecBlocks, type Operation, type SpecNode } from './spec-structure';

/*
 * Markdown → Preact, from marked's lexer tokens. Nothing is ever inserted as HTML:
 * raw HTML in a document is shown as inert text, images are shown as their alt text
 * (the dashboard loads nothing from other hosts), and only http(s) and mailto links
 * leave the dashboard. Each top-level block carries its source line range in
 * `data-lines="start-end"` (1-based, inclusive). With `spec`, requirements, scenarios and
 * delta operation sections are grouped and labeled (see spec-structure.ts). With
 * `annotate`, each top-level block and each item of a top-level list is passed through it
 * with its line range, so the review panel can attach comment buttons.
 */

export interface Heading {
  id: string;
  depth: number;
  text: string;
  line: number;
}

export interface ParsedBlock {
  token: Token;
  start: number;
  end: number;
  /** Set for top-level headings. */
  heading?: Heading;
}

export interface ParsedMarkdown {
  blocks: ParsedBlock[];
  headings: Heading[];
}

/**
 * Where a relative link goes: an in-app route, or null to show the link text only.
 * Called for every link that is not http(s), mailto or `#heading`.
 */
export type LinkResolver = (href: string) => string | null;

/** A source line range, 1-based and inclusive. */
export interface LineRange {
  start: number;
  end: number;
}

/** Wraps a rendered block (or list item content) that covers `range`. */
export type Annotate = (range: LineRange, content: ComponentChildren) => ComponentChildren;

export function parseMarkdown(source: string): ParsedMarkdown {
  const normalized = source.replace(/\r\n?/g, '\n');
  const blocks: ParsedMarkdown['blocks'] = [];
  const headings: Heading[] = [];
  const used = new Map<string, number>();
  let line = 1;
  for (const token of Lexer.lex(normalized, { gfm: true })) {
    const lines = token.raw.replace(/\n+$/, '').split('\n').length;
    const start = line;
    line += token.raw.split('\n').length - 1;
    if (token.type === 'space' || token.type === 'def') continue;
    const block: ParsedBlock = { token, start, end: start + lines - 1 };
    if (token.type === 'heading') {
      const { depth, tokens } = token as Tokens.Heading;
      const text = plainText(tokens);
      block.heading = { id: uniqueSlug(text, used), depth, text, line: start };
      headings.push(block.heading);
    }
    blocks.push(block);
  }
  return { blocks, headings };
}

/** DOM id of a heading: `h-` and a GitHub-style slug, numbered when repeated. */
function uniqueSlug(text: string, used: Map<string, number>): string {
  const slug =
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-') || 'section';
  const count = used.get(slug) ?? 0;
  used.set(slug, count + 1);
  return `h-${count === 0 ? slug : `${slug}-${count}`}`;
}

/** Scrolls to a heading rendered by <Markdown>. */
export function scrollToHeading(id: string): void {
  document.getElementById(id)?.scrollIntoView({ block: 'start' });
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** marked leaves character references in text for an HTML renderer; resolve the common ones. */
function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (name[0] === '#') {
      const code =
        name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : +name.slice(1);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return ENTITIES[name.toLowerCase()] ?? entity;
  });
}

function plainText(tokens: Token[] = []): string {
  return tokens
    .map((token) =>
      'tokens' in token && token.tokens
        ? plainText(token.tokens)
        : token.type === 'html' || token.type === 'checkbox'
          ? ''
          : 'text' in token
            ? decode(String(token.text))
            : '',
    )
    .join('');
}

interface Context {
  resolveLink: LinkResolver;
  headingIds: Map<Token, string>;
  annotate?: Annotate;
}

export function Markdown({
  source,
  parsed = parseMarkdown(source),
  resolveLink = () => null,
  spec = false,
  annotate,
}: {
  source: string;
  parsed?: ParsedMarkdown;
  resolveLink?: LinkResolver;
  /** Group and label requirements, scenarios and delta operations. */
  spec?: boolean;
  annotate?: Annotate;
}) {
  const headingIds = new Map<Token, string>();
  for (const { token, heading } of parsed.blocks) if (heading) headingIds.set(token, heading.id);
  const context: Context = { resolveLink, headingIds, annotate };
  const nodes: SpecNode<ParsedBlock>[] = spec
    ? groupSpecBlocks(parsed.blocks, (block) => block.heading)
    : parsed.blocks.map((block) => ({ kind: 'block', block }));
  return (
    <div class="flex flex-col gap-4 leading-relaxed">
      <Nodes nodes={nodes} context={context} />
    </div>
  );
}

function Nodes({ nodes, context }: { nodes: SpecNode<ParsedBlock>[]; context: Context }) {
  return (
    <>
      {nodes.map((node) =>
        node.kind === 'block' ? (
          <TopBlock key={node.block.start} block={node.block} context={context} />
        ) : (
          <SpecGroup key={node.heading.start} node={node} context={context} />
        ),
      )}
    </>
  );
}

function TopBlock({ block, context }: { block: ParsedBlock; context: Context }) {
  const rendered = (
    <Block
      token={block.token}
      context={context}
      lines={`${block.start}-${block.end}`}
      itemStart={block.start}
    />
  );
  // A list is annotated item by item (see ListItem).
  if (!context.annotate || block.token.type === 'list') return rendered;
  return <>{context.annotate({ start: block.start, end: block.end }, rendered)}</>;
}

/** Line ranges of a list's items: their raw text adds up to the list's, in order. */
function itemRanges(items: Tokens.ListItem[], start: number): LineRange[] {
  let line = start;
  return items.map((item) => {
    const range = { start: line, end: line + item.raw.replace(/\n+$/, '').split('\n').length - 1 };
    line += item.raw.split('\n').length - 1;
    return range;
  });
}

const OPERATION_STYLES: Record<Operation, { label: string; color: string }> = {
  added: {
    label: 'Added',
    color: 'bg-delta-added border-delta-added text-badge-text font-semibold',
  },
  modified: {
    label: 'Modified',
    color: 'bg-delta-modified border-delta-modified text-badge-text font-semibold',
  },
  removed: {
    label: 'Removed',
    color: 'bg-delta-removed border-delta-removed text-badge-text font-semibold',
  },
  renamed: {
    label: 'Renamed',
    color: 'bg-delta-renamed border-delta-renamed text-badge-text font-semibold',
  },
};

function SpecGroup({
  node,
  context,
}: {
  node: Exclude<SpecNode<ParsedBlock>, { kind: 'block' }>;
  context: Context;
}) {
  const heading = <TopBlock block={node.heading} context={context} />;
  const children = <Nodes nodes={node.children} context={context} />;
  if (node.kind === 'operation') {
    const style = OPERATION_STYLES[node.operation];
    const requirements = node.children.filter((child) => child.kind === 'requirement').length;
    return (
      <section
        class="flex flex-col gap-4 border-l-4 border-border pl-4"
        aria-label={`${style.label} requirements`}
        data-operation={node.operation}
      >
        <div class="flex flex-wrap items-center gap-2">
          <span class={`rounded-sm border px-2 text-xs font-semibold uppercase ${style.color}`}>
            {style.label}
          </span>
          {requirements > 0 && (
            <span class="text-sm text-text-muted">
              {requirements} {requirements === 1 ? 'requirement' : 'requirements'}
            </span>
          )}
        </div>
        <div class="flex flex-col gap-4 text-text">
          {heading}
          {children}
        </div>
      </section>
    );
  }
  if (node.kind === 'requirement') {
    return (
      <section
        class="flex flex-col gap-3 rounded-md border border-border border-l-4 border-l-spec-requirement p-3"
        aria-label={`Requirement: ${node.name}`}
        data-requirement={node.name}
      >
        {heading}
        {children}
      </section>
    );
  }
  return (
    <section
      class="flex flex-col gap-2 rounded-md bg-surface-muted p-3"
      aria-label={`Scenario: ${node.name}`}
      data-scenario={node.name}
    >
      <span class="text-xs font-semibold uppercase text-spec-scenario">Scenario</span>
      {heading}
      {children}
    </section>
  );
}

const HEADING_CLASSES = [
  'text-2xl font-semibold',
  'mt-4 border-b border-border pb-1 text-xl font-semibold',
  'mt-2 text-lg font-semibold',
  'font-semibold',
  'font-semibold',
  'font-semibold text-text-muted',
];

function Block({
  token: anyToken,
  context,
  lines,
  itemStart,
}: {
  token: Token;
  context: Context;
  lines?: string;
  /** For a top-level list: its first line, so its items get line ranges. */
  itemStart?: number;
}): JSX.Element | null {
  const token = anyToken as MarkedToken;
  switch (token.type) {
    case 'heading': {
      const Tag = `h${Math.min(Math.max(token.depth, 1), 6)}` as 'h1';
      return (
        <Tag
          id={context.headingIds.get(anyToken)}
          class={`scroll-mt-4 ${HEADING_CLASSES[token.depth - 1] ?? ''}`}
          data-lines={lines}
        >
          <Inline tokens={token.tokens} context={context} />
        </Tag>
      );
    }
    case 'paragraph':
      return (
        <p data-lines={lines}>
          <Inline tokens={token.tokens} context={context} />
        </p>
      );
    case 'text':
      // Text directly in a tight list item.
      return (
        <span data-lines={lines}>
          {token.tokens ? <Inline tokens={token.tokens} context={context} /> : decode(token.text)}
        </span>
      );
    case 'list': {
      const ranges = itemStart === undefined ? [] : itemRanges(token.items, itemStart);
      const items = token.items.map((item, index) => (
        <ListItem key={index} item={item} context={context} range={ranges[index]} />
      ));
      const listClass = `flex flex-col gap-1 pl-6 ${token.ordered ? 'list-decimal' : 'list-disc'}`;
      return token.ordered ? (
        <ol
          class={listClass}
          start={token.start === '' ? undefined : token.start}
          data-lines={lines}
        >
          {items}
        </ol>
      ) : (
        <ul class={listClass} data-lines={lines}>
          {items}
        </ul>
      );
    }
    case 'code':
      return (
        <pre
          class="overflow-x-auto rounded-md bg-surface-muted p-3 text-sm"
          data-lines={lines}
          data-lang={token.lang || undefined}
        >
          <code class="font-mono">{token.text}</code>
        </pre>
      );
    case 'table':
      return (
        <div class="overflow-x-auto" data-lines={lines}>
          <table class="border-collapse text-sm">
            <thead>
              <tr>
                {token.header.map((cell, index) => (
                  <Cell key={index} cell={cell} context={context} />
                ))}
              </tr>
            </thead>
            <tbody>
              {token.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, index) => (
                    <Cell key={index} cell={cell} context={context} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'blockquote':
      return (
        <blockquote
          class="flex flex-col gap-2 border-l-4 border-border pl-4 text-text-muted"
          data-lines={lines}
        >
          <Blocks tokens={token.tokens} context={context} />
        </blockquote>
      );
    case 'hr':
      return <hr class="border-border" data-lines={lines} />;
    case 'html':
      // Shown as written; never parsed or run.
      return (
        <pre class="overflow-x-auto font-mono text-sm text-text-muted" data-lines={lines}>
          {token.text}
        </pre>
      );
    case 'checkbox':
      return <Checkbox checked={token.checked} />;
    case 'space':
    case 'def':
      return null;
    default:
      // Unknown tokens (extensions, future marked versions) fall back to their source text.
      return (
        <p class="whitespace-pre-wrap" data-lines={lines}>
          {anyToken.raw}
        </p>
      );
  }
}

function Blocks({ tokens, context }: { tokens: Token[]; context: Context }) {
  return (
    <>
      {tokens.map((token, index) => (
        <Block key={index} token={token} context={context} />
      ))}
    </>
  );
}

function ListItem({
  item,
  context,
  range,
}: {
  item: Tokens.ListItem;
  context: Context;
  /** Set for items of a top-level list. */
  range?: LineRange;
}) {
  const content = (
    <div class={item.task ? '-ml-6 flex gap-2' : 'flex flex-col gap-1'}>
      {item.task ? (
        <>
          <Checkbox checked={item.checked ?? false} />
          <div class="flex flex-col gap-1">
            <Blocks
              tokens={item.tokens.filter((token) => token.type !== 'checkbox')}
              context={context}
            />
          </div>
        </>
      ) : (
        <Blocks tokens={item.tokens} context={context} />
      )}
    </div>
  );
  return (
    <li
      class={item.task ? 'list-none' : undefined}
      data-task={item.task ? String(item.checked) : undefined}
      data-lines={range ? `${range.start}-${range.end}` : undefined}
    >
      {range && context.annotate ? context.annotate(range, content) : content}
    </li>
  );
}

/** A task checkbox: shows its state and cannot be changed. */
function Checkbox({ checked }: { checked: boolean }) {
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled
      aria-label={checked ? 'Done' : 'Not done'}
      class="mt-1.5 shrink-0"
      onClick={(event) => event.preventDefault()}
    />
  );
}

function Cell({ cell, context }: { cell: Tokens.TableCell; context: Context }) {
  const Tag = cell.header ? 'th' : 'td';
  return (
    <Tag
      class={`border border-border px-2 py-1 ${cell.header ? 'bg-surface-muted font-semibold' : ''}`}
      style={cell.align ? { textAlign: cell.align } : undefined}
    >
      <Inline tokens={cell.tokens} context={context} />
    </Tag>
  );
}

function Inline({ tokens, context }: { tokens: Token[]; context: Context }) {
  return (
    <>
      {tokens.map((anyToken, index) => {
        const token = anyToken as MarkedToken;
        switch (token.type) {
          case 'text':
            return token.tokens ? (
              <Inline key={index} tokens={token.tokens} context={context} />
            ) : (
              decode(token.text)
            );
          case 'escape':
            return token.text;
          case 'strong':
            return (
              <strong key={index} class="font-semibold">
                <Inline tokens={token.tokens} context={context} />
              </strong>
            );
          case 'em':
            return (
              <em key={index}>
                <Inline tokens={token.tokens} context={context} />
              </em>
            );
          case 'del':
            return (
              <del key={index}>
                <Inline tokens={token.tokens} context={context} />
              </del>
            );
          case 'codespan':
            return (
              <code key={index} class="rounded-sm bg-surface-muted px-1 font-mono text-sm">
                {decode(token.text)}
              </code>
            );
          case 'br':
            return <br key={index} />;
          case 'link':
            return (
              <MarkdownLink key={index} href={token.href} title={token.title} context={context}>
                <Inline tokens={token.tokens} context={context} />
              </MarkdownLink>
            );
          case 'image':
            return (
              <span key={index} class="text-text-muted" title={token.href}>
                [image: {token.text || token.href}]
              </span>
            );
          case 'html':
            // Inline tags such as <b> are shown as written.
            return token.text;
          case 'checkbox':
            return <Checkbox key={index} checked={token.checked} />;
          default:
            return anyToken.raw;
        }
      })}
    </>
  );
}

function MarkdownLink({
  href,
  title,
  context,
  children,
}: {
  href: string;
  title?: string | null;
  context: Context;
  children: ComponentChildren;
}) {
  const linkClass = 'text-accent underline';
  if (/^(https?:|mailto:)/i.test(href)) {
    return (
      <a
        href={href}
        title={title ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        class={linkClass}
      >
        {children}
      </a>
    );
  }
  if (href.startsWith('#')) {
    // The URL hash holds the route, so in-page links scroll instead of navigating.
    const id = `h-${decodeSafe(href.slice(1)).toLowerCase()}`;
    return (
      <a
        href={href}
        title={title ?? undefined}
        class={linkClass}
        onClick={(event) => {
          event.preventDefault();
          scrollToHeading(id);
        }}
      >
        {children}
      </a>
    );
  }
  const route = /^[a-z][a-z0-9+.-]*:/i.test(href) ? null : context.resolveLink(href);
  if (route === null) {
    return <span title={href}>{children}</span>;
  }
  return (
    <Link href={route} title={title ?? undefined} class={linkClass}>
      {children}
    </Link>
  );
}

function decodeSafe(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
