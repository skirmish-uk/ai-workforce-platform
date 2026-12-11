/** The saved choice ("light" or "dark"); none = follow the device. Per browser. */
export const THEME_KEY = 'theme'

/**
 * Runs in <head> before the page paints, so a dark-mode visitor never sees a white flash.
 * Kept tiny and dependency-free; it only reads localStorage and the device setting.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_KEY}');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light'}catch(e){}})()`
