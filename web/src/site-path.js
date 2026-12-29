import {sitePath,appPath,mountSrcset} from '../public/modules/site-path.js';

export function siteLocation(env) {
  const url = new URL(env.SITE_ORIGIN || 'http://127.0.0.1:8787');
  return {origin: url.origin, base: url.pathname.replace(/\/$/, '')};
}

export function publicURL(path, env) {
  const {origin, base} = siteLocation(env);
  return origin + sitePath(path, base);
}

export function relocatePublishedHTML(html, source, env) {
  const {base}=siteLocation(env), from=new URL(source), oldBase=from.pathname.replace(/\/$/,'');
  const target=siteLocation(env),oldSite=from.origin+oldBase,newSite=target.origin+target.base;
  const belongs=(value,site)=>value===site||['/','?','#'].some(separator=>value.startsWith(site+separator));
  html=html.replace(/https?:\/\/[^"'<>\s]+/g,value=>belongs(value,newSite)?value:belongs(value,oldSite)?newSite+value.slice(oldSite.length):value);
  html=html.replace(/\b(href|src|action|poster)=(['"])(\/[^'"]*)\2/g,(match,key,quote,value)=>`${key}=${quote}${sitePath(appPath(value,oldBase),base)}${quote}`);
  html=html.replace(/\b(srcset|imagesrcset)=(['"])([^'"]*)\2/g,(match,key,quote,value)=>{
    const normalized=value.split(',').map(candidate=>candidate.trim().replace(/^(\/\S*)/,url=>appPath(url,oldBase))).join(', ');
    return `${key}=${quote}${mountSrcset(normalized,base)}${quote}`;
  });
  return html.replace(/<html\b([^>]*)>/i,(match,attributes)=>`<html${/data-nomads-base=/.test(attributes)?attributes.replace(/data-nomads-base="[^"]*"/,`data-nomads-base="${base}"`):attributes+` data-nomads-base="${base}"`}>`);
}

const dynamicFiles = new Set(['/release.json', '/robots.txt', '/sitemap.xml']);
export const staticPath = path => !path.startsWith('/api/') && !path.startsWith('/map-tiles/') && !dynamicFiles.has(path) && /\.[a-z0-9]+$/i.test(path);

// Each group preserves the original cascade and resolves relative media from
// the same directory. Development and unrecognised layouts keep separate files.
export const styleBundles = {
  'nomads-frame.css':['style.css','rankings.css','agent.css','system.css','share.css'],
  'nomads-rank.css':['ranking-controls.css','ranking-presentation.css','ranking-seasons.css'],
};

export const pageEntries = {
  ranking:['workday-ui'],
  city:['city-ui','city-places','city-profile-invitation'],
};

// Live and published fallback pages use the same entry points. Only replace
// a complete set, so an old snapshot never loses its initializer.
function pageApp(html,base) {
  const common=`<script src="${base}/app.js" type="module"></script>`;
  if (!html.includes(common)) return html;
  for (const [page,modules] of Object.entries(pageEntries)) {
    const entries=modules.map(name=>`<script type="module" src="${base}/modules/${name}.js"></script>`);
    if (!entries.every(entry=>html.includes(entry))) continue;
    for (const entry of entries) html=html.replace(entry,'');
    return html.replace(common,`<script src="${base}/${page}-app.js" type="module"></script>`)
      .replace(/<link rel="modulepreload" href="[^"]*\/modules\/[a-z0-9-]+\.js">/g,'');
  }
  return html;
}

// A version on app.js alone is lost when the browser resolves ./modules/…
// Include it in the directory so preloads, static imports and lazy imports
// share a cache namespace. Only generated production IDs are used as paths.
export function releaseScripts(html,env) {
  if (!/^nomads-[a-f0-9]{16}$/.test(env.RELEASE_ID || '')) return html;
  const {base}=siteLocation(env);
  if (env.PAGE_APPS==='true') html=pageApp(html,base);
  const link=file=>`<link rel="stylesheet" href="${base}/${file}">`;
  for (const [file,styles] of Object.entries(styleBundles)) {
    html=html.replace(styles.map(link).join(''),link(file));
  }
  // Local previews without a release build still use the source photos.
  html=html.replace('<div id="ranking-list">','<div id="ranking-list" data-card-photos>');
  // The last sheet is near the end of a large document. Discover it early
  // without moving its rules ahead of the page-specific CSS.
  if (html.includes(link('editorial.css'))) {
    html=html.replace('</head>',`<link rel="preload" as="style" href="${base}/editorial.css"></head>`);
  }
  return html.replace(/\b(src|href)=(["'])(\/[^"'<>]+\.(?:js|css))\2/g,(match,attr,q,path)=>{
    const local=appPath(path,base);
    // Keep relative icon and image paths inside the existing mount.
    if (attr==='href' && sheet.test(local)) return `${attr}=${q}${path}?v=${env.RELEASE_ID}${q}`;
    if (!/^\/(?:(?:city-|ranking-)?app|modules\/[a-z0-9-]+)\.js$/.test(local)) return match;
    return `${attr}=${q}${base}/client/${env.RELEASE_ID}${local}${q}`;
  });
}

// Resolve only the public module graph, never arbitrary public files or
// internal snapshot paths. Older open pages can still fetch lazy imports.
const clientScript=/^\/client\/nomads-[a-f0-9]{16}\/((?:city-|ranking-)?app\.js|modules\/[a-z0-9-]+\.js|guide-assets\/budget-model\.mjs|vendor\/(?:qrcode\/qrcode|fflate\/fflate)\.mjs)$/;

const sheet=/^\/(?:[a-z0-9-]+|vendor\/leaflet\/leaflet)\.css$/;

// The static binding can ignore Range. A player probes the first bytes and
// then requests a single byte span near the selected chapter.
async function filmResponse(request, asset) {
  if (asset.status !== 200 || !/^video\/mp4\b/i.test(asset.headers.get('Content-Type') || '')
      || asset.headers.has('Content-Encoding')) return asset;
  const headers = new Headers(asset.headers);
  headers.set('Accept-Ranges', 'bytes');
  const full = () => new Response(request.method === 'HEAD' ? null : asset.body, {headers});
  const range = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get('Range') || '');
  if (request.method !== 'GET' || !range || (!range[1] && !range[2])) return full();
  const validator = request.headers.get('If-Range');
  if (validator && (!validator.startsWith('"') || validator !== headers.get('ETag'))) return full();

  // The publication check caps each clip at 4.4 MB. Keep ordinary playback
  // streaming and only buffer a slice when the binding cannot serve it.
  const knownLength = Number(headers.get('Content-Length'));
  const bytes = knownLength > 0 ? null : await asset.arrayBuffer();
  const size = bytes ? bytes.byteLength : knownLength;
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
  if (start > end) {
    if (!bytes) await asset.body?.cancel();
    headers.set('Content-Range', 'bytes */' + size);
    headers.set('Content-Length', '0');
    return new Response(null, {status:416, headers});
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  const body = start === 0 && end === size - 1
    ? bytes || asset.body
    : new Uint8Array(bytes || await asset.arrayBuffer(), start, end - start + 1);
  return new Response(body, {status:206, headers});
}

async function staticAsset(request, env) {
  const url=new URL(request.url);
  const script=url.pathname.match(clientScript);
  const style=sheet.test(url.pathname) && /^\?v=nomads-[a-f0-9]{16}$/.test(url.search);
  if (script || style) {
    const current = env.PREVIEW === 'false' && (style ? url.search === '?v='+env.RELEASE_ID : url.pathname.startsWith('/client/'+env.RELEASE_ID+'/'));
    if (script) url.pathname='/'+script[1];
    if (style) url.search='';
    const asset = await env.ASSETS.fetch(new Request(url,request));
    // An old URL can resolve to newer bytes after a deploy. Only give the
    // current version a browser lifetime, never the compatibility route.
    const mime=style ? /^text\/css\b/i : /javascript/i;
    if (!current || asset.status !== 200 || !mime.test(asset.headers.get('Content-Type') || '')) return asset;
    const headers = new Headers(asset.headers);
    headers.set('Cache-Control', 'private, max-age=86400');
    return new Response(request.method === 'HEAD' ? null : asset.body, {headers});
  }
  const asset = await env.ASSETS.fetch(request);
  if (/^\/films\/\d{4}-\d{2}\/tour\.mp4$/.test(url.pathname)) return filmResponse(request, asset);
  if (!url.pathname.startsWith('/city-guides/')) return asset;
  const headers = new Headers(asset.headers);
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  return new Response(request.method === 'HEAD' ? null : asset.body, {status:asset.status, headers});
}

function mountedRedirect(response, requestURL, env) {
  const location = response.headers.get('Location');
  if (!location || response.status < 300 || response.status >= 400) return response;
  const target = new URL(location, requestURL), {origin} = siteLocation(env);
  if (![origin, requestURL.origin].includes(target.origin)) return response;
  const headers = new Headers(response.headers);
  headers.set('Location', publicURL(target.pathname + target.search + target.hash, env));
  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

// Keep s-maxage on the Worker's release-keyed cache entry. The outer proxy
// otherwise replays the first visitor's compressed HTML to incompatible clients.
function mountedDocument(response, request, env) {
  const policy = response.headers.get('Cache-Control') || '';
  const type = response.headers.get('Content-Type') || '';
  if (!/^(?:text\/html|application\/(?:json|xml))\b/i.test(type)) return response;
  // A Worker cache hit may increase max-age to 14400 and reorder directives.
  const directives = policy.toLowerCase().split(',').map(value => value.split('=')[0].trim());
  const shared = directives.includes('public') && directives.includes('s-maxage') && !directives.includes('no-store');
  // The public reverse proxy does not serve Cloudflare's /cdn-cgi/rum.
  // Suppress edge injection only here, after the Worker cache, not on APIs.
  const proxiedHTML=env.PREVIEW==='false' && env.SITE_ORIGIN==='https://roamorrow.com/nomads'
    && !staticPath(new URL(request.url).pathname) && /^text\/html\b/i.test(type) && response.status===200;
  if (!shared && !proxiedHTML) return response;
  const headers = new Headers(response.headers);
  if (shared) headers.set('Cache-Control', 'private, max-age=0, must-revalidate');
  const vary = (headers.get('Vary') || '').toLowerCase().split(',').map(token => token.trim());
  if (!vary.includes('*') && !vary.includes('accept-encoding')) headers.append('Vary', 'Accept-Encoding');
  if (proxiedHTML) {
    headers.append('Cache-Control','no-transform');
    // no-transform also disables edge compression. Negotiate the original
    // client's coding, never Cloudflare's rewritten Accept-Encoding header.
    const accept=request.cf?.clientAcceptEncoding ?? request.headers.get('Accept-Encoding') ?? '';
    const gzip=accept.split(',').some(part=>{
      const coding=part.match(/^\s*gzip\s*(?:;\s*q\s*=\s*(1(?:\.0{0,3})?|0(?:\.\d{0,3})?)\s*)?$/i);
      return coding && Number(coding[1] ?? 1)>0;
    });
    if (gzip && !headers.has('Content-Encoding') && (response.body || request.method==='HEAD')) {
      headers.set('Content-Encoding','gzip');
      headers.delete('Content-Length');
      return new Response(response.body?.pipeThrough(new CompressionStream('gzip')) ?? null,
        {status:response.status,headers,encodeBody:'manual'});
    }
  }
  return new Response(response.body, {status:response.status, statusText:response.statusText, headers});
}

// Workers Assets normally precede the script. run_worker_first lets legacy URLs
// redirect while the binding still serves the unmounted file paths explicitly.
// https://developers.cloudflare.com/workers/static-assets/routing/worker-script/
export async function mountedRequest(request, env, ctx, handler) {
  const url = new URL(request.url), {origin, base} = siteLocation(env);
  const localPath=appPath(url.pathname,base);
  let decodedPath = localPath;
  try {decodedPath = decodeURIComponent(localPath);} catch {}
  // Only the asset binding may read publication storage. Public pages use
  // /guides/ and the reviewed fallback renderer, including during a DB outage.
  if (/^\/(?:published-pages|city-guides)(?:\/|$)/.test(decodedPath)) {
    return new Response(request.method === 'HEAD' ? null : 'Not found', {status: 404, headers: {
      'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store',
    }});
  }
  if(localPath==='/local-data/'&&env.ASSETS&&['GET','HEAD'].includes(request.method)){
    const asset=await env.ASSETS.fetch(new Request(new URL('/local-data.html',url)));
    const headers=new Headers(asset.headers);headers.set('X-Robots-Tag','noindex, nofollow');headers.set('Cache-Control','no-store');
    headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    return new Response(request.method==='HEAD'?null:asset.body,{status:asset.status,headers});
  }
  if (!base) {
    if (staticPath(url.pathname) && env.ASSETS) return staticAsset(request,env);
    return handler(request, env, ctx);
  }
  const mounted = url.pathname === base || url.pathname.startsWith(base + '/');
  if (!mounted) {
    // Already-open legacy pages keep their same-origin lazy modules and maps.
    if(staticPath(url.pathname)&&env.ASSETS)return staticAsset(request,env);
    if(url.pathname.startsWith('/map-tiles/')||url.pathname==='/api/rankings')return handler(request,{...env,SITE_ORIGIN:url.origin.replace(/^http:/,'https:')},ctx);
    // Keep already-open legacy conversations usable; public navigation moves.
    if(url.pathname.startsWith('/api/agent/'))return handler(request,{...env,SITE_ORIGIN:url.origin.replace(/^http:/,'https:')},ctx);
    if (env.LEGACY_REDIRECT === 'true') return new Response(null,{status:308,headers:{Location:publicURL(url.pathname + url.search, env),'Cache-Control':'no-store'}});
    return handler(request, {...env, SITE_ORIGIN: env.PREVIEW==='false'?url.origin.replace(/^http:/,'https:'):url.origin}, ctx);
  }
  const internalURL = new URL(url);
  internalURL.protocol = new URL(origin).protocol;
  internalURL.host = new URL(origin).host;
  internalURL.pathname = url.pathname.slice(base.length) || '/';
  const internal = new Request(internalURL, request);
  const response = staticPath(internalURL.pathname) && env.ASSETS
    ? await staticAsset(internal, env) : await handler(internal, env, ctx);
  return mountedDocument(mountedRedirect(response, internalURL, env),request,env);
}
