/** Never present a denied request as a connectivity problem or echo server details. */
export function connectedWorshipFailure(error: unknown, fallback: 'loadError' | 'sendError'): string {
  const status = typeof error === 'object' && error !== null ? (error as { status?: unknown }).status : undefined
  switch (status) {
    case 401: return 'service.connected.sessionExpired'
    case 403: return 'service.connected.permissionDenied'
    case 404: return 'service.connected.unavailable'
    case 409: return 'service.connected.conflict'
    default: return `service.connected.${fallback}`
  }
}
