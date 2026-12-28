#!/usr/bin/env python3
"""Batch literature harvest: OpenAlex + arXiv + DBLP + Crossref + Scopus (Elsevier)
Topic: realistic squishy/deformable toy rendering, soft-body physics, thin-film plastic,
fracture, subsurface scattering, PBD/XPBD/MPM, WebGPU/WebGL rendering.
"""
import json, os, re, sys, time, urllib.parse, urllib.request, concurrent.futures, hashlib
from datetime import datetime

OUT = 'research'
os.makedirs(OUT, exist_ok=True)
ELSEVIER_API_KEY = os.environ.get('ELSEVIER_API_KEY', '855fb4cdef0ef144ea35b4f6f58b977a')

QUERIES = [
    # 物理与形变数学
    'position based dynamics soft body deformation',
    'XPBD extended position based dynamics',
    'soft body tearing fracture simulation real time',
    'elasticity finite element deformation mass spring',
    'shape matching deformation cloth soft body',
    'material point method elastoplastic fracture',
    'viscoelastic soft body simulation',
    'contact collision soft body real-time',
    'hyperelastic material model rubber silicone',
    'large deformation continuum mechanics constitutive',
    'co-rotational linear elasticity FEM',
    'divide and conquer constraint solver PBD',
    'strain limiting cloth simulation',
    'volumetric mesh deformation squash stretch',
    # 材质与真实感渲染
    'thin translucent subsurface scattering plastic film',
    'subsurface scattering random walk skin wax',
    'thin film iridescence BRDF',
    'thin film interference shading',
    'microfacet BRDF GGX specular occlusion',
    'micro shadowing ambient occlusion specular',
    'screen space reflections stochastic denoising',
    'hi-Z screen space ray tracing',
    'parallax corrected cube map box projection',
    'reflection capture Lumen real time reflections',
    'image based lighting prefiltered environment',
    'transparent material refraction dispersion rendering',
    'glossy translucent polymer appearance',
    'sheen fabric velvet BRDF',
    'photorealistic food rendering bread pastry',
    'procedural crust bread shading',
    'multi layer subsurface scattering chocolate',
    'clearcoat dual lobe specular BRDF',
    'path tracing real time WebGPU denoising',
    'temporal anti aliasing real time rendering',
    'anti aliasing subpixel stochastic rasterization',
    'spectral rendering metamerism',
    'neutral tone mapping ACES filmic',
    'gaussian splatting deformable',
    # 包装/袋/膜/撕裂
    'plastic bag crumpling simulation',
    'thin shell bending constraints cloth wrinkles',
    'membrane tearing simulation',
    'shrink wrap packaging simulation',
    'crumpled thin sheet rendering',
    'wrinkled transparent plastic shader',
    'adhesive slime stretch simulation',
    'viscoelastic slime fluid simulation',
    'viscous fluid squeeze simulation',
    'fracture crack pattern procedural brittle',
    'brittle fracture chocolate crack simulation',
    'damage mechanics cohesive zone fracture',
    # 几何/法线/网格处理
    'mesh remeshing topology repair',
    'normal transfer high poly to low poly',
    'mesh decimation quadric error metrics',
    'signed distance field collision',
    'manifold repair triangle mesh',
    'UV unwrapping atlas packing',
    'tangent space normal mapping',
    'bump mapping derivative perturbation',
    # web / realtime
    'WebGPU real time rendering physics',
    'GPU compute soft body simulation',
    'compute shader position based dynamics',
    'immersed boundary method soft body',
    'agentic graphics LLM shader generation feedback',
]

def fetch(url, timeout=25, headers=None):
    req = urllib.request.Request(url, headers=headers or {'User-Agent':'Mozilla/5.0 (research; mailto:research@example.com)'})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode('utf-8','replace')
    except Exception as e:
        return 0, str(e)

def inv_abstract(inv):
    if not inv: return ''
    pos={}
    for w,idxs in inv.items():
        for i in idxs: pos[i]=w
    return ' '.join(pos[k] for k in sorted(pos))

def openalex(q):
    url='https://api.openalex.org/works?search='+urllib.parse.quote(q)+'&per-page=50&mailto=research@example.com'
    st,txt=fetch(url)
    if st!=200: return []
    try: d=json.loads(txt)
    except: return []
    out=[]
    for w in d.get('results',[]):
        out.append(dict(src='openalex',query=q,year=w.get('publication_year'),
            title=w.get('display_name'),doi=w.get('doi'),cited=w.get('cited_by_count'),
            venue=(w.get('primary_location') or {}).get('source',{}).get('display_name') if (w.get('primary_location') or {}).get('source') else '',
            abstract=inv_abstract(w.get('abstract_inverted_index')),
            url=w.get('doi') or w.get('id'),
            open_access=(w.get('open_access') or {}).get('oa_url')))
    return out

