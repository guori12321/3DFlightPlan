"""Build a dated local FAA chart overlay for the regional comparison."""
import datetime
import gzip
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import urlencode

ROOT = 'https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/'
META = 'https://www.arcgis.com/sharing/rest/content/items/'
SOURCES = [
    ('Special_Use_Airspace', 'dd0d1b726e504137ab3c41b21835d05b', '1=1'),
    ('National_Defense_Airspace_TFR_Areas', '33b0758a796f45aa9a88e733d686c5c1', '1=1'),
    ('Boundary_Airspace', '67885972e4e940b2aa6d74024901c561', "TYPE_CODE IN ('NSA','TRSA','ADIZ')"),
    ('Class_Airspace', 'c6a62360338e408cb1512366ad61559e', "CLASS IN ('A','E','G') OR TYPE_CODE='MODE-C'"),
    ('Stadiums', '67af16061c014365ae9218c489a321be', '1=1')
]

def get(url, **params):
    data = subprocess.check_output(['curl','-fsSL','--retry','3','--max-time','120',url+'?'+urlencode(params)])
    body = json.loads(data)
    if 'error' in body:
        raise ValueError(body['error'])
    return body

def build():
    records, sources = [], []
    for layer, item, where in SOURCES:
        info = get(META+item, f='json')
        assert info['owner'] == 'AeronauticalInformationServices_FAA'
        period = re.search(r'Current Effective Date: ([^<]+)', info.get('description',''),re.I)
        sources.append(dict(layer=layer,item=item,period=period[1] if period else None))
        url = ROOT+layer+'/FeatureServer/0/query'
        params = dict(where=where,geometry='-125,24,-66,50',geometryType='esriGeometryEnvelope',
                      inSR=4326,spatialRel='esriSpatialRelIntersects')
        expected = get(url,**params,returnCountOnly='true',f='json')['count']
        print(layer,expected,sources[-1]['period'],flush=True)
        seen = set()
        while len(seen)<expected:
            page = get(url,**params,outFields='*',maxAllowableOffset='0.0001',geometryPrecision=5,
                       outSR=4326,orderByFields='OBJECTID',resultOffset=len(seen),resultRecordCount=400,f='geojson')
            assert page['features']
            for f in page['features']:
                g, v = f['geometry'], f['properties']
                assert v['OBJECTID'] not in seen
                seen.add(v['OBJECTID'])
                typ = v.get('TYPE_CODE')
                if layer=='Special_Use_Airspace' and typ in ('A','D'):
                    typ = 'ALERT' if typ=='A' else 'DANGER'
                if layer=='Class_Airspace':
                    typ = 'MODE-C' if typ=='MODE-C' else v.get('CLASS')
                if layer=='Stadiums':
                    typ = 'STADIUM'
                assert typ and v['NAME']
                props = {k:v[k] for k in ('NAME','UPPER_VAL','UPPER_CODE','UPPER_UOM','UPPER_DESC',
                         'LOWER_VAL','LOWER_CODE','LOWER_UOM','EXCLUSION','TIMESOFUSE','LOCAL_TYPE') if v.get(k) is not None}
                props['kind'] = typ
                if g['type']!='Point':
                    assert g['type'] in ('Polygon','MultiPolygon')
                    polygons = [g['coordinates']] if g['type']=='Polygon' else g['coordinates']
                    xs,ys = zip(*(p[:2] for poly in polygons for ring in poly for p in ring))
                    props['bounds']=[min(xs),min(ys),max(xs),max(ys)]
                records.append(dict(type='Feature',properties=props,geometry=g))
        assert len(seen)==expected>0
    assert {'P','R','MOA','NSA','DEF','STADIUM','MODE-C','E'} <= {f['properties']['kind'] for f in records}
    data = dict(fetched=datetime.datetime.now(datetime.timezone.utc).date().isoformat(),sources=sources,features=records)
    Path(__file__).with_name('zones.gz').write_bytes(gzip.compress(json.dumps(data,separators=(',',':')).encode(),mtime=0))

if __name__=='__main__':
    build()
