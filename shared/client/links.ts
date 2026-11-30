const top = () => `${location.origin}${location.pathname}`;
export const inviteLink = (code: string) => `${top()}#${code}`;
export const watchLink = (code: string) => `${top()}?watch#${code}`;
/** The room code in the address, if any. */
export const linked = () => location.hash.slice(1, 4);
