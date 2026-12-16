const TERMINAL_MODE_KEY='ponto:terminal-mode';
export const isTerminalMode=()=>localStorage.getItem(TERMINAL_MODE_KEY)==='1';
export const setTerminalMode=(enabled:boolean)=>{ if(enabled)localStorage.setItem(TERMINAL_MODE_KEY,'1');else localStorage.removeItem(TERMINAL_MODE_KEY);window.dispatchEvent(new Event('ponto:terminal-mode-changed')); };
