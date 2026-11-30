// Interim EZPos wordmark. Final logo/branding is a separate design task; this keeps the shell
// usable and family-consistent with EZOffice (navy tile + amber accent) until then.
import { cn } from '../lib/cn'

export function Logo({ markOnly = false, className }: { markOnly?: boolean; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-600 text-sm font-bold text-white">
        E<span className="text-accent-500">P</span>
      </div>
      {!markOnly && <span className="text-lg font-bold tracking-tight text-neutral-900">EZPos</span>}
    </div>
  )
}
