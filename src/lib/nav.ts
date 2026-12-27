import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
/** Links like /patterns?new=1&project=<id> open a page's "new" dialog. Runs once per visit, then tidies the address. */
export function useNewParam(open: (projectId: string | null) => void) {
  const [params, setParams] = useSearchParams()
  const fn = useRef(open); fn.current = open
  const wants = params.get('new') === '1'
  useEffect(() => {
    if (!wants) return
    fn.current(params.get('project'))
    setParams((p) => { p.delete('new'); p.delete('project'); return p }, { replace: true })
  }, [wants]) // eslint-disable-line react-hooks/exhaustive-deps
}
export const useTitle = (title: string) => useEffect(() => { document.title = `${title} | Ariba's Atelier` }, [title])
