/* Public Modrinth Releases source. No token, JSONP, private repo access or binary fetch. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./releases-core.js'));
  else root.COREX_MODRINTH_RELEASES = factory(root.COREX_RELEASES_CORE);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (core) {
  'use strict';
  function project(config) {
    if (!config || !/^[A-Za-z0-9]+$/.test(config.project || '') || !/^[a-z0-9_-]+$/.test(config.slug || '')) throw Error('Invalid Modrinth project');
    return config.project;
  }
  function projectURL(config) {project(config); return 'https://modrinth.com/plugin/' + config.slug;}
  function number(value, fallback, min, max) {return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;}
  // Store only public text and file metadata. Never use a supplied download URL.
  function makeSnapshot(records, config, generatedAt) {
    var id = project(config), releases = [];
    for (var r of records) {
      if (!r || r.status !== 'listed' || r.project_id !== id || !Array.isArray(r.loaders) || !Array.isArray(r.files)) continue;
      if (!/^[A-Za-z0-9]+$/.test(r.id || '') || !/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(r.version_number || '') || !Number.isFinite(Date.parse(r.date_published))) continue;
      var loaders = ['paper','velocity'].filter(function (loader) {return r.loaders.includes(loader);});
      var jars = r.files.filter(function (file) {return file && /\.jar$/i.test(file.filename);});
      var file = jars.find(function (item) {return item.primary;}) || jars[0];
      if (!file || !loaders.length) continue;
      var hash = file.hashes && file.hashes.sha512;
      releases.push({id:r.id, project_id:id, status:'listed', version_number:r.version_number,
        name:String(r.name || r.version_number), version_type:r.version_type, date_published:r.date_published,
        loaders:loaders, changelog:typeof r.changelog === 'string' ? r.changelog : '',
        files:[{filename:String(file.filename), size:Number(file.size)||0, hashes:{sha512:/^[a-f0-9]{128}$/i.test(hash) ? hash : ''}}]});
    }
    releases.sort(function(a,b){return Date.parse(b.date_published)-Date.parse(a.date_published);});
    return {schemaVersion:1,provider:'modrinth',project:id,generatedAt:generatedAt,releases:releases};
  }
  function normalizeReleases(records, config) {
    var grouped = new Map(), base = projectURL(config) + '/version/';
    for (var r of makeSnapshot(records,config).releases) {
      var version = r.version_number, url = base + r.id;
      if (!grouped.has(version)) grouped.set(version,{version:version,title:r.name,url:url,publishedAt:r.date_published,
        channel:r.version_type==='release'?'stable':r.version_type==='beta'?'beta':'alpha'});
      var item = grouped.get(version), file = r.files[0];
      for (var loader of r.loaders) {
        if (!item[loader]) item[loader]={exists:true,path:url,downloadName:file.filename,size:file.size,sha512:file.hashes.sha512,notes:r.changelog};
      }
    }
    var releases = Array.from(grouped.values());
    for (var release of releases) {
      var paper = release.paper?.notes, velocity = release.velocity?.notes;
      var markdown = paper && velocity && paper !== velocity ? '## Paper\n\n'+paper+'\n\n## Velocity\n\n'+velocity : paper || velocity || '';
      release.changelogHtml = core.renderMarkdownSafe(markdown);
    }
    return {releases:releases,warnings:[]};
  }
  function error(kind, message, retryAt) {var e = new Error(message); e.kind = kind; e.retryAt = retryAt || 0; return e;}
  async function fetchAll(config, fetcher, clock) {
    var url = 'https://api.modrinth.com/v2/project/' + project(config) + '/version';
    var controller = new AbortController(), timer = setTimeout(function () {controller.abort();}, number(config.requestTimeoutMs,10000,50,60000));
    try {
      var headers = {Accept:'application/json'};
      if (typeof window === 'undefined') headers['User-Agent']='IceWolf23X/CoreToolsX-website/1.0';
      var response = await fetcher(url,{headers:headers,credentials:'omit',cache:'no-store',signal:controller.signal});
      if (response.status===429) {
        var wait = Number(response.headers.get('retry-after') || response.headers.get('x-ratelimit-reset'));
        throw error('rateLimit','Modrinth rate limit',(clock||Date.now)()+number(wait,60,60,86400)*1000);
      }
      if (!response.ok) throw error(response.status===404?'notFound':'http','Modrinth HTTP '+response.status);
      var records = await response.json();
      if (!Array.isArray(records)) throw error('response','Invalid Modrinth response');
      // Keep the entire last good catalog if a listed build arrives incomplete.
      var listed = records.filter(function (r) {return r && r.status === 'listed';});
      if (!listed.length || records.some(function (r) {return !r || !r.status;}) ||
          makeSnapshot(listed,config).releases.length !== listed.length) {
        throw error('response','Incomplete Modrinth catalog');
      }
      return records;
    } catch (e) {
      if (e.kind) throw e;
      throw error(e.name==='AbortError'?'timeout':'network','Modrinth request failed');
    } finally {clearTimeout(timer);}
  }
  function createClient(config, options) {
    options = options || {};
    var id = project(config), now = options.now || Date.now, storage = options.storage, fetcher = options.fetch || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    var key = 'corex.modrinth-releases.v1:' + id;
    var snapshot = options.snapshot, raw = [], fetchedAt = 0, hasCache = false, pending = null, listeners = [];
    var state = {source:'snapshot', status:'idle', releases:[], warnings:[], updatedAt:null, error:null, retryAt:0};
    function valid(value) {return value && value.schemaVersion === 1 && value.provider === 'modrinth' && value.project === id && Array.isArray(value.releases) && value.releases.length > 0 && makeSnapshot(value.releases,config).releases.length === value.releases.length;}
    function setRecords(records) {var result = normalizeReleases(records, config); raw = records; state.releases = result.releases; state.warnings = result.warnings;}
    if (valid(snapshot)) {setRecords(snapshot.releases); state.updatedAt = snapshot.generatedAt;}
    try {
      var cached = JSON.parse(storage && storage.getItem(key) || 'null');
      if (valid(cached) && Number.isFinite(cached.fetchedAt) && cached.fetchedAt <= now() && cached.fetchedAt >= (Date.parse(state.updatedAt) || 0)) {
        setRecords(cached.releases); fetchedAt = cached.fetchedAt; hasCache = true; state.updatedAt = new Date(fetchedAt).toISOString(); state.source = 'cache';
      }
      if (valid(cached) && Number.isFinite(cached.retryAt) && cached.retryAt > now()) {
        state.retryAt = cached.retryAt; state.status = 'error';
        state.error = {kind:cached.error && cached.error.kind || 'network', message:'Modrinth refresh is temporarily unavailable.'};
      }
    } catch (_) { /* Storage is optional, including in file:// and privacy modes. */ }
    function notify() {listeners.forEach(function (fn) {fn(state);});}
    function persist() {
      try {if (storage) storage.setItem(key, JSON.stringify(Object.assign(makeSnapshot(raw, config, state.updatedAt), {fetchedAt:hasCache ? fetchedAt : null, retryAt:state.retryAt,error:state.error})));} catch (_) { /* Keep the in-memory catalog if storage is blocked/full. */ }
    }
    function load(opts) {
      opts = opts || {};
      if (pending) return pending;
      if (state.retryAt > now()) return Promise.resolve(state);
      if (!opts.force && hasCache && now() - fetchedAt < number(config.cacheMinutes, 15, 0, 1440) * 60000) {state.status = 'ready'; return Promise.resolve(state);}
      state.status = 'loading'; state.error = null; notify();
      // Start synchronously so concurrent calls share the same fetch chain.
      pending = (fetcher ? fetchAll(config, fetcher, now) : Promise.reject(error('network', 'Fetch is unavailable.')))
        .then(function (records) {
          var clean = makeSnapshot(records, config, new Date(now()).toISOString());
          setRecords(clean.releases); fetchedAt = now(); hasCache = true;
          state.source = 'live'; state.status = 'ready'; state.updatedAt = new Date(fetchedAt).toISOString(); state.error = null; state.retryAt = 0;
          persist();
        }).catch(function (e) {
          state.status = 'error'; state.error = {kind:e.kind || 'network', message:e.message}; state.retryAt = e.retryAt || now() + 60000; persist();
        }).then(function () {pending = null; notify(); return state;});
      return pending;
    }
    return {load:load,getState:function () {return state;},subscribe:function (fn) {listeners.push(fn); return function () {listeners = listeners.filter(function (x) {return x !== fn;});};}};
  }
  return {project:project, projectURL:projectURL, normalizeReleases:normalizeReleases, makeSnapshot:makeSnapshot, fetchAll:fetchAll, createClient:createClient};
}));
