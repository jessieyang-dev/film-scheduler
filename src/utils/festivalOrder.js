// Explicit ordering for the festival picker dropdown, independent of
// import.meta.glob's (alphabetical-by-filename) iteration order.
//
// Sort key: optional `order` number ascending (missing `order` sorts last),
// then year, then month, then name.
export function compareFestivals(a, b) {
  const ao = typeof a.order === 'number' ? a.order : Infinity
  const bo = typeof b.order === 'number' ? b.order : Infinity
  if (ao !== bo) return ao - bo

  const ay = a.year ?? 0
  const by = b.year ?? 0
  if (ay !== by) return ay - by

  const am = a.month ?? 0
  const bm = b.month ?? 0
  if (am !== bm) return am - bm

  return (a.name ?? '').localeCompare(b.name ?? '', 'zh-Hant')
}

export function sortFestivals(festivals) {
  return [...festivals].sort(compareFestivals)
}
