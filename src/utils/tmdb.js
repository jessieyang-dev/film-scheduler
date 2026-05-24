const BASE = 'https://api.themoviedb.org/3'

function key() {
  const k = import.meta.env.VITE_TMDB_API_KEY
  return k && k !== 'your_key_here' ? k : null
}

export function hasApiKey() {
  return !!key()
}

export async function searchMovies(query) {
  const k = key()
  if (!k) return []
  const r = await fetch(
    `${BASE}/search/movie?api_key=${k}&query=${encodeURIComponent(query)}&language=zh-TW`
  )
  if (!r.ok) throw new Error(`TMDB ${r.status}`)
  const data = await r.json()
  return (data.results || []).slice(0, 8).map(m => ({
    id: m.id,
    title: m.title,
    year: m.release_date?.substring(0, 4) || '',
    posterUrl: m.poster_path
      ? `https://image.tmdb.org/t/p/w92${m.poster_path}`
      : null,
  }))
}

export async function fetchMovieDetails(tmdbId) {
  const k = key()
  if (!k) return null
  const r = await fetch(`${BASE}/movie/${tmdbId}?api_key=${k}&language=zh-TW`)
  if (!r.ok) throw new Error(`TMDB ${r.status}`)
  const data = await r.json()
  return {
    title: data.title || '',
    runtime: data.runtime || 0,
    posterUrl: data.poster_path
      ? `https://image.tmdb.org/t/p/w500${data.poster_path}`
      : null,
  }
}
