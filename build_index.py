"""Generate the public FAA identifier index. No tile downloads."""
import csv, gzip, io, json, subprocess, zipfile
from pathlib import Path

cycle = "26_Nov_2026"
points = {}
elevations = {}
airports = {}
runways = {}
for group, fields in [('APT',['ICAO_ID','ARPT_ID']), ('NAV',['NAV_ID']), ('FIX',['FIX_ID'])]:
    url = f'https://nfdc.faa.gov/webContent/28DaySub/extra/{cycle}_{group}_CSV.zip'
    data = subprocess.check_output(['curl','-fsSL',url])
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        rows = csv.DictReader(io.TextIOWrapper(archive.open(group+'_BASE.csv'),encoding='latin1'))
        for r in rows:
            if not r['LAT_DECIMAL'] or not r['LONG_DECIMAL']: continue
            p = [round(float(r[k+'_DECIMAL']),6) for k in ['LONG','LAT']]
            if not (-125 <= p[0] <= -66 and 24 <= p[1] <= 50): continue
            for field in fields:
                name = r[field].strip()
                if name:
                    if group == 'APT' and r['ELEV']:
                        elevations[name] = round(float(r['ELEV']))
                        airports[r['SITE_NO']] = r['ICAO_ID'] or r['ARPT_ID']
                    places = points.setdefault(name,[])
                    if p not in places: places.append(p)
        if group == 'APT':
            rows = csv.DictReader(io.TextIOWrapper(archive.open('APT_RWY_END.csv'),encoding='latin1'))
            for r in rows:
                apt=airports.get(r['SITE_NO'])
                if not apt or not r['LAT_DECIMAL'] or not r['LONG_DECIMAL']: continue
                if not r['RWY_END_ID'][:1].isdigit(): continue
                ends=runways.setdefault(apt,{}).setdefault(r['RWY_ID'],[])
                ends.append([r['RWY_END_ID'],float(r['LONG_DECIMAL']),float(r['LAT_DECIMAL']),r['RIGHT_HAND_TRAFFIC_PAT_FLAG']])
            print(runways.get('KRHV'),runways.get('O69'))
            Path(__file__).with_name('runways.gz').write_bytes(gzip.compress(json.dumps(runways,separators=(',',':')).encode(),mtime=0))
assert len(points)>30000 and 'KRHV' in points
Path(__file__).with_name('airports.gz').write_bytes(gzip.compress(json.dumps(elevations,separators=(',',':'),sort_keys=True).encode(),mtime=0))
print(len(points),{n:points.get(n) for n in 'KRHV VPCAL KLVK SALAD VPWAL KCCR SGD O69 KTVL'.split()})
Path(__file__).with_name('fixes.gz').write_bytes(gzip.compress(json.dumps(points,separators=(',',':'),sort_keys=True).encode(),mtime=0))
