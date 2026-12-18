export const supabase = null;
export const useData = () => ({ session: null });
export const usePref = v => [v, () => {}];
let n = 0;
export const newId = () => 'id' + (++n);
export const RAW_BASE = 'https://raw.example/';
export const track = () => {};
