import { Card } from '@/shared/components/Card'
import { PageHeader } from '@/shared/components/PageHeader'

interface Props {
  title: string
  phase: string
  /** Parity checklist items from docs/planning/electron-rewrite.md §2, so the scope stays visible. */
  features: string[]
}

export function ModulePlaceholder({ title, phase, features }: Props) {
  return (
    <>
      <PageHeader title={title} subtitle={`Not built yet — scheduled for ${phase}.`} />
      <Card>
        <p className="mb-2 text-sm font-semibold text-neutral-700">Parity checklist</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-neutral-600">
          {features.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </Card>
    </>
  )
}
