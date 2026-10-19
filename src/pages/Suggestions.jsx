import { useState, useEffect, useMemo, useRef } from 'react'
import { useMovies } from '../hooks/useMovies'
import { usePlans } from '../hooks/usePlans'
import { useSchedulerSettings, DEFAULTS as SETTINGS_DEFAULTS } from '../hooks/useSchedulerSettings'
import { generateTwoSolutions } from '../utils/scheduler'
import { exportICS } from '../utils/icsExport'
import { exportScheduleAsText } from '../utils/textExport'
import { getMovieColor, getMovieDotColor } from '../utils/colors'

// ─── Constants ────────────────────────────────────────────────────────────────

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] // indexed by getDay()
const MONTH_NAMES = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']
// Mon→Sun display order for per-day limit UI (getDay() indices)
const DAILY_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0]
const DEFAULT_DAILY_LIMITS = [3, 3, 3, 3, 3, 3, 3]
const pad = n => String(n).padStart(2, '0')

// ─── Calendar helpers ─────────────────────────────────────────────────────────

function dateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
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

function venueKey(venue) {
  return (venue || '').trim() || '未指定'
}

// ─── Schedule helpers ─────────────────────────────────────────────────────────

function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
}
function fmtEnd(iso, runtime) {
  return new Date(new Date(iso).getTime() + runtime * 60000)
    .toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
}
function fmtDateHeader(dateStr) {
  const d = new Date(dateStr + 'T12:00:00')
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEKDAYS[d.getDay()]}）`
}
function fmtDetailDate(key) {
  const [y, mo, d] = key.split('-')
  return `${y} 年 ${parseInt(mo)} 月 ${parseInt(d)} 日`
}

function serializeSolution(result) {
  const schedule = {}
  for (const [date, items] of Object.entries(result.schedule)) {
    schedule[date] = items.map(({ session, movie }) => ({
      session: { id: session.id, datetime: session.datetime, venue: session.venue || '', soldOut: !!session.soldOut },
      movie: { id: movie.id, title: movie.title, runtime: movie.runtime },
    }))
  }
  return {
    schedule,
    totalMovies: result.totalMovies,
    totalDays: result.totalDays,
    conflicts: result.conflicts.map(({ movie, reason }) => ({ title: movie.title, reason })),
  }
}

// ─── UI atoms ─────────────────────────────────────────────────────────────────

function ToggleGroup({ value, onChange, options }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([v, label]) => (
        <button key={v} type="button" onClick={() => onChange(v)}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
            value === v ? 'bg-orange-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}>
          {label}
        </button>
      ))}
    </div>
  )
}

function NumInput({ value, onChange, min = 1, max = 20 }) {
  const [inputVal, setInputVal] = useState(String(value))
  useEffect(() => { setInputVal(String(value)) }, [value])
  return (
    <input type="number" min={min} max={max} value={inputVal}
      onChange={e => {
        setInputVal(e.target.value)
        const n = Number(e.target.value)
        if (e.target.value !== '' && !isNaN(n))
          onChange(Math.max(min, Math.min(max, n)))
      }}
      onBlur={() => {
        const n = Number(inputVal)
        const clamped = (inputVal === '' || isNaN(n)) ? min : Math.max(min, Math.min(max, n))
        setInputVal(String(clamped))
        onChange(clamped)
      }}
      className="w-16 px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-center focus:outline-none focus:ring-2 focus:ring-orange-400"
    />
  )
}

function WarnIcon({ sm }) {
  const cls = sm ? 'h-3.5 w-3.5' : 'h-4 w-4'
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className={`${cls} text-amber-500 shrink-0 mt-0.5`} viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
    </svg>
  )
}

function CalWarnIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3 text-amber-500 shrink-0" viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
    </svg>
  )
}

function IcsIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  )
}

function ClipboardIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3" />
    </svg>
  )
}

// ─── Solution detail (full schedule) ─────────────────────────────────────────

function SolutionDetail({ solution, isApplied, onApply, onExport, onTextExport, textCopied, movieIndexMap }) {
  const sortedDates = Object.keys(solution.schedule).sort()
  return (
    <div>
      <div className="p-4 flex items-center justify-between flex-wrap gap-3 border-b border-gray-100">
        <div className="flex gap-5">
          {[
            [solution.totalMovies, '部電影'],
            [solution.totalDays, '天'],
            ...(solution.totalDays > 0
              ? [[(solution.totalMovies / solution.totalDays).toFixed(1), '部 / 天']]
              : []),
          ].map(([v, label]) => (
            <div key={label} className="text-center">
              <p className="text-2xl font-bold text-orange-500">{v}</p>
              <p className="text-xs text-gray-500">{label}</p>
            </div>
          ))}
        </div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" onClick={onApply}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              isApplied ? 'bg-orange-500 text-white cursor-default' : 'bg-orange-50 text-orange-600 hover:bg-orange-100'
            }`}>
            {isApplied ? '● 套用中' : '套用到月曆'}
          </button>
          {isApplied && (
            <>
              <button type="button" onClick={onExport}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-800 text-white rounded-lg text-sm font-medium hover:bg-gray-900 transition-colors">
                <IcsIcon />匯出 .ics
              </button>
              <button type="button" onClick={onTextExport}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-200 transition-colors">
                <ClipboardIcon />{textCopied ? '已複製！' : '匯出純文字'}
              </button>
            </>
          )}
        </div>
      </div>

      {solution.conflicts.length > 0 && (
        <div className="mx-4 mt-3 bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1.5">
          <p className="text-xs font-semibold text-amber-700">無法排入（{solution.conflicts.length} 部）</p>
          {solution.conflicts.map((c, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <WarnIcon sm />
              <span className="text-xs text-gray-700">{c.title}</span>
              <span className="text-xs text-gray-400 ml-1">{c.reason}</span>
            </div>
          ))}
        </div>
      )}

      {sortedDates.length === 0 ? (
        <p className="text-center text-sm text-gray-400 py-8">沒有可排入的場次</p>
      ) : (
        <div className="p-3 space-y-3">
          {sortedDates.map(dateStr => (
            <div key={dateStr} className="bg-gray-50 rounded-lg overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 border-b border-gray-100">
                <p className="text-xs font-semibold text-gray-600">{fmtDateHeader(dateStr)}</p>
                <span className="text-xs text-gray-400">{solution.schedule[dateStr].length} 部</span>
              </div>
              <div className="p-2 space-y-1.5">
                {solution.schedule[dateStr].map(({ session, movie }) => (
                  <div key={session.id} className="flex items-start gap-2.5 px-1">
                    <span className={`w-2 h-2 rounded-full ${getMovieDotColor(movieIndexMap?.[movie.id] ?? 0)} shrink-0 mt-1.5`} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-medium text-gray-800">{movie.title}</p>
                        {session.soldOut && <span className="text-[10px] bg-gray-100 text-gray-400 border border-gray-200 px-1.5 py-0.5 rounded shrink-0">售罄</span>}
                      </div>
                      <p className="text-xs text-gray-500">
                        {fmtTime(session.datetime)} ~ {fmtEnd(session.datetime, movie.runtime)}
                        <span className="text-gray-400 ml-1">（{movie.runtime} 分）</span>
                      </p>
                      {session.venue && <p className="text-xs text-gray-400">{session.venue}</p>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Saved plan card ──────────────────────────────────────────────────────────

function PlanVersionCard({ plan, isCurrent, expanded, applied, onToggle, onApply, onDelete, onExport }) {
  return (
    <div className={`bg-white rounded-xl shadow-sm border overflow-hidden mb-3 ${isCurrent ? 'border-orange-200' : 'border-gray-200'}`}>
      <div className="flex items-start justify-between px-4 py-3">
        <button type="button" onClick={onToggle} className="flex items-start gap-2 flex-1 text-left min-w-0">
          <span className={`text-gray-400 text-sm mt-0.5 shrink-0 transition-transform duration-150 ${expanded ? 'rotate-90' : ''}`}>›</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-medium text-gray-700">{plan.name}</span>
              {isCurrent && <span className="text-xs bg-orange-100 text-orange-600 px-1.5 py-0.5 rounded shrink-0">最新</span>}
            </div>
            <p className="text-xs text-gray-400 mt-0.5 truncate">{formatSettingsSummary(plan.settings)}</p>
          </div>
        </button>
        <button type="button" onClick={onDelete}
          className="text-xs text-red-400 hover:text-red-600 transition-colors ml-3 mt-0.5 shrink-0">刪除</button>
      </div>

      {expanded && (
        <div className="border-t border-gray-100 divide-y divide-gray-50">
          {plan.solutions.map((sol, i) => {
            const isApplied = applied?.versionId === plan.id && applied?.solutionIndex === i
            const conflictCount = sol.conflicts?.length ?? 0
            return (
              <div key={sol.label}
                onClick={() => onApply(plan.id, i)}
                className={`flex items-center justify-between px-4 py-2.5 gap-3 cursor-pointer transition-colors select-none ${
                  isApplied ? 'bg-orange-50' : 'hover:bg-gray-50'
                }`}>
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className={`text-xs font-bold w-10 shrink-0 ${isApplied ? 'text-orange-500' : 'text-gray-500'}`}>
                    方案 {sol.label}
                  </span>
                  <span className={`text-sm whitespace-nowrap ${isApplied ? 'text-orange-700' : 'text-gray-700'}`}>
                    {sol.totalDays} 天 · {sol.totalMovies} 部
                    {conflictCount > 0 && <span className="text-amber-500 ml-1">({conflictCount} 未排)</span>}
                  </span>
                  {isApplied && (
                    <span className="text-xs bg-orange-500 text-white px-1.5 py-0.5 rounded-full shrink-0 font-medium">套用中</span>
                  )}
                </div>
                {isApplied && (
                  <button type="button"
                    onClick={e => { e.stopPropagation(); onExport(i) }}
                    className="flex items-center gap-1 text-xs px-2.5 py-1.5 bg-gray-800 text-white rounded-lg hover:bg-gray-900 transition-colors shrink-0">
                    <IcsIcon />匯出
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Settings helpers ─────────────────────────────────────────────────────────

const SETTINGS_KEYS = ['mode', 'limitMode', 'dailyLimit', 'optimization', 'extraBuffer', 'avoidConsecutive', 'excludeSoldOut', 'excludePast']
// Boolean fields with their defaults — used to normalize undefined in old plans
const BOOL_DEFAULTS = { avoidConsecutive: false, excludeSoldOut: false, excludePast: true }

function settingsEqual(a, b) {
  if (!a || !b) return false
  const normalize = (obj, k) => k in BOOL_DEFAULTS ? (obj[k] ?? BOOL_DEFAULTS[k]) : obj[k]
  if (!SETTINGS_KEYS.every(k => normalize(a, k) === normalize(b, k))) return false
  const idsA = [...(a.excludedIds || [])].sort()
  const idsB = [...(b.excludedIds || [])].sort()
  if (idsA.length !== idsB.length || !idsA.every((v, i) => v === idsB[i])) return false
  const limA = a.dailyLimits || DEFAULT_DAILY_LIMITS
  const limB = b.dailyLimits || DEFAULT_DAILY_LIMITS
  return limA.every((v, i) => v === limB[i])
}

function formatSettingsSummary(s) {
  if (!s) return '（無條件記錄）'
  const parts = []
  parts.push(s.mode === 'all' ? '每部都看' : '自由選片')
  if (s.limitMode === 'daily') {
    const lims = s.dailyLimits || DEFAULT_DAILY_LIMITS
    parts.push(DAILY_DISPLAY_ORDER.map(i => `${WEEKDAYS[i]}${lims[i]}`).join('・'))
  } else {
    parts.push(`每天${s.dailyLimit}部`)
  }
  parts.push(s.optimization === 'compact' ? '減少出門天數' : '平均分散')
  if (s.avoidConsecutive) parts.push('避免連續出門')
  if (s.extraBuffer > 0) parts.push(`休息${s.extraBuffer}分`)
  if (s.excludeSoldOut) parts.push('排除售罄')
  if (s.excludePast === false) parts.push('含過期場次')
  return parts.join('・')
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function Suggestions() {
  const { movies } = useMovies()
  const { settings, updateSettings } = useSchedulerSettings()
  const { plans, applied, addPlan, deletePlan, applyPlan, clearApplied } = usePlans()

  const today = new Date()

  // ── Movie data ────────────────────────────────────────────────────────────

  const schedulable = useMemo(() => movies.filter(m => m.sessions.length > 0), [movies])
  const movieIndexMap = useMemo(() => {
    const map = {}
    movies.forEach((m, i) => { map[m.id] = i })
    return map
  }, [movies])
  const excludedIds = useMemo(() => new Set(settings.excludedIds || []), [settings.excludedIds])

  // ── Calendar state ────────────────────────────────────────────────────────

  const [calYear, setCalYear] = useState(today.getFullYear())
  const [calMonth, setCalMonth] = useState(today.getMonth())
  const [selectedDate, setSelectedDate] = useState(null)
  const [colorMode, setColorMode] = useState(() =>
    localStorage.getItem('film-scheduler-color-mode') || 'movie'
  )
  useEffect(() => { localStorage.setItem('film-scheduler-color-mode', colorMode) }, [colorMode])

  // ── Applied plan data ─────────────────────────────────────────────────────

  const appliedSolution = useMemo(() => {
    if (!applied) return null
    const plan = plans.find(p => p.id === applied.versionId)
    return plan?.solutions[applied.solutionIndex] ?? null
  }, [plans, applied])

  const appliedPlan = useMemo(
    () => plans.find(p => p.id === applied?.versionId) ?? null,
    [plans, applied]
  )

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
    // Debug ②-a: show the session date keys produced from localStorage movies
    const keys = Object.keys(map).sort()
    if (keys.length > 0) {
      console.log(`[allSessionsByDate] 共 ${keys.length} 個有場次的日期，前5個：${keys.slice(0, 5).join(', ')}`)
    }
    return map
  }, [movies])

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

  const appliedMovieColorMap = useMemo(() => {
    if (!appliedSolution) return {}
    const map = {}
    let fb = 0
    Object.values(appliedSolution.schedule).flat().forEach(({ movie }) => {
      if (!(movie.id in map)) map[movie.id] = movieIndexMap[movie.id] ?? (100 + fb++)
    })
    return map
  }, [appliedSolution, movieIndexMap])

  const activeSessionsByDate = appliedSolution ? appliedSessionsByDate : allSessionsByDate
  const activeColorMap = appliedSolution ? appliedMovieColorMap : movieIndexMap

  // Venue color data (computed from active sessions)
  const venueColorData = useMemo(() => {
    if (colorMode !== 'venue') return { map: {}, items: [] }
    const map = {}
    let idx = 0
    Object.values(activeSessionsByDate).flat().forEach(({ session }) => {
      const key = venueKey(session.venue)
      if (!(key in map)) map[key] = idx++
    })
    const items = Object.entries(map).map(([name, colorIdx]) => ({ name, colorIdx }))
    return { map, items }
  }, [colorMode, activeSessionsByDate])

  const legendMovies = useMemo(() => {
    if (!appliedSolution) return movies
    const seen = new Set()
    const list = []
    Object.values(appliedSolution.schedule).flat().forEach(({ movie }) => {
      if (!seen.has(movie.id)) { seen.add(movie.id); list.push(movie) }
    })
    return list
  }, [appliedSolution, movies])

  const calendarDays = useMemo(() => getCalendarDays(calYear, calMonth), [calYear, calMonth])
  const todayKey = dateKey(today)
  const selectedSessions = selectedDate ? (activeSessionsByDate[selectedDate] || []) : []

  // Debug ②-b: compare current calendar view against session dates
  useEffect(() => {
    const sessionKeys = Object.keys(activeSessionsByDate).sort()
    if (!sessionKeys.length) return
    const calKeys = new Set(calendarDays.map(({ date }) => dateKey(date)))
    const visible = sessionKeys.filter(k => calKeys.has(k))
    console.log(
      `[Calendar Debug] 目前顯示 ${calYear}/${calMonth + 1}，` +
      `session 日期（前3）：[${sessionKeys.slice(0, 3).join(', ')}]，` +
      `在檢視範圍內：${visible.length} 筆${visible.length === 0 ? '  ← 這就是問題！' : ''}`
    )
  }, [activeSessionsByDate, calendarDays, calYear, calMonth])

  // Fix ③: auto-navigate to earliest session month when current view is empty
  const calendarDaysRef = useRef(calendarDays)
  useEffect(() => { calendarDaysRef.current = calendarDays })

  useEffect(() => {
    const sorted = Object.keys(activeSessionsByDate).sort()
    if (!sorted.length) return
    const calKeys = new Set(calendarDaysRef.current.map(({ date }) => dateKey(date)))
    if (!sorted.some(k => calKeys.has(k))) {
      const [y, mo] = sorted[0].split('-').map(Number)
      console.log(`[Calendar] 自動跳轉：${calYear}/${calMonth + 1} 無場次 → 跳至 ${y}/${mo}`)
      setCalYear(y)
      setCalMonth(mo - 1)
      setSelectedDate(null)
    }
  }, [activeSessionsByDate]) // intentional: calendarDays via ref to avoid loop

  function getCalColor(session, movie) {
    if (colorMode === 'venue') return getMovieColor(venueColorData.map[venueKey(session.venue)] ?? 0)
    return getMovieColor(activeColorMap[movie.id] ?? 0)
  }
  function getCalDotColor(session, movie) {
    if (colorMode === 'venue') return getMovieDotColor(venueColorData.map[venueKey(session.venue)] ?? 0)
    return getMovieDotColor(activeColorMap[movie.id] ?? 0)
  }

  function prevMonth() {
    if (calMonth === 0) { setCalYear(y => y - 1); setCalMonth(11) } else setCalMonth(m => m - 1)
    setSelectedDate(null)
  }
  function nextMonth() {
    if (calMonth === 11) { setCalYear(y => y + 1); setCalMonth(0) } else setCalMonth(m => m + 1)
    setSelectedDate(null)
  }

  // ── Plan management state ─────────────────────────────────────────────────

  const [currentPlanId, setCurrentPlanId] = useState(() => {
    try { return JSON.parse(localStorage.getItem('film-scheduler-current-plan')) } catch { return null }
  })
  useEffect(() => {
    localStorage.setItem('film-scheduler-current-plan', JSON.stringify(currentPlanId))
  }, [currentPlanId])

  const currentPlan = useMemo(
    () => plans.find(p => p.id === currentPlanId) ?? null,
    [plans, currentPlanId]
  )
  useEffect(() => {
    if (currentPlanId && !currentPlan) setCurrentPlanId(null)
  }, [currentPlanId, currentPlan])

  const [expandedPlanIds, setExpandedPlanIds] = useState(() => new Set())

  useEffect(() => { localStorage.removeItem('film-scheduler-cal-mode') }, [])

  // ── Actions ───────────────────────────────────────────────────────────────

  function toggleMovie(id) {
    const next = new Set(excludedIds)
    if (next.has(id)) next.delete(id); else next.add(id)
    updateSettings({ excludedIds: [...next] })
  }

  function loadPlanSettings(planSettings) {
    // Migrate old split mode to single
    let limitMode = planSettings.limitMode
    let dailyLimit = planSettings.dailyLimit
    if (limitMode === 'split') {
      limitMode = 'single'
      dailyLimit = planSettings.weekdayLimit ?? planSettings.dailyLimit
    }
    // Migrate old noConsecutive optimization
    let optimization = planSettings.optimization
    let avoidConsecutive = planSettings.avoidConsecutive ?? false
    if (optimization === 'noConsecutive') {
      optimization = 'spread'
      avoidConsecutive = true
    }
    updateSettings({
      mode: planSettings.mode,
      limitMode,
      dailyLimit,
      optimization,
      avoidConsecutive,
      excludeSoldOut: planSettings.excludeSoldOut ?? false,
      excludePast: planSettings.excludePast ?? true,
      extraBuffer: planSettings.extraBuffer,
      extraBufferInput: planSettings.extraBuffer > 0 ? String(planSettings.extraBuffer) : '',
      excludedIds: [...(planSettings.excludedIds || [])],
      dailyLimits: [...(planSettings.dailyLimits || DEFAULT_DAILY_LIMITS)],
    })
  }

  function handleTogglePlan(id) {
    const isExpanded = expandedPlanIds.has(id)
    if (!isExpanded) {
      const plan = plans.find(p => p.id === id)
      if (plan?.settings) {
        if (!settingsEqual(settings, plan.settings)) {
          if (!window.confirm('載入此方案的條件設定將覆蓋目前的設定，確定繼續？')) return
        }
        loadPlanSettings(plan.settings)
      }
    }
    setExpandedPlanIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  function handleApply(versionId, solutionIndex) {
    applyPlan(versionId, solutionIndex)
    setSelectedDate(null)
  }

  function handleDeletePlan(id) {
    deletePlan(id)
    setExpandedPlanIds(prev => { const n = new Set(prev); n.delete(id); return n })
  }

  function isApplied(versionId, solutionIndex) {
    return applied?.versionId === versionId && applied?.solutionIndex === solutionIndex
  }

  function resetSettings() {
    updateSettings(SETTINGS_DEFAULTS)
  }

  function run() {
    const toSchedule = settings.mode === 'free'
      ? schedulable.filter(m => !excludedIds.has(m.id))
      : schedulable

    const rawSolutions = generateTwoSolutions(toSchedule, {
      mode: settings.mode,
      dailyLimitMode: settings.limitMode,
      dailyLimit: settings.dailyLimit,
      optimization: settings.optimization,
      avoidConsecutive: settings.avoidConsecutive,
      excludeSoldOut: settings.excludeSoldOut,
      excludePast: settings.excludePast,
      extraBuffer: settings.extraBuffer,
      dailyLimits: settings.dailyLimits || DEFAULT_DAILY_LIMITS,
    })

    const now = new Date()
    const name = `${pad(now.getMonth() + 1)}/${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`

    const solutions = rawSolutions.map((result, i) => ({
      label: ['A', 'B'][i],
      ...serializeSolution(result),
    }))

    const planSettings = {
      mode: settings.mode,
      limitMode: settings.limitMode,
      dailyLimit: settings.dailyLimit,
      optimization: settings.optimization,
      avoidConsecutive: settings.avoidConsecutive,
      excludeSoldOut: settings.excludeSoldOut,
      excludePast: settings.excludePast,
      extraBuffer: settings.extraBuffer,
      excludedIds: [...(settings.excludedIds || [])],
      dailyLimits: [...(settings.dailyLimits || DEFAULT_DAILY_LIMITS)],
    }

    const planId = addPlan(name, solutions, planSettings)
    applyPlan(planId, 0)
    setCurrentPlanId(planId)
    setExpandedPlanIds(prev => new Set([...prev, planId]))
    setSelectedDate(null)
  }

  // ── Text export ───────────────────────────────────────────────────────────

  const [textCopied, setTextCopied] = useState(false)

  async function handleTextExport() {
    if (!appliedSolution) return
    const text = exportScheduleAsText(appliedSolution.schedule, movies)
    await navigator.clipboard.writeText(text)
    setTextCopied(true)
    setTimeout(() => setTextCopied(false), 1500)
  }

  // ── Derived UI ────────────────────────────────────────────────────────────

  const selectedCount = schedulable.filter(m => !excludedIds.has(m.id)).length
  const canRun = schedulable.length > 0 && (settings.mode === 'all' || selectedCount > 0)
  const dailyLimits = settings.dailyLimits || DEFAULT_DAILY_LIMITS

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div>

      {/* ══ 1. Settings + Run button ════════════════════════════════════════ */}
      <div className="max-w-2xl mx-auto mb-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-gray-800">排片設定</h2>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input type="checkbox"
                  checked={settings.excludeSoldOut}
                  onChange={e => updateSettings({ excludeSoldOut: e.target.checked })}
                  className="w-3.5 h-3.5 rounded border-gray-300 accent-orange-500 cursor-pointer shrink-0"
                />
                <span className="text-xs text-gray-600">排除售罄場次</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input type="checkbox"
                  checked={settings.excludePast ?? true}
                  onChange={e => updateSettings({ excludePast: e.target.checked })}
                  className="w-3.5 h-3.5 rounded border-gray-300 accent-orange-500 cursor-pointer shrink-0"
                />
                <span className="text-xs text-gray-600">排除過期場次</span>
              </label>
            </div>
          </div>

          {schedulable.length === 0 ? (
            <p className="text-sm text-gray-400">請先在「我的片單」新增電影並加入場次，再來排片。</p>
          ) : (
            <>
              <p className="text-xs text-gray-400 mb-5">
                {schedulable.length} 部電影、{schedulable.reduce((s, m) => s + m.sessions.length, 0)} 個場次可供排片
              </p>

              {/* Mode */}
              <div className="mb-5">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">觀看模式</p>
                <ToggleGroup value={settings.mode} onChange={v => updateSettings({ mode: v })}
                  options={[['all', '每部都要看'], ['free', '自由選片']]} />

                {settings.mode === 'free' && (
                  <div className="mt-3 border border-gray-200 rounded-lg overflow-hidden">
                    <div className="flex items-center justify-between px-3 py-2 bg-gray-50 border-b border-gray-200">
                      <p className="text-xs font-medium text-gray-600">
                        選擇要排的電影
                        <span className="ml-1.5 text-gray-400">已選 {selectedCount} / {schedulable.length} 部</span>
                      </p>
                      <div className="flex gap-3">
                        <button type="button" onClick={() => updateSettings({ excludedIds: [] })}
                          className="text-xs text-orange-500 hover:text-orange-600 transition-colors">全選</button>
                        <button type="button" onClick={() => updateSettings({ excludedIds: schedulable.map(m => m.id) })}
                          className="text-xs text-gray-400 hover:text-gray-600 transition-colors">全不選</button>
                      </div>
                    </div>
                    <div className="divide-y divide-gray-100 max-h-56 overflow-y-auto">
                      {schedulable.map(movie => {
                        const checked = !excludedIds.has(movie.id)
                        return (
                          <label key={movie.id}
                            className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-gray-50 transition-colors">
                            <input type="checkbox" checked={checked} onChange={() => toggleMovie(movie.id)}
                              className="w-4 h-4 rounded border-gray-300 accent-orange-500 cursor-pointer shrink-0" />
                            <span className={`text-sm flex-1 min-w-0 truncate ${checked ? 'text-gray-800' : 'text-gray-300 line-through'}`}>
                              {movie.title}
                            </span>
                            <span className="text-xs text-gray-400 shrink-0">{movie.sessions.length} 場次</span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )}
                {settings.mode === 'all' && (
                  <p className="text-xs text-gray-400 mt-1.5">所有電影均需排入，若有衝突會顯示說明</p>
                )}
              </div>

              {/* Daily limit */}
              <div className="mb-5">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">每日場次上限</p>
                <ToggleGroup value={settings.limitMode} onChange={v => updateSettings({ limitMode: v })}
                  options={[['single', '統一設定'], ['daily', '每天分別設定']]} />
                <div className="mt-3">
                  {settings.limitMode === 'single' && (
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-gray-600">每天最多</span>
                      <NumInput value={settings.dailyLimit} onChange={v => updateSettings({ dailyLimit: v })} />
                      <span className="text-sm text-gray-600">部</span>
                    </div>
                  )}
                  {settings.limitMode === 'daily' && (
                    <div>
                      <div className="grid grid-cols-7 gap-1.5">
                        {DAILY_DISPLAY_ORDER.map(dow => (
                          <div key={dow} className="flex flex-col items-center gap-1">
                            <span className={`text-xs font-medium ${
                              dow === 0 ? 'text-red-400' : dow === 6 ? 'text-blue-400' : 'text-gray-500'
                            }`}>
                              {WEEKDAYS[dow]}
                            </span>
                            <input
                              type="number" min={0} max={20}
                              value={dailyLimits[dow]}
                              onChange={e => {
                                const next = [...dailyLimits]
                                next[dow] = Math.max(0, Math.min(20, Number(e.target.value) || 0))
                                updateSettings({ dailyLimits: next })
                              }}
                              className="w-full px-0 py-1.5 border border-gray-300 rounded-lg text-xs text-center focus:outline-none focus:ring-2 focus:ring-orange-400"
                            />
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-gray-400 mt-1.5">0 代表該天不看電影</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Optimization */}
              <div className="mb-5">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">優化目標</p>
                <ToggleGroup value={settings.optimization} onChange={v => updateSettings({ optimization: v })}
                  options={[['compact', '減少出門天數'], ['spread', '平均分散']]} />
                <p className="text-xs text-gray-400 mt-1.5">
                  {settings.optimization === 'compact'
                    ? '盡量在同一天多看幾部，減少出門次數'
                    : '將電影分散到不同天，避免集中'}
                </p>
                <label className="flex items-center gap-2 mt-2.5 cursor-pointer select-none">
                  <input type="checkbox"
                    checked={settings.avoidConsecutive}
                    onChange={e => updateSettings({ avoidConsecutive: e.target.checked })}
                    className="w-4 h-4 rounded border-gray-300 accent-orange-500 cursor-pointer shrink-0"
                  />
                  <span className="text-sm text-gray-700">避免連續兩天出門</span>
                </label>
                {settings.avoidConsecutive && (
                  <p className="text-xs text-gray-400 mt-1 pl-6">確保任意兩場次之間至少間隔一天</p>
                )}
              </div>

              {/* Extra buffer */}
              <div className="mb-6">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">場間休息</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm text-gray-600">場間至少休息</span>
                  <input type="number" min={0} max={300} value={settings.extraBufferInput} placeholder="0"
                    onChange={e => {
                      const raw = e.target.value
                      const n = parseInt(raw, 10)
                      updateSettings({ extraBufferInput: raw, extraBuffer: !raw || isNaN(n) || n < 0 ? 0 : n })
                    }}
                    className="w-16 px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-center focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                  <span className="text-sm text-gray-600">分鐘（選填）</span>
                </div>
                {settings.extraBuffer > 0 && (
                  <p className="text-xs text-gray-400 mt-1.5">
                    同場地 {15 + settings.extraBuffer} 分鐘 · 不同場地 {30 + settings.extraBuffer} 分鐘
                  </p>
                )}
              </div>

              <div className="flex gap-2">
                <button type="button" onClick={resetSettings}
                  className="px-4 py-2.5 border border-gray-300 text-gray-600 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors shrink-0">
                  重置條件
                </button>
                <button type="button" onClick={run} disabled={!canRun}
                  className="flex-1 py-2.5 bg-orange-500 text-white rounded-lg font-semibold hover:bg-orange-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                  {canRun ? '開始排片' : '請至少選擇一部電影'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ══ 2. Calendar ════════════════════════════════════════════════════ */}
      <div className="mb-6">
        {/* Calendar top controls */}
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h3 className="text-sm font-semibold text-gray-700">場次月曆</h3>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {/* Color mode toggle */}
            <div className="flex rounded-lg border border-gray-200 overflow-hidden text-xs">
              {[['movie', '電影分色'], ['venue', '場地分色']].map(([v, label]) => (
                <button key={v} type="button" onClick={() => setColorMode(v)}
                  className={`px-2.5 py-1.5 font-medium transition-colors ${
                    colorMode === v ? 'bg-orange-500 text-white' : 'bg-white text-gray-500 hover:bg-gray-50'
                  }`}>
                  {label}
                </button>
              ))}
            </div>
            {/* Applied plan indicator */}
            {appliedSolution ? (
              <div className="flex items-center gap-2">
                <span className="text-xs bg-orange-100 text-orange-600 px-2 py-0.5 rounded-full font-medium">
                  方案 {appliedSolution.label} 套用中
                </span>
                <button type="button" onClick={() => { clearApplied(); setSelectedDate(null) }}
                  className="text-xs text-gray-400 hover:text-gray-600 transition-colors">
                  查看所有場次
                </button>
              </div>
            ) : (
              <span className="text-xs text-gray-400">顯示所有場次</span>
            )}
          </div>
        </div>

        {/* Month navigation */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-1">
            <button type="button" onClick={prevMonth}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600 text-xl leading-none">‹</button>
            <h2 className="text-lg font-semibold text-gray-800 w-32 text-center">
              {calYear} 年 {MONTH_NAMES[calMonth]}
            </h2>
            <button type="button" onClick={nextMonth}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600 text-xl leading-none">›</button>
          </div>
          <button type="button"
            onClick={() => { setCalYear(today.getFullYear()); setCalMonth(today.getMonth()); setSelectedDate(null) }}
            className="px-3 py-1.5 text-xs bg-gray-100 text-gray-600 rounded-lg hover:bg-gray-200 transition-colors">
            今天
          </button>
        </div>

        {/* Calendar grid */}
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
                    {overlap && <CalWarnIcon />}
                  </div>
                  <div className="space-y-0.5">
                    {daySessions.slice(0, 3).map(({ movie, session }) => {
                      const color = getCalColor(session, movie)
                      const isPast = (settings.excludePast ?? true) && new Date(session.datetime) < today
                      return (
                        <div key={session.id}
                          className={`text-[9px] sm:text-[10px] leading-tight px-1 py-0.5 rounded truncate ${
                            isPast ? 'bg-gray-100 text-gray-300' : `${color.bg} ${color.text}`
                          }`}>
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

        {/* Legend */}
        {(legendMovies.length > 0 || venueColorData.items.length > 0) && (
          <div className="mt-3 bg-white rounded-xl shadow-sm border border-gray-200 p-3">
            <p className="text-xs font-medium text-gray-500 mb-2">
              {colorMode === 'venue' ? '場地對照' : '顏色對照'}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {colorMode === 'venue'
                ? venueColorData.items.map(({ name, colorIdx }) => (
                    <div key={name} className="flex items-center gap-1.5">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${getMovieDotColor(colorIdx)}`} />
                      <span className="text-xs text-gray-600 truncate max-w-[120px]">{name}</span>
                    </div>
                  ))
                : legendMovies.map((movie, idx) => {
                    const colorIdx = activeColorMap[movie.id] ?? idx
                    return (
                      <div key={movie.id} className="flex items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${getMovieDotColor(colorIdx)}`} />
                        <span className="text-xs text-gray-600 truncate max-w-[120px]">{movie.title}</span>
                      </div>
                    )
                  })
              }
            </div>
          </div>
        )}

        {/* Day detail panel */}
        {selectedDate && selectedSessions.length > 0 && (
          <div className="mt-3 bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <h3 className="font-semibold text-gray-800 text-sm">{fmtDetailDate(selectedDate)}</h3>
              <button type="button" onClick={() => setSelectedDate(null)}
                className="text-gray-400 hover:text-gray-600 transition-colors text-lg leading-none">×</button>
            </div>
            <div className="p-3 space-y-2">
              {selectedSessions.map(({ movie, session, start, end }) => {
                const dotColor = getCalDotColor(session, movie)
                const overlap = selectedSessions.some(
                  s => s.session.id !== session.id && start < s.end && s.start < end
                )
                return (
                  <div key={session.id}
                    className={`flex items-start gap-3 p-3 rounded-lg ${overlap ? 'bg-amber-50 border border-amber-200' : 'bg-gray-50'}`}>
                    <span className={`w-2.5 h-2.5 rounded-full ${dotColor} shrink-0 mt-1`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-medium text-gray-800 text-sm">{movie.title}</p>
                        {session.soldOut && <span className="text-[10px] bg-gray-100 text-gray-400 border border-gray-200 px-1.5 py-0.5 rounded shrink-0">售罄</span>}
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {start.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}
                        {' ~ '}
                        {end.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}
                        <span className="text-gray-400 ml-1">（{movie.runtime} 分鐘）</span>
                      </p>
                      {session.venue && <p className="text-xs text-gray-400 mt-0.5">{session.venue}</p>}
                      {overlap && (
                        <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                          <CalWarnIcon />與其他場次時間重疊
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

      {/* ══ 3. Saved plans list ════════════════════════════════════════════ */}
      {plans.length > 0 && (
        <div className="max-w-2xl mx-auto mb-6">
          <h3 className="text-sm font-semibold text-gray-700 mb-3">
            已儲存的片單
            <span className="ml-1.5 font-normal text-gray-400">（{plans.length} 個版本）</span>
          </h3>
          {plans.map(plan => (
            <PlanVersionCard
              key={plan.id}
              plan={plan}
              isCurrent={plan.id === currentPlanId}
              expanded={expandedPlanIds.has(plan.id)}
              applied={applied}
              onToggle={() => handleTogglePlan(plan.id)}
              onApply={handleApply}
              onDelete={() => handleDeletePlan(plan.id)}
              onExport={i => exportICS(plan.solutions[i].schedule)}
            />
          ))}
        </div>
      )}

      {/* ══ 4. Result panel (shows applied solution) ═══════════════════════ */}
      {appliedSolution && appliedPlan && (
        <div className="max-w-2xl mx-auto">
          <div className="bg-white rounded-xl shadow-sm border border-orange-200 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-gray-800 text-sm">排片結果</h3>
                <span className="text-xs bg-orange-100 text-orange-600 px-1.5 py-0.5 rounded font-medium">
                  方案 {appliedSolution.label}
                </span>
              </div>
              <span className="text-xs text-gray-400">{appliedPlan.name}</span>
            </div>
            <SolutionDetail
              solution={appliedSolution}
              isApplied={true}
              onApply={() => {}}
              onExport={() => exportICS(appliedSolution.schedule)}
              onTextExport={handleTextExport}
              textCopied={textCopied}
              movieIndexMap={movieIndexMap}
            />
          </div>
        </div>
      )}

    </div>
  )
}
