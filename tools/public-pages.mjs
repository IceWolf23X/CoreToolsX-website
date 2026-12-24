/** Materialize branch-hosted documents and return the exact files safe to publish. */
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import modrinth from '../assets/js/core/modrinth-releases.js';

export function social(title, description, url, image, schema) {
  return [
    ['og:type','website'], ['og:title',title], ['og:description',description],
    ['og:url',url], ['og:image',image], ['twitter:card','summary_large_image'],
    ['twitter:title',title], ['twitter:description',description], ['twitter:image',image]
  ].map(([key,value])=>'<meta '+(key.startsWith('og:')?'property':'name')+'="'+key+'" content="'+value+'">').join('\n')+
    '\n<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org',...schema}).replaceAll('<','\\u003c')+'</script>\n';
}

export async function publicPages(root,check) {
  const read=file=>fs.readFile(path.join(root,file),'utf8');
  const ctx=vm.createContext({window:{}});
  for(const name of ['data/site-config','data/ui-text','data/landing-content','data/docs-content',
    'generated/releases','generated/docs-bodies','generated/config-files','utils','core/renderer']){
    vm.runInContext(await read('assets/js/'+name+'.js'),ctx,{timeout:1500});
  }
  const {COREX_SITE:site,COREX_DOCS:docs,COREX_LANDING:landing,COREX_RENDERER:view,
    COREX_CONFIG_FILES:configs,CCX_UTILS:utils}=ctx.window;
  const E=utils.escapeHTML, product=site.brand.product, base=(site.previewUrl || site.links.official);
  const showcase=landing.showcase, articles=new Map(docs.articles.map(a=>[a.id,a]));
  const shell=await read('index.html');
  const files=[], seen=new Set();
  function link(url,label){return '<a href="'+E(url)+'">'+E(label)+'</a>';}
  function doc(id,label){
    if(!articles.has(id))throw Error('Missing documentation: '+id);
    return link('/docs/'+id+'/',label||articles.get(id).title);
  }
  function links(html,prefix='./'){
    return html.replace(/href="(#\/[^"]*)"/g,(_,hash)=>'href="'+utils.publicPath(hash)+'"')
      .replace(/(src|href)="(assets\/|privacy\.html|reference\.html|features\/)/g,'$1="/$2')
      .replace(/(src|href)="\/(?!\/)/g,'$1="'+prefix);
  }
  async function write(file,html){
    let dir=root;
    for(const segment of file.split('/').slice(0,-1)){
      dir=path.join(dir,segment);
      if(!check)await fs.mkdir(dir).catch(e=>{if(e.code!=='EEXIST')throw e;});
      if(!(await fs.lstat(dir)).isDirectory())throw Error('Unsafe public directory '+dir);
    }
    const dest=path.join(root,file);
    const stat=await fs.lstat(dest).catch(e=>{if(e.code!=='ENOENT')throw e;});
    if(stat&&!stat.isFile())throw Error('Unsafe public file '+file);
    if(stat && await read(file)===html)return;
    if(check)throw Error('Stale page '+file+' — run node tools/build-sitemap.mjs .');
    await fs.writeFile(dest,html);
  }
  function mount(template,content){
    return template.replace(/<div id="app-root">[\s\S]*?<\/div>\s*<\/body>/,()=>'<div id="app-root">'+content+'</div>\n</body>');
  }
  const header=view.header(), footer=view.footer();
  await write('index.html',mount(shell,links(header+view.landing())));
  const reference=await read('reference.html');
  const directory=docs.groups.map(g=>'<h2>'+E(g.label)+'</h2><ul>'+docs.articles.filter(a=>a.group===g.id).map(a=>'<li>'+doc(a.id)+'</li>').join('')+'</ul>').join('');
  await write('reference.html',mount(reference,'<main class="static-reference prose"><h1>'+E(product)+' reference</h1>'+links(directory)+'</main>'));

  async function add(slug,name,description,content,route='',parents=[],image=site.brand.logo){
    if(!/^(?:[a-z0-9-]+\/)+$/.test(slug)||seen.has(slug))throw Error('Invalid or duplicate page '+slug);
    seen.add(slug);
    const url=new URL(slug,base).href;
    const label=name.length+product.length+3>65 ? name.split(' · ')[0] : name;
    const title=E(label+' | '+product);
    if(description.length>160) description=description.slice(0,160).replace(/ [^ ]*$/,'')+'…';
    const trail=[['Home',''],...parents,[name,slug]];
    const crumbs=trail.map(([label,part],i)=>i===trail.length-1?E(label):link('/'+part,label)).join(' / ');
    const schema={'@type':'WebPage',name,url,description,breadcrumb:{'@type':'BreadcrumbList',
      itemListElement:trail.map(([label,part],i)=>({'@type':'ListItem',position:i+1,name:label,item:new URL(part,base).href}))}};
    const meta=(site.previewUrl?'<meta name="robots" content="noindex,follow">\n':'')+'<title>'+title+'</title>\n<meta name="description" content="'+E(description)+'">\n<link rel="canonical" href="'+E(url)+'">\n'+
      social(title,E(description),E(url),E(new URL(image,base).href),schema);
    const body='<main id="landing-main" tabindex="-1" class="container showcase"'+(route?'':' data-feature-page')+'><nav class="breadcrumbs" aria-label="Breadcrumb">'+crumbs+'</nav><h1>'+E(name)+'</h1>'+content+'</main>';
    const html=mount(shell,header+body+footer)
      .replace(/<!-- COREX_SEO_START -->[\s\S]*?<!-- COREX_SEO_END -->/,()=>meta)
      .replace('<html ','<html data-nested ').replace('<body>','<body data-route="'+E(route)+'">');
    const file=slug+'index.html';
    await write(file,links(html,'../'.repeat(slug.split('/').length-1)));
    files.push({path:slug,file});
  }
  for(const mode of ['overview','instructions']){
    const title=mode==='overview'?'Feature overview':'Installation and configuration';
    const intro=mode==='overview'?articles.get('overview/introduction').description:
      'Install '+product+' on Paper, check configuration defaults, and find commands, permissions and troubleshooting steps.';
    const lists=docs.groups.filter(g=>(g.id==='overview')===(mode==='overview')).map(g=>
      '<section><h2>'+E(g.label)+'</h2><ul>'+docs.articles.filter(a=>a.group===g.id).map(a=>'<li>'+doc(a.id)+' — '+E(a.description)+'</li>').join('')+'</ul></section>').join('');
    await add('docs/'+mode+'/',title,intro,'<p>'+intro+'</p>'+lists,'#/docs/'+mode);
  }
  for(const a of docs.articles){
    const overview=a.group==='overview', group=docs.groups.find(g=>g.id===a.group).label;
    const desc=a.description.startsWith('Complete documentation reference')?
      a.bodyHtml.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().slice(0,155).replace(/ [^ ]*$/,'')+'…':a.description;
    const body=a.bodyHtml.replace(/<div class="config-file-mount" data-config-file="([^"]+)"><\/div>/g,
      (_,id)=>'<pre><code>'+E(configs.files[id].content)+'</code></pre>');
    const hub=overview?'overview':'instructions';
    await add('docs/'+a.id+'/',a.title+' · '+group,a.title+' — '+desc,
      '<article class="prose">'+body+'</article><p>'+link('/docs/'+hub+'/','Browse documentation')+' · '+link('/releases/','Download '+product)+'</p>',
      '#/docs/'+a.id,[['Documentation','docs/'+hub+'/']]);
  }
  if(showcase){
    const cards=showcase.features.map(f=>'<section><h2>'+link('/features/'+f.slug+'/',f.title)+'</h2><p>'+E(f.summary)+'</p></section>').join('');
    const groups=showcase.groups.map(([title,...items])=>'<section><h2>'+E(title)+'</h2><div class="showcase-links">'+items.map(([label,id])=>doc(id,label)).join('')+'</div></section>').join('');
    const cover='assets/img/demos/'+showcase.demo+'.webp', gif=showcase.source+showcase.demo+'.gif';
    await fs.access(path.join(root,cover));
    await add('features/',showcase.title,showcase.summary,`
      <p>${E(showcase.intro)}</p>
      <figure class="demo brand-demo"><img id="demo-image" src="/${cover}" width="960" height="360" alt="${E(showcase.alt)}" decoding="async">
      <figcaption><button class="button primary" data-play-demo="${E(gif)}" aria-controls="demo-image" aria-pressed="false">Play animation</button>
      <a href="${E(gif)}" rel="noreferrer">Open original GIF</a></figcaption></figure>
      <div class="showcase-grid">${cards}</div>${groups}`, '',[],cover);
    for(const f of showcase.features){
      const poster='assets/img/demos/'+f.demo+'.svg';
      const next=showcase.features.find(item=>item.slug===f.related);
      await fs.access(path.join(root,poster));
      await add('features/'+f.slug+'/',f.title,f.summary,`
        <figure class="demo"><img src="/${poster}" width="1056" height="592" alt="${E(f.alt)}" decoding="async"></figure>
        <div class="story"><p>${E(f.summary)}</p>
        <section><h2>In game</h2><p>${E(f.example)}</p></section>
        <section><h2>How it connects</h2><p>${E(f.integration)}</p>${link('/features/'+next.slug+'/',next.title)}</section>
        <section><h2>Set it up</h2><div class="showcase-links">${f.docs.map(id=>doc(id)).join('')}</div>
        <a class="button primary" href="/releases/">Download ${E(product)}</a></section></div>`,
        '',[['Features','features/']],cover);
    }
  }
  const builds=modrinth.normalizeReleases(ctx.window.COREX_RELEASES.releases,site.releases).releases;
  const notes=builds.filter(r=>r.paper).map(r=>{
    const prose=r.changelogHtml.replace(/<(\/?)h([1-6])>/g,(_,slash,n)=>'<'+slash+'h'+Math.min(6,Number(n)+2)+'>');
    return '<section><h2>'+E(r.version)+' · '+E(r.channel)+'</h2><p>'+link(r.paper.path,'Download on Modrinth')+'</p><div class="release-markdown">'+prose+'</div></section>';
  }).join('');
  await add('releases/','Downloads and releases','Read the '+product+' changelog and select a Paper build to download from its version page on Modrinth.',
    '<div class="showcase-links">'+link(site.links.modrinth+'/versions','Versions on Modrinth')+doc(docs.hubs.instructionStarts[0])+'</div>'+notes,'#/releases');
  return files;
}
