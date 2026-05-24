function pad(n) {
  return String(n).padStart(2, '0')
}

function toLocalDT(date) {
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `T${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  )
}

function toUTCDT(date) {
  return date.toISOString().replace(/[-:.]/g, '').slice(0, 15) + 'Z'
}

function escape(str) {
  return str.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
}

export function exportICS(schedule) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Film Scheduler//ZH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ]

  const stamp = toUTCDT(new Date())
  const sortedDates = Object.keys(schedule).sort()

  for (const dateStr of sortedDates) {
    for (const { session, movie } of schedule[dateStr]) {
      const start = new Date(session.datetime)
      const end = new Date(start.getTime() + movie.runtime * 60000)
      lines.push('BEGIN:VEVENT')
      lines.push(`UID:${session.id}@film-scheduler`)
      lines.push(`DTSTAMP:${stamp}`)
      lines.push(`DTSTART:${toLocalDT(start)}`)
      lines.push(`DTEND:${toLocalDT(end)}`)
      lines.push(`SUMMARY:${escape(movie.title)}`)
      if (session.venue) lines.push(`LOCATION:${escape(session.venue)}`)
      lines.push('END:VEVENT')
    }
  }

  lines.push('END:VCALENDAR')

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'film-schedule.ics'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
