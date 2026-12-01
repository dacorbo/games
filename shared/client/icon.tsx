export const EXPAND = 'M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5';
export const Icon = ({ d, off }: { d: string; off?: boolean }) => <svg class="icon" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d={d} />{off && <path d="M3 3l14 14" />}</svg>;
