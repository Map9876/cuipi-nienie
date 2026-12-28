import json, os, hashlib, urllib.request, concurrent.futures, time
sel=json.load(open('research/selected_papers.json'))
os.makedirs('research/pdf',exist_ok=True)
def dl(p):
    url=p.get('open_access','')
    if not url or not url.lower().endswith('.pdf'): return None
    h=hashlib.md5(url.encode()).hexdigest()[:12]
    path=f'research/pdf/{h}.pdf'
    if os.path.exists(path) and os.path.getsize(path)>1000: return path
    try:
        req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (research)'})
        with urllib.request.urlopen(req,timeout=8) as r:
            if 'pdf' not in r.headers.get('Content-Type','').lower(): return None
            data=r.read(8_000_000)
            if not data.startswith(b'%PDF'): return None
            open(path,'wb').write(data)
            p['local_pdf']=path
            return path
    except Exception: return None
with concurrent.futures.ThreadPoolExecutor(max_workers=16) as ex:
    ok=[x for x in ex.map(dl,sel) if x]
print('ok',len(ok),'total',len(os.listdir('research/pdf')))
json.dump(sel,open('research/selected_papers.json','w'),ensure_ascii=False,indent=1)
