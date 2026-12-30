import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppRootBootstrapRecipe } from '../ai/recipes/app-root-bootstrap.js'
import { ModalAndFormFlowRecipe } from '../ai/recipes/modal-and-form-flow.js'
import { RealtimeLiveListRecipe } from '../ai/recipes/realtime-live-list.js'
import { SplitCanvasStudioRecipe } from '../ai/recipes/split-canvas-studio.js'
import { WorkbenchTablePageRecipe } from '../ai/recipes/workbench-table-page.js'
import { WorkbenchProviders } from '../src/provider/index.js'

describe('Runnable GKit AI Recipes', () => {
  it('renders AppRootBootstrapRecipe cleanly', () => {
    render(<AppRootBootstrapRecipe />)
    expect(screen.getByText('Operations Console')).toBeInTheDocument()
    expect(screen.getByText('Main view content')).toBeInTheDocument()
  })

  it('renders WorkbenchTablePageRecipe cleanly inside WorkbenchProviders', () => {
    render(
      <WorkbenchProviders locale="en">
        <WorkbenchTablePageRecipe />
      </WorkbenchProviders>,
    )
    expect(screen.getByText('Jobs')).toBeInTheDocument()
    expect(screen.getByText('Primary Pipeline')).toBeInTheDocument()
  })

  it('renders ModalAndFormFlowRecipe cleanly inside WorkbenchProviders', () => {
    render(
      <WorkbenchProviders locale="en">
        <ModalAndFormFlowRecipe />
      </WorkbenchProviders>,
    )
    expect(screen.getByText('Create Workspace')).toBeInTheDocument()
  })

  it('renders SplitCanvasStudioRecipe cleanly inside WorkbenchProviders', () => {
    render(
      <WorkbenchProviders locale="en">
        <SplitCanvasStudioRecipe />
      </WorkbenchProviders>,
    )
    expect(screen.getByText('Studio Canvas')).toBeInTheDocument()
    expect(screen.getByText('Zoom: 100%')).toBeInTheDocument()
  })

  it('renders RealtimeLiveListRecipe cleanly inside WorkbenchProviders', () => {
    render(
      <WorkbenchProviders locale="en">
        <RealtimeLiveListRecipe items={['Deployment completed']} />
      </WorkbenchProviders>,
    )
    expect(screen.getByText('Live Activity')).toBeInTheDocument()
    expect(screen.getByText('Deployment completed')).toBeInTheDocument()
  })
})
