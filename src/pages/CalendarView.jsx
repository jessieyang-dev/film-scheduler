import { useState, useEffect, useMemo } from 'react'
import { useMovies } from '../hooks/useMovies'
import { usePlans } from '../hooks/usePlans'
import { getMovieColor, getMovieDotColor } from '../utils/colors'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const MONTH_NAMES = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']
const CAL_MODE_KEY = 'film-scheduler-cal-mode'

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function getCalendarDays(year, month) {
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)
  const startPad = firstDay.getDay()
  const days = []
  for (let i = startPad - 1; i >= 0; i--) {
    days.push({ date: new Date(year, month, -i), currentMonth: false })
  }
  for (let i = 1; i <= lastDay.getDate(); i++) {
    days.push({ date: new Date(year, month, i), currentMonth: true })
  }
  const remaining = 42 - days.length
  for (let i = 1; i <= remaining; i++) {
    days.push({ date: new Date(year, month + 1, i), currentMonth: false })
  }
  return days
}

function hasOverlap(sessions) {
  for (let i = 0; i < sessions.length; i++) {
    for (let j = i + 1; j < sessions.length; j++) {
      if (sessions[i].start < sessions[j].end && sessions[j].start < sessions[i].end) return true
    }
  }
  return false
}

function WarningIcon({ className = 'h-3 w-3' }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className={`${className} text-amber-500 shrink-0`} viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
    </svg>
  )
}

