export function isDemoRoleSwitchEnabled(
  nodeEnvironment: string | undefined,
  configured: boolean
): boolean {
  return nodeEnvironment !== "production" && configured;
}

export function isE2EAuthMockEnabled(
  nodeEnvironment: string | undefined,
  configured: boolean
): boolean {
  return nodeEnvironment !== "production" && configured;
}
