"""Convert the provided collection CSV into a validated candidate profile. Never edits a season."""
import argparse,csv,json,pathlib,subprocess,tempfile,math
ROOT=pathlib.Path(__file__).resolve().parents[1]
def convert(source,profile_id):
    fields={x['path']:x for x in json.loads((ROOT/'config/calibration-fields-440.json').read_text())['fields']}
    changes=[];seen=set()
    with open(source,encoding='utf-8-sig',newline='') as f:
        reader=csv.DictReader(f)
        for row in reader:
            path=row['参数路径'].strip()
            if path not in fields or path in seen:raise ValueError('未知或重复参数: '+path)
            seen.add(path);raw=row['真实/参考数值（填写）'].strip()
            if not raw:continue
            if fields[path]['modelUsage']!='quarter_model_candidate':raise ValueError('当前引擎不直接使用: '+path)
            value=float(raw)
            if not math.isfinite(value):raise ValueError('非法数值: '+path)
            changes.append(dict(path=path,value=value,sourceType=row['来源类型'].strip(),sourceRef=row['来源编号或文件'].strip(),reason=row['统计口径与期间'].strip(),approvedBy=row['审核人'].strip(),effectiveDate=row['审核日期'].strip()))
    if not changes:raise ValueError('没有填写任何参数，不生成校准包')
    return dict(schema=1,profileId=profile_id,changes=changes)
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('csv');p.add_argument('output');p.add_argument('--profile-id',required=True);p.add_argument('--years',type=int,choices=[5,8,10],default=8);a=p.parse_args()
    out=pathlib.Path(a.output);profile=convert(a.csv,a.profile_id)
    with tempfile.TemporaryDirectory() as d:
        tmp=pathlib.Path(d)/'profile.json';tmp.write_text(json.dumps(profile,ensure_ascii=False,allow_nan=False),encoding='utf-8')
        subprocess.run(['node',str(ROOT/'tools/calibration-440.js'),str(tmp),str(a.years)],cwd=ROOT,check=True)
        with out.open('x',encoding='utf-8') as f:json.dump(profile,f,ensure_ascii=False,indent=2)
    print('候选参数包已生成；来源声明尚需人工核验，不会修改现有赛局。')
if __name__=='__main__':main()
