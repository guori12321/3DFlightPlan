"""Fetch public FAA airspace footprints. Keep only geometry and display fields."""
import gzip,json,subprocess
from pathlib import Path
url='https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Class_Airspace/FeatureServer/0'
fields='IDENT,ICAO_ID,NAME,CLASS,LOWER_CODE,LOWER_VAL,UPPER_CODE,UPPER_VAL,UPPER_DESC,EXCLUSION'
features=[]
for group in 'BCD':
    args=['curl','--max-time','50','-fsSG',url+'/query','--data-urlencode',f"where=CLASS='{group}'",
        '-d',f'outFields={fields}&maxAllowableOffset=0.0001&outSR=4326&geometryPrecision=5&f=geojson']
    data=json.loads(subprocess.check_output(args))
    assert not data.get('exceededTransferLimit') and len(data['features'])>50
    for f in data['features']:
        g=f['geometry']
        assert g['type'] in ['MultiPolygon','Polygon']
        rings=g['coordinates'] if g['type']=='Polygon' else sum(g['coordinates'],[])
        xs,ys=zip(*(p[:2] for ring in rings for p in ring))
        f['properties']['bounds']=[min(xs),min(ys),max(xs),max(ys)]
        features.append(f)
    print(group,len(data['features']))
assert len(features)>1000
Path(__file__).with_name('airspace.gz').write_bytes(gzip.compress(json.dumps(features,separators=(',',':')).encode(),mtime=0))
