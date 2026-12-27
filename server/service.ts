import express from 'express'
import multer from 'multer'
import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {resolve,join} from 'node:path'
import {mkdirSync,rmSync,readdirSync,writeFileSync} from 'node:fs'
import {count,format,change,pageIndex,type Job,type State} from './policy.ts'
const run=promisify(execFile)
export const printer=process.env.PRINTER_NAME||'EPSON L3100 Series'
export const live=process.env.PRINT_MODE==='live'
async function dispatch(dir:string,pages:number){
 if(live)await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',resolve('scripts/print.ps1'),dir,String(pages),printer],{windowsHide:true,timeout:180000})
}
