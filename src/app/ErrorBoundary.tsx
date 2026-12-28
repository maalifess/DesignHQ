import { Component, type ReactNode } from 'react'
import { ErrorState } from '@/ui'
/** A page that breaks shows a way out instead of a blank screen. Old tabs after a new release reload once. */
export class ErrorBoundary extends Component<{ children: ReactNode; /** Going somewhere else clears the problem. */ at?: string }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidUpdate(before: { at?: string }) { if (before.at !== this.props.at && this.state.error) this.setState({ error: null }) }
  componentDidCatch(error: Error) {
    console.error(error)
    if (/dynamically imported module|Importing a module script/i.test(error.message) && !sessionStorage.getItem('atelier-reloaded')) { sessionStorage.setItem('atelier-reloaded', '1'); location.reload() }
  }
  render() { return this.state.error ? <ErrorState message="This page ran into a problem. Your saved work is safe." retry={() => this.setState({ error: null })} /> : this.props.children }
}
