'use strict';
// Light or dark theme. Loaded in <head> before the stylesheet paints anything, so the
// page never flashes in the wrong colours. Follows the device until the visitor picks one.
const OFTheme = (() => {
  const KEY = 'of-theme';
  const device = matchMedia('(prefers-color-scheme: dark)');
  const saved = () => {
    try { return localStorage.getItem(KEY); } catch (_) { return null; /* storage blocked */ }
  };
  const current = () => document.documentElement.dataset.theme;
  function apply() {
    const s = saved();
    document.documentElement.dataset.theme = s === 'light' || s === 'dark' ? s : device.matches ? 'dark' : 'light';
    document.dispatchEvent(new Event('of-theme'));
  }
  function toggle() {
    const next = current() === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, next); } catch (_) { /* lasts for this page only */ }
    document.documentElement.dataset.theme = next;
    document.dispatchEvent(new Event('of-theme'));
  }
  apply();
  device.addEventListener('change', apply);
  addEventListener('storage', (e) => { if (e.key === KEY) apply(); }); // other open tabs
  return { current, toggle };
})();
