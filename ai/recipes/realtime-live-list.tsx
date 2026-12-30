/**
 * @recipe-title Realtime Live List with Anti-Flash Skeleton
 * @recipe-summary Composes LiveRefreshProvider, AppConnectionStatusBadge, useDeferredPending, AppSkeletonSection, Skeleton, and EmptyState.
 */
import { useDeferredPending } from '@gewuyou/gkit-ui/hooks'
import {
  AppConnectionStatusBadge,
  AppSkeletonSection,
  EmptyState,
  Skeleton,
  mapRealtimeStatusToBadge,
} from '@gewuyou/gkit-ui/primitives'
import { LiveRefreshProvider } from '@gewuyou/gkit-ui/realtime'

export interface RealtimeLiveListRecipeProps {
  readonly loading?: boolean
  readonly items?: readonly string[]
}

export function RealtimeLiveListRecipe({ loading = false, items = [] }: RealtimeLiveListRecipeProps) {
  const showSkeleton = useDeferredPending(loading)

  return (
    <LiveRefreshProvider>
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Live Activity</h2>
          <AppConnectionStatusBadge
            status={mapRealtimeStatusToBadge('connected')}
            label="Live"
            tooltip="Connected to realtime event stream"
          />
        </div>

        {loading || showSkeleton ? (
          showSkeleton ? (
            <AppSkeletonSection minHeight="8rem">
              <div className="space-y-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            </AppSkeletonSection>
          ) : (
            <div className="min-h-32" aria-busy="true" />
          )
        ) : items.length === 0 ? (
          <EmptyState title="No recent events" description="Incoming events will appear here automatically." />
        ) : (
          <ul className="space-y-1 text-sm">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
      </div>
    </LiveRefreshProvider>
  )
}
