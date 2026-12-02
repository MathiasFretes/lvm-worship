/** Never present a denied request as a connectivity problem or echo server details. */
export function isConnectionFailure(error: unknown) {
  return error instanceof TypeError && /network request failed|failed to fetch|network error/i.test(error.message)
}
export function connectedWorshipFailure(error: unknown, fallback: 'loadError' | 'sendError', scopeConflict = false): string {
  const status = typeof error === 'object' && error !== null ? (error as { status?: unknown }).status : undefined
  switch (status) {
    case 401: return 'service.connected.sessionExpired'
    case 403: return 'service.connected.permissionDenied'
    case 404: return 'service.connected.unavailable'
    case 409: return scopeConflict ? 'service.arrangements.scopeChanged' : 'service.connected.conflict'
    default: {
      if (typeof error === 'object' && error !== null && (error as { kind?: unknown }).kind === 'storage') return 'service.connected.storageError'
      if (isConnectionFailure(error)) return 'service.connected.connectionError'
      return `service.connected.${fallback}`
    }
  }
}
