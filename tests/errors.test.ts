import { beforeAll, describe, expect, it, vi } from 'vitest'

let explain: (error: unknown) => string
beforeAll(async () => { vi.stubGlobal('location', { hash: '', search: '', pathname: '/' }); ({ explain } = await import('../src/lib/supabase')) })

describe('what people are told when saving fails', () => {
  it('never shows the database’s own words when something is already there', () => {
    expect(explain({ code: '23505', message: 'duplicate key value violates unique constraint "time_entries_one_running_each"' })).toBe('That already exists. Reload the page to see the latest.')
  })
  it('still tells a lost connection, and anything it does not know, as before', () => {
    expect(explain(new TypeError('Failed to fetch'))).toBe("Can't reach the studio. Check your internet connection and try again.")
    expect(explain({ code: '22023', message: 'That code is not right' })).toBe('That code is not right')
  })
})
