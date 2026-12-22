/**
 * Folders whose loss would be a disaster: whole drives, Windows, installed programs, and the folders that
 * hold everything a person has. Their contents can be worked on where a tool allows it, never the folders themselves.
 */
const clean = (p: string): string => p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()
const SYSTEM = /^[a-z]:\\(windows|program files|program files \(x86\)|programdata|recovery|\$recycle\.bin|system volume information|boot|efi)(\\|$)/
const HOME = /^[a-z]:\\users(\\[^\\]+(\\(appdata(\\(local|locallow|roaming))?|desktop|documents|downloads|music|pictures|videos|onedrive))?)?$/

export function isGuarded(path: string): boolean {
  const p = clean(path)
  return /^[a-z]:$/.test(p) || /^\\\\[^\\]+(\\[^\\]+)?$/.test(p) || SYSTEM.test(p) || HOME.test(p)
}
/** Where moving loose files about could break programs. Downloads, Desktop and Documents are fine, since tidying them is the point. */
export function isUnsafeToSort(path: string): boolean {
  const p = clean(path)
  return /^[a-z]:$/.test(p) || SYSTEM.test(p) || /^[a-z]:\\users(\\[^\\]+)?$/.test(p) || /^[a-z]:\\users\\[^\\]+\\appdata(\\|$)/.test(p)
}
