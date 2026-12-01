/* Clickjacking guard for the customer page. Another website may not show this page inside a frame
   (a trick used to steal taps on pay buttons). Only the café's own app may (its built-in "Try as customer" phone). */
(function () {
  if (window.top === window.self) return;
  var same = false;
  try { same = window.top.location.origin === window.location.origin; } catch (e) { same = false; }
  if (same) return;
  document.documentElement.style.display = 'none';
  try { window.top.location = window.self.location.href; } catch (e) { /* framed inside a sandbox: stay blank */ }
})();
