import { createCanvas,loadImage } from '@napi-rs/canvas'
import sharp from 'sharp'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import {width,height,fit,count,office} from './policy.ts'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
function sheet(){
 const canvas=createCanvas(width,height)
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='white'
 ctx.fillRect(0,0,width,height)
 return canvas
}
function save(canvas:ReturnType<typeof sheet>,dir:string,n:number){
 writeFileSync(join(dir,n+'.jpg'),canvas.toBuffer('image/jpeg',96))
}
async function photo(data:Buffer,dir:string){
 const source=sharp(data,{limitInputPixels:50000000})
 if(!['jpeg','png','webp'].includes((await source.metadata()).format??''))throw Error('image')
 const image=await loadImage(await source.rotate().resize(width,height,{fit:'inside'}).png().toBuffer())
 const canvas=sheet(),{x,y,scale}=fit(image.width,image.height)
 canvas.getContext('2d').drawImage(image,x,y,image.width*scale,image.height*scale)
 save(canvas,dir,1)
}
