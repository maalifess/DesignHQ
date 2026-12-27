import { ImageOff } from 'lucide-react'
import { useState } from 'react'
import { publicUrl, thumbPath } from '@/lib/images'
import { cx } from '@/ui'

interface Props { path: string; alt: string; className?: string; eager?: boolean; /** Full size only, for the viewer. */ large?: boolean; /** How wide it is shown, for picking the small or large file. */ sizes?: string; onShape?: (ratio: number) => void }
/** A picture from the public portfolio. Uses the small copy where it is enough, and the full one if the small copy is missing. */
export const PublicImage = (p: Props) => <Shown key={p.path} {...p} />
function Shown({ path, alt, className, eager, large, sizes, onShape }: Props) {
  const full = publicUrl(path), small = publicUrl(thumbPath(path))
  const [step, setStep] = useState<'both' | 'full' | 'missing'>(large || full === small ? 'full' : 'both')
  if (step === 'missing') return <span role="img" aria-label={alt} className={cx('flex min-h-40 items-center justify-center bg-sunk text-ink-2/60', className)}><ImageOff className="size-7" aria-hidden /></span>
  return (
    <img src={full} srcSet={step === 'both' ? `${small} 420w, ${full} 1650w` : undefined} sizes={step === 'both' ? sizes ?? '(min-width: 1024px) 20rem, 50vw' : undefined} alt={alt} draggable={false} decoding="async" loading={eager ? 'eager' : 'lazy'}
      onLoad={(e) => onShape?.(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} onError={() => setStep(step === 'both' ? 'full' : 'missing')} className={className} />
  )
}