def arxiv(q):
    url='https://export.arxiv.org/api/query?search_query=all:'+urllib.parse.quote(q)+'&max_results=50&sortBy=relevance'
    st,txt=fetch(url,35)
    if st!=200: return []
    out=[]
    for m in re.finditer(r'<entry>(.*?)</entry>', txt, re.S):
        e=m.group(1)
        g=lambda k: (re.search(r'<'+k+r'>(.*?)</'+k+r'>', e, re.S).group(1).strip().replace('\n',' ') if re.search(r'<'+k+r'>(.*?)</'+k+r'>',e,re.S) else '')
        out.append(dict(src='arxiv',query=q,year=int(g('published')[:4] or 0),title=g('title'),
            doi=g('id'),cited=0,venue='arXiv',abstract=g('summary'),url=g('id'),open_access=g('id').replace('/abs/','/pdf/')))
    return out

def dblp(q):
    url='https://dblp.org/search/publ/api?q='+urllib.parse.quote(q)+'&format=json&h=100'
    st,txt=fetch(url)
    if st not in (200,202): return []
    try: d=json.loads(txt)
    except: return []
    out=[]
    for h in d.get('result',{}).get('hits',{}).get('hit',[]):
        i=h['info']
        out.append(dict(src='dblp',query=q,year=int(i.get('year',0) or 0),title=i.get('title'),
            doi=i.get('doi'),cited=0,venue=i.get('venue'),abstract='',url=i.get('ee') or i.get('url'),open_access=''))
    return out

def crossref(q):
    url='https://api.crossref.org/works?query='+urllib.parse.quote(q)+'&rows=30&select=title,DOI,issued,container-title,abstract'
    st,txt=fetch(url)
    if st!=200: return []
    try: d=json.loads(txt)
    except: return []
    out=[]
    for i in d.get('message',{}).get('items',[]):
        yr=(i.get('issued',{}).get('date-parts') or [[0]])[0][0]
        out.append(dict(src='crossref',query=q,year=yr,title=(i.get('title') or [''])[0],doi=i.get('DOI'),
            cited=i.get('is-referenced-by-count',0),venue=(i.get('container-title') or [''])[0],
            abstract=re.sub('<[^>]+>','',i.get('abstract','')),url='https://doi.org/'+str(i.get('DOI','')),open_access=''))
    return out

def scopus(q):
    url='https://api.elsevier.com/content/search/scopus?query=TITLE-ABS-KEY('+urllib.parse.quote(q)+')&count=25&apiKey='+ELSEVIER_API_KEY
    st,txt=fetch(url,30,{'X-ELS-APIKey':ELSEVIER_API_KEY,'Accept':'application/json'})
    if st!=200: return []
    try: d=json.loads(txt)
    except: return []
    out=[]
    for e in d.get('search-results',{}).get('entry',[]):
        out.append(dict(src='scopus',query=q,year=int((e.get('prism:coverDate','') or '0')[:4] or 0),
            title=e.get('dc:title'),doi=e.get('prism:doi'),cited=int(e.get('citedby-count',0) or 0),
            venue=e.get('prism:publicationName'),abstract=e.get('dc:description',''),
            url=e.get('prism:url'),open_access=''))
    return out

SOURCES = [('openalex',openalex),('dblp',dblp),('crossref',crossref),('scopus',scopus),('arxiv',arxiv)]

def main():
    allp=[]
    stats={}
    jobs=[(sname,fn,q) for q in QUERIES for sname,fn in SOURCES]
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        futs={ex.submit(fn,q):(sname,q) for sname,fn,q in jobs}
        for fut in concurrent.futures.as_completed(futs):
            sname,q=futs[fut]
            try: res=fut.result()
            except Exception as e: res=[]
            stats[sname]=stats.get(sname,0)+len(res)
            allp.extend(res)
    # dedupe by normalized title
    seen={}; dedup=[]
    for p in allp:
        k=re.sub(r'[^a-z0-9]','',(p.get('title') or '').lower())[:120]
        if not k: continue
        if k in seen:
            # prefer record with abstract / higher citations
            old=seen[k]
            if (len(p.get('abstract') or '')>len(old.get('abstract') or '')) or (p.get('cited',0)>old.get('cited',0)):
                old_sources=set(old.get('sources',[])); old_sources.add(p['src']); p['sources']=sorted(old_sources)
                seen[k]=p
                dedup[dedup.index(old)]=p
            else:
                old.setdefault('sources',[old['src']]); 
                if p['src'] not in old['sources']: old['sources'].append(p['src'])
            continue
        p['sources']=[p['src']]; seen[k]=p; dedup.append(p)
    dedup.sort(key=lambda x:(x.get('year') or 0, x.get('cited') or 0), reverse=True)
    with open(os.path.join(OUT,'papers.json'),'w') as f: json.dump(dedup,f,ensure_ascii=False,indent=1)
    with open(os.path.join(OUT,'papers.md'),'w') as f:
        f.write('# 相关论文检索归档\n\n自动生成于 '+datetime.now().isoformat()+' | 查询词 '+str(len(QUERIES))+' 组 | 去重后 '+str(len(dedup))+' 篇 | 原始命中 '+str(stats)+'\n\n')
        for i,p in enumerate(dedup):
            f.write(f"{i+1}. [{p.get('year')}] {p.get('title')} — *{p.get('venue') or ''}* (cit {p.get('cited',0)}, {'/'.join(p.get('sources',[]))}) {p.get('url') or ''}\n")
    print('RAW',stats,'DEDUP',len(dedup),flush=True)

if __name__=='__main__': main()
