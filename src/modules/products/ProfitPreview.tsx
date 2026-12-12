import { cn } from '@/shared/lib/cn'
import { money } from './status'

/** Margin bands and wording follow the WPF product dialog. */
function verdict(profit: number, margin: number): string {
  if (profit < 0) return `Selling below cost: loss of ${money(-profit)} per unit`
  if (margin < 15) return 'Very tight profit margin'
  if (margin < 40) return 'Healthy profit margin'
  if (margin < 70) return 'Strong profit margin'
  return 'Premium pricing'
}

export function ProfitPreview({ price, cost }: { price: number; cost: number }) {
  if (!(price > 0) || !(cost > 0)) return null
  const profit = price - cost
  const margin = (profit / price) * 100
  const tight = margin < 15

  return (
    <div className={cn('rounded-lg px-4 py-3 text-sm', tight ? 'bg-error-50 text-error-700' : 'bg-success-50 text-success-700')}>
      <p className="font-semibold">
        Profit {money(profit)} · Margin {margin.toFixed(1)}% · Markup {((profit / cost) * 100).toFixed(1)}%
      </p>
      <p>{verdict(profit, margin)}</p>
    </div>
  )
}
