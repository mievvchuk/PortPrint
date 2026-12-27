import {useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {Printer,Upload,ChevronLeft,ChevronRight,FileText,LogOut,Search,ScanLine,RefreshCw,Inbox,History} from 'lucide-react'
import type {Job,State} from '../server/policy.ts'
import './style.css'
type Snapshot={printer:string,live:boolean,jobs:Job[]}
const labels:Record<State,string>={pending:'На розгляді',queued:'У черзі',sending:'Передача',sent:'Передано Windows',cancelled:'Скасовано',unknown:'Перевірте принтер',failed:'Помилка',simulated:'Тест виконано'}
const active=(j:Job)=>['pending','queued','sending'].includes(j.state)
