import test from 'node:test'
import assert from 'node:assert/strict'
import {fit,count,format,pageIndex,change,width,height,margin} from '../server/policy.ts'
test('wide',()=>{const a=fit(1600,900);assert.equal(a.x,margin);assert.equal(2*a.y+a.scale*900,height)})
