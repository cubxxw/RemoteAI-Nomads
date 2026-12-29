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

// A version on app.js alone is lost when the browser resolves ./modules/…
// Include it in the directory so preloads, static imports and lazy imports
// share a cache namespace. Only generated production IDs are used as paths.
export function releaseScripts(html,env) {
  if (!/^nomads-[a-f0-9]{16}$/.test(env.RELEASE_ID || '')) return html;
  const {base}=siteLocation(env);
  return html.replace(/\b(src|href)=(["'])(\/[^"'<>]+\.js)\2/g,(match,attr,q,path)=>{
    const local=appPath(path,base);
    if (!/^\/(?:app|modules\/[a-z0-9-]+)\.js$/.test(local)) return match;
    return `${attr}=${q}${base}/client/${env.RELEASE_ID}${local}${q}`;
  });
}

// Resolve only the public module graph, never arbitrary public files or
// internal snapshot paths. Older open pages can still fetch lazy imports.
const clientScript=/^\/client\/nomads-[a-f0-9]{16}\/(app\.js|modules\/[a-z0-9-]+\.js|guide-assets\/budget-model\.mjs|vendor\/(?:qrcode\/qrcode|fflate\/fflate)\.mjs)$/;

async function staticAsset(request, env) {
  const url=new URL(request.url);
  const script=url.pathname.match(clientScript);
  if (script) {
    const current = env.PREVIEW === 'false' && url.pathname.startsWith('/client/'+env.RELEASE_ID+'/');
    url.pathname='/'+script[1];
    const asset = await env.ASSETS.fetch(new Request(url,request));
    // An old URL can resolve to newer bytes after a deploy. Only give the
    // current version a browser lifetime, never the compatibility route.
    if (!current || asset.status !== 200 || !/javascript/i.test(asset.headers.get('Content-Type') || '')) return asset;
    const headers = new Headers(asset.headers);
    headers.set('Cache-Control', 'private, max-age=86400');
    return new Response(request.method === 'HEAD' ? null : asset.body, {headers});
  }
  const asset = await env.ASSETS.fetch(request);
  if (!new URL(request.url).pathname.startsWith('/city-guides/')) return asset;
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
function mountedDocument(response) {
  const policy = response.headers.get('Cache-Control') || '';
  const type = response.headers.get('Content-Type') || '';
  if (!/^(?:text\/html|application\/(?:json|xml))\b/i.test(type)) return response;
  // A Worker cache hit may increase max-age to 14400 and reorder directives.
  const directives = policy.toLowerCase().split(',').map(value => value.split('=')[0].trim());
  if (!directives.includes('public') || !directives.includes('s-maxage') || directives.includes('no-store')) return response;
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, max-age=0, must-revalidate');
  const vary = (headers.get('Vary') || '').toLowerCase().split(',').map(token => token.trim());
  if (!vary.includes('*') && !vary.includes('accept-encoding')) headers.append('Vary', 'Accept-Encoding');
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
  return mountedDocument(mountedRedirect(response, internalURL, env));
}
