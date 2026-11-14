/**
 * The intro loader's only script. It runs inline, before anything is painted, and does one thing: if this browser tab has
 * already seen the intro (sessionStorage), it adds `no-intro` to <html>, and the CSS hides the overlay and plays the normal
 * hero entrance straight away. Otherwise it remembers that the intro has now been shown. Storage can throw (private
 * windows, blocked storage), so it is wrapped: if it fails the intro simply plays, and its own CSS hides it in 1.4 s.
 *
 * CHANGING THIS TEXT CHANGES ITS HASH. vercel.json allows this exact script through the Content-Security-Policy by hash
 * ('sha256-...'); `pnpm build` runs scripts/check-csp.mjs, which fails with the new value to paste in if they differ.
 */
export const INTRO_SCRIPT =
  'try{var s=window.sessionStorage;if(s.getItem("kupeed-intro"))document.documentElement.classList.add("no-intro");else s.setItem("kupeed-intro","1")}catch(e){}';
