import test from 'node:test'
import assert from 'node:assert/strict'
import {parseIce,iceWarnings,terrainWarnings,nearCases,bravo} from './risk.mjs'
const prof={valid:true,altitude:()=>3500}
const points=[{p:[-122,37],at:0},{p:[-121,37],at:50}]
const geometry={type:'Polygon',coordinates:[[[-121.7,36],[-121.3,36],[-121.3,38],[-121.7,38],[-121.7,36]]]}
test('Bravo floor 400 ft above route',()=>{
  const properties={bounds:[-122,36,-121,38],CLASS:'B',IDENT:'DEMO',LOWER_CODE:'MSL',LOWER_VAL:3900}
  assert.equal(bravo(points,[{properties,geometry}],prof,7).length,1)
  properties.LOWER_VAL=4100
  assert.equal(bravo(points,[{properties,geometry}],prof,7).length,0)
})
test('Historical cases use report coordinates, not statewide flags',()=>{
 assert.equal(nearCases(points).length,0)
 assert.ok(nearCases([{p:[-120.333,39.284],at:4}]).some(r=>r.report===60969))
})
test('DEM missing and terrain exceedance',()=>{
 const r=terrainWarnings([{at:4,height:3100},{at:5,height:4100},{at:8,height:NaN}],prof,50)
 assert.equal(r.out[0].at,5);assert.equal(r.missing,true)
})
test('ICE requires Zulu ICE polygons and valid time, not assumed clear',()=>{
 const properties={product:'ZULU',hazard:'ICE',validTime:'2026-12-19T12:00:00Z',base:'FZL',top:'110'}
 const ice=parseIce({features:[{properties,geometry}]})
 assert.ok(iceWarnings(points,ice,prof)[0].detail.includes('FZL/110'))
 assert.throws(()=>parseIce({features:[]}))
})
