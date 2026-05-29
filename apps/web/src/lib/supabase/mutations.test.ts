import { afterEach, describe, expect, it, vi } from 'vitest'
import { launchMission, restartMission } from './mutations'

vi.mock('../runtime-storage', () => ({
  getWorkerBaseUrl: () => 'http://localhost:8787',
}))

describe('mission run triggers', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('launches missions without a checkpoint flag', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true }),
    }))

    vi.stubGlobal('fetch', fetchMock)

    await launchMission('mission-123')

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8787/missions/mission-123/run',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ restartFromCheckpoint: false }),
      }),
    )
  })

  it('requests checkpoint resume when restarting a mission', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true }),
    }))

    vi.stubGlobal('fetch', fetchMock)

    await restartMission('mission-456')

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8787/missions/mission-456/run',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ restartFromCheckpoint: true }),
      }),
    )
  })
})
