export interface RiskAssessment {
  score: number
  level: 'low' | 'medium' | 'high'
  reasons: string[]
}

export function calculateRiskScore(input: {
  fileWrites?: boolean
  terminalCommands?: boolean
  databaseMigrations?: boolean
  externalNetwork?: boolean
  gitOperations?: boolean
  dependencyInstall?: boolean
  deleteOperations?: boolean
  systemCommands?: boolean
}): RiskAssessment {
  let score = 0
  const reasons: string[] = []

  if (input.fileWrites) {
    score += 15
    reasons.push('Modifies local files (+15)')
  }
  if (input.terminalCommands) {
    score += 20
    reasons.push('Executes terminal shell processes (+20)')
  }
  if (input.databaseMigrations) {
    score += 30
    reasons.push('Alters database schema migrations (+30)')
  }
  if (input.externalNetwork) {
    score += 20
    reasons.push('Triggers external network connections (+20)')
  }
  if (input.gitOperations) {
    score += 25
    reasons.push('Performs git pushes or branch operations (+25)')
  }
  if (input.dependencyInstall) {
    score += 15
    reasons.push('Installs new dependency packages (+15)')
  }
  if (input.deleteOperations) {
    score += 35
    reasons.push('Involves file deletion threats (+35)')
  }
  if (input.systemCommands) {
    score += 40
    reasons.push('Executes root system level adjustments (+40)')
  }

  // Bound score at 100
  score = Math.min(100, score)

  const level = score >= 70 ? 'high' : score >= 35 ? 'medium' : 'low'

  return {
    score,
    level,
    reasons: reasons.length > 0 ? reasons : ['Standard non-destructive operations']
  }
}
