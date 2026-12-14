// Sets the color mode before the app loads, so the page never flashes the wrong colors.
// A choice made with the toggle is kept in localStorage; otherwise the system setting decides.
(function () {
  var mode = null;
  try {
    mode = localStorage.getItem('stargaze.colorMode');
  } catch {
    // Storage can be blocked; the system setting still applies.
  }
  if (mode !== 'light' && mode !== 'dark') {
    mode = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', mode);
})();
