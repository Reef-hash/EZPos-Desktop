import { useState, type FormEvent } from 'react'
import { Button } from '@/shared/components/Button'
import { ConfirmDialog } from '@/shared/components/ConfirmDialog'
import { Input } from '@/shared/components/Input'
import { Modal } from '@/shared/components/Modal'
import { useIpcMutation } from '@/shared/hooks/useIpcQuery'
import { unwrap } from '@/shared/lib/ipc'
import type { Category } from '@/shared/types/api'

const KEYS = [['categories'], ['products']]

export function CategoryModal({ categories, onClose }: { categories: Category[]; onClose: () => void }) {
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)

  const add = useIpcMutation((name: string) => unwrap(window.api.categories.add(name)), KEYS)
  const rename = useIpcMutation((v: { from: string; to: string }) => unwrap(window.api.categories.rename(v.from, v.to)), KEYS)
  const remove = useIpcMutation((name: string) => unwrap(window.api.categories.delete(name)), KEYS)

  function submitAdd(e: FormEvent): void {
    e.preventDefault()
    add.mutate(newName, { onSuccess: () => setNewName('') })
  }

  function submitRename(e: FormEvent): void {
    e.preventDefault()
    if (renaming) rename.mutate(renaming, { onSuccess: () => setRenaming(null) })
  }

  return (
    <>
      <Modal isOpen onClose={onClose} title="Categories" footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
        <form onSubmit={submitAdd} className="mb-4 flex items-end gap-2">
          <div className="flex-1">
            <Input label="New category" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
          </div>
          <Button type="submit" disabled={!newName.trim()} isLoading={add.isPending}>
            Add
          </Button>
        </form>
        <ul className="divide-y divide-neutral-200">
          {categories.map((c) => (
            <li key={c.name} className="flex min-h-12 items-center gap-2 py-1.5 text-sm">
              {renaming?.from === c.name ? (
                <form onSubmit={submitRename} className="flex flex-1 items-center gap-2">
                  <div className="flex-1">
                    <Input aria-label={`New name for ${c.name}`} value={renaming.to} onChange={(e) => setRenaming({ from: c.name, to: e.target.value })} autoFocus />
                  </div>
                  <Button type="submit" size="sm" isLoading={rename.isPending}>
                    Save
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setRenaming(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <>
                  <span className="flex-1 text-neutral-900">{c.name}</span>
                  <span className="text-neutral-500">
                    {c.productCount} product{c.productCount === 1 ? '' : 's'}
                  </span>
                  {c.name !== 'General' && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setRenaming({ from: c.name, to: c.name })}>
                        Rename
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setDeleting(c)}>
                        Delete
                      </Button>
                    </>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </Modal>
      <ConfirmDialog
        isOpen={deleting !== null}
        tone="danger"
        title="Delete category"
        confirmLabel="Delete"
        message={deleting?.productCount ? `Delete '${deleting.name}'? Its ${deleting.productCount} product(s) move to 'General'.` : `Delete '${deleting?.name}'?`}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.name)
          setDeleting(null)
        }}
      />
    </>
  )
}
