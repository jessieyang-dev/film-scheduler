import { useMemo, useState } from 'react'
import { useMovies } from '../hooks/useMovies'
import { getMovieColor } from '../utils/colors'
import { getFestivalSections, countSelectedMovies } from '../utils/festivalSections'
import { sortFestivals } from '../utils/festivalOrder'
import TmdbSearch from '../components/TmdbSearch'

const festivalModules = import.meta.glob('../data/festivals/*.json', { eager: true })
// Dropdown order is explicit (see sortFestivals), not glob/filename order.
const ALL_FESTIVALS = sortFestivals(
  Object.values(festivalModules)
    .map(m => m.default ?? m)
    .filter(f => !f.hidden)
)

function formatRuntime(minutes) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} 分鐘`
  if (m === 0) return `${h} 小時`
  return `${h} 小時 ${m} 分鐘`
}

function formatDatetime(iso) {
  return new Date(iso).toLocaleString('zh-TW', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

function formatEndTime(iso, runtime) {
  return new Date(new Date(iso).getTime() + runtime * 60000)
    .toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
}

const inputCls = 'px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white'

function getFestivalInfo(festival) {
  const dates = festival.movies.flatMap(m => m.sessions.map(s => s.datetime.substring(0, 10))).sort()
  const sessions = festival.movies.reduce((s, m) => s + m.sessions.length, 0)
  const range = dates.length
    ? dates[0] === dates[dates.length - 1]
      ? dates[0].replace(/-/g, '/')
      : `${dates[0].replace(/-/g, '/')} ~ ${dates[dates.length - 1].replace(/-/g, '/')}`
    : ''
  return { sessions, range }
}

export default function MovieManager() {
  const { movies, addMovie, updateMovie, deleteMovie, addSession, updateSession, deleteSession, importFestivalWithMode, clearMovies } = useMovies()

  const [festivalId, setFestivalId] = useState('')
  const [showLoadChoice, setShowLoadChoice] = useState(false)
  const selectedFestival = ALL_FESTIVALS.find(f => f.id === festivalId) ?? null

  // Section (單元) picker — only for festivals whose movies carry a `section`
  const festivalSections = useMemo(() => getFestivalSections(selectedFestival), [selectedFestival])
  const [showSectionChoice, setShowSectionChoice] = useState(false)
  const [checkedSections, setCheckedSections] = useState([]) // default: none checked
  // Section filter carried into the overwrite/merge step; null = no filtering
  const [pendingSections, setPendingSections] = useState(null)
  const checkedMovieCount = useMemo(
    () => (selectedFestival && checkedSections.length > 0
      ? countSelectedMovies(selectedFestival, checkedSections)
      : 0),
    [selectedFestival, checkedSections]
  )

  // Add movie form
  const [title, setTitle] = useState('')
  const [runtime, setRuntime] = useState('')
  const [poster, setPoster] = useState('')

  // Add session form (one movie expanded at a time)
  const [expandedId, setExpandedId] = useState(null)
  const [sessionDate, setSessionDate] = useState('')
  const [sessionTime, setSessionTime] = useState('')
  const [sessionVenue, setSessionVenue] = useState('')

  // Movie inline edit
  const [editingMovieId, setEditingMovieId] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [editRuntime, setEditRuntime] = useState('')

  // Session inline edit
  const [editingSession, setEditingSession] = useState(null) // {movieId, sessionId}
  const [editSDate, setEditSDate] = useState('')
  const [editSTime, setEditSTime] = useState('')
  const [editSVenue, setEditSVenue] = useState('')

  function handleTmdbSelect({ title: t, runtime: r, poster: p }) {
    setTitle(t)
    if (r > 0) setRuntime(String(r))
    setPoster(p)
  }

  function handleAddMovie(e) {
    e.preventDefault()
    if (!title.trim() || !runtime) return
    const id = addMovie(title.trim(), runtime, poster)
    setTitle('')
    setRuntime('')
    setPoster('')
    setExpandedId(id)
    setSessionDate('')
    setSessionTime('')
    setSessionVenue('')
  }

  function handleAddSession(movieId) {
    if (!sessionDate || !sessionTime) return
    addSession(movieId, `${sessionDate}T${sessionTime}:00`, sessionVenue.trim())
    setSessionDate('')
    setSessionTime('')
    setSessionVenue('')
  }

  function openExpand(id) {
    setExpandedId(expandedId === id ? null : id)
    setSessionDate('')
    setSessionTime('')
    setSessionVenue('')
  }

  function startEditMovie(movie) {
    setEditingMovieId(movie.id)
    setEditTitle(movie.title)
    setEditRuntime(String(movie.runtime))
  }

  function saveEditMovie(id) {
    if (!editTitle.trim() || !editRuntime) return
    updateMovie(id, { title: editTitle.trim(), runtime: Number(editRuntime) })
    setEditingMovieId(null)
  }

  function handleDeleteMovie(movie) {
    if (window.confirm(`確定刪除「${movie.title}」及其所有場次？`)) {
      deleteMovie(movie.id)
      if (expandedId === movie.id) setExpandedId(null)
    }
  }

  function startEditSession(movieId, session) {
    setEditingSession({ movieId, sessionId: session.id })
    setEditSDate(session.datetime.substring(0, 10))
    setEditSTime(session.datetime.substring(11, 16))
    setEditSVenue(session.venue || '')
  }

  function saveEditSession() {
    if (!editSDate || !editSTime) return
    updateSession(editingSession.movieId, editingSession.sessionId, {
      datetime: `${editSDate}T${editSTime}:00`,
      venue: editSVenue.trim(),
    })
    setEditingSession(null)
  }

  function resetLoader() {
    setFestivalId('')
    setShowLoadChoice(false)
    setShowSectionChoice(false)
    setCheckedSections([])
    setPendingSections(null)
  }

  function handleLoad() {
    if (!selectedFestival) return
    // Sectioned festival: pick 單元 first, nothing checked by default
    if (festivalSections.length > 0) {
      setCheckedSections([])
      setShowSectionChoice(true)
      return
    }
    startImport(null)
  }

  // sections: array of section keys to import, or null for the whole festival
  function startImport(sections) {
    if (movies.length === 0) {
      importFestivalWithMode(selectedFestival, 'overwrite', sections)
      resetLoader()
    } else {
      setPendingSections(sections)
      setShowSectionChoice(false)
      setShowLoadChoice(true)
    }
  }

  function toggleSection(key) {
    setCheckedSections(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    )
  }

  function handleSectionConfirm() {
    if (checkedSections.length === 0) return
    startImport(checkedSections)
  }

  function handleLoadChoice(choice) {
    setShowLoadChoice(false)
    if (choice === 'cancel' || !selectedFestival) {
      resetLoader()
      return
    }
    importFestivalWithMode(selectedFestival, choice, pendingSections)
    resetLoader()
  }

  return (
    <div>
      {/* Festival loader */}
      {ALL_FESTIVALS.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 mb-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-gray-800">載入影展片單</h2>
            {movies.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('確定要清空所有電影和場次嗎？此操作無法復原。')) clearMovies()
                }}
                className="px-3 py-1.5 text-xs border border-gray-300 text-gray-500 rounded-lg hover:border-red-300 hover:text-red-500 transition-colors"
              >
                清空片單
              </button>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              value={festivalId}
              onChange={e => {
                setFestivalId(e.target.value)
                setShowLoadChoice(false)
                setShowSectionChoice(false)
                setCheckedSections([])
                setPendingSections(null)
              }}
              className={`flex-1 ${inputCls}`}
            >
              <option value="">選擇影展...</option>
              {ALL_FESTIVALS.map(f => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
            {!showLoadChoice && !showSectionChoice && (
              <button
                type="button"
                onClick={handleLoad}
                disabled={!festivalId}
                className="px-5 py-2 bg-orange-500 text-white rounded-lg text-sm font-medium hover:bg-orange-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                載入
              </button>
            )}
          </div>
          {selectedFestival && !showLoadChoice && !showSectionChoice && (() => {
            const { sessions, range } = getFestivalInfo(selectedFestival)
            return (
              <p className="text-xs text-gray-500 mt-2">
                {selectedFestival.movies.length} 部電影 · {sessions} 場次
                {range && ` · ${range}`}
                {festivalSections.length > 0 && ` · ${festivalSections.length} 個單元`}
              </p>
            )
          })()}

          {/* Step 1 (sectioned festivals only): pick 單元 */}
          {showSectionChoice && selectedFestival && (
            <div className="mt-3 bg-gray-50 border border-gray-200 rounded-lg p-4">
              <div className="flex items-center justify-between gap-3 mb-3">
                <p className="text-sm font-medium text-gray-700">選擇要匯入的單元</p>
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCheckedSections(festivalSections.map(s => s.key))}
                    className="px-2.5 py-1 text-xs border border-gray-300 text-gray-600 rounded-lg hover:border-orange-300 hover:text-orange-600 transition-colors"
                  >
                    全選
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckedSections([])}
                    className="px-2.5 py-1 text-xs border border-gray-300 text-gray-600 rounded-lg hover:border-orange-300 hover:text-orange-600 transition-colors"
                  >
                    全不選
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 mb-3 max-h-72 overflow-y-auto">
                {festivalSections.map(section => (
                  <label
                    key={section.key}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checkedSections.includes(section.key)}
                      onChange={() => toggleSection(section.key)}
                      className="w-4 h-4 accent-orange-500 shrink-0"
                    />
                    <span className="text-xs text-gray-700 truncate">
                      {section.label}
                      <span className="text-gray-400">（{section.count}）</span>
                    </span>
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSectionConfirm}
                  disabled={checkedSections.length === 0}
                  className="px-3 py-2 bg-orange-500 text-white text-xs rounded-lg hover:bg-orange-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors font-medium"
                >
                  確認匯入
                </button>
                <button
                  type="button"
                  onClick={resetLoader}
                  className="px-3 py-2 bg-gray-100 text-gray-600 text-xs rounded-lg hover:bg-gray-200 transition-colors"
                >
                  取消
                </button>
                <span className="text-xs text-gray-500">
                  {checkedSections.length === 0
                    ? '請至少勾選一個單元'
                    : `已選 ${checkedSections.length} 個單元 · ${checkedMovieCount} 部電影`}
                </span>
              </div>
            </div>
          )}

          {/* Step 2: overwrite / merge */}
          {showLoadChoice && selectedFestival && (
            <div className="mt-3 bg-gray-50 border border-gray-200 rounded-lg p-4">
              <p className="text-sm font-medium text-gray-700 mb-2">您已有片單，請選擇載入方式：</p>
              {pendingSections && (
                <p className="text-xs text-gray-500 mb-2">
                  將匯入 {pendingSections.length} 個單元 ·{' '}
                  {countSelectedMovies(selectedFestival, pendingSections)} 部電影
                </p>
              )}
              <div className="space-y-1.5 mb-3">
                <p className="text-xs text-gray-500">
                  <span className="font-medium text-gray-600">① 覆蓋相同片名</span>
                  ｜相同片名的電影以影展資料取代（場次完全覆蓋），無相同片名的現有電影保留
                </p>
                <p className="text-xs text-gray-500">
                  <span className="font-medium text-gray-600">② 合併保留全部</span>
                  ｜相同片名的電影保留現有場次並加入影展場次，不做任何刪除
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => handleLoadChoice('overwrite')}
                  className="px-3 py-2 bg-orange-500 text-white text-xs rounded-lg hover:bg-orange-600 transition-colors font-medium">
                  ① 覆蓋相同片名
                </button>
                <button type="button" onClick={() => handleLoadChoice('merge')}
                  className="px-3 py-2 bg-blue-500 text-white text-xs rounded-lg hover:bg-blue-600 transition-colors font-medium">
                  ② 合併保留全部
                </button>
                <button type="button" onClick={() => handleLoadChoice('cancel')}
                  className="px-3 py-2 bg-gray-100 text-gray-600 text-xs rounded-lg hover:bg-gray-200 transition-colors">
                  ③ 取消
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add movie panel */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 mb-6">
        <h2 className="text-base font-semibold text-gray-800 mb-3">新增電影</h2>
        <TmdbSearch onSelect={handleTmdbSelect} />
        <form onSubmit={handleAddMovie} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            placeholder="片名"
            value={title}
            onChange={e => setTitle(e.target.value)}
            className={`flex-1 ${inputCls}`}
            required
          />
          <input
            type="number"
            placeholder="時長（分鐘）"
            value={runtime}
            onChange={e => setRuntime(e.target.value)}
            min="1"
            className={`w-full sm:w-36 ${inputCls}`}
            required
          />
          <button
            type="submit"
            className="px-5 py-2 bg-orange-500 text-white rounded-lg text-sm font-medium hover:bg-orange-600 active:bg-orange-700 transition-colors"
          >
            新增
          </button>
        </form>
      </div>

      {movies.length === 0 ? (
        <div className="text-center text-gray-400 py-20 text-sm">
          尚未新增任何電影，請從上方表單開始
        </div>
      ) : (
        <div className="space-y-4">
          {movies.map((movie, movieIndex) => {
            const color = getMovieColor(movieIndex)
            const isExpanded = expandedId === movie.id
            const isEditingMovie = editingMovieId === movie.id
            const sortedSessions = [...movie.sessions].sort(
              (a, b) => new Date(a.datetime) - new Date(b.datetime)
            )

            return (
              <div
                key={movie.id}
                className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden"
              >
                <div className={`h-1 ${color.bg}`} />

                {/* Movie header / edit */}
                {isEditingMovie ? (
                  <div className="p-4">
                    <p className="text-xs text-gray-400 mb-2">編輯電影資訊</p>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={e => setEditTitle(e.target.value)}
                        className={`flex-1 ${inputCls}`}
                      />
                      <input
                        type="number"
                        value={editRuntime}
                        onChange={e => setEditRuntime(e.target.value)}
                        min="1"
                        className={`w-full sm:w-36 ${inputCls}`}
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => saveEditMovie(movie.id)}
                          className="px-4 py-2 bg-orange-500 text-white rounded-lg text-sm font-medium hover:bg-orange-600 transition-colors"
                        >
                          儲存
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingMovieId(null)}
                          className="px-4 py-2 bg-gray-100 text-gray-600 rounded-lg text-sm hover:bg-gray-200 transition-colors"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 flex items-start sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {movie.poster && (
                        <img src={movie.poster} alt="" className="w-8 h-12 object-cover rounded shrink-0" />
                      )}
                      <div className="min-w-0">
                        <h3 className="font-semibold text-gray-800 truncate">{movie.title}</h3>
                        <p className="text-xs text-gray-500 mt-0.5">
                          {formatRuntime(movie.runtime)}&ensp;·&ensp;{movie.sessions.length} 場次
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-1.5 shrink-0 flex-wrap justify-end">
                      <button
                        type="button"
                        onClick={() => openExpand(movie.id)}
                        className="px-3 py-1.5 text-xs bg-orange-50 text-orange-600 rounded-lg hover:bg-orange-100 transition-colors font-medium"
                      >
                        + 場次
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditMovie(movie)}
                        className="px-3 py-1.5 text-xs bg-gray-50 text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
                      >
                        編輯
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMovie(movie)}
                        className="px-3 py-1.5 text-xs bg-red-50 text-red-500 rounded-lg hover:bg-red-100 transition-colors"
                      >
                        刪除
                      </button>
                    </div>
                  </div>
                )}

                {/* Sessions list */}
                {sortedSessions.length > 0 && (
                  <div className="border-t border-gray-100 px-4 pb-3 pt-2 space-y-1.5">
                    {sortedSessions.map(session => {
                      const isEditingThis =
                        editingSession?.movieId === movie.id &&
                        editingSession?.sessionId === session.id

                      if (isEditingThis) {
                        return (
                          <div
                            key={session.id}
                            className="bg-orange-50 border border-orange-200 rounded-lg px-3 py-2.5"
                          >
                            <p className="text-xs text-orange-600 font-medium mb-2">編輯場次</p>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="date"
                                value={editSDate}
                                onChange={e => setEditSDate(e.target.value)}
                                className={`flex-1 ${inputCls}`}
                              />
                              <input
                                type="time"
                                value={editSTime}
                                onChange={e => setEditSTime(e.target.value)}
                                className={`flex-1 ${inputCls}`}
                              />
                              <input
                                type="text"
                                placeholder="場地（選填）"
                                value={editSVenue}
                                onChange={e => setEditSVenue(e.target.value)}
                                className={`flex-1 ${inputCls}`}
                              />
                              <div className="flex gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={saveEditSession}
                                  className="px-3 py-2 bg-orange-500 text-white rounded-lg text-xs font-medium hover:bg-orange-600 transition-colors"
                                >
                                  儲存
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingSession(null)}
                                  className="px-3 py-2 bg-white text-gray-600 rounded-lg text-xs hover:bg-gray-100 transition-colors border border-gray-200"
                                >
                                  取消
                                </button>
                              </div>
                            </div>
                          </div>
                        )
                      }

                      return (
                        <div
                          key={session.id}
                          className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-1.5 gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="text-xs text-gray-600">
                              {formatDatetime(session.datetime)}
                              <span className="text-gray-400">
                                {' ~ '}{formatEndTime(session.datetime, movie.runtime)}
                              </span>
                            </span>
                            {session.soldOut && (
                              <span className="text-[10px] bg-gray-100 text-gray-400 border border-gray-200 px-1.5 py-0.5 rounded ml-1.5 align-middle">售罄</span>
                            )}
                            {session.venue && (
                              <span className="text-xs text-gray-400 ml-2 truncate">
                                · {session.venue}
                              </span>
                            )}
                          </div>
                          <div className="flex gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditSession(movie.id, session)}
                              className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
                            >
                              編輯
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteSession(movie.id, session.id)}
                              className="text-xs text-red-400 hover:text-red-600 transition-colors"
                            >
                              刪除
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Add session form */}
                {isExpanded && (
                  <div className="border-t border-orange-100 bg-orange-50/60 px-4 py-3">
                    <p className="text-xs font-medium text-gray-600 mb-2">新增場次</p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="date"
                        value={sessionDate}
                        onChange={e => setSessionDate(e.target.value)}
                        className={`flex-1 ${inputCls}`}
                      />
                      <input
                        type="time"
                        value={sessionTime}
                        onChange={e => setSessionTime(e.target.value)}
                        className={`flex-1 ${inputCls}`}
                      />
                      <input
                        type="text"
                        placeholder="場地（選填）"
                        value={sessionVenue}
                        onChange={e => setSessionVenue(e.target.value)}
                        className={`flex-1 ${inputCls}`}
                      />
                      <button
                        type="button"
                        onClick={() => handleAddSession(movie.id)}
                        className="px-4 py-2 bg-orange-500 text-white rounded-lg text-sm font-medium hover:bg-orange-600 transition-colors whitespace-nowrap"
                      >
                        加入
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
