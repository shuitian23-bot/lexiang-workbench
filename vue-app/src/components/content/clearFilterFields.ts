// Clear only the selected applied condition. Other draft edits stay pending.
export function clearFilterFields<T extends object>(draft: T, applied: T, defaults: Partial<T>, keys: string[]) {
  for (const key of keys as (keyof T)[]) {
    const value = defaults[key] ?? ''
    Object.assign(draft, { [key]: value })
    Object.assign(applied, { [key]: value })
  }
}
