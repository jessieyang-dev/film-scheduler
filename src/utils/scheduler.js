function bufferMs(venueA, venueB, extra) {
  const same = venueA && venueB && venueA.trim() === venueB.trim()
  return ((same ? 15 : 30) + extra) * 60000
}

function canFit(dayItems, session, movie, extra) {
  const ns = +new Date(session.datetime)
  const ne = ns + movie.runtime * 60000
  for (const item of dayItems) {
    const is = +new Date(item.session.datetime)
    const ie = is + item.movie.runtime * 60000
    const buf = bufferMs(session.venue, item.session.venue, extra)
    // No conflict only if enough gap on one side
    if (!(ne + buf <= is || ns >= ie + buf)) return false
  }
  return true
}

// Returns the date string delta days away from dateStr (timezone-safe)
function adjDate(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, m - 1, d + delta)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

export function generateSchedule(movies, options) {
  const {
    mode = 'all',
    dailyLimitMode = 'single',
    dailyLimit = 3,
    optimization = 'compact',
    extraBuffer = 0,
    dailyLimits = [3, 3, 3, 3, 3, 3, 3],
    avoidConsecutive = false,
    excludeSoldOut = false,
    excludePast = true,
  } = options

  const now = Date.now()

  function getLimit(dateStr) {
    if (dailyLimitMode === 'daily') {
      const dow = new Date(dateStr + 'T12:00:00').getDay()
      return Math.max(0, Number(dailyLimits[dow] ?? 0))
    }
    return Math.max(1, Number(dailyLimit))
  }

  // Most-constrained first: sort by available session count (after sold-out filtering)
  const sorted = [...movies].sort((a, b) => {
    const aLen = excludeSoldOut ? a.sessions.filter(s => !s.soldOut).length : a.sessions.length
    const bLen = excludeSoldOut ? b.sessions.filter(s => !s.soldOut).length : b.sessions.length
    return (aLen || Infinity) - (bLen || Infinity)
  })

  const schedule = {}
  const conflicts = []
  const blocked = new Set() // dates adjacent to scheduled dates, used by avoidConsecutive

  for (const movie of sorted) {
    const available = movie.sessions.filter(s =>
      !(excludeSoldOut && s.soldOut) && !(excludePast && +new Date(s.datetime) < now)
    )

    if (!available.length) {
      if (mode === 'all') {
        const hasSessions = movie.sessions.length > 0
        const allSoldOut = hasSessions && excludeSoldOut && movie.sessions.every(s => s.soldOut)
        const allPast = hasSessions && excludePast && movie.sessions.every(s => +new Date(s.datetime) < now)
        const reason = allSoldOut ? '所有場次均已售罄'
          : allPast ? '所有場次均已過期'
          : '沒有任何可用場次'
        conflicts.push({ movie, reason })
      }
      continue
    }

    const candidates = available
      .map(session => {
        const dateStr = session.datetime.substring(0, 10)
        if (avoidConsecutive && blocked.has(dateStr)) {
          return { session, dateStr, valid: false, count: 0, existing: false }
        }
        const dayItems = schedule[dateStr] || []
        const limit = getLimit(dateStr)
        const valid = dayItems.length < limit && canFit(dayItems, session, movie, extraBuffer)
        return { session, dateStr, valid, count: dayItems.length, existing: dateStr in schedule }
      })
      .filter(c => c.valid)

    if (!candidates.length) {
      if (mode === 'all') {
        const reason = avoidConsecutive
          ? '所有場次與其他場次相鄰'
          : '所有場次均與已排片衝突或超出每日上限'
        conflicts.push({ movie, reason })
      }
      continue
    }

    let chosen
    if (optimization === 'spread') {
      candidates.sort((a, b) =>
        a.count !== b.count ? a.count - b.count : a.dateStr.localeCompare(b.dateStr)
      )
    } else {
      // 'compact': prefer existing days with most sessions, then earliest new day
      candidates.sort((a, b) => {
        if (a.existing !== b.existing) return a.existing ? -1 : 1
        if (a.existing && b.existing && a.count !== b.count) return b.count - a.count
        return a.dateStr.localeCompare(b.dateStr)
      })
    }
    chosen = candidates[0]

    if (!schedule[chosen.dateStr]) schedule[chosen.dateStr] = []
    schedule[chosen.dateStr].push({ session: chosen.session, movie })
    schedule[chosen.dateStr].sort(
      (a, b) => new Date(a.session.datetime) - new Date(b.session.datetime)
    )

    // Block adjacent dates when first movie is placed on this date
    if (avoidConsecutive && schedule[chosen.dateStr].length === 1) {
      blocked.add(adjDate(chosen.dateStr, -1))
      blocked.add(adjDate(chosen.dateStr, +1))
    }
  }

  const totalMovies = Object.values(schedule).reduce((s, d) => s + d.length, 0)
  const totalDays = Object.keys(schedule).length
  return { schedule, conflicts, totalMovies, totalDays }
}

function isDifferentSchedule(a, b) {
  const ids = s => Object.values(s).flat().map(x => x.session.id).sort().join()
  return ids(a) !== ids(b)
}

export function generateTwoSolutions(movies, options) {
  const primary = generateSchedule(movies, options)
  const { excludeSoldOut = false } = options

  // Try to produce an alternative by forcing at least one movie to use a different session.
  // Prefer movies with the most alternative sessions (higher chance of success).
  const scheduled = Object.values(primary.schedule).flat()
  const candidates = scheduled
    .map(({ movie, session }) => ({
      movie,
      usedId: session.id,
      altCount: movie.sessions.filter(s =>
        s.id !== session.id && (!excludeSoldOut || !s.soldOut)
      ).length,
    }))
    .filter(c => c.altCount > 0)
    .sort((a, b) => b.altCount - a.altCount)

  for (const { movie: target, usedId } of candidates) {
    const modified = movies.map(m =>
      m.id === target.id
        ? { ...m, sessions: m.sessions.filter(s => s.id !== usedId) }
        : m
    )
    const alt = generateSchedule(modified, options)
    if (alt.totalMovies === 0) continue
    if (!isDifferentSchedule(primary.schedule, alt.schedule)) continue
    return [primary, alt]
  }

  return [primary]
}
