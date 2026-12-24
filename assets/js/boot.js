/* Apply product identity and theme before first paint, preserving explicit standalone page metadata. */
(function () {
  'use strict';
  var cfg = window.COREX_SITE || {};
  if (document.documentElement.hasAttribute('data-nested')) {
    var base=new URL('../../',document.currentScript.src);
    cfg.brand.logo=new URL(cfg.brand.logo,base).href;
    cfg.brand.favicon=new URL(cfg.brand.favicon,base).href;
  }
  var themeCfg = cfg.theme || {};
  var brand = cfg.brand || {};
  var tokenMap = {
    accent:'--accent', accentHover:'--accent-hover', accentSoft:'--accent-soft', accentLine:'--accent-line', onAccent:'--on-accent',
    page:'--page', surface:'--surface', surfaceAlt:'--surface-alt', surfaceHover:'--surface-hover', ink:'--ink', muted:'--muted', quiet:'--quiet', line:'--line', lineStrong:'--line-strong'
  };
  function apply(theme) {
    if (theme !== 'dark' && theme !== 'light') theme = themeCfg.default || 'light';
    document.documentElement.dataset.theme = theme;
    var values = themeCfg[theme] || {};
    Object.keys(tokenMap).forEach(function (key) {
      if (values[key]) document.documentElement.style.setProperty(tokenMap[key], values[key]);
    });
    return theme;
  }
  var theme = themeCfg.default || 'light';
  try {
    var stored = localStorage.getItem(themeCfg.storageKey || 'corex.theme');
    if (stored === 'dark' || stored === 'light') theme = stored;
  } catch (_) { /* local file storage may be denied; the current page still works. */ }
  apply(theme);
  document.documentElement.lang = brand.language || 'en';
  // Standalone generated pages already declare their own title and description.
  var staticMeta = document.documentElement.hasAttribute('data-static-meta');
  if (!staticMeta && brand.product) document.title = brand.product + (brand.tagline ? ' — ' + brand.tagline : '');
  var meta = document.querySelector('meta[name="description"]');
  if (!staticMeta && meta && brand.description) meta.content = brand.description;
  var favicon = document.getElementById('site-favicon');
  if (favicon && brand.favicon) favicon.href = brand.favicon;
  window.COREX_APPLY_THEME = apply;
}());
