'use client'

import { useAuthStore } from '@/lib/stores/authStore'
import type { AgreedRates } from '../lib/activityPricing'
import { useClients } from './useClients'
import { usePhases } from './usePhases'
import { useProjects } from './useProjects'
import { useSettings } from './useSettings'

/** undefined means the user has not chosen yet, null means "none" was chosen. */
export type RelationChoice = string | null | undefined

function resolveChoice(choice: RelationChoice, items: { id: string; status: string }[]): string | null {
  if (choice !== undefined) return choice
  const active = items.filter(item => item.status === 'active')
  return active.length === 1 ? active[0].id : null
}

/** Client, project and phase of an entry together with the hourly rates agreed for them. */
export function useEntryContext(clientId: string, projectChoice: RelationChoice, phaseChoice: RelationChoice) {
  const { user } = useAuthStore()
  const clientsQuery = useClients()
  const projectsQuery = useProjects(clientId)
  const phasesQuery = usePhases(clientId)
  const settingsQuery = useSettings(user?.id)

  const projectId = resolveChoice(projectChoice, projectsQuery.projects)
  const phaseId = resolveChoice(phaseChoice, phasesQuery.phases)
  const rates: AgreedRates = {
    project: projectsQuery.projects.find(project => project.id === projectId)?.hourly_rate ?? null,
    phase: phasesQuery.phases.find(phase => phase.id === phaseId)?.hourly_rate ?? null,
    client: clientsQuery.clients.find(client => client.id === clientId)?.hourly_rate ?? null,
    fallback: settingsQuery.settings?.default_hourly_rate || 850,
  }
  const queries = [clientsQuery, projectsQuery, phasesQuery, settingsQuery]

  return {
    clients: clientsQuery.clients,
    projects: projectsQuery.projects,
    phases: phasesQuery.phases,
    projectId,
    phaseId,
    rates,
    // A missing answer must never look like "no agreed rate".
    ratesReady: queries.every(query => query.isSuccess),
    ratesError: queries.some(query => query.error),
  }
}
