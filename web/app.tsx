import {useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {Printer,Upload,ChevronLeft,ChevronRight,FileText,LogOut,Search,ScanLine,RefreshCw,Inbox,History} from 'lucide-react'
import type {Job,State} from '../server/policy.ts'
import './style.css'
type Snapshot={printer:string,live:boolean,jobs:Job[]}
