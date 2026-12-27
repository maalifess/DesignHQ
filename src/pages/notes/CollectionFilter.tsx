import { useRows } from '@/lib/db'
import { Select } from '@/ui'

export type CollectionChoice = 'all' | 'none' | (string & {})
export const inCollection = (choice: CollectionChoice, id: string | null) => choice === 'all' || (choice === 'none' ? !id : id === choice)
export function CollectionFilter({ value, onChange, className }: { value: CollectionChoice; onChange: (v: CollectionChoice) => void; className?: string }) {
  const { rows } = useRows('projects')
  return <Select aria-label="Filter by collection" value={value} onChange={(e) => onChange(e.target.value)} className={className}><option value="all">All collections</option><option value="none">No collection</option>{rows.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</Select>
}
