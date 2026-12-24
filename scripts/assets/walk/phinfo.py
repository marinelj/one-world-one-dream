import json,sys,urllib.request,concurrent.futures as cf,os
d=json.load(open('/tmp/ph_models.json'));R=json.load(open('ph_files.json')) if os.path.exists('ph_files.json') else {}
def f(n):
    try:
        r=urllib.request.Request('https://api.polyhaven.com/files/'+n,headers={'User-Agent':'Mozilla/5.0'})
        return n,json.loads(urllib.request.urlopen(r,timeout=60).read())
    except Exception as e: return n,None
with cf.ThreadPoolExecutor(8) as ex:
    for n,j in ex.map(f,[x for x in sys.argv[1:] if x not in R]):
      try:
          if not j: print(n,'ERR');continue
          fm='gltf' if 'gltf' in j else 'blend';g=j[fm]['1k'][fm];g['fmt']=fm;inc=g.get('include',{})
          R[n]=g;m=d[n];binb=sum(v['size'] for k,v in inc.items() if k.endswith('.bin')) or g['size']
          print(n,fm,'poly',m.get('polycount'),'geo%.1f tot%.1fMB'%(binb/1e6,(g['size']+sum(v['size'] for v in inc.values()))/1e6),[round(x/1000,2) for x in (m.get('dimensions') or [])])
      except Exception as e: print(n,'ERR',repr(e))
json.dump(R,open('ph_files.json','w'))
