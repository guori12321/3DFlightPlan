import test from 'node:test'
import assert from 'node:assert/strict'
import {decode} from './weather.mjs'
const read=rawMessage=>decode({rawMessage,timestamp:'2026-11-26T11:00Z'},Date.parse('2026-11-26T11:05Z'))
test('Cloud bases are not always ceilings; ignore remark layers',()=>{
 const a=read('KLVK 261100Z 33008KT 10SM FEW010 SCT020 BKN035 OVC070 RMK BKN005')
 assert.equal(a.ceiling,3500);assert.equal(a.layers.length,4);assert.equal(a.stale,false)
 assert.equal(read('10SM SCT100').ceiling,undefined)
})
test('Obscuration is vertical visibility, never fog top',()=>{
 const a=read('1/4SM FG VV002')
 assert.equal(a.obscuration,'FG');assert.equal(a.ceiling,200);assert.equal(a.vis,'1/4SM')
 assert.equal(read('1 1/2SM BR VV///').ceiling,null)
 assert.equal(decode({}).stale,true)
})
