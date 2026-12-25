/** The one feed that uses the "ws" package needs a key this city does not have; Cloudflare has no such sockets. */
export default class WebSocket { constructor() { throw new Error('not available on Cloudflare'); } }
