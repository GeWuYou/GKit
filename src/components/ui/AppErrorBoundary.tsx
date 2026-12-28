import { Component, type ErrorInfo, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'
import { StatusPage } from './StatusPage.js'

export interface AppErrorBoundaryProps {
  children: ReactNode
  title?: string
  retryLabel?: string
  resetKey?: string
  onError?: (error: Error, info: ErrorInfo) => void
  className?: string
}

interface BoundaryInnerProps extends AppErrorBoundaryProps {
  defaultTitle: string
  defaultRetryLabel: string
}

interface BoundaryState {
  error: Error | null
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
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null })
    }
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex h-full min-h-[16rem] w-full items-center justify-center p-4 sm:p-6">
        <StatusPage
          tone="error"
          title={this.props.title ?? this.props.defaultTitle}
          description={this.state.error.message}
          className={this.props.className}
          primaryAction={
            <Button size="sm" variant="secondary" onClick={() => this.setState({ error: null })}>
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
 * React ErrorBoundary rendering a theme-aware `<StatusPage tone="error" />` with reset support.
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
