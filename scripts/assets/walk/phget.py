import json,sys,os,urllib.request,concurrent.futures as cf
R=json.load(open('ph_files.json'));jobs=[]
for n in sys.argv[1:]:
    g=R[n];b=f'ph/{n}/';os.makedirs(b,exist_ok=True)
    jobs.append((g['url'],b+os.path.basename(g['url']),g['size']))
    for k,v in g['include'].items(): os.makedirs(os.path.dirname(b+k),exist_ok=True);jobs.append((v['url'],b+k,v['size']))
def f(j):
    u,p,s=j
    if os.path.exists(p) and os.path.getsize(p)==s: return 0
    for t in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=300) as r,open(p,'wb') as o:
                while True:
                    c=r.read(1<<20)
                    if not c:break
                    o.write(c)
            return os.path.getsize(p)
        except Exception as e: err=e
    print('FAIL',u,err);return 0
with cf.ThreadPoolExecutor(10) as ex: print(sum(ex.map(f,jobs))/1e6,'MB')
