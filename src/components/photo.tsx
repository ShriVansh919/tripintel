/* Wikimedia already serves these resized. */
/* eslint-disable @next/next/no-img-element */

/** A photo that fades in. Without one, it leaves a quiet shape in its place. */
export function Photo({ src, alt = '', className = 'thumb' }: { src: string | undefined; alt?: string; className?: string }) {
  return (
    <span className={className}>
      {src && <img src={src} alt={alt} loading="lazy" decoding="async" onLoad={(event) => event.currentTarget.classList.add('loaded')} onError={(event) => event.currentTarget.remove()} />}
    </span>
  )
}