export default function CalendarView() {
  const { movies } = useMovies()
  const { plans, applied } = usePlans()
  const today = new Date()

  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth())
  const [selectedDate, setSelectedDate] = useState(null)
  const [calMode, setCalMode] = useState(() =>
    localStorage.getItem(CAL_MODE_KEY) || 'all'
  )

  useEffect(() => { localStorage.setItem(CAL_MODE_KEY, calMode) }, [calMode])

  function handleModeChange(mode) {
    setCalMode(mode)
    setSelectedDate(null)
  }

  // ── Data: all sessions ────────────────────────────────────────────────────

  const movieIndexMap = useMemo(() => {
    const map = {}
    movies.forEach((m, i) => { map[m.id] = i })
    return map
  }, [movies])

  const allSessionsByDate = useMemo(() => {
    const map = {}
    movies.forEach(movie => {
      movie.sessions.forEach(session => {
        const start = new Date(session.datetime)
        const end = new Date(start.getTime() + movie.runtime * 60000)
        const key = dateKey(start)
        if (!map[key]) map[key] = []
        map[key].push({ movie, session, start, end })
      })
    })
    Object.keys(map).forEach(key => { map[key].sort((a, b) => a.start - b.start) })
    return map
  }, [movies])

  // ── Data: applied plan sessions ──────────────────────────────────────────

  const appliedSolution = useMemo(() => {
    if (!applied) return null
    const plan = plans.find(p => p.id === applied.versionId)
    return plan?.solutions[applied.solutionIndex] ?? null
  }, [plans, applied])

  const appliedSessionsByDate = useMemo(() => {
    if (!appliedSolution) return {}
    const map = {}
    for (const [dateStr, items] of Object.entries(appliedSolution.schedule)) {
      map[dateStr] = items.map(({ session, movie }) => ({
        movie,
        session,
        start: new Date(session.datetime),
        end: new Date(new Date(session.datetime).getTime() + movie.runtime * 60000),
      }))
    }
    return map
  }, [appliedSolution])

  // Color map for applied plan: use main movieIndexMap for consistency,
  // fall back to order of appearance in the plan for deleted movies.
  const appliedMovieColorMap = useMemo(() => {
    if (!appliedSolution) return {}
    const map = {}
    let fallbackIdx = 0
    Object.values(appliedSolution.schedule).flat().forEach(({ movie }) => {
      if (!(movie.id in map)) {
        map[movie.id] = movieIndexMap[movie.id] ?? (100 + fallbackIdx++)
      }
    })
    return map
  }, [appliedSolution, movieIndexMap])

  // ── Active display data ───────────────────────────────────────────────────

  const activeSessionsByDate = calMode === 'all' ? allSessionsByDate : appliedSessionsByDate
  const activeColorMap = calMode === 'all' ? movieIndexMap : appliedMovieColorMap

  // Legend movies
  const legendMovies = useMemo(() => {
    if (calMode === 'all') return movies
    if (!appliedSolution) return []
    const seen = new Set()
    const list = []
    Object.values(appliedSolution.schedule).flat().forEach(({ movie }) => {
      if (!seen.has(movie.id)) { seen.add(movie.id); list.push(movie) }
    })
    return list
  }, [calMode, movies, appliedSolution])

  // ── Calendar ──────────────────────────────────────────────────────────────

  const calendarDays = useMemo(() => getCalendarDays(year, month), [year, month])
  const todayKey = dateKey(today)
  const selectedSessions = selectedDate ? (activeSessionsByDate[selectedDate] || []) : []

  function prevMonth() {
    if (month === 0) { setYear(y => y - 1); setMonth(11) } else setMonth(m => m - 1)
    setSelectedDate(null)
  }
  function nextMonth() {
    if (month === 11) { setYear(y => y + 1); setMonth(0) } else setMonth(m => m + 1)
    setSelectedDate(null)
  }

  function formatDetailDate(key) {
    const [y, mo, d] = key.split('-')
    return `${y} 年 ${parseInt(mo)} 月 ${parseInt(d)} 日`
  }

  return (
    <div>
      {/* ── Mode toggle ───────────────────────────────────────────────────── */}
      <div className="flex rounded-lg border border-gray-200 overflow-hidden mb-4 text-sm">
        {[['all', '所有場次'], ['suggested', '建議片單']].map(([v, label]) => (
          <button key={v} type="button" onClick={() => handleModeChange(v)}
            className={`flex-1 py-2 font-medium transition-colors ${
              calMode === v
                ? 'bg-orange-500 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-50'
            }`}>
            {label}
            {v === 'suggested' && applied && (
              <span className="ml-1.5 text-[10px] opacity-80">● 已套用</span>
            )}
          </button>
        ))}
      </div>

      {/* "建議片單" with no applied plan */}
      {calMode === 'suggested' && !appliedSolution && (
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-8 text-center text-sm text-gray-400 mb-4">
          尚未套用任何建議片單
          <p className="text-xs mt-1">請至「排片建議」頁面產生並套用片單</p>
        </div>
      )}

      {/* Applied plan label */}
      {calMode === 'suggested' && appliedSolution && (
        <div className="flex items-center gap-2 mb-3 px-1">
          <span className="text-xs bg-orange-100 text-orange-600 px-2 py-0.5 rounded-full font-medium">
            方案 {appliedSolution.label}
          </span>
          <span className="text-xs text-gray-400">
            {appliedSolution.totalMovies} 部 · {appliedSolution.totalDays} 天
          </span>
        </div>
      )}

      {/* ── Month navigation ──────────────────────────────────────────────── */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-1">
          <button type="button" onClick={prevMonth}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600 text-xl leading-none">
            ‹
          </button>
          <h2 className="text-lg font-semibold text-gray-800 w-32 text-center">
            {year} 年 {MONTH_NAMES[month]}
          </h2>
          <button type="button" onClick={nextMonth}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600 text-xl leading-none">
            ›
          </button>
        </div>
        <button type="button"
          onClick={() => { setYear(today.getFullYear()); setMonth(today.getMonth()); setSelectedDate(null) }}
          className="px-3 py-1.5 text-xs bg-gray-100 text-gray-600 rounded-lg hover:bg-gray-200 transition-colors">
          今天
        </button>
      </div>

      {/* ── Calendar grid ─────────────────────────────────────────────────── */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50">
          {WEEKDAYS.map((d, i) => (
            <div key={d}
              className={`text-center text-xs font-medium py-2 ${
                i === 0 ? 'text-red-400' : i === 6 ? 'text-blue-400' : 'text-gray-500'
              }`}>
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {calendarDays.map(({ date, currentMonth }, idx) => {
            const key = dateKey(date)
            const daySessions = activeSessionsByDate[key] || []
            const overlap = daySessions.length >= 2 && hasOverlap(daySessions)
            const isToday = key === todayKey
            const isSelected = selectedDate === key
            const col = idx % 7

            return (
              <div key={key}
                onClick={() => daySessions.length > 0 && setSelectedDate(isSelected ? null : key)}
                className={[
                  'min-h-[72px] sm:min-h-[88px] p-1 border-b border-r border-gray-100 transition-colors',
                  !currentMonth ? 'bg-gray-50/70' : '',
                  daySessions.length > 0 ? 'cursor-pointer' : '',
                  isSelected ? 'bg-orange-50' : daySessions.length > 0 ? 'hover:bg-orange-50/50' : '',
                ].join(' ')}>

                <div className="flex items-center justify-between mb-0.5">
                  <span className={[
                    'text-xs font-medium w-5 h-5 flex items-center justify-center rounded-full',
                    isToday ? 'bg-orange-500 text-white' :
                      !currentMonth ? 'text-gray-300' :
                      col === 0 ? 'text-red-400' :
                      col === 6 ? 'text-blue-400' : 'text-gray-700',
                  ].join(' ')}>
                    {date.getDate()}
                  </span>
                  {overlap && <WarningIcon />}
                </div>

                <div className="space-y-0.5">
                  {daySessions.slice(0, 3).map(({ movie, session }) => {
                    const color = getMovieColor(activeColorMap[movie.id] ?? 0)
                    return (
                      <div key={session.id}
                        className={`${color.bg} ${color.text} text-[9px] sm:text-[10px] leading-tight px-1 py-0.5 rounded truncate`}>
                        {movie.title}
                      </div>
                    )
                  })}
                  {daySessions.length > 3 && (
                    <div className="text-[9px] text-gray-400 px-1">+{daySessions.length - 3}</div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* ── Legend ────────────────────────────────────────────────────────── */}
      {legendMovies.length > 0 && (
        <div className="mt-4 bg-white rounded-xl shadow-sm border border-gray-200 p-3">
          <p className="text-xs font-medium text-gray-500 mb-2">顏色對照</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {legendMovies.map((movie, idx) => {
              const colorIdx = activeColorMap[movie.id] ?? idx
              return (
                <div key={movie.id} className="flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${getMovieDotColor(colorIdx)}`} />
                  <span className="text-xs text-gray-600 truncate max-w-[120px]">{movie.title}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Day detail panel ──────────────────────────────────────────────── */}
      {selectedDate && selectedSessions.length > 0 && (
        <div className="mt-4 bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <h3 className="font-semibold text-gray-800 text-sm">{formatDetailDate(selectedDate)}</h3>
            <button type="button" onClick={() => setSelectedDate(null)}
              className="text-gray-400 hover:text-gray-600 transition-colors text-lg leading-none">
              ×
            </button>
          </div>
          <div className="p-3 space-y-2">
            {selectedSessions.map(({ movie, session, start, end }) => {
              const dotColor = getMovieDotColor(activeColorMap[movie.id] ?? 0)
              const overlap = selectedSessions.some(
                s => s.session.id !== session.id && start < s.end && s.start < end
              )
              return (
                <div key={session.id}
                  className={`flex items-start gap-3 p-3 rounded-lg ${
                    overlap ? 'bg-amber-50 border border-amber-200' : 'bg-gray-50'
                  }`}>
                  <span className={`w-2.5 h-2.5 rounded-full ${dotColor} shrink-0 mt-1`} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-gray-800 text-sm">{movie.title}</p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {start.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}
                      {' ~ '}
                      {end.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}
                      <span className="text-gray-400 ml-1">（{movie.runtime} 分鐘）</span>
                    </p>
                    {session.venue && <p className="text-xs text-gray-400 mt-0.5">{session.venue}</p>}
                    {overlap && (
                      <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                        <WarningIcon className="h-3 w-3" />
                        與其他場次時間重疊
                      </p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
