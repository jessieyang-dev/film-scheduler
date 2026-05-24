import { useState, useEffect, useCallback } from 'react'

const KEY = 'film-scheduler-settings'

export const DEFAULTS = {
  mode: 'all',
  limitMode: 'single',
  dailyLimit: 3,
  // dailyLimits: indexed by getDay() — [Sun, Mon, Tue, Wed, Thu, Fri, Sat]
  dailyLimits: [3, 3, 3, 3, 3, 3, 3],
  optimization: 'compact',
  avoidConsecutive: false,
  excludeSoldOut: false,
  excludePast: true,
  extraBuffer: 0,
  extraBufferInput: '',
  excludedIds: [],
}

function migrate(parsed) {
  // Upgrade split → single: use weekdayLimit value as the unified dailyLimit
  if (parsed.limitMode === 'split') {
    parsed.limitMode = 'single'
    if (parsed.weekdayLimit != null) parsed.dailyLimit = parsed.weekdayLimit
  }
  // Upgrade noConsecutive → spread + avoidConsecutive
  if (parsed.optimization === 'noConsecutive') {
    parsed.optimization = 'spread'
    parsed.avoidConsecutive = true
  }
  return parsed
}

export function useSchedulerSettings() {
  const [settings, setSettings] = useState(() => {
    try {
      const s = localStorage.getItem(KEY)
      return s ? { ...DEFAULTS, ...migrate(JSON.parse(s)) } : DEFAULTS
    } catch {
      return DEFAULTS
    }
  })

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(settings)) }, [settings])

  const updateSettings = useCallback((updates) => {
    setSettings(prev => ({ ...prev, ...updates }))
  }, [])

  return { settings, updateSettings }
}
