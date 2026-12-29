import { Fragment, useMemo, type ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { AppCodeBlock } from './AppCodeBlock.js'
import { AppHorizontalScroll } from './AppHorizontalScroll.js'
import {
  parseMarkdownAst,
  type MarkdownBlockNode,
  type MarkdownInlineNode,
  type MarkdownTableAlignment,
} from './markdownParser.js'

export {
  parseMarkdownAst,
  parseMarkdownInlines,
  resolveSafeMarkdownHref,
  type MarkdownBlockNode,
  type MarkdownInlineNode,
  type MarkdownTableAlignment,
} from './markdownParser.js'

export interface AppMarkdownProps {
  /** Raw Markdown text rendered strictly via React AST nodes (zero `dangerouslySetInnerHTML`). */
  content: string
  className?: string
}

const ALIGN_CLASS: Record<Exclude<MarkdownTableAlignment, null>, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
}

function renderInlines(nodes: readonly MarkdownInlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`
    switch (node.type) {
      case 'text':
        return <Fragment key={key}>{node.value}</Fragment>
      case 'code':
        return (
          <code
            key={key}
            className="rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--app-fg)]"
          >
            {node.value}
          </code>
        )
      case 'strong':
        return (
          <strong key={key} className="font-semibold text-[var(--app-fg)]">
            {renderInlines(node.children, key)}
          </strong>
        )
      case 'em':
        return <em key={key}>{renderInlines(node.children, key)}</em>
      case 'del':
        return (
          <del key={key} className="text-[var(--app-fg-muted)]">
            {renderInlines(node.children, key)}
          </del>
        )
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target={node.external ? '_blank' : undefined}
            rel={node.external ? 'noopener noreferrer' : undefined}
            className="font-medium text-[var(--app-primary-text)] underline underline-offset-2 hover:opacity-85"
          >
            {renderInlines(node.children, key)}
          </a>
        )
    }
  })
}

function renderHeading(level: 1 | 2 | 3 | 4 | 5 | 6, inlines: readonly MarkdownInlineNode[], key: string): ReactNode {
  const children = renderInlines(inlines, key)
  switch (level) {
    case 1:
      return (
        <h1 key={key} className="m-0 text-xl font-semibold tracking-tight text-[var(--app-fg)]">
          {children}
        </h1>
      )
    case 2:
      return (
        <h2 key={key} className="m-0 text-lg font-semibold tracking-tight text-[var(--app-fg)]">
          {children}
        </h2>
      )
    case 3:
      return (
        <h3 key={key} className="m-0 text-base font-semibold text-[var(--app-fg)]">
          {children}
        </h3>
      )
    case 4:
      return (
        <h4 key={key} className="m-0 text-sm font-semibold text-[var(--app-fg)]">
          {children}
        </h4>
      )
    case 5:
      return (
        <h5 key={key} className="m-0 text-xs font-semibold uppercase tracking-wide text-[var(--app-fg)]">
          {children}
        </h5>
      )
    case 6:
      return (
        <h6 key={key} className="m-0 text-xs font-medium text-[var(--app-fg-muted)]">
          {children}
        </h6>
      )
  }
}

function renderBlocks(blocks: readonly MarkdownBlockNode[], keyPrefix: string): ReactNode[] {
  return blocks.map((block, index) => {
    const key = `${keyPrefix}-${index}`
    switch (block.type) {
      case 'heading':
        return renderHeading(block.level, block.inlines, key)
      case 'paragraph':
        return (
          <p key={key} className="m-0 text-sm leading-relaxed text-[var(--app-fg)]">
            {renderInlines(block.inlines, key)}
          </p>
        )
      case 'list': {
        const ListTag = block.ordered ? 'ol' : 'ul'
        return (
          <ListTag
            key={key}
            className={cn(
              'm-0 space-y-1 pl-5 text-sm leading-relaxed text-[var(--app-fg)]',
              block.ordered ? 'list-decimal' : 'list-disc',
            )}
          >
            {block.items.map((item, itemIdx) => (
              <li key={`${key}-li-${itemIdx}`}>{renderInlines(item, `${key}-li-${itemIdx}`)}</li>
            ))}
          </ListTag>
        )
      }
      case 'code':
        return <AppCodeBlock key={key} code={block.content} label={block.language || undefined} scrollable />
      case 'blockquote':
        return (
          <blockquote
            key={key}
            className="m-0 space-y-2 border-l-2 border-[var(--app-primary-border)] bg-[var(--app-surface-muted)]/45 py-2 pr-3 pl-3.5 text-sm text-[var(--app-fg-muted)] rounded-r-lg"
          >
            {renderBlocks(block.blocks, `${key}-bq`)}
          </blockquote>
        )
      case 'hr':
        return <hr key={key} className="my-3 border-0 border-t border-[var(--app-border)]" />
      case 'table':
        return (
          <AppHorizontalScroll
            key={key}
            className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]"
            trackClassName="p-0"
          >
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)]/60">
                  {block.headers.map((cell, colIdx) => {
                    const align = block.alignments[colIdx]
                    return (
                      <th
                        key={`${key}-th-${colIdx}`}
                        scope="col"
                        className={cn(
                          'px-3 py-2 font-semibold text-[var(--app-fg)]',
                          align ? ALIGN_CLASS[align] : 'text-left',
                        )}
                      >
                        {renderInlines(cell, `${key}-th-${colIdx}`)}
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIdx) => (
                  <tr key={`${key}-tr-${rowIdx}`} className="border-b border-[var(--app-border)] last:border-b-0">
                    {row.map((cell, colIdx) => {
                      const align = block.alignments[colIdx]
                      return (
                        <td
                          key={`${key}-td-${rowIdx}-${colIdx}`}
                          className={cn(
                            'px-3 py-2 text-[var(--app-fg-muted)]',
                            align ? ALIGN_CLASS[align] : 'text-left',
                          )}
                        >
                          {renderInlines(cell, `${key}-td-${rowIdx}-${colIdx}`)}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </AppHorizontalScroll>
        )
    }
  })
}

/**
 * AST-based safe Markdown renderer built strictly with React elements
 * (zero `dangerouslySetInnerHTML`), strict URL protocol allowlisting,
 * fenced code blocks via `<AppCodeBlock>`, and GFM tables.
 */
export function AppMarkdown({ content, className }: AppMarkdownProps) {
  const blocks = useMemo(() => parseMarkdownAst(content), [content])

  return (
    <div data-slot="markdown" className={cn('space-y-3 min-w-0 break-words', className)}>
      {renderBlocks(blocks, 'md')}
    </div>
  )
}
