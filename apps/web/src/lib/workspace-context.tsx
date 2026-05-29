import React, { createContext, useContext, useState, useEffect } from 'react'
import type { Project } from 'shared'
import { getProjects } from './supabase/queries'
import { supabase } from './supabase/client'

interface WorkspaceContextType {
  activeProject: Project | null
  projects: Project[]
  setActiveProjectId: (id: string) => void
  refreshProjects: () => Promise<void>
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined)

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [activeProjectId, setActiveProjectIdState] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('active_project_id')
    }
    return null
  })

  const refreshProjects = async () => {
    try {
      const list = await getProjects()
      setProjects(list)

      if (list.length === 0) {
        setActiveProjectIdState(null)
        localStorage.removeItem('active_project_id')
        return
      }
      
      // If we don't have a valid active project, try to set it to the first available project
      const hasStoredProject = list.some(p => p.id === activeProjectId)
      if (list.length > 0 && (!activeProjectId || !hasStoredProject)) {
        // Find default project or select first
        const defaultProj = list.find(p => p.name.toLowerCase().includes('local') || p.name.toLowerCase().includes('agent-os')) || list[0]
        setActiveProjectIdState(defaultProj.id)
        localStorage.setItem('active_project_id', defaultProj.id)
      }
    } catch (e) {
      console.error('Error fetching projects:', e)
    }
  }

  useEffect(() => {
    refreshProjects()
    
    // Subscribe to projects changes in real-time
    const channel = supabase
      .channel('projects-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
        refreshProjects()
      })
      .subscribe()
      
    return () => {
      supabase.removeChannel(channel)
    }
  }, [activeProjectId])

  const setActiveProjectId = (id: string) => {
    setActiveProjectIdState(id)
    localStorage.setItem('active_project_id', id)
  }

  const activeProject = projects.find(p => p.id === activeProjectId) || projects[0] || null

  return (
    <WorkspaceContext.Provider value={{ activeProject, projects, setActiveProjectId, refreshProjects }}>
      {children}
    </WorkspaceContext.Provider>
  )
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext)
  if (!context) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider')
  }
  return context
}
