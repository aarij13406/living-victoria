/** What the feeds borrow from Node, small enough for the page. The hash only has to tell ids apart. */
class Hash {
  private a = 0xdeadbeef; private b = 0x41c6ce57;
  update(d: string | Uint8Array) { const s = typeof d === 'string' ? d : Array.from(d, (x) => String.fromCharCode(x)).join(''); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); this.a = Math.imul(this.a ^ c, 2654435761); this.b = Math.imul(this.b ^ c, 1597334677); } return this; }
  digest(_enc?: string) { let { a, b } = this, o = ''; for (let i = 0; i < 3; i++) { a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); o += (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0'); } return o; }
}
export const createHash = (_name: string) => new Hash();
export const randomBytes = (n: number) => { const u = crypto.getRandomValues(new Uint8Array(n)); return Object.assign(u, { toString: () => Array.from(u, (x) => x.toString(16).padStart(2, '0')).join('') }); };
const none = (): never => { throw new Error('not in the page'); };
export const inflateRawSync = none, inflateSync = none, gunzipSync = none;
export default class { constructor() { throw new Error('not in the page'); } }
