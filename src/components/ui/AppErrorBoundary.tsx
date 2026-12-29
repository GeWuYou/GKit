import { Component, type ErrorInfo, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { isChunkLoadError } from '../../platform/chunkRecovery.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'
import { StatusPage } from './StatusPage.js'

export interface AppErrorBoundaryFallbackProps {
  error: Error
  reset: () => void
}

export interface AppErrorBoundaryProps {
  children: ReactNode
  title?: string
  retryLabel?: string
  resetKey?: string
  /** Resets the boundary whenever any element in `resetKeys` changes by `Object.is`. */
  resetKeys?: readonly unknown[]
  /** Custom fallback node or render function receiving `{ error, reset }`. */
  fallback?: ReactNode | ((props: AppErrorBoundaryFallbackProps) => ReactNode)
  onError?: (error: Error, info: ErrorInfo) => void
  onReset?: () => void
  className?: string
}

interface BoundaryInnerProps extends AppErrorBoundaryProps {
  defaultTitle: string
  defaultRetryLabel: string
}

interface BoundaryState {
  error: Error | null
}

function areResetKeysChanged(prev?: readonly unknown[], next?: readonly unknown[]): boolean {
  if (!prev && !next) return false
  if (!prev || !next || prev.length !== next.length) return true
  for (let i = 0; i < prev.length; i += 1) {
    if (!Object.is(prev[i], next[i])) return true
  }
  return false
}

class ErrorBoundaryInner extends Component<BoundaryInnerProps, BoundaryState> {
  state: BoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    this.props.onError?.(error, info)
  }

  componentDidUpdate(prevProps: BoundaryInnerProps): void {
    if (!this.state.error) return
    if (prevProps.resetKey !== this.props.resetKey || areResetKeysChanged(prevProps.resetKeys, this.props.resetKeys)) {
      this.reset()
    }
  }

  private readonly reset = () => {
    const currentError = this.state.error
    if (this.props.onReset) {
      this.setState({ error: null })
      this.props.onReset()
      return
    }
    if (currentError && isChunkLoadError(currentError) && typeof window !== 'undefined') {
      window.location.reload()
      return
    }
    this.setState({ error: null })
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children

    if (this.props.fallback !== undefined) {
      return typeof this.props.fallback === 'function'
        ? this.props.fallback({ error: this.state.error, reset: this.reset })
        : this.props.fallback
    }

    return (
      <div className="flex h-full min-h-[16rem] w-full items-center justify-center p-4 sm:p-6">
        <StatusPage
          tone="error"
          title={this.props.title ?? this.props.defaultTitle}
          description={this.state.error.message}
          className={this.props.className}
          primaryAction={
            <Button size="sm" variant="secondary" onClick={this.reset}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{this.props.retryLabel ?? this.props.defaultRetryLabel}</span>
            </Button>
          }
        />
      </div>
    )
  }
}

/**
 * React ErrorBoundary rendering a theme-aware `<StatusPage tone="error" />` or custom fallback
 * with `resetKey` / `resetKeys` auto-recovery support.
 */
export function AppErrorBoundary(props: AppErrorBoundaryProps) {
  const { messages } = useWorkbenchUi()
  return (
    <ErrorBoundaryInner
      {...props}
      defaultTitle={messages.errorBoundary.title}
      defaultRetryLabel={messages.errorBoundary.retry}
    />
  )
}
