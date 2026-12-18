import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useApi } from '../api/hooks';
import type { Change, DocumentResponse } from '../api/types';
import {
  docHref,
  docsBase,
  documentList,
  encodePath,
  resolveRelative,
} from '../components/documents';
import {
  Markdown,
  parseMarkdown,
  scrollToHeading,
  type Annotate,
  type LinkResolver,
} from '../markdown/markdown';
import { useScrollAnchor } from '../markdown/scroll-anchor';
import { Breadcrumbs, type Crumb } from '../components/breadcrumbs';
import { DiffView } from '../review/diff-view';
import { useDocumentReview } from './review';

/*
 * The document page: one planning document or main spec rendered, with the change's other
 * documents and the open document's table of contents beside it.
 */

/** A document of an active or archived change; `path` is relative to the change folder. */
export function ChangeDocumentPage({
  id,
  path,
  archived = false,
}: {
  id: string;
  path: string;
  archived?: boolean;
}) {
  const change = useApi<Change>(
    `/api${archived ? '/history' : '/changes'}/${encodeURIComponent(id)}`,
  );
  const folder = `openspec/changes/${archived ? 'archive/' : ''}${id}`;
  const base = docsBase(id, archived);
  const documents = change.data ? documentList(change.data) : [];
  const dir = path.split('/').slice(0, -1).join('/');
  const resolveLink: LinkResolver = (href) => {
    const target = resolveRelative(dir, href);
    return target && /\.(md|ya?ml|json)$/i.test(target) ? `${base}/${encodePath(target)}` : null;
  };

  const View = archived ? DocumentView : ReviewableDocument;
  return (
    <View
      changeId={id}
      file={path}
      projectPath={`${folder}/${path}`}
      resolveLink={resolveLink}
      spec={/^specs\/.+\/spec\.md$/i.test(path)}
      crumbs={[
        archived ? { label: 'History', href: '/history' } : { label: 'Changes', href: '/' },
        { label: change.data?.name ?? id, href: base.slice(0, -'/docs'.length), mono: true },
        { label: path, mono: true },
      ]}
      documents={
        documents.length > 0 && (
          <>
            {[
              { title: 'Documents', entries: documents.filter((document) => !document.other) },
              { title: 'Other files', entries: documents.filter((document) => document.other) },
            ]
              .filter((group) => group.entries.length > 0)
              .map((group) => (
                <nav key={group.title} aria-label={group.title} class="flex flex-col gap-1">
                  <h2 class="text-sm font-semibold text-text-muted">{group.title}</h2>
                  <ul class="flex flex-col gap-1 text-sm">
                    {group.entries.map((document) => {
                      const current = document.path === `${folder}/${path}`;
                      return (
                        <li key={document.path}>
                          <Link
                            href={docHref(base, { path: folder }, document.path)}
                            aria-current={current ? 'page' : undefined}
                            class={current ? 'font-semibold text-accent' : 'text-text-muted'}
                            title={document.path}
                          >
                            {document.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </nav>
              ))}
          </>
        )
      }
    />
  );
}

/** A main spec, by capability id (such as `user-auth` or `identity/sessions`). */
export function SpecDocumentPage({ id }: { id: string }) {
  const resolveLink: LinkResolver = (href) => {
    // Links between specs, such as `../other/spec.md`, stay in the specs tree.
    const target = resolveRelative(id, href);
    const spec = target?.match(/^(.+)\/spec\.md$/);
    return spec ? `/specs/${encodePath(spec[1]!)}` : null;
  };
  return (
    <DocumentView
      projectPath={`openspec/specs/${id}/spec.md`}
      resolveLink={resolveLink}
      spec
      crumbs={[
        { label: 'Specs', href: '/specs' },
        { label: id, mono: true },
      ]}
    />
  );
}

interface DocumentViewProps {
  projectPath: string;
  resolveLink: LinkResolver;
  /** Highlight requirements, scenarios and delta operations. */
  spec?: boolean;
  crumbs: Crumb[];
  documents?: ComponentChildren;
  /** Wraps rendered blocks, for comment buttons. */
  annotate?: Annotate;
  /** Shown above the document, for the review panel. */
  panel?: ComponentChildren;
  /** The document at its last review, offered as a diff against the current version. */
  baseline?: { content: string; label: string };
}

/** A document of an active change, with the review tools. */
function ReviewableDocument({
  changeId,
  file,
  ...props
}: DocumentViewProps & { changeId: string; file: string }) {
  const { annotate, panel, baseline } = useDocumentReview(changeId, file);
  return <DocumentView {...props} annotate={annotate} panel={panel} baseline={baseline} />;
}

function DocumentView({
  projectPath,
  resolveLink,
  crumbs,
  documents,
  spec = false,
  annotate,
  panel,
  baseline,
}: DocumentViewProps & { changeId?: string; file?: string }) {
  const file = useApi<DocumentResponse>(`/api/documents?path=${encodeURIComponent(projectPath)}`);
  const content = file.data?.content;
  const isMarkdown = /\.md$/i.test(projectPath);
  const [view, setView] = useState<'rendered' | 'raw' | 'changes'>('rendered');
  const raw = view === 'raw';
  const parsed = useMemo(
    () => (content !== undefined && isMarkdown ? parseMarkdown(content) : null),
    [content, isMarkdown],
  );
  const body = useRef<HTMLDivElement>(null);
  useScrollAnchor(projectPath, content, body);

  return (
    <div class="flex flex-col gap-4">
      <Breadcrumbs items={crumbs} />
      <div class="grid gap-6 md:grid-cols-[12rem_minmax(0,1fr)]">
        <aside class="flex flex-col gap-6 md:sticky md:top-4 md:self-start">
          {documents}
          {parsed && view === 'rendered' && parsed.headings.length > 0 && (
            <nav aria-label="Contents" class="flex flex-col gap-1">
              <h2 class="text-sm font-semibold text-text-muted">Contents</h2>
              <ul class="flex flex-col gap-1 text-sm">
                {parsed.headings
                  .filter((heading) => heading.depth <= 3)
                  .map((heading) => (
                    <li
                      key={heading.id}
                      style={{ paddingLeft: `${(heading.depth - 1) * 0.75}rem` }}
                    >
                      <a
                        href={`#${heading.id}`}
                        class="text-text-muted"
                        onClick={(event) => {
                          // The URL hash holds the route, so scroll instead of navigating.
                          event.preventDefault();
                          scrollToHeading(heading.id);
                        }}
                      >
                        {heading.text}
                      </a>
                    </li>
                  ))}
              </ul>
            </nav>
          )}
        </aside>

        <article class="flex min-w-0 flex-col gap-4">
          <header class="flex flex-wrap items-center gap-2 border-b border-border pb-2 text-sm">
            <code class="font-mono text-text-muted">{projectPath}</code>
            <div class="ml-auto flex gap-2">
              {isMarkdown && content !== undefined && (
                <button
                  type="button"
                  aria-pressed={raw}
                  onClick={() => setView(raw ? 'rendered' : 'raw')}
                  class={`rounded-md border px-2 py-0.5 ${
                    raw ? 'border-accent bg-accent text-accent-contrast' : 'border-border'
                  }`}
                >
                  Raw markdown
                </button>
              )}
              {baseline && content !== undefined && (
                <button
                  type="button"
                  aria-pressed={view === 'changes'}
                  onClick={() => setView(view === 'changes' ? 'rendered' : 'changes')}
                  class={`rounded-md border px-2 py-0.5 ${
                    view === 'changes'
                      ? 'border-accent bg-accent text-accent-contrast'
                      : 'border-border'
                  }`}
                >
                  Changes since review
                </button>
              )}
              <CopyPath path={projectPath} />
            </div>
          </header>
          {panel}
          <div ref={body}>
            {content === undefined ? (
              file.error ? (
                <p class="text-warning">Could not load this document: {file.error}</p>
              ) : (
                <p class="text-text-muted">Loading…</p>
              )
            ) : view === 'changes' && baseline ? (
              <DiffView before={baseline.content} after={content} label={baseline.label} />
            ) : parsed && !raw ? (
              <Markdown
                source={content}
                parsed={parsed}
                resolveLink={resolveLink}
                spec={spec}
                annotate={annotate}
              />
            ) : (
              <pre
                class="overflow-x-auto whitespace-pre-wrap rounded-md bg-surface-muted p-3 font-mono text-sm"
                aria-label={isMarkdown ? 'Raw markdown' : undefined}
              >
                {content}
              </pre>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}

type CopyState = 'idle' | 'copied' | 'failed';

/** Copies the file's path relative to the project, for pasting into an editor or a prompt. */
function CopyPath({ path }: { path: string }) {
  const [state, setState] = useState<CopyState>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(path);
      setState('copied');
    } catch {
      setState('failed');
    }
  };
  return (
    <button
      type="button"
      onClick={() => void copy()}
      title={`Copy ${path}`}
      class="rounded-md border border-border px-2 py-0.5"
    >
      <span aria-live="polite">
        {state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy' : 'Copy path'}
      </span>
    </button>
  );
}
