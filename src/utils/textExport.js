const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

export function exportScheduleAsText(schedule, movies) {
  const byMovieId = {}
  for (const items of Object.values(schedule)) {
    for (const { session, movie } of items) {
      if (!byMovieId[movie.id]) byMovieId[movie.id] = []
      byMovieId[movie.id].push(session.datetime)
    }
  }
  for (const id in byMovieId) {
    byMovieId[id].sort()
  }

  const lines = []
  for (const movie of movies) {
    const datetimes = byMovieId[movie.id]
    if (!datetimes) continue
    for (const dt of datetimes) {
      const d = new Date(dt)
      const mm = String(d.getMonth() + 1).padStart(2, '0')
      const dd = String(d.getDate()).padStart(2, '0')
      const hh = String(d.getHours()).padStart(2, '0')
      const min = String(d.getMinutes()).padStart(2, '0')
      lines.push(`${movie.title}　${mm}/${dd}（${WEEKDAYS[d.getDay()]}）${hh}:${min}`)
    }
  }
  return lines.join('\n')
}
