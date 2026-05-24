import { useState, useEffect, useCallback } from 'react'

const PLANS_KEY = 'film-scheduler-plans'
const APPLIED_KEY = 'film-scheduler-applied'

function load(key, fallback) {
  try {
    const s = localStorage.getItem(key)
    return s ? JSON.parse(s) : fallback
  } catch {
    return fallback
  }
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substring(2)
}

export function usePlans() {
  const [plans, setPlans] = useState(() => load(PLANS_KEY, []))
  const [applied, setApplied] = useState(() => load(APPLIED_KEY, null))
  // applied: { versionId: string, solutionIndex: number } | null

  useEffect(() => { localStorage.setItem(PLANS_KEY, JSON.stringify(plans)) }, [plans])
  useEffect(() => { localStorage.setItem(APPLIED_KEY, JSON.stringify(applied)) }, [applied])

  const addPlan = useCallback((name, solutions, planSettings = null) => {
    const id = generateId()
    const plan = { id, name, createdAt: new Date().toISOString(), settings: planSettings ?? null, solutions }
    setPlans(prev => [plan, ...prev])
    return id
  }, [])

  const deletePlan = useCallback((id) => {
    setPlans(prev => prev.filter(p => p.id !== id))
    setApplied(prev => (prev?.versionId === id ? null : prev))
  }, [])

  const applyPlan = useCallback((versionId, solutionIndex) => {
    setApplied({ versionId, solutionIndex })
  }, [])

  const clearApplied = useCallback(() => { setApplied(null) }, [])

  return { plans, applied, addPlan, deletePlan, applyPlan, clearApplied }
}
