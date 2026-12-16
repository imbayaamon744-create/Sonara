/** Socket.IO event names shared between the Jam gateway and the web client. */
export const SOCKET_EVENTS = {
  jamJoin: 'jam:join',
  jamLeave: 'jam:leave',
  jamState: 'jam:state',
  jamControl: 'jam:control',
  jamQueueUpdate: 'jam:queue:update',
  jamMembers: 'jam:members',
  jamEnded: 'jam:ended',
  activityUpdate: 'activity:update',
  error: 'sonara:error',
} as const;

export type SocketEventName = (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];
