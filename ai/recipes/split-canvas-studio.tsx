/**
 * @recipe-title Split Canvas Studio with Draft History & Calibrated Surface
 * @recipe-summary Composes AppSplitWorkbenchShell, WorkbenchTabStrip, AppearanceScope calibrated neutral surface, useDraftState, and AppDraftToolbar.
 */
import { useDraftState } from '@gewuyou/gkit-ui/hooks'
import { AppearanceScope, AppDraftToolbar, WorkbenchTabStrip, type WorkbenchTabItem } from '@gewuyou/gkit-ui/primitives'
import { AppSplitWorkbenchShell } from '@gewuyou/gkit-ui/shell'

interface CanvasSpec {
  readonly title: string
  readonly zoom: number
}

const INITIAL_SPEC: CanvasSpec = { title: 'Asset Sheet', zoom: 100 }
const TABS: readonly WorkbenchTabItem[] = [{ id: 'sheet-1', label: 'Asset Sheet', closable: false }]

export function SplitCanvasStudioRecipe() {
  const draft = useDraftState<CanvasSpec>({ source: INITIAL_SPEC, resourceKey: 'sheet-1' })

  return (
    <AppSplitWorkbenchShell
      title="Studio Canvas"
      mainElement="div"
      leftLabel="Layers"
      rightLabel="Inspector"
      toolbar={
        <div className="flex items-center justify-between gap-2 px-3 py-1.5">
          <WorkbenchTabStrip tabs={TABS} activeId="sheet-1" onSelect={() => undefined} />
          <AppDraftToolbar
            status={draft.status}
            isDirty={draft.isDirty}
            canUndo={draft.canUndo}
            canRedo={draft.canRedo}
            onUndo={draft.undo}
            onRedo={draft.redo}
            onSave={() => draft.markSaved()}
            onDiscard={draft.reloadSource}
          />
        </div>
      }
      leftRail={<div className="p-3 text-xs">Layer tree</div>}
      rightInspector={<div className="p-3 text-xs">Zoom: {draft.draft?.zoom ?? 100}%</div>}
    >
      <AppearanceScope surface="calibrated" className="flex h-full items-center justify-center p-4">
        <div className="text-sm font-medium">{draft.draft?.title ?? 'Empty'}</div>
      </AppearanceScope>
    </AppSplitWorkbenchShell>
  )
}
