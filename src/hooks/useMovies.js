import { useState, useEffect } from 'react'

const STORAGE_KEY = 'film-scheduler-movies'

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substring(2)
}

export function useMovies() {
  const [movies, setMovies] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      return stored ? JSON.parse(stored) : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(movies))
    // Debug ①: confirm what's stored in localStorage
    const totalSessions = movies.reduce((s, m) => s + m.sessions.length, 0)
    if (totalSessions > 0) {
      const sample = movies.find(m => m.sessions.length > 0)?.sessions[0]
      console.log(`[useMovies] 已存入 localStorage：${movies.length} 部電影，${totalSessions} 場次，第一個 datetime="${sample?.datetime}"`)
    }
  }, [movies])

  function addMovie(title, runtime, poster = '') {
    const movie = { id: generateId(), title, runtime: Number(runtime), poster, sessions: [] }
    setMovies(prev => [...prev, movie])
    return movie.id
  }

  function updateMovie(id, updates) {
    setMovies(prev => prev.map(m => (m.id === id ? { ...m, ...updates } : m)))
  }

  function deleteMovie(id) {
    setMovies(prev => prev.filter(m => m.id !== id))
  }

  function addSession(movieId, datetime, venue = '', soldOut = false) {
    setMovies(prev =>
      prev.map(m => {
        if (m.id !== movieId) return m
        return { ...m, sessions: [...m.sessions, { id: generateId(), datetime, venue, soldOut: !!soldOut }] }
      })
    )
  }

  function makeSession(s) {
    // Normalize datetime: "2025-05-17T16:50" → "2025-05-17T16:50:00"
    const datetime = /T\d{2}:\d{2}$/.test(s.datetime) ? s.datetime + ':00' : s.datetime
    return { id: generateId(), datetime, venue: s.venue || '', soldOut: !!s.soldOut }
  }

  // mode: 'overwrite' — same-name movies replaced by festival version
  //       'merge'     — same-name movies keep existing sessions, festival sessions appended
  // In both modes, festival movies not in existing list are added as new.
  function importFestivalWithMode(festival, mode) {
    setMovies(prev => {
      const festivalByTitle = new Map(festival.movies.map(fm => [fm.title, fm]))
      const existingTitles = new Set(prev.map(m => m.title))

      const updated = prev.map(existing => {
        const fm = festivalByTitle.get(existing.title)
        if (!fm) return existing
        const newSessions = fm.sessions.map(makeSession)
        if (mode === 'overwrite') {
          return { ...existing, runtime: Number(fm.runtime), sessions: newSessions }
        }
        return { ...existing, sessions: [...existing.sessions, ...newSessions] }
      })

      const added = festival.movies
        .filter(fm => !existingTitles.has(fm.title))
        .map(fm => ({
          id: generateId(),
          title: fm.title,
          runtime: Number(fm.runtime),
          poster: '',
          sessions: fm.sessions.map(makeSession),
        }))

      return [...updated, ...added]
    })
  }

  function updateSession(movieId, sessionId, updates) {
    setMovies(prev =>
      prev.map(m => {
        if (m.id !== movieId) return m
        return {
          ...m,
          sessions: m.sessions.map(s => (s.id === sessionId ? { ...s, ...updates } : s)),
        }
      })
    )
  }

  function deleteSession(movieId, sessionId) {
    setMovies(prev =>
      prev.map(m => {
        if (m.id !== movieId) return m
        return { ...m, sessions: m.sessions.filter(s => s.id !== sessionId) }
      })
    )
  }

  function clearMovies() { setMovies([]) }

  return { movies, addMovie, updateMovie, deleteMovie, addSession, updateSession, deleteSession, importFestivalWithMode, clearMovies }
}
