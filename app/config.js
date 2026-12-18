/* Offentlige værdier til frontend. Kun Supabase-URL og publishable/anon-nøglen må stå her.
   Tom supabaseUrl = demo-tilstand med eksempeldata i browseren (ingen server).
   ?demo i adressen tvinger demo-tilstand, også når en server er sat op.
   mitid: når MitID-brokeren er sat op (docs/mitid.md), skriv "on". Indtil da logges ind med e-mail-link. */
(function () {
  const PROD = { supabaseUrl: "", supabaseKey: "", mitid: "" };
  const TEST = { supabaseUrl: "", supabaseKey: "", mitid: "" };
  const prod = location.hostname === "app.skolestuen.dk";
  const demo = /[?&]demo\b/.test(location.search);
  const c = prod ? PROD : TEST;
  window.SKOLESTUEN_CONFIG = Object.assign({ env: prod ? "prod" : "test", demo: demo || !c.supabaseUrl }, c);
})();
