/**
 * Some open services answer each address only so often, and a host that shares its address with thousands of other sites is
 * always over that. FEED_MIRROR is a folder on the web where a scheduled job (tools/mirror.ts) leaves this city's own copy.
 */
export const mirrored = (name: string, url: string) => (process.env.FEED_MIRROR ? `${process.env.FEED_MIRROR}/${name}.json` : url);
