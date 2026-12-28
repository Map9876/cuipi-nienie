import json,urllib.parse,urllib.request,re,concurrent.futures
CANON=[
 'Position Based Dynamics Muller 2007',
 'XPBD Position-Based Simulation of Compliant Constrained Dynamics',
 'Vertex Block Descent Macklin 2024',
 'Meshless Deformations Based on Shape Matching',
 'XR-PBD Position Based Dynamics tearing piercing',
 'OmniBody voxel real-time soft body',
 'Horizon-Based Ambient Occlusion HBAO',
 'Stochastic Screen-Space Reflections',
 'Box Projected Cubemap Reflection',
 'Physically Based Shading at Disney Burley',
 'Microfacet Models for Refraction through Rough Surfaces GGX',
 'Random-Walk Subsurface Scattering for Practical Rendering',
 'Thin-Film Iridescence BRDF',
 'Specular Occlusion Environment Map',
 'A Separable Subsurface Scattering Jimenez',
 'Real-Time Subsurface Scattering Screen Space',
 'Shading Models in Film and Game Production',
 'A Survey of Deformable Mesh Simulation',
 'Material Point Method for Soft Body Simulation',
 'Elasticity Based Deformation Mass Spring Survey',
 'Stable Constrained Dynamics',
 'Strain Based Dynamics for Cloth',
 'Fast Simulation of Inextensible Cloth',
 'Detailed Rigid Body Simulation with Extended Position Based Dynamics',
 'Phase Field Fracture Brittle',
 'Cohesive Zone Model Crack Propagation',
 'Chocolate fracture mechanics texture',
 'Bread crust porous food image based rendering',
 'Thin shell buckling crumpling sheet',
 'Plastic film wrinkling rendering',
 'WebGPU compute shader soft body physics',
 'Temporal Anti-Aliasing UE5 TSR',
 'Filmic Tone Mapping ACES',
 'Screen Space Refraction Transparent',
 'RenderMan Thin Translucent Subsurface',
 'Agentic Graphics LLM Feedback Loop',
]
def get(url):
    try:
        req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (research)'})
        with urllib.request.urlopen(req,timeout=20) as r: return r.read().decode('utf-8','replace')
    except Exception as e: return ''
def oa(q):
    t=get('https://api.openalex.org/works?search='+urllib.parse.quote(q)+'&per-page=5&mailto=research@example.com')
    try: d=json.loads(t)
    except: return []
    out=[]
    for w in d.get('results',[]):
        inv=w.get('abstract_inverted_index') or {}
        pos={}
        for word,idxs in inv.items():
            for i in idxs: pos[i]=word
        out.append(dict(src='canon:openalex',query=q,year=w.get('publication_year'),title=w.get('display_name'),
            doi=w.get('doi'),cited=w.get('cited_by_count'),venue=((w.get('primary_location') or {}).get('source') or {}).get('display_name'),
            abstract=' '.join(pos[k] for k in sorted(pos)),url=w.get('doi') or w.get('id'),open_access=(w.get('open_access') or {}).get('oa_url')))
    return out
allp=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
    for res in ex.map(oa,CANON): allp.extend(res)
json.dump(allp,open('research/canon.json','w'),ensure_ascii=False,indent=1)
print('canon',len(allp))
for q in CANON[:8]:
    h=[p for p in allp if p.get('query')==q]
    print(q,'->',[(p['year'],(p['title'] or '')[:60]) for p in h[:2]])
