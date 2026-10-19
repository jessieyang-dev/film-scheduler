// Section (單元) support for festival JSON.
//
// A festival movie may carry an optional `section` string. Display order comes
// from the festival's top-level `sections` array; anything not listed there is
// appended in the order it appears in `movies`.

export const UNSECTIONED = '__unsectioned__'
export const UNSECTIONED_LABEL = '未分單元'

// Returns [{ key, label, count }] in display order, or [] when no movie in the
// festival has a section — which means the legacy (no dialog) import path.
export function getFestivalSections(festival) {
  if (!festival?.movies) return []
  if (!festival.movies.some(m => m.section)) return []

  const counts = new Map()
  for (const m of festival.movies) {
    const key = m.section || UNSECTIONED
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  const ordered = []
  const seen = new Set()
  for (const name of festival.sections ?? []) {
    if (counts.has(name) && !seen.has(name)) {
      ordered.push(name)
      seen.add(name)
    }
  }
  for (const key of counts.keys()) {
    if (key !== UNSECTIONED && !seen.has(key)) {
      ordered.push(key)
      seen.add(key)
    }
  }
  if (counts.has(UNSECTIONED)) ordered.push(UNSECTIONED)

  return ordered.map(key => ({
    key,
    label: key === UNSECTIONED ? UNSECTIONED_LABEL : key,
    count: counts.get(key),
  }))
}

// Festival movies kept by a section selection, with same-title entries merged
// (a film listed under two sections imports once, with both sets of sessions).
// `selectedSections` null/undefined means no filtering at all.
export function filterFestivalMovies(festival, selectedSections) {
  const allowed = Array.isArray(selectedSections) ? new Set(selectedSections) : null

  const byTitle = new Map()
  for (const fm of festival.movies) {
    if (allowed && !allowed.has(fm.section || UNSECTIONED)) continue
    const existing = byTitle.get(fm.title)
    if (existing) {
      existing.sessions = [...existing.sessions, ...fm.sessions]
    } else {
      byTitle.set(fm.title, { ...fm, sessions: [...fm.sessions] })
    }
  }
  return [...byTitle.values()]
}

// Unique movie count for a section selection (shown on the confirm button).
export function countSelectedMovies(festival, selectedSections) {
  return filterFestivalMovies(festival, selectedSections).length
}
