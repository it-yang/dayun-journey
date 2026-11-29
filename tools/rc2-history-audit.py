#!/usr/bin/env python3
"""Read-only audit of explicitly supplied ZIPs; never extract or overwrite active source."""
import argparse, csv, difflib, hashlib, json, pathlib, re, stat, zipfile
from collections import Counter
sha=lambda b:hashlib.sha256(b).hexdigest()
def write(path,obj):path.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def safe_name(n):
    p=pathlib.PurePosixPath(n)
    return bool(n) and not p.is_absolute() and not ('..' in p.parts or '\\' in n or ':' in p.parts[0])
def inspect(p):
    with zipfile.ZipFile(p) as z:
        seen=set(); files={}
        for info in z.infolist():
            n=info.filename
            if not safe_name(n) or stat.S_ISLNK(info.external_attr>>16):raise ValueError(f'unsafe path: {n}')
            if n in seen:raise ValueError(f'duplicate path: {n}')
            seen.add(n)
            if not info.is_dir():files[n]=z.read(info)
        assert z.testzip() is None,p.name
    # Archive has either root project files or exactly one wrapper directory.
    roots={n.split('/')[0] for n in files};prefix=''
    if len(roots)==1 and all('/' in n for n in files):prefix=next(iter(roots))+'/'
    files={n[len(prefix):]:b for n,b in files.items()}
    verified=0
    if 'SHA256SUMS.txt' in files:
        for line in files['SHA256SUMS.txt'].decode('utf-8-sig').splitlines():
            if not line.strip():continue
            h,n=line.split(None,1);n=n.strip().lstrip('*');n=n.removeprefix('./');assert n in files and sha(files[n])==h,(p.name,n)
            verified+=1
    return files,{'archive':p.name,'sha256':sha(p.read_bytes()),'files':len(files),'crc':'pass','safePaths':True,'uniquePaths':True,'rootPrefix':prefix,'internalSha256Verified':verified,'internalManifestPresent':'SHA256SUMS.txt' in files}
def dev_path(p):return p.startswith(('src/','config/','public/','tests/','tools/','scripts/','deployment/')) or p in ('server.js','governance-server.js','package.json')
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--baseline',type=pathlib.Path,required=True);ap.add_argument('--legacy',type=pathlib.Path,required=True);ap.add_argument('--out',type=pathlib.Path,required=True);ap.add_argument('checkpoints',nargs='+',type=pathlib.Path);a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    base,base_meta=inspect(a.baseline);old,old_meta=inspect(a.legacy);assert 'engine.js' in old and 'server.js' in old and 'test_416_02_sim.js' in old
    old_meta['engineSha256']=sha(old['engine.js']);old_meta['serverSha256']=sha(old['server.js']);old_meta['scope']='received bytes verified; no independent publisher digest supplied; source ZIP unchanged'
    write(a.out/'legacy-preflight.json',old_meta);write(a.out/'legacy-files.json',[{'path':n,'sha256':sha(b),'bytes':len(b)} for n,b in sorted(old.items())])
    out=[];changes={};diffs=[]
    for p in a.checkpoints:
        files,meta=inspect(p);rows=[];counts=Counter();missing_evidence=[]
        for n,b in sorted(files.items()):
            if not dev_path(n):
                if n.startswith(('evidence/','regression/')) and n not in base:missing_evidence.append({'path':n,'sha256':sha(b),'bytes':len(b)})
                continue
            current=base.get(n);status='missing' if current is None else 'identical' if current==b else 'changed';counts[status]+=1;row={'path':n,'status':status,'historicalSha256':sha(b),'rc1Sha256':sha(current) if current is not None else None}
            if status=='changed':
                changes.setdefault(n,[]).append(p.name)
                if n.endswith(('.js','.json','.html','.py','.css')):
                    x=b.decode('utf-8',errors='replace');y=current.decode('utf-8',errors='replace');ops=difflib.SequenceMatcher(None,x.splitlines(),y.splitlines(),autojunk=False).get_opcodes();row['removedLines']=sum(j-i for tag,i,j,k,l in ops if tag!='equal');row['addedLines']=sum(l-k for tag,i,j,k,l in ops if tag!='equal');fun=lambda s:set(re.findall(r'\bfunction\s+([\w$]+)\s*\(',s));row['namedFunctionsOnlyInOld']=sorted(fun(x)-fun(y));row['review']='source changed; semantic review required (not proof of feature loss or inheritance)'
                else:row['review']='changed non-source/config; review required'
                # Latest checkpoint diff retained in report, no blind copying.
            rows.append(row)
        meta.update({'developmentCounts':dict(counts),'developmentFiles':rows,'historicalEvidenceAbsentFromRC1':missing_evidence});out.append(meta)
    write(a.out/'checkpoint-diff.json',{'baseline':base_meta,'checkpoints':out,'uniqueChangedDevelopmentPaths':sorted(changes),'scope':'path/hash comparison; changed source requires semantic review; historic evidence absence is not missing runtime source'})
    with (a.out/'checkpoint-diff.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(['历史包','路径','状态','历史SHA256','RC1 SHA256','旧版独有命名函数','删除行','增加行']);
        for m in out:
            for r in m['developmentFiles']:w.writerow([m['archive'],r['path'],r['status'],r['historicalSha256'],r['rc1Sha256'],';'.join(r.get('namedFunctionsOnlyInOld',[])),r.get('removedLines',''),r.get('addedLines','')])
    print(json.dumps({'legacy':old_meta,'checkpoints':[{k:m[k] for k in ['archive','files','internalSha256Verified','developmentCounts']} for m in out],'distinctChangedPaths':len(changes),'missingEvidencePaths':sum(len(m['historicalEvidenceAbsentFromRC1']) for m in out)},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
