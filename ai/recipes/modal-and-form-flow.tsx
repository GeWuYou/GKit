/**
 * @recipe-title Modal Form & Confirmation Flow
 * @recipe-summary Combines AppFormDialog, FormField, bounded AppSelect, AppFormValidationFeedback, useConfirm, and useToastActions.
 */
import { useState } from 'react'
import { AppSelect, FormField, Input } from '@gewuyou/gkit-ui/forms'
import { AppFormDialog, useConfirm } from '@gewuyou/gkit-ui/overlays'
import { Button, useToastActions } from '@gewuyou/gkit-ui/primitives'

export function ModalAndFormFlowRecipe() {
  const [open, setOpen] = useState(true)
  const [name, setName] = useState('')
  const [tier, setTier] = useState('standard')
  const [validationError, setValidationError] = useState<string | null>(null)
  const confirm = useConfirm()
  const toast = useToastActions()

  const handleSubmit = async () => {
    if (!name.trim()) {
      setValidationError('Enter a name before saving.')
      return
    }
    setValidationError(null)
    const ok = await confirm({
      title: 'Create workspace',
      description: `Create "${name.trim()}" using the ${tier} tier?`,
    })
    if (!ok) return
    toast.success('Workspace created')
    setOpen(false)
  }

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        Open Form
      </Button>
      <AppFormDialog
        open={open}
        onOpenChange={setOpen}
        title="Create Workspace"
        description="Configure basic settings with explicit validation feedback."
        validationError={validationError}
        validationFieldId="recipe-workspace-name"
        onSubmit={handleSubmit}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </>
        }
      >
        <FormField id="recipe-workspace-name" label="Name" required>
          <Input id="recipe-workspace-name" value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField id="recipe-workspace-tier" label="Tier">
          <AppSelect
            layout="field"
            value={tier}
            onValueChange={setTier}
            options={[
              { value: 'standard', label: 'Standard' },
              { value: 'strict', label: 'Strict' },
            ]}
          />
        </FormField>
      </AppFormDialog>
    </>
  )
}
