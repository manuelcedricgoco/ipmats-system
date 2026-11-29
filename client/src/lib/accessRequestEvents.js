export const ACCESS_REQUESTS_CHANGED_EVENT = 'ipmats:access-requests-changed';

/** Tell the persistent workspace sidebar to reload the pending-request count. */
export function notifyAccessRequestsChanged() {
  window.dispatchEvent(new Event(ACCESS_REQUESTS_CHANGED_EVENT));
}
