import { useMemo } from 'react'
import { useProfile } from './auth'
import { GARMENT_TYPES } from './constants'

/** The garment types that come first in menus, for each answer to "What do you love making?" in the welcome. */
const FAVOURITES: Record<string, string[]> = {
  dresses: ['Dress', 'Skirt'], eastern: ['Kameez', 'Shalwar', 'Dupatta', 'Sari', 'Lehenga'], formal: ['Gown', 'Lehenga', 'Dress'], tailoring: ['Jacket', 'Coat', 'Trousers'],
  separates: ['Shirt', 'Blouse', 'Top', 'Skirt'], knitwear: ['Knitwear'], streetwear: ['Top', 'Trousers', 'Jumpsuit'], accessories: ['Accessory'],
}
export const garmentTypes = (makes: string[] = []) => [...new Set([...makes.flatMap((m) => FAVOURITES[m] ?? []), ...GARMENT_TYPES])]
/** Every garment type, her favourites first. */
export function useGarmentTypes(): string[] {
  const { about: { makes } } = useProfile()
  return useMemo(() => garmentTypes(makes), [makes])
}
