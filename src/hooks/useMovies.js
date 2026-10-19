import { useState, useEffect } from 'react'
import { filterFestivalMovies } from '../utils/festivalSections'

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

  // Dedup key for merge: same showing = same datetime + same venue
  function sessionKey(s) {
    return `${s.datetime}|${s.venue || ''}`
  }

  // Merge new sessions into existing ones:
  // - a session already present (same datetime+venue) is not duplicated;
  //   if its soldOut differs, the newly imported value wins
  // - a genuinely new session is appended
  // - the result is sorted by datetime
  function mergeSessions(existingSessions, newSessions) {
    const merged = [...existingSessions]
    for (const ns of newSessions) {
      const key = sessionKey(ns)
      const idx = merged.findIndex(s => sessionKey(s) === key)
      if (idx >= 0) {
        if (merged[idx].soldOut !== ns.soldOut) {
          merged[idx] = { ...merged[idx], soldOut: ns.soldOut }
        }
      } else {
        merged.push(ns)
      }
    }
    merged.sort((a, b) => new Date(a.datetime) - new Date(b.datetime))
    return merged
  }

  // mode: 'overwrite' — same-name movies replaced by festival version
  //       'merge'     — same-name movies keep existing sessions, festival sessions
  //                     merged in (deduped by datetime+venue, see mergeSessions)
  // In both modes, festival movies not in existing list are added as new.
  // selectedSections: array of section keys to import; null/omitted imports everything
  // (festivals whose movies carry no `section` always take this path). `section`
  // itself is not stored — it only drives the import filter.
  function importFestivalWithMode(festival, mode, selectedSections = null) {
    setMovies(prev => {
      const sourceMovies = filterFestivalMovies(festival, selectedSections)
      const festivalByTitle = new Map(sourceMovies.map(fm => [fm.title, fm]))
      const existingTitles = new Set(prev.map(m => m.title))

      const updated = prev.map(existing => {
        const fm = festivalByTitle.get(existing.title)
        if (!fm) return existing
        const newSessions = fm.sessions.map(makeSession)
        if (mode === 'overwrite') {
          return { ...existing, runtime: Number(fm.runtime), sessions: newSessions }
        }
        return { ...existing, sessions: mergeSessions(existing.sessions, newSessions) }
      })

      const added = sourceMovies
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
