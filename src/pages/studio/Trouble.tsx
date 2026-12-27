import { Button } from '@/ui'
/** A quiet error for one part of the page. */
export const Trouble = ({ message, retry }: { message: string; retry: () => unknown }) => (
  <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-bad-soft px-4 py-3"><p className="min-w-0 flex-1 font-medium text-bad">{message}</p><Button size="sm" className="min-h-10" onClick={() => void retry()}>Try again</Button></div>
)
