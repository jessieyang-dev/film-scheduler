import { useState, useRef } from 'react'
import { hasApiKey, searchMovies, fetchMovieDetails } from '../utils/tmdb'

export default function TmdbSearch({ onSelect }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const timerRef = useRef(null)

  if (!hasApiKey()) return null

  function handleChange(e) {
    const q = e.target.value
    setQuery(q)
    setError('')
    clearTimeout(timerRef.current)
    if (!q.trim()) { setResults([]); setOpen(false); return }

    setLoading(true)
    timerRef.current = setTimeout(async () => {
      try {
        const r = await searchMovies(q)
        setResults(r)
        setOpen(r.length > 0)
        if (!r.length) setError('沒有找到符合的電影')
      } catch {
        setResults([])
        setOpen(false)
        setError('搜尋失敗，請手動輸入')
      } finally {
        setLoading(false)
      }
    }, 350)
  }

  function handleBlur() {
    setTimeout(() => setOpen(false), 180)
  }

  async function handleSelect(movie) {
    setOpen(false)
    setQuery('')
    setResults([])
    setError('')
    try {
      const details = await fetchMovieDetails(movie.id)
      onSelect({
        title: details?.title || movie.title,
        runtime: details?.runtime || 0,
        poster: details?.posterUrl || movie.posterUrl || '',
      })
    } catch {
      onSelect({ title: movie.title, runtime: 0, poster: movie.posterUrl || '' })
    }
  }

  return (
    <div className="relative mb-3">
      <div className="flex items-center gap-2 px-3 py-2 border border-dashed border-orange-300 rounded-lg bg-orange-50/50 focus-within:ring-2 focus-within:ring-orange-400 focus-within:border-solid focus-within:border-orange-400">
        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-orange-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <input
          type="text"
          placeholder="從 TMDB 搜尋片名（選填）"
          value={query}
          onChange={handleChange}
          onBlur={handleBlur}
          className="flex-1 text-sm outline-none bg-transparent placeholder-orange-300"
        />
        {loading && (
          <div className="w-3.5 h-3.5 border-2 border-orange-400 border-t-transparent rounded-full animate-spin shrink-0" />
        )}
      </div>

      {error && !open && (
        <p className="text-xs text-gray-400 mt-1 pl-1">{error}</p>
      )}

      {open && results.length > 0 && (
        <div className="absolute z-30 left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden max-h-64 overflow-y-auto">
          {results.map(m => (
            <button
              key={m.id}
              type="button"
              onMouseDown={() => handleSelect(m)}
              className="flex items-center gap-3 w-full px-3 py-2 hover:bg-orange-50 transition-colors text-left border-b border-gray-50 last:border-0"
            >
              {m.posterUrl ? (
                <img src={m.posterUrl} alt="" className="w-7 h-10 object-cover rounded shrink-0" />
              ) : (
                <div className="w-7 h-10 bg-gray-100 rounded shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-800 truncate">{m.title}</p>
                {m.year && <p className="text-xs text-gray-400">{m.year}</p>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
