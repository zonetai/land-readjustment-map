# 執照 XML → JSON（不留起造人、設計人、承造人等姓名）
import sys,json,re
import xml.etree.ElementTree as ET
src,dst=sys.argv[1:3]; out=[]
T=['執照年度','執照號碼','發照日期','原核發執照','建造類別','構造種類','使用分區','棟數','地上層數','地下層數','戶數','建物高度','竣工日期','開工日期']
for ev,e in ET.iterparse(src):
    if e.tag!='Data':continue
    d={t:(e.findtext('.//'+t) or '').strip() for t in T}
    d['地址']=[(a.text or '').strip() for a in e.iter('地址')]; d['地段號']=[(a.text or '').strip() for a in e.iter('地段號')]
    d['樓層']=[(a.text or '').strip() for a in e.iter('樓層')]
    out.append(d); e.clear()
json.dump(out,open(dst,'w'),ensure_ascii=False); print(dst,len(out))
