import { describe, expect, it } from 'vitest'
import { mostlyEmpty, profilePatch, readProfile } from '../src/lib/profileBackup'
import type { Profile } from '../src/lib/types'

const blank: Profile = {
  id: 'me', created_at: '', updated_at: '', full_name: null, display_name: null, university: null, program: null, bio: null, avatar_path: null, units: 'cm', currency: 'PKR', week_starts_on: 1,
  portfolio_slug: null, portfolio_title: null, portfolio_bio: null, portfolio_email: null, portfolio_instagram: null, portfolio_published: false, onboarded_at: null, about: {},
}
const saved = { ...blank, id: 'her', full_name: 'Ariba Khan', display_name: 'Ariba', bio: 'Kurtas', units: 'in', currency: 'EUR', week_starts_on: 0, portfolio_slug: 'ariba', portfolio_title: 'Work', portfolio_published: true, onboarded_at: '2026-12-01T00:00:00Z', avatar_path: 'avatars/a.webp' }

describe('the profile in a backup', () => {
  it('fills what is empty and replaces units, currency and week start', () => {
    expect(profilePatch(blank, readProfile(saved)!)).toEqual({ full_name: 'Ariba Khan', display_name: 'Ariba', bio: 'Kurtas', units: 'in', currency: 'EUR', week_starts_on: 0, portfolio_slug: 'ariba', portfolio_title: 'Work', avatar_path: 'avatars/a.webp' })
  })
  it('never replaces words that are there now', () => {
    const now = { ...blank, full_name: 'Zoya', display_name: '  ', portfolio_slug: 'zoya', avatar_path: 'avatars/z.webp' }
    expect(profilePatch(now, readProfile({ ...saved, units: 'cm', currency: 'PKR', week_starts_on: 1 })!)).toEqual({ display_name: 'Ariba', bio: 'Kurtas', portfolio_title: 'Work' })
  })
  it('has nothing to do when it is all here already', () => { expect(profilePatch(saved as Profile, readProfile(saved)!)).toEqual({}) })
  it('leaves out who it was, whether the page was public and whether the welcome was done', () => {
    for (const k of ['id', 'portfolio_published', 'onboarded_at', 'created_at']) expect(readProfile(saved)).not.toHaveProperty(k)
  })
  it('takes only values of the right kind', () => {
    expect(readProfile({ full_name: 42, bio: '   ', units: 'parsecs', currency: 'euros', week_starts_on: 9, portfolio_slug: '!!', avatar_path: {} })).toBeNull()
    expect(readProfile({ university: ' Arts ', portfolio_slug: 'Ariba Khan', week_starts_on: 6 })).toEqual({ university: 'Arts', portfolio_slug: 'ariba-khan', week_starts_on: 6 })
    for (const v of [undefined, null, 'x', [], {}]) expect(readProfile(v)).toBeNull()
  })
  it('suggests itself only while the profile here is mostly empty', () => {
    expect(mostlyEmpty(blank)).toBe(true); expect(mostlyEmpty({ ...blank, full_name: 'Zoya', display_name: 'Zoya' })).toBe(true)
    expect(mostlyEmpty({ ...blank, full_name: 'Zoya', display_name: 'Zoya', university: 'Arts' })).toBe(false)
  })
})
