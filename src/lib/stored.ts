/** One value in the browser's storage that every open tab can watch. Works without storage; it just isn't kept. */
export function stored(key: string) {
  const changed = `${key}-changed`
  return {
    read(): string | null {
      try {
        return localStorage.getItem(key)
      } catch {
        return null
      }
    },
    write(value: string) {
      try {
        localStorage.setItem(key, value)
      } catch {
        return
      }
      dispatchEvent(new Event(changed))
    },
    watch(onChange: () => void) {
      addEventListener(changed, onChange)
      addEventListener('storage', onChange)
      return () => {
        removeEventListener(changed, onChange)
        removeEventListener('storage', onChange)
      }
    },
  }
}
