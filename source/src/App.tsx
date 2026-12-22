import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence, useInView } from 'framer-motion'
import { PAIRING, GENERIC_PATTERNS, FB_KEY, FB_PROJ } from './legacy-data'

const BASE = 'https://apluspapergen.online'

// ---- Remote config: admin panel App Control (Firestore config/app, public read) ----
// Same document the admin panel (admin.html) saves and the mobile app reads, so
// announcement / maintenance / prices / WhatsApp / free chapters set in the
// admin panel apply here too. Defaults are the current website values; they
// are used until the fetch lands and if Firestore is unreachable. The config
// is never cached in localStorage, so a deleted announcement cannot reappear
// from stale cache.
type AppConfig = { announcement:string; announcementOn:boolean; maintenance:boolean;
  maintenanceMsg:string; price1:number; price3:number; price12:number;
  oldPrice1:number; oldPrice3:number; oldPrice12:number; discountEn:string;
  whatsapp:string; freeChapters:number }
const CFG_DEFAULTS:AppConfig = { announcement:'', announcementOn:false, maintenance:false,
  maintenanceMsg:'', price1:700, price3:1500, price12:5000,
  oldPrice1:933, oldPrice3:2000, oldPrice12:6667,
  discountEn:'25% OFF — First 100 Teachers Only', whatsapp:'923087179003', freeChapters:1 }
function fsVal(v:any):any{
  if(!v||typeof v!=='object') return undefined
  if('stringValue' in v) return v.stringValue
  if('booleanValue' in v) return v.booleanValue
  if('integerValue' in v) return Number(v.integerValue)
  if('doubleValue' in v) return Number(v.doubleValue)
  return undefined }
function parseConfig(fields:Record<string,any>):AppConfig{
  const raw:Record<string,any>={}
  ;(Object.keys(CFG_DEFAULTS) as (keyof AppConfig)[]).forEach(k=>{
    const v=fsVal(fields[k]); if(v!==undefined&&v!==null) raw[k]=v })
  const cfg:AppConfig={...CFG_DEFAULTS,...raw}
  // Stale-price guard: the admin defaults used to be Rs 500/1,000/4,000
  // (old prices 667/1,333/5,333), and config/app may still hold that exact
  // triple from an earlier admin save. The website prices were raised to
  // Rs 700/1,500/5,000 on 2026-12-21, so that exact old triple — with the
  // old struck-through triple, or no struck-through prices saved at all —
  // is treated as stale and the new defaults win instead of silently
  // reverting the price rise. Any other prices saved in the admin panel
  // (including 500/1,000/4,000 with different struck-through prices) are
  // respected as a deliberate change.
  const oldTriple = raw.price1===500&&raw.price3===1000&&raw.price12===4000
  const oldStruck = raw.oldPrice1===undefined&&raw.oldPrice3===undefined&&raw.oldPrice12===undefined
    || (raw.oldPrice1===667&&raw.oldPrice3===1333&&raw.oldPrice12===5333)
  if(oldTriple&&oldStruck){
    cfg.price1=CFG_DEFAULTS.price1; cfg.price3=CFG_DEFAULTS.price3; cfg.price12=CFG_DEFAULTS.price12
    cfg.oldPrice1=CFG_DEFAULTS.oldPrice1; cfg.oldPrice3=CFG_DEFAULTS.oldPrice3; cfg.oldPrice12=CFG_DEFAULTS.oldPrice12 }
  // Sanitise: a blank/invalid field must not break prices, links or locking.
  ;(['price1','price3','price12','oldPrice1','oldPrice3','oldPrice12'] as const).forEach(k=>{
    if(!(Number(cfg[k])>0)) cfg[k]=CFG_DEFAULTS[k] })
  cfg.whatsapp=String(cfg.whatsapp||'').replace(/\D/g,'')
  if(cfg.whatsapp.length<10) cfg.whatsapp=CFG_DEFAULTS.whatsapp
  cfg.freeChapters=Number.isFinite(Number(cfg.freeChapters))?Math.min(30,Math.max(0,Math.floor(Number(cfg.freeChapters)))):CFG_DEFAULTS.freeChapters
  cfg.announcement=String(cfg.announcement||'').trim()
  cfg.maintenanceMsg=String(cfg.maintenanceMsg||'').trim()
  // discountEn: a missing field keeps the default offer text; an explicitly
  // saved empty string hides the discount banner (handled at render).
  cfg.discountEn=String(cfg.discountEn??'').trim()
  cfg.announcementOn=!!cfg.announcementOn&&!!cfg.announcement
  cfg.maintenance=!!cfg.maintenance
  return cfg }
const waLink=(cfg:AppConfig)=>`https://wa.me/${cfg.whatsapp}`
const waDisplay=(cfg:AppConfig)=>/^92\d{10}$/.test(cfg.whatsapp)
  ? `0${cfg.whatsapp.slice(2,5)} ${cfg.whatsapp.slice(5)}` : `+${cfg.whatsapp}`
const rs=(n:number)=>'Rs '+n.toLocaleString('en-US')
const discountBadge=(cfg:AppConfig)=>cfg.discountEn.includes('—')?cfg.discountEn.split('—')[0].trim():'Special Offer'

type Q = { id:string; class:string; subject:string; medium:string; chapter_no:number; chapter:string; section:string; type:string; question_no:number; question:string; options?:string[] }
type SubjectInfo = { count:number; file:string; mediums:string[] }
type IndexData = { total:number; classes:Record<string,{total:number;subjects:Record<string,SubjectInfo>}> }
type Doc = { section:string; class:string; title:string; url:string; pages?:number; subject?:string; medium?:string; subcategory?:string; unit?:string; source?:string }
type Past = { board:string; class:string; subject:string; group:string; type:string; url:string }
type Page = 'home'|'make'|'past'|'notes'|'pairing'|'smart'|'model'|'test'|'saved'|'premium'|'esheet'
type DocCat = 'notes'|'pairing'|'smart'|'model'|'test'
const DOC_CATS:Record<DocCat,{title:string;icon:string;desc:string}>={
  notes:{title:'Notes — Shami Academy',icon:'📚',desc:'Chapter-wise notes for Class 9 and 10 — content questions and solved exercise, Smart Syllabus 2026-27. Class 11 and 12 notes are Coming Soon.'},
  pairing:{title:'Pairing Scheme 2027',icon:'🔗',desc:'Chapter-wise MCQ, Short and Long distribution for every class — free to view and download.'},
  smart:{title:'Smart Syllabus 2026-27',icon:'📘',desc:'Official reduced syllabus — see which topics are included and which are deleted.'},
  model:{title:'Model Papers',icon:'📄',desc:'Board model papers for Classes 9–12 and Ghazali Model Papers (unit by unit) — free.'},
  test:{title:'Mock Exams & Test Series',icon:'📝',desc:'PECTAA provided test series and mock exam papers for practice — free.'}}
const DOC_CAT_KEYS:DocCat[]=['notes','pairing','smart','model','test']
type BoardSec = {label:string;attempt:number;each:number;items:{q:Q;prefix:string|null}[]}

const normType = (t:string) => ['general','exercise_short'].includes(t) ? 'short' : t
const marksOf = (q:Q, longPart:number) => normType(q.type)==='mcq' ? 1 : normType(q.type)==='long' ? longPart*2 : 2
const shuffle = <T,>(a:T[]) => [...a].sort(()=>Math.random()-0.5)
const isExercise = (q:Q) => /exercise|descriptive|numerical|multiple choice|short questions/i.test(q.section||'')
const isDefinition = (q:Q) => /definition/i.test(q.section||'')
const isConceptual = (q:Q) => /conceptual/i.test(q.section||'')
function patternFor(cls:string,subject:string){
  const s=(subject||'').toLowerCase()
  for(const k of ['physics','chemistry','biology','mathematics','computer','general science','islamiyat','pakistan'])
    if(s.includes(k)&&PAIRING[cls+':'+k]) return PAIRING[cls+':'+k]
  if(s.includes('english')) return GENERIC_PATTERNS['english'+cls]
  if(s==='urdu') return GENERIC_PATTERNS['urdu'+cls]
  if(s.includes('tarjuma')) return GENERIC_PATTERNS.tarjuma
  return (cls==='9'||cls==='10')?GENERIC_PATTERNS.science9:GENERIC_PATTERNS.science11
}
const splitFull=(each:number)=>{const a=Math.ceil(each/2);return [a,each-a]}
const distObj=(d:string)=>{const o:Record<number,number>={};d.split(',').forEach(p=>{const[a,b]=p.split(':');o[+a]=(o[+a]||0)+(+b)});return o}
const rng=(p:string)=>{if(p.includes('-')){const[a,b]=p.split('-').map(Number);const r:number[]=[];for(let i=a;i<=b;i++)r.push(i);return r}return p.split('|').map(Number)}
// KaTeX lazy-load (formulas), plain fallback offline
let katexReady:Promise<any>|null=null
function loadKatex(){
  if((window as any).katex) return Promise.resolve((window as any).katex)
  if(katexReady) return katexReady
  katexReady=new Promise(res=>{
    const css=document.createElement('link');css.rel='stylesheet'
    css.href='https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';document.head.appendChild(css)
    const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js'
    sc.onload=()=>res((window as any).katex);sc.onerror=()=>res(null);document.head.appendChild(sc)
  });return katexReady
}
const SUB:Record<string,string>={'0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉','+':'₊','-':'₋'}
const SUP:Record<string,string>={'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','+':'⁺','-':'⁻','n':'ⁿ','x':'ˣ'}
export function plainFormula(t:string){
  return t
    .replace(/sqrt\s*\(/gi,'√(').replace(/->/g,'→').replace(/<=/g,'≤').replace(/>=/g,'≥')
    .replace(/\bpi\b/g,'π').replace(/theta/gi,'θ').replace(/alpha/gi,'α').replace(/beta/gi,'β')
    .replace(/\^\{?(-?[0-9+nx]+)\}?/g,(_m,g)=>[...g].map((c:string)=>SUP[c]||c).join(''))
    .replace(/([A-Z][a-z]?|\))([0-9]+)(?=[A-Z\s),.:;]|$)/g,(_m,a,g)=>a+[...g].map((c:string)=>SUB[c]||c).join(''))
    .replace(/_\{?([0-9]+)\}?/g,(_m,g)=>[...g].map((c:string)=>SUB[c]||c).join(''))
}
function Tex({text}:{text:string}){
  const [,force]=useState(0)
  useEffect(()=>{ if(text.includes('$')) loadKatex().then(()=>force(x=>x+1)) },[text])
  const k=(window as any).katex
  if(!text.includes('$')||!k) return <>{plainFormula(text.replace(/\$/g,''))}</>
  const parts=text.split(/\$([^$]+)\$/g)
  return <>{parts.map((part,i)=> i%2===1
    ? <span key={i} dangerouslySetInnerHTML={{__html:(()=>{try{return k.renderToString(part,{throwOnError:false})}catch{return part}})()}}/>
    : <span key={i}>{plainFormula(part)}</span>)}</>
}

function CountUp({to}:{to:number}){
  const ref=useRef<HTMLSpanElement>(null); const inView=useInView(ref,{once:true}); const [n,setN]=useState(0)
  useEffect(()=>{ if(!inView) return; const t0=performance.now()
    const tick=(t:number)=>{ const k=Math.min(1,(t-t0)/1400); setN(Math.round(to*(1-Math.pow(1-k,3)))); if(k<1) requestAnimationFrame(tick) }
    requestAnimationFrame(tick); const f=setTimeout(()=>setN(to),1700); return ()=>clearTimeout(f) },[inView,to])
  return <span ref={ref}>{n.toLocaleString()}</span>
}
const fadeUp={hidden:{opacity:0,y:28},show:(i:number=0)=>({opacity:1,y:0,transition:{delay:i*0.09,duration:.55,ease:[.22,1,.36,1] as const}})}


// Online document viewer: PDFs render page-by-page (pdf.js), images show inline.
// Clicking a card must never trigger a direct download on mobile.
let pdfjsReady:Promise<any>|null=null
function loadPdfJs(){
  if((window as any).pdfjsLib) return Promise.resolve((window as any).pdfjsLib)
  if(pdfjsReady) return pdfjsReady
  pdfjsReady=new Promise(res=>{
    const sc=document.createElement('script')
    sc.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'
    sc.onload=()=>{ const lib=(window as any).pdfjsLib
      if(lib) lib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
      res(lib||null) }
    sc.onerror=()=>res(null); document.head.appendChild(sc)
  }); return pdfjsReady
}
type ViewerDoc={title:string;url:string}
function DocViewer({doc,onClose}:{doc:ViewerDoc;onClose:()=>void}){
  const isPdf=/\.pdf($|\?)/i.test(doc.url)
  const [zoom,setZoom]=useState(1)
  const [page,setPage]=useState(1)
  const [pages,setPages]=useState(0)
  const [msg,setMsg]=useState(isPdf?'Loading…':'')
  const canvasRef=useRef<HTMLCanvasElement>(null)
  const pdfRef=useRef<any>(null)
  const renderTask=useRef<any>(null)
  useEffect(()=>{ const esc=(e:KeyboardEvent)=>{ if(e.key==='Escape') onClose() }
    window.addEventListener('keydown',esc); document.body.style.overflow='hidden'
    return ()=>{ window.removeEventListener('keydown',esc); document.body.style.overflow='' } },[onClose])
  useEffect(()=>{ if(!isPdf) return; let dead=false
    loadPdfJs().then(async lib=>{
      if(dead) return
      if(!lib){ setMsg('Viewer could not load — use the Download button.'); return }
      try{ const pdf=await lib.getDocument(doc.url).promise
        if(dead) return; pdfRef.current=pdf; setPages(pdf.numPages); setMsg('')
      }catch{ if(!dead) setMsg('This file could not be opened online — use the Download button.') }
    }); return ()=>{ dead=true } },[doc.url,isPdf])
  useEffect(()=>{ if(!isPdf||!pages||!pdfRef.current||!canvasRef.current) return; let dead=false
    ;(async()=>{ try{
      const pg=await pdfRef.current.getPage(page); if(dead) return
      const base=pg.getViewport({scale:1})
      const fit=Math.min(1100,window.innerWidth-24)/base.width
      const vp=pg.getViewport({scale:fit*zoom*1.6})
      const cv=canvasRef.current!; cv.width=vp.width; cv.height=vp.height
      cv.style.width=(vp.width/1.6)+'px'; cv.style.height=(vp.height/1.6)+'px'
      if(renderTask.current) { try{renderTask.current.cancel()}catch{} }
      renderTask.current=pg.render({canvasContext:cv.getContext('2d'),viewport:vp})
      await renderTask.current.promise
    }catch(e:any){ if(!dead&&e?.name!=='RenderingCancelledException') setMsg('Page could not be displayed.') } })()
    return ()=>{ dead=true } },[page,pages,zoom,isPdf])
  return <div className="viewerModal" role="dialog" aria-label={doc.title}>
    <div className="viewerBar">
      <button onClick={onClose}>← Back</button>
      <b title={doc.title}>{doc.title}</b>
      <div className="viewerTools">
        <button aria-label="Zoom out" onClick={()=>setZoom(z=>Math.max(.5,+(z-.25).toFixed(2)))}>−</button>
        <span>{Math.round(zoom*100)}%</span>
        <button aria-label="Zoom in" onClick={()=>setZoom(z=>Math.min(3,+(z+.25).toFixed(2)))}>+</button>
        <button onClick={()=>setZoom(1)}>Fit</button>
        <a className="viewerDl" href={doc.url} download target="_blank" rel="noreferrer">⬇ Download</a>
      </div>
    </div>
    <div className="viewerBody">
      {msg&&<p className="viewerMsg">{msg}</p>}
      {isPdf
        ? <canvas ref={canvasRef} className="viewerCanvas"/>
        : <img src={doc.url} alt={doc.title} className="viewerImg"
            style={{width:zoom===1?'min(1100px,100%)':`${zoom*100}%`,maxWidth:zoom===1?'1100px':'none'}}
            onError={()=>setMsg('This file could not be opened online — use the Download button.')}/>}
    </div>
    {isPdf&&pages>1&&<div className="viewerPager">
      <button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>← Prev</button>
      <span>Page {page} of {pages}</span>
      <button disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>Next →</button>
    </div>}
  </div>
}

export default function App(){
  const [page,setPage]=useState<Page>('home')
  const [index,setIndex]=useState<IndexData|null>(null)
  const [err,setErr]=useState('')
  const [cls,setCls]=useState('9')
  const [subject,setSubject]=useState('')
  const [medium,setMedium]=useState('English')
  const [questions,setQuestions]=useState<Q[]>([])
  const [loading,setLoading]=useState(false)
  const [chapters,setChapters]=useState<number[]>([])
  const [picked,setPicked]=useState<Q[]>([])
  const [typeTab,setTypeTab]=useState('mcq')
  const [search,setSearch]=useState('')
  const [mode,setMode]=useState<'board'|'own'|'past'>('own')
  const [institute,setInstitute]=useState(()=>localStorage.getItem('apg-institute')||'')
  const [longPart,setLongPart]=useState(4)
  const [preview,setPreview]=useState(false)
  const [paperStyle,setPaperStyle]=useState<'standard'|'board'|'compact'|'spacious'|'landscape'|'boardtable'>('board')
  const [ownText,setOwnText]=useState('')
  const [saved,setSaved]=useState<any[]>(()=>JSON.parse(localStorage.getItem('apg-saved')||'[]'))
  const [docs,setDocs]=useState<Doc[]>([])
  const [past,setPast]=useState<Past[]>([])
  const [pastQ,setPastQ]=useState(''); const [pastCls,setPastCls]=useState('9')
  const [notice,setNotice]=useState('')
  const [portion,setPortion]=useState(100)
  const [boardSecs,setBoardSecs]=useState<BoardSec[]|null>(null)
  const [smart,setSmart]=useState(()=>localStorage.getItem('apg-smart')==='1')
  const [smartExcluded,setSmartExcluded]=useState<Set<string>>(new Set())
  const [premiumPkg,setPremiumPkg]=useState(()=>localStorage.getItem('pgPremium')||'')
  const [premiumExp,setPremiumExp]=useState(()=>localStorage.getItem('pgPremiumExpiry')||'')
  const [gmail,setGmail]=useState(()=>localStorage.getItem('pgGmail')||'')
  const [gpass,setGpass]=useState('')
  const [loginMsg,setLoginMsg]=useState('')
  const [esCls,setEsCls]=useState('9'); const [esSubject,setEsSubject]=useState('Biology')
  const [esBoard,setEsBoard]=useState('BISE Lahore'); const [esPreview,setEsPreview]=useState(false)
  const [esUsed,setEsUsed]=useState(()=>parseInt(localStorage.getItem('pgEsFreeUsed')||'0',10)||0)
  const [fontSize,setFontSize]=useState(14)
  const [paperDate,setPaperDate]=useState(()=>new Date().toISOString().slice(0,10))
  const [paperTime,setPaperTime]=useState('')
  const [logo,setLogo]=useState(()=>localStorage.getItem('apg-logo')||'')
  const [viewer,setViewer]=useState<ViewerDoc|null>(null)
  const [cfg,setCfg]=useState<AppConfig>(CFG_DEFAULTS)
  const cfgFetchedAt=useRef(0)
  useEffect(()=>{
    let dead=false
    const load=()=>{
      if(Date.now()-cfgFetchedAt.current<15000) return // throttle refetches
      cfgFetchedAt.current=Date.now()
      fetch(`https://firestore.googleapis.com/v1/projects/${FB_PROJ}/databases/(default)/documents/config/app`,
        {cache:'no-store',headers:{'Cache-Control':'no-cache'}})
        .then(r=>r.ok?r.json():null)
        .then(d=>{ if(!dead&&d) setCfg(parseConfig(d.fields||{})) })
        .catch(()=>{}) }
    load()
    const onVis=()=>{ if(document.visibilityState==='visible') load() }
    window.addEventListener('focus',load)
    window.addEventListener('online',load)
    document.addEventListener('visibilitychange',onVis)
    return ()=>{ dead=true; window.removeEventListener('focus',load)
      window.removeEventListener('online',load)
      document.removeEventListener('visibilitychange',onVis) }
  },[])
  const [docCls,setDocCls]=useState('all'); const [docQ,setDocQ]=useState('')
  const [modelSub,setModelSub]=useState<'board'|'ghazali'>('board')
  // ---- Back navigation + scroll restore (phone/browser back steps back, never closes) ----
  const pageRef=useRef<Page>('home')
  const navSeqRef=useRef(0)
  const entryRef=useRef<{id:number;page:Page;overlay:string|null}>({id:0,page:'home',overlay:null})
  const viewerRef=useRef<ViewerDoc|null>(null)
  useEffect(()=>{ pageRef.current=page },[page])
  useEffect(()=>{ viewerRef.current=viewer },[viewer])
  function restoreScroll(y:number,id:number){
    const attempt=()=>{ if(entryRef.current.id===id) window.scrollTo(0,y) }
    requestAnimationFrame(attempt); [60,180,400].forEach(t=>setTimeout(attempt,t)) }
  function saveScroll(){
    const cur=entryRef.current
    try{ history.replaceState({apg:true,id:cur.id,page:cur.page,overlay:cur.overlay,scroll:window.scrollY,viewer:viewerRef.current},'','#'+cur.page) }catch{} }
  function goPage(next:Page){
    if(next===pageRef.current&&!entryRef.current.overlay){ window.scrollTo({top:0,behavior:'smooth'}); return }
    saveScroll()
    const id=++navSeqRef.current
    entryRef.current={id,page:next,overlay:null}
    try{ history.pushState({apg:true,id,page:next,overlay:null,scroll:0},'','#'+next) }catch{}
    setPreview(false); setEsPreview(false); setViewer(null); setPage(next)
    if(DOC_CAT_KEYS.includes(next as DocCat)){ setDocCls('all'); setDocQ('') }
    requestAnimationFrame(()=>window.scrollTo(0,0)); setTimeout(()=>window.scrollTo(0,0),60) }
  function openOverlay(kind:'preview'|'esheet'|'viewer',doc?:ViewerDoc){
    saveScroll()
    const id=++navSeqRef.current
    entryRef.current={id,page:pageRef.current,overlay:kind}
    try{ history.pushState({apg:true,id,page:pageRef.current,overlay:kind,scroll:window.scrollY,viewer:doc||null},'','#'+pageRef.current) }catch{}
    if(kind==='preview') setPreview(true)
    if(kind==='esheet') setEsPreview(true)
    if(kind==='viewer'&&doc) setViewer(doc) }
  function closeOverlay(){
    if(entryRef.current.overlay){ history.back() }
    else { setPreview(false); setEsPreview(false); setViewer(null) } }
  useEffect(()=>{
    if('scrollRestoration' in history) history.scrollRestoration='manual'
    const valid:Page[]=['home','make','past','notes','pairing','smart','model','test','saved','premium','esheet']
    const h=location.hash.replace('#','')
    const initial:Page=h==='material'?'pairing':h==='ghazali-model-papers'?'model':(valid.includes(h as Page)?h as Page:'home')
    if(h==='ghazali-model-papers') setModelSub('ghazali')
    entryRef.current={id:0,page:initial,overlay:null}; pageRef.current=initial
    if(initial!=='home') setPage(initial)
    try{ history.replaceState({apg:true,id:0,page:initial,overlay:null,scroll:0},'','#'+initial) }catch{}
    const onPop=(e:PopStateEvent)=>{
      const st=e.state; if(!st||!st.apg) return
      entryRef.current={id:st.id,page:st.page,overlay:st.overlay||null}
      pageRef.current=st.page
      setPreview(st.overlay==='preview'); setEsPreview(st.overlay==='esheet')
      setViewer(st.overlay==='viewer'?(st.viewer||null):null)
      setPage(st.page)
      restoreScroll(st.scroll||0,st.id) }
    window.addEventListener('popstate',onPop)
    return ()=>window.removeEventListener('popstate',onPop)
  },[])

  useEffect(()=>{ fetch(`${BASE}/data/index.json`).then(r=>r.json()).then(setIndex).catch(()=>setErr('Question bank could not be loaded — please check your internet connection.')) },[])
  useEffect(()=>{ if((page==='home'||DOC_CAT_KEYS.includes(page as DocCat))&&!docs.length) fetch(`${BASE}/docs.json`).then(r=>r.json()).then(setDocs).catch(()=>{})
    if(page==='past'&&!past.length) fetch(`${BASE}/past_papers.json`).then(r=>r.json()).then(setPast).catch(()=>{}) },[page])
  useEffect(()=>{ localStorage.setItem('apg-institute',institute) },[institute])
  useEffect(()=>{ localStorage.setItem('apg-smart',smart?'1':'0')
    if(smart&&!smartExcluded.size) fetch(`${BASE}/smart-syllabus.json`).then(r=>r.json()).then(d=>{
      const set=new Set<string>(); Object.values(d.subjects||{}).forEach((v:any)=>(v.excluded||[]).forEach((id:string)=>set.add(id)))
      setSmartExcluded(set) }).catch(()=>{}) },[smart])
  useEffect(()=>{ autoPremiumCheck() },[])

  const baseMedium = medium==='Bilingual' ? 'English' : medium
  const premiumActive = !!premiumPkg && !(premiumExp && new Date(premiumExp)<new Date())
  const premiumFor=(c:string)=>{ if(!premiumActive) return false; const pkg=premiumPkg.toLowerCase()
    const matric=pkg.includes('matric'),inter=pkg.includes('inter')
    if(pkg.includes('both')||(matric&&inter)) return true
    if(matric&&(['9','10'] as string[]).includes(c)) return true
    if(inter&&(['11','12'] as string[]).includes(c)) return true
    return ((pkg.match(/\b(9|10|11|12)\b/g)||[]) as string[]).includes(c) }
  const urduPair=useMemo(()=>{ const m=new Map<string,Q>()
    questions.filter(q=>q.medium==='Urdu').forEach(q=>m.set(`${q.chapter_no}|${q.section}|${normType(q.type)}|${q.question_no}`,q)); return m },[questions])
  const pairOf=(q:Q)=>urduPair.get(`${q.chapter_no}|${q.section}|${normType(q.type)}|${q.question_no}`)
  const subjects = index?.classes[cls]?.subjects || {}
  const subjectNames = Object.keys(subjects).sort()

  async function openSubject(name:string){
    setSubject(name); setPicked([]); setChapters([]); setSearch('')
    const info=subjects[name]; if(!info) return
    setMedium(info.mediums.includes('English')?'English':info.mediums[0])
    setLoading(true)
    try{ const data:Q[]=await (await fetch(`${BASE}/data/${info.file}`)).json(); setQuestions(data) }
    catch{ setErr('Subject could not be loaded.') } finally{ setLoading(false) }
  }
  const chapterList = useMemo(()=>{
    const m=new Map<number,string>()
    questions.filter(q=>q.medium===baseMedium&&q.chapter_no>0).forEach(q=>m.set(q.chapter_no,q.chapter))
    return [...m.entries()].sort((a,b)=>a[0]-b[0])
  },[questions,baseMedium])
  // First cfg.freeChapters chapters of the subject are free; the rest need Premium.
  const freeChapterNos = useMemo(()=>new Set(chapterList.slice(0,cfg.freeChapters).map(([no])=>no)),
    [chapterList,cfg.freeChapters])
  useEffect(()=>{ if(chapterList.length&&!premiumFor(cls))
    setChapters(c=>c.filter(no=>freeChapterNos.has(no))) },[freeChapterNos])
  const visible = useMemo(()=> questions.filter(q=>{
    if(q.medium!==baseMedium) return false
    if(smart&&smartExcluded.has(q.id)) return false
    if(mode!=='past'&&!premiumFor(cls)&&q.chapter_no>0&&!freeChapterNos.has(q.chapter_no)) return false
    if(mode==='past') { if(!/past|model/i.test(q.section)) return false }
    else if(chapters.length && !chapters.includes(q.chapter_no)) return false
    if(normType(q.type)!==typeTab) return false
    if(search && !q.question.toLowerCase().includes(search.toLowerCase())) return false
    return true
  }).slice(0,300),[questions,baseMedium,chapters,typeTab,search,mode,smart,smartExcluded,premiumPkg,cls,freeChapterNos])

  const totalMarks = boardSecs ? boardSecs.reduce((s,sec)=>s+sec.attempt*sec.each,0) : picked.reduce((s,q)=>s+marksOf(q,longPart),0)
  const countBy = (t:string)=>picked.filter(q=>normType(q.type)===t).length
  const togglePick=(q:Q)=> setPicked(p=> p.some(x=>x.id===q.id)? p.filter(x=>x.id!==q.id):[...p,q])

  function autoPick(){
    if(mode==='board'){ generateBoard(); return }
    setBoardSecs(null)
    const pool=questions.filter(q=>q.medium===baseMedium&&!(smart&&smartExcluded.has(q.id))&&(mode==='past'?/past|model/i.test(q.section):((premiumFor(cls)||q.chapter_no===0||freeChapterNos.has(q.chapter_no))&&(!chapters.length||chapters.includes(q.chapter_no)))))
    const take=(t:string,n:number)=>{
      const all=pool.filter(q=>normType(q.type)===t)
      if(t==='short'&&(['9','11'] as string[]).includes(cls)){
        const pastQ=shuffle(all.filter(q=>/past/i.test(q.section))).slice(0,4)
        const defs=shuffle(all.filter(q=>/definition/i.test(q.section))).slice(0,2)
        const ex=shuffle(all.filter(q=>isExercise(q)&&!pastQ.includes(q))).slice(0,Math.max(0,n-pastQ.length-defs.length))
        return [...pastQ,...defs,...ex]
      }
      if(t==='long') return shuffle(all.filter(isExercise)).slice(0,n)
      const exN=Math.round(n*(t==='mcq'?0.8:0.6))
      const ex=shuffle(all.filter(isExercise)).slice(0,exN)
      const rest=shuffle(all.filter(q=>!isExercise(q)&&!/conceptual/i.test(q.section))).slice(0,n-ex.length)
      return [...ex,...rest]
    }
    setPicked([...take('mcq',20),...take('short',20),...take('long',5)])
    setNotice('Auto Pick done — new questions every time, following your rules.')
  }
  function generateBoard(){
    if(!subject){ setNotice('Please select a subject first.'); return }
    if(!premiumFor(cls)){ goPage('premium'); setNotice('Board Pattern Paper on the website requires Premium.'); return }
    const pat=patternFor(cls,subject); if(!pat) return
    const all=questions.filter(q=>q.medium===baseMedium&&!(smart&&smartExcluded.has(q.id))&&!/past paper|model paper/i.test(q.section)&&q.chapter_no>0)
    const order=[...new Set(all.map(q=>q.chapter_no))].sort((a,b)=>a-b)
    const allowed=order.slice(0,Math.max(1,Math.ceil(order.length*portion/100)))
    const pool=all.filter(q=>allowed.includes(q.chapter_no))
    const pastPool=shuffle(questions.filter(q=>q.medium===baseMedium&&normType(q.type)==='short'&&/past paper/i.test(q.section)))
    const eligibleShort=pat[2].reduce((sum:number,sec:any)=> sec[1]==='short'&&/short questions/i.test(sec[0])&&!/idiom|pair of words|narration|voice|comprehension|word meanings|correction|proverb|play/i.test(sec[0])
      ? sum+(sec[4]?Object.values(distObj(sec[4])).reduce((a:number,b:number)=>a+b,0):(sec[5]||Math.ceil(sec[2]*1.5))) : sum,0)
    const pastTarget=(['9','11'] as string[]).includes(cls)?Math.min(4,eligibleShort,pastPool.length):0
    const pastSlots=new Set<number>(); for(let i=0;i<pastTarget;i++) pastSlots.add(Math.floor((i+0.5)*eligibleShort/Math.max(1,pastTarget)))
    let shortSlot=0; const used=new Set<string>(); const seen=new Set<string>()
    const stats:Record<string,{total:number,ex:number,def:number,conc:number}>={}
    function take(type:string,chs:number[],excludeCh:number|null,label:string):Q|null{
      if(type==='short'&&/short questions/i.test(label)&&!/idiom|pair of words|narration|voice|comprehension|word meanings|correction|proverb|play/i.test(label)&&pastSlots.has(shortSlot++)){
        const cand=pastPool.find(q=>!used.has(q.id)&&!seen.has(q.question.trim().toLowerCase()))
        if(cand){ used.add(cand.id); seen.add(cand.question.trim().toLowerCase()); return cand } }
      const tiers=[
        (q:Q)=>normType(q.type)===type&&chs.includes(q.chapter_no)&&q.chapter_no!==excludeCh,
        (q:Q)=>normType(q.type)===type&&chs.includes(q.chapter_no),
        ...(type==='long'?[(q:Q)=>['short','quick'].includes(normType(q.type))&&chs.includes(q.chapter_no)&&q.chapter_no!==excludeCh,
                           (q:Q)=>['short','quick'].includes(normType(q.type))&&chs.includes(q.chapter_no)]:[]),
        (q:Q)=>normType(q.type)===type,
        (q:Q)=>['short','quick'].includes(normType(q.type)),
        (_q:Q)=>true]
      for(let ti=0;ti<tiers.length;ti++){
        const cand=shuffle(pool.filter(q=>!used.has(q.id)&&!seen.has(q.question.trim().toLowerCase())&&tiers[ti](q)))
        if(!cand.length) continue
        const st=stats[type]||(stats[type]={total:0,ex:0,def:0,conc:0})
        const ex=cand.filter(isExercise),def=cand.filter(isDefinition),
          other=cand.filter(q=>!isExercise(q)&&!isConceptual(q)&&!isDefinition(q)),conc=cand.filter(isConceptual)
        let sub:Q[]=[]
        if(type==='long'){ sub=ex; if(!sub.length&&ti<tiers.length-1) continue; if(!sub.length) sub=other.length?other:conc }
        else if(type==='short'){
          if(st.def<2&&(st.total===3||st.total===11)&&!def.length&&ti<tiers.length-1) continue
          if(st.def<2&&(st.total===3||st.total===11)&&def.length) sub=def
          else if(ex.length) sub=ex
          else if(st.def<2&&def.length) sub=def
          else if(other.length) sub=other
          else if(st.conc<1&&conc.length) sub=conc
          else if(ti<tiers.length-1) continue; else sub=cand }
        else { const wantEx=(st.ex+1)/(st.total+1)<=(type==='mcq'?0.8:0.6)+0.001
          sub=wantEx?(ex.length?ex:other):(other.length?other:ex); if(!sub.length) sub=cand }
        const q=sub[0]; st.total++; if(isExercise(q))st.ex++; if(isDefinition(q))st.def++; if(isConceptual(q))st.conc++
        used.add(q.id); seen.add(q.question.trim().toLowerCase()); return q }
      return null }
    const secs:BoardSec[]=[]; const allPicked:Q[]=[]
    pat[2].forEach((sec:any)=>{
      const [label,type,attempt,each,dist]=sec; const items:{q:Q;prefix:string|null}[]=[]
      const qStart=(()=>{const m=label.match(/Q\.(\d+)/);return m?+m[1]:1})()
      if(type==='long'&&dist){
        dist.split(';').forEach((pair:string,pi:number)=>{ const parts=pair.split('+'); let aCh:number|null=null
          parts.forEach((part:string,partIdx:number)=>{ const q=take('long',rng(part).filter(c=>allowed.includes(c)).length?rng(part).filter(c=>allowed.includes(c)):allowed,partIdx>0?aCh:null,label)
            if(q){ const sp=splitFull(each); items.push({q,prefix:parts.length>1?`Q.${qStart+pi} (${partIdx===0?'a':'b'}) [Ch ${q.chapter_no}] (${sp[partIdx]} marks)`:`Q.${qStart+pi} [Ch ${q.chapter_no}] (${each} marks)`})
              if(partIdx===0)aCh=q.chapter_no } }) })
      } else if(dist){
        const d=distObj(dist)
        Object.keys(d).map(Number).sort((a,b)=>a-b).forEach(ch=>{ for(let i=0;i<d[ch];i++){
          const q=take(type,allowed.includes(ch)?[ch]:allowed,null,label); if(q) items.push({q,prefix:null}) } })
      } else {
        const given=sec[5]||(type==='mcq'?attempt:Math.ceil(attempt*1.5))
        for(let i=0;i<given;i++){ const q=take(type,allowed,null,label); if(q) items.push({q,prefix:null}) } }
      items.forEach(it=>allPicked.push(it.q))
      secs.push({label,attempt,each,items}) })
    setPicked(allPicked); setBoardSecs(secs)
    setNotice(`Board Pattern paper is ready — ${portion===100?'Full Book':portion+'% Book'} · Chapters ${allowed[0]}–${allowed[allowed.length-1]} · Total ${pat[0]} marks · Time ${pat[1]}. New questions every time.`)
  }
  // ---- Firebase Premium login (same account/device binding as app) ----
  function deviceId(){ let d=localStorage.getItem('pgDevice')||''
    if(!d){ d='dev-'+Math.random().toString(36).slice(2)+Date.now(); localStorage.setItem('pgDevice',d) } return d }
  async function fbAuth(email:string,pass:string,signup:boolean){
    const r=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${signup?'signUp':'signInWithPassword'}?key=${FB_KEY}`,
      {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:pass,returnSecureToken:true})})
    const d=await r.json(); if(!r.ok) throw new Error(d.error?.message||'Auth error'); return d }
  async function checkPremium(email:string,token:string,silent=false){
    const url=`https://firestore.googleapis.com/v1/projects/${FB_PROJ}/databases/(default)/documents/users/${encodeURIComponent(email)}`
    let r:Response; try{ r=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store'}) }
    catch{ if(silent) return; setLoginMsg('Please check your internet connection.'); return }
    if(!r.ok){ if(silent&&r.status!==404) return
      setPremiumPkg(''); setPremiumExp(''); localStorage.removeItem('pgPremium'); localStorage.removeItem('pgPremiumExpiry')
      if(!silent) setLoginMsg(r.status===404?'You are logged in — Premium is not active yet. Please contact us on WhatsApp for Premium.':'Premium record could not be read.'); return }
    const d=await r.json(), f=d.fields||{}
    const pkg=f.package?.stringValue||'', expiry=f.expiry?.stringValue||'', dev=f.device?.stringValue||''
    if(expiry&&new Date(expiry)<new Date()){ setPremiumPkg(''); localStorage.removeItem('pgPremium')
      if(!silent) setLoginMsg('Your Premium has expired.'); return }
    const cur=deviceId()
    if(dev&&dev!==cur){ setPremiumPkg(''); localStorage.removeItem('pgPremium')
      if(!silent) setLoginMsg('This account is active on another device. If you changed your device, please request a Device Reset on WhatsApp.'); return }
    if(!dev){ try{ await fetch(url+'?updateMask.fieldPaths=device',{method:'PATCH',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify({fields:{device:{stringValue:cur}}})}) }catch{} }
    setPremiumPkg(pkg); setPremiumExp(expiry)
    localStorage.setItem('pgPremium',pkg); localStorage.setItem('pgPremiumExpiry',expiry)
    if(!silent) setLoginMsg(`👑 Premium is active — ${pkg}${expiry?' · Expiry '+expiry:''}`)
  }
  async function premiumLogin(){
    const email=gmail.trim().toLowerCase()
    if(!email.includes('@')||gpass.length<6){ setLoginMsg('Please enter your Gmail and a password of at least 6 characters.'); return }
    setLoginMsg('Logging in…')
    try{ let auth; try{ auth=await fbAuth(email,gpass,false) }
      catch(e:any){ try{ auth=await fbAuth(email,gpass,true) }
        catch(e2:any){ throw new Error(/EMAIL_EXISTS/.test(e2.message)?'Incorrect password':e2.message) } }
      const lr=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FB_KEY}`,
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:auth.idToken})})
      const ld=await lr.json()
      if(!ld.users?.[0]?.emailVerified){
        await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${FB_KEY}`,
          {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestType:'VERIFY_EMAIL',idToken:auth.idToken})})
        setLoginMsg('Verification email sent — please tap the link in your Gmail inbox (and Spam), then log in again.'); return }
      localStorage.setItem('pgGmail',email); localStorage.setItem('pgToken',auth.idToken)
      localStorage.setItem('pgRefresh',auth.refreshToken||''); localStorage.setItem('pgTokenTs',String(Date.now()))
      await checkPremium(email,auth.idToken)
    }catch(e:any){ setLoginMsg('Login failed: '+e.message) } }
  async function forgotPass(){
    const email=gmail.trim().toLowerCase(); if(!email.includes('@')){ setLoginMsg('Please enter your Gmail first.'); return }
    const r=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${FB_KEY}`,
      {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestType:'PASSWORD_RESET',email})})
    setLoginMsg(r.ok?'Password reset email sent — please check your inbox/Spam.':'Password reset email could not be sent.') }
  async function autoPremiumCheck(){
    const email=(localStorage.getItem('pgGmail')||'').trim().toLowerCase(); if(!email) return
    let token=localStorage.getItem('pgToken')||''
    const ts=Number(localStorage.getItem('pgTokenTs')||0)
    if((!token||Date.now()-ts>50*60*1000)&&localStorage.getItem('pgRefresh')){
      try{ const r=await fetch(`https://securetoken.googleapis.com/v1/token?key=${FB_KEY}`,{method:'POST',
        headers:{'Content-Type':'application/x-www-form-urlencoded'},
        body:'grant_type=refresh_token&refresh_token='+encodeURIComponent(localStorage.getItem('pgRefresh')||'')})
        const d=await r.json(); if(d.id_token){ token=d.id_token; localStorage.setItem('pgToken',token)
          if(d.refresh_token) localStorage.setItem('pgRefresh',d.refresh_token)
          localStorage.setItem('pgTokenTs',String(Date.now())) } }catch{} }
    if(token) checkPremium(email,token,true) }
  function logoutPremium(){ ['pgPremium','pgPremiumExpiry','pgToken','pgRefresh'].forEach(k=>localStorage.removeItem(k))
    setPremiumPkg(''); setPremiumExp(''); setLoginMsg('You have been logged out.') }
  // ---- E-Sheet ----
  function openESheet(){
    if(!premiumActive&&esUsed>=5){ goPage('premium'); setNotice('You have used all 5 free E-Sheets — please get Premium for more.'); return }
    if(!premiumActive){ const n=esUsed+1; setEsUsed(n); localStorage.setItem('pgEsFreeUsed',String(n)) }
    openOverlay('esheet') }
  function savePaper(){
    const item={id:Date.now(),title:`Class ${cls} ${subject}`,date:new Date().toLocaleDateString(),cls,subject,medium,ids:picked.map(q=>q.id),questions:picked}
    const next=[item,...saved].slice(0,50); setSaved(next); localStorage.setItem('apg-saved',JSON.stringify(next)); setNotice('Paper saved.')
  }
  function addOwn(){
    if(!ownText.trim()) return
    const q:Q={id:'own-'+Date.now(),class:cls,subject,medium,chapter_no:0,chapter:'Teacher Question',section:'Own Question',type:typeTab,question_no:0,question:ownText.trim(),options:typeTab==='mcq'?['A','B','C','D']:undefined}
    setPicked(p=>[...p,q]); setOwnText('')
  }

  const loginCard = (
      <div className="panel loginCard" id="premium-login">
        <h3 className="secTitle" style={{marginTop:0}}>👑 Premium Login</h3>
        {premiumActive?<><p><b>Premium is active</b> — {premiumPkg}{premiumExp?` · Expiry ${premiumExp}`:''}</p>
          <button className="ghost" onClick={logoutPremium}>Logout</button></>
        :<><label>Your Gmail</label>
          <input value={gmail} onChange={e=>setGmail(e.target.value)} placeholder="you@gmail.com"/>
          <label>Password</label>
          <input type="password" value={gpass} onChange={e=>setGpass(e.target.value)} placeholder="Password"/>
          <button className="primary wide" onClick={premiumLogin}>🔐 Login with Gmail</button>
          <button className="ghost wide" onClick={forgotPass}>🔑 Forgot Password</button></>}
        {loginMsg&&<p className="loginMsg">{loginMsg}</p>}
      </div>
  )
  const goGhazali=()=>{ setModelSub('ghazali'); setDocCls('all'); setDocQ(''); goPage('model'); try{history.replaceState(history.state,'','#ghazali-model-papers')}catch{}; window.scrollTo({top:0,behavior:'smooth'}) }
  const goPremiumLogin=()=>{ goPage('premium'); setTimeout(()=>document.getElementById('premium-login')?.scrollIntoView({behavior:'smooth',block:'start'}),80) }

  const nav:[Page,string,string][]=[['home','⌂','Dashboard'],['past','▤','Past Papers'],['notes','📚','Notes'],['pairing','🔗','Pairing Scheme'],['smart','📘','Smart Syllabus'],['model','📄','Model Papers'],['test','📝','Mock Exams & Test Series'],['saved','▣','Saved Papers'],['esheet','🫧','E-Sheet'],['premium','♛','Premium Login']]
  const allNav:[Page,string,string][]=[['make','✎','Make Paper'],...nav]

  return <div className="shell">
    <aside className="side">
      <div className="brand"><img src={`${BASE}/logo-website.png`} alt=""/><div><b>APlusPaperGen</b><span>by Shami Academy</span></div></div>
      <button className={'makePaperBtn'+(page==='make'?' active':'')} onClick={()=>goPage('make')}>
        <span className="makePaperIcon">✎</span>
        <span className="makePaperText"><b>Make Paper</b><small>Classes 9–12 · Board Pattern</small></span>
        <span className="makePaperArrow">→</span>
      </button>
      <div className="navLabel">Free Downloads &amp; More</div>
      <nav>{nav.map(([p,icon,label])=><button key={p} className={page===p?'active':''} onClick={()=>setPage(p)}><i>{icon}</i>{label}</button>)}</nav>
      <div className="sideStat"><b>{index?index.total.toLocaleString():'…'}</b><span>questions · Classes 9–12</span></div>
      <a className="waBtn" href={waLink(cfg)} target="_blank" rel="noreferrer">Contact on WhatsApp</a>
    </aside>

    <main>
      <motion.header className="top" key={page} initial={{opacity:0,y:-14}} animate={{opacity:1,y:0}} transition={{duration:.4}}>
        <div><h1>{page==='home'?'Welcome, Teacher':allNav.find(n=>n[0]===page)?.[2]}</h1>
        <p>{page==='home'?'Board pattern papers, past papers and E-Sheets — all in one place.':'APlusPaperGen by Shami Academy'}</p></div>
        <div className="topBtns"><button className="ghost premiumLoginBtn" onClick={goPremiumLogin}>{premiumActive?'👑 Premium Active':'👑 Premium Login'}</button>
        <button className="primary makeTopBtn" onClick={()=>goPage('make')}>✎ Make Paper</button></div>
      </motion.header>
      {err&&<div className="alert">{err}</div>}
      {cfg.announcementOn&&cfg.announcement&&<div className="announcementBanner" role="status">📢 {cfg.announcement}</div>}
      {notice&&<div className="notice" onClick={()=>setNotice('')}>{notice} ✕</div>}

      {page==='home'&&<>
        <section className="hero"><div className="blob b1"/><div className="blob b2"/>
          <motion.div variants={fadeUp} initial="hidden" animate="show"><span className="eyebrow">PAIRING SCHEME 2027 · PUNJAB BOARDS</span>
          <h2>Make a paper in<br/><em>just minutes.</em></h2>
          <p>Quarter, Half or Full Book — questions are selected automatically according to the board pattern, or pick your own. A print-ready paper with your institute name.</p>
          <div className="heroBtns"><button className="primary heroMakeBtn" onClick={()=>goPage('make')}>✎ Make Paper →</button>
          <button className="ghost" onClick={()=>goPage('past')}>View Past Papers</button></div></motion.div>
          <motion.div className="heroCard" initial={{opacity:0,rotate:6,y:40}} animate={{opacity:1,rotate:0,y:0}} transition={{duration:.8,delay:.25,ease:[.22,1,.36,1]}}><div className="paperMock"><b dir="auto">{institute||'Your Institute Name'}</b><span>Class 10 · Biology · Board Pattern</span>
            {['Q.1  Multiple Choice Questions  (20)','Q.2  Short Questions  (40)','Q.3  Long Questions  (40)'].map(s=><p key={s}>{s}</p>)}
            <div className="mockLine"/><div className="mockLine short"/></div></motion.div>
        </section>
        <div className="marquee" aria-label="Subjects"><div className="marqueeTrack">{[...Array(2)].map((_,k)=><div className="marqueeSet" key={k} aria-hidden={k===1}>{[['🧬','Biology'],['🧪','Chemistry'],['⚛️','Physics'],['📐','Mathematics'],['🔤','English'],['✒️','Urdu'],['☪️','Islamiyat'],['💻','Computer Science'],['🌙','Pakistan Studies'],['📖','Tarjuma-tul-Quran']].map(([icon,name])=><span className="subjectPill" key={name}><i>{icon}</i>{name}</span>)}</div>)}</div></div>
        <section className="makeBlock">
        <h3 className="secTitle makeBlockTitle">Select a Class to Make a Paper</h3>
        <p className="makeBlockSub">Tap a class — Board Pattern, Own Pattern or Past / Model paper, ready to print.</p>
        <div className="classGrid">{['9','10','11','12'].map(c=>
          <motion.button key={c} className="classCard" variants={fadeUp} initial="hidden" whileInView="show" viewport={{once:true}} custom={+c-9} whileHover={{y:-6,scale:1.02}} whileTap={{scale:.97}} onClick={()=>{setCls(c);setSubject('');goPage('make')}}>
            <b>Class {c}</b><span>{index?.classes[c]?.total.toLocaleString()||''} questions</span>
            <small>{Object.keys(index?.classes[c]?.subjects||{}).length} subjects</small><span className="catArrow">→</span></motion.button>)}
        </div>
        </section>
        <section className="stats">
          <motion.button className="statCard" variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} custom={0} whileHover={{y:-5}} whileTap={{scale:.97}} onClick={()=>goPage('make')}><b><CountUp to={index?.total||65458}/></b><span>Question Bank</span><i>→</i></motion.button>
          <motion.button className="statCard" variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} custom={1} whileHover={{y:-5}} whileTap={{scale:.97}} onClick={()=>goPage('past')}><b><CountUp to={765}/></b><span>Past Papers 2026</span><i>→</i></motion.button>
          <motion.button className="statCard" variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} custom={2} whileHover={{y:-5}} whileTap={{scale:.97}} onClick={()=>goPage('make')}><b>9–12</b><span>Classes</span><i>→</i></motion.button>
          <motion.button className="statCard" variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} custom={3} whileHover={{y:-5}} whileTap={{scale:.97}} onClick={()=>goPage('make')}><b><CountUp to={6}/></b><span>Paper Styles</span><i>→</i></motion.button>
        </section>
        {cfg.discountEn&&<motion.button className="offerStrip" variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}}
          whileHover={{y:-3}} whileTap={{scale:.98}} onClick={()=>goPage('premium')}>
          <span className="offerBadge">{discountBadge(cfg)}</span>
          <span><b>{cfg.discountEn}</b><small>Premium — Matric &amp; Inter packages, limited seats</small></span>
          <i>→</i></motion.button>}
        <h3 className="secTitle moreTitle">Free Downloads &amp; More</h3>
        <div className="catGrid">
          {DOC_CAT_KEYS.map((k,i)=>{const c=DOC_CATS[k];const n=docs.filter(d=>d.section===k).length
            return <motion.button key={k} className="catCard" variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} custom={i}
              whileHover={{y:-6,scale:1.02}} whileTap={{scale:.97}} onClick={()=>goPage(k)}>
              <span className="catIcon">{c.icon}</span><b>{c.title}</b><p>{c.desc}</p>
              <small>{n?n+' files · ':''}FREE — View Online</small><span className="catArrow">→</span></motion.button>})}
          <motion.button className="catCard" variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} custom={4}
            whileHover={{y:-6,scale:1.02}} whileTap={{scale:.97}} onClick={()=>goPage('past')}>
            <span className="catIcon">▤</span><b>Past Papers 2026</b>
            <p>Real 2026 papers from all Punjab boards, Group I &amp; II — free.</p>
            <small>765 files · FREE — View Online</small><span className="catArrow">→</span></motion.button>
          <motion.button className="catCard" variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} custom={5}
            whileHover={{y:-6,scale:1.02}} whileTap={{scale:.97}} onClick={()=>goPage('esheet')}>
            <span className="catIcon">🫧</span><b>E-Sheet Maker</b>
            <p>Bubble sheet with your institute name and logo, print-ready.</p>
            <small>5 free on the website</small><span className="catArrow">→</span></motion.button>
        </div>
      </>}

      {page==='make'&&<section className="work">
        <div className="panel controls">
          <label>Paper Type</label>
          <div className="seg">{([['board','Board Pattern'],['own','Own Pattern'],['past','Past / Model']] as const).map(([m,l])=>
            <button key={m} className={mode===m?'on':''} onClick={()=>setMode(m)}>{l}</button>)}</div>
          <label>Class</label>
          <div className="seg">{['9','10','11','12'].map(c=><button key={c} className={cls===c?'on':''} onClick={()=>{setCls(c);setSubject('');setQuestions([]);setPicked([])}}>{c}</button>)}</div>
          <label>Subject</label>
          <div className="subjects">{subjectNames.map(s=>
            <button key={s} className={subject===s?'on':''} onClick={()=>openSubject(s)}>{s}<small>{subjects[s].count.toLocaleString()}</small></button>)}</div>
          {subject&&<><label>Medium</label>
          <div className="seg">{[...subjects[subject].mediums,...(subjects[subject].mediums.includes('English')&&subjects[subject].mediums.includes('Urdu')?['Bilingual']:[])].map(m=><button key={m} className={medium===m?'on':''} onClick={()=>{setMedium(m);setPicked([]);setChapters([]);setBoardSecs(null)}}>{m}</button>)}</div>
          <label className="smartToggle"><input type="checkbox" checked={smart} onChange={e=>setSmart(e.target.checked)}/> 📘 Smart Syllabus 2026-27 <small>(deleted topics excluded)</small></label>
          {mode==='board'&&<><label>Portion of Book</label>
          <div className="seg">{[[25,'Quarter'],[50,'Half'],[75,'75%'],[100,'Full']].map(([v,l])=>
            <button key={v} className={portion===v?'on':''} onClick={()=>setPortion(v as number)}>{l}</button>)}</div>
          <button className="ghost wide" onClick={()=>{const pat=patternFor(cls,subject)
            alert(`Pairing Scheme 2027 — Class ${cls} ${subject}\nTotal ${pat[0]} marks, Time ${pat[1]}\n\n`+pat[2].map((sec:any)=>`${sec[0]} — attempt ${sec[2]} x ${sec[3]} = ${sec[2]*sec[3]}`).join('\n'))}}>🔗 View Pairing Scheme 2027</button></>}
          <label>Chapters <small>{premiumFor(cls)?'(👑 Premium — all unlocked)'
            :cfg.freeChapters===0?'(all chapters Premium)'
            :cfg.freeChapters===1?'(first chapter free, rest Premium)'
            :`(first ${cfg.freeChapters} chapters free, rest Premium)`}</small></label>
          <div className="chapters">{chapterList.map(([no,name],i)=>
            <button key={no} className={chapters.includes(no)?'on':''} onClick={()=>{
              if(i>=cfg.freeChapters&&!premiumFor(cls)){goPage('premium');setNotice('This chapter requires Premium.');return}
              setChapters(c=>c.includes(no)?c.filter(x=>x!==no):[...c,no])}}>
              {i>=cfg.freeChapters&&!premiumFor(cls)?'🔒 ':premiumFor(cls)?'👑 ':''}{name}</button>)}</div></>}
          <label>Institute Name</label>
          <input value={institute} onChange={e=>setInstitute(e.target.value)} placeholder="e.g. Shami Academy"/>
          <label>Institute logo</label>
          <input type="file" accept="image/*" onChange={e=>{const f=e.target.files?.[0];if(!f)return
            const r=new FileReader();r.onload=()=>{const v=String(r.result);setLogo(v);try{localStorage.setItem('apg-logo',v)}catch{}};r.readAsDataURL(f)}}/>
          {logo&&<button className="ghost wide" onClick={()=>{setLogo('');localStorage.removeItem('apg-logo')}}>Remove Logo</button>}
          <label>Paper date / time</label>
          <div className="dateRow"><input type="date" value={paperDate} onChange={e=>setPaperDate(e.target.value)}/>
          <input placeholder="Time e.g. 2:00 Hours" value={paperTime} onChange={e=>setPaperTime(e.target.value)}/></div>
          <label>Marks for Each Part of a Long Question</label>
          <input type="number" min={1} max={10} value={longPart} onChange={e=>setLongPart(+e.target.value||4)}/>
        </div>

        <div className="panel picker">
          {!subject?<div className="empty"><h3>Select a Subject First</h3><p>Class {cls} subjects are on the left.</p></div>:
          loading?<div className="empty">Loading questions…</div>:<>
          <div className="pickerHead"><h3>Class {cls} · {subject} · {medium}</h3>
            <input placeholder="Search questions…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
          <div className="seg types">{[['mcq','MCQ · 1'],['short','Short · 2'],['long','Long'],['quick','Quick Check · 2']].map(([t,l])=>
            <button key={t} className={typeTab===t?'on':''} onClick={()=>setTypeTab(t)}>{l}{countBy(t)?` · ✓${countBy(t)}`:''}</button>)}</div>
          <div className="pickSummary"><span>{visible.length} questions</span><span>✓ {picked.length} Pick</span><span>{totalMarks} marks</span></div>
          <div className="ownRow"><input placeholder="Write your own question…" value={ownText} onChange={e=>setOwnText(e.target.value)}/>
            <button onClick={addOwn}>+ Add</button></div>
          <div className="qlist">{visible.map((q,qi)=>
            <motion.article key={q.id} layout initial={{opacity:0,y:14}} animate={{opacity:1,y:0}} transition={{duration:.3}} className={picked.some(x=>x.id===q.id)?'q picked':'q'} onClick={()=>togglePick(q)}>
              <div className="qTop"><span className="qNo">{qi+1}</span><span className="tag">{q.section}</span><span className="tag soft">{q.chapter}</span></div>
              <p dir={medium==='Urdu'?'rtl':'ltr'}><Tex text={q.question}/></p>
              {medium==='Bilingual'&&pairOf(q)&&<p dir="rtl" className="urduLine"><Tex text={pairOf(q)!.question}/></p>}
              {q.options&&<ol className="opts">{q.options.map((o,i)=><li key={i}>{'ABCD'[i]}. <Tex text={o}/>{medium==='Bilingual'&&pairOf(q)?.options?.[i]?<span dir="rtl" className="urduLine"> · {pairOf(q)!.options![i]}</span>:null}</li>)}</ol>}
              <b className="pickMark">{picked.some(x=>x.id===q.id)?'✓ Pick':'+ Pick'}</b>
            </motion.article>)}
            {!visible.length&&<p className="empty">No questions found in this section.</p>}</div>
          </>}
        </div>

        <aside className="panel tray">
          <h3>Paper Tray</h3>
          <div className="trayNums"><div><b>{countBy('mcq')}</b><span>MCQ</span></div><div><b>{countBy('short')}</b><span>Short</span></div>
          <div><b>{countBy('long')}</b><span>Long</span></div><div><b>{totalMarks}</b><span>Total Marks</span></div></div>
          <button className="ghost wide" onClick={autoPick}>{mode==='board'?'⚡ Generate Board Pattern Paper':'⚡ Auto Pick'}</button>
          <label>Paper style</label>
          <select value={paperStyle} onChange={e=>setPaperStyle(e.target.value as any)}>
            <option value="board">Board Style</option><option value="standard">Standard</option>
            <option value="compact">Compact Table</option><option value="spacious">Spacious</option>
            <option value="landscape">Landscape Double</option><option value="boardtable">Board Table (Compact)</option></select>
          <label>Font size: {fontSize}</label>
          <input type="range" min={8} max={24} value={fontSize} onChange={e=>setFontSize(+e.target.value)}/>
          <button className="primary wide" disabled={!picked.length} onClick={()=>openOverlay('preview')}>Paper Preview →</button>
          <button className="ghost wide" disabled={!picked.length} onClick={savePaper}>Save Paper</button>
          <button className="ghost wide" disabled={!picked.length} onClick={()=>{setPicked([]);setBoardSecs(null)}}>Clear Tray</button>
          {picked.length>0&&<><button className="ghost wide" onClick={()=>setPicked(shuffle(picked))}>🔀 Shuffle Questions</button>
          <div className="trayList">{picked.slice(0,30).map((q,i)=>
            <div key={q.id+i}><span>{i+1}. {q.question.slice(0,42)}…</span>
            <button onClick={()=>setPicked(picked.filter((_,j)=>j!==i))}>✕</button></div>)}
            {picked.length>30&&<small>…and {picked.length-30} more questions</small>}</div></>}
        </aside>
      </section>}

      {page==='past'&&<section className="panel">
        <div className="pickerHead"><div className="filterWrap"><span className="filterLabel">Filter by Class</span><div className="seg">{['9','11'].map(c=><button key={c} className={pastCls===c?'on':''} onClick={()=>setPastCls(c)}>Class {c}</button>)}
          <button disabled>10 · Coming Soon</button><button disabled>12 · Coming Soon</button></div></div>
          <input placeholder="Search board or subject…" value={pastQ} onChange={e=>setPastQ(e.target.value)}/></div>
        <div className="docGrid">{past.filter(p=>p.class===pastCls&&(!pastQ||(p.board+p.subject).toLowerCase().includes(pastQ.toLowerCase()))).slice(0,120).map((p,i)=>
          <article key={i} className="docCard clickable" onClick={()=>openOverlay('viewer',{title:`${p.subject} — ${p.board} · ${p.group} · ${p.type}`,url:p.url})}><b>{p.subject}</b><span>{p.board} · {p.group} · {p.type}</span>
            <div className="docBtns"><button className="primary" onClick={()=>openOverlay('viewer',{title:`${p.subject} — ${p.board} · ${p.group} · ${p.type}`,url:p.url})}>👁 View Online</button>
            <a className="ghost" href={p.url} download target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()}>⬇ Download</a></div></article>)}
        </div>{!past.length&&<p className="empty">Loading Past Papers…</p>}</section>}

      {DOC_CAT_KEYS.includes(page as DocCat)&&(()=>{const cat=page as DocCat;const c=DOC_CATS[cat]
        const all=docs.filter(d=>d.section===cat)
        const classes=cat==='notes'?['9','10','11','12']:[...new Set(all.map(d=>d.class))].sort()
        const items=all.filter(d=>(cat!=='notes'||(d.medium||'English')==='English')&&(docCls==='all'||d.class===docCls)&&(!docQ||(d.title+' '+(d.subject||'')+' '+(d.subcategory||'')+' '+(d.unit||'')+' '+(d.medium||'')+' '+(d.source||'')).toLowerCase().includes(docQ.toLowerCase())))
        const docCard=(d:Doc,i:number)=><article key={d.url+i} className="docCard clickable" onClick={()=>openOverlay('viewer',{title:d.title,url:d.url})}><b>{d.title}</b>
            <span>Class {d.class}{d.medium?` · ${d.medium} Medium`:''}{d.unit?` · ${d.unit}`:''}{d.pages?` · ${d.pages} pages`:''} · FREE</span>
            <div className="docBtns"><button className="primary" onClick={()=>openOverlay('viewer',{title:d.title,url:d.url})}>👁 View Online</button>
            <a className="ghost" href={d.url} download target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()}>⬇ Download</a></div></article>
        const boardItems=items.filter(d=>!d.subcategory)
        const ghazaliItems=items.filter(d=>d.subcategory==='Ghazali Model Papers')
        const ghazaliUnits=[...new Set(ghazaliItems.map(d=>d.unit||'Unit 1'))]
        const boardTotal=all.filter(d=>!d.subcategory).length
        const ghazaliTotal=all.filter(d=>d.subcategory==='Ghazali Model Papers').length
        return <section className="panel">
          <h3 className="secTitle" style={{marginTop:0}}>{c.icon} {c.title}</h3>
          <p className="catDesc">{c.desc}</p>
          {cat==='model'&&<div className="subTabs" role="tablist" aria-label="Model Papers type">
            <button role="tab" aria-selected={modelSub==='board'} className={modelSub==='board'?'on':''}
              onClick={()=>{setModelSub('board');setDocCls('all')}}>📄 Board Model Papers <small>{boardTotal}</small></button>
            <button role="tab" aria-selected={modelSub==='ghazali'} className={'ghazaliTab'+(modelSub==='ghazali'?' on':'')}
              onClick={()=>{setModelSub('ghazali');setDocCls('all');setDocQ('')}}>📘 Ghazali Model Papers <small>{ghazaliTotal}</small></button>
          </div>}
          <div className="pickerHead"><div className="filterWrap"><span className="filterLabel">Filter by Class</span><div className="seg">
            <button className={docCls==='all'?'on':''} onClick={()=>setDocCls('all')}>All Classes</button>
            {classes.map(cl=><button key={cl} className={docCls===cl?'on':''} onClick={()=>setDocCls(cl)}>Class {cl}</button>)}</div></div>
            <input placeholder="Search…" value={docQ} onChange={e=>setDocQ(e.target.value)}/></div>
          {cat==='model'?<>
            {modelSub==='board'&&!!boardItems.length&&<><h4 className="subCatTitle">Board Model Papers</h4>
            <div className="docGrid">{boardItems.map(docCard)}</div></>}
            {modelSub==='ghazali'&&!!ghazaliItems.length&&<><h4 className="subCatTitle">Ghazali Model Papers — Class 10</h4>
            {ghazaliUnits.map(u=><div key={u}><h5 className="unitTitle">{u}</h5>
              <div className="docGrid">{ghazaliItems.filter(d=>(d.unit||'Unit 1')===u).map(docCard)}</div></div>)}</>}
          </>:<div className="docGrid">{items.map(docCard)}</div>}
          {!docs.length&&<p className="empty">Loading {c.title}…</p>}
          {cat==='model'&&!!docs.length&&((modelSub==='ghazali'&&!ghazaliItems.length)||(modelSub==='board'&&!boardItems.length))&&<p className="empty">No files found.</p>}
          {!!docs.length&&!items.length&&<p className="empty">{cat==='notes'&&['11','12'].includes(docCls)?`Class ${docCls} Notes — Coming Soon`:'No files found.'}</p>}
        </section>})()}

      {page==='saved'&&<section className="panel"><div className="docGrid">
        {saved.map(s=><article key={s.id} className="docCard"><b>{s.title}</b><span>{s.date} · {s.questions?.length||0} questions</span>
          <button className="ghost" onClick={()=>{setCls(s.cls);setSubject(s.subject);setMedium(s.medium);setPicked(s.questions||[]);goPage('make')}}>Open Again</button>
          <button className="ghost" onClick={()=>{const next=saved.filter((x:any)=>x.id!==s.id);setSaved(next);localStorage.setItem('apg-saved',JSON.stringify(next))}}>Delete</button></article>)}
        {!saved.length&&<p className="empty">No papers saved yet.</p>}</div></section>}

      {page==='esheet'&&<section className="panel">
        <h3 className="secTitle" style={{marginTop:0}}>🫧 E-Sheet Maker</h3>
        <p>{premiumActive?'👑 Premium — unlimited E-Sheets':`Free E-Sheets remaining: ${Math.max(0,5-esUsed)} / 5`}</p>
        <div className="esForm">
          <label>Class</label>
          <div className="seg">{['9','10','11','12'].map(c=><button key={c} className={esCls===c?'on':''} onClick={()=>setEsCls(c)}>{c}</button>)}</div>
          <label>Subject</label>
          <select value={esSubject} onChange={e=>setEsSubject(e.target.value)}>
            {Object.keys(index?.classes[esCls]?.subjects||{}).sort().map(n=><option key={n}>{n}</option>)}</select>
          <label>Board</label>
          <select value={esBoard} onChange={e=>setEsBoard(e.target.value)}>
            {['BISE Lahore','BISE Gujranwala','BISE Rawalpindi','BISE Faisalabad','BISE Multan','BISE Bahawalpur','BISE Sargodha','BISE D.G. Khan','BISE Sahiwal'].map(b=><option key={b}>{b}</option>)}</select>
          <label>Institute Name</label>
          <input value={institute} onChange={e=>setInstitute(e.target.value)} placeholder="e.g. Shami Academy"/>
          <button className="primary wide" onClick={openESheet}>🫧 Generate E-Sheet</button>
        </div>
        {loginCard}</section>}

      {page==='premium'&&<section>
        <div className="hero small"><div><span className="eyebrow">PREMIUM</span><h2>All chapters,<br/><em>without interruption.</em></h2>
        <p>Board Pattern, all chapters and unlimited E-Sheets. Activation on your Gmail, for one device.</p></div></div>
        {loginCard}
        {cfg.discountEn&&<motion.div className="offerBanner" initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} transition={{duration:.5}}>
          <span className="offerBadge">{discountBadge(cfg)}</span>
          <div><b>🎉 {cfg.discountEn}</b>
          <p>Special launch discount on every Premium package. Limited seats.</p></div>
        </motion.div>}
        <h3 className="secTitle">Buy Premium</h3>
        <div className="priceGrid">
          {[['Matric','Classes 9 + 10'],['Inter','Classes 11 + 12']].map(([name,sub])=>
          <motion.article key={name} className="priceCard" whileHover={{y:-6}} transition={{type:'spring',stiffness:260,damping:20}}>
            {cfg.discountEn&&<span className="offTag">{cfg.discountEn}</span>}
            <h3>{name} Package</h3><p>{sub}</p>
            <ul className="priceList">
              <li><s>{rs(cfg.oldPrice1)}</s> <b>{rs(cfg.price1)}</b> / month</li>
              <li><s>{rs(cfg.oldPrice3)}</s> <b>{rs(cfg.price3)}</b> / 3 months</li>
              <li><s>{rs(cfg.oldPrice12)}</s> <b>{rs(cfg.price12)}</b> / year</li></ul>
            <a className="primary wide center" href={`${waLink(cfg)}?text=${encodeURIComponent('Hello, I want APlusPaperGen '+name+' Premium'+(cfg.discountEn?' with the '+cfg.discountEn+' offer.':'.'))}`} target="_blank">{cfg.discountEn?'Buy on WhatsApp — '+discountBadge(cfg):'Buy on WhatsApp'}</a>
          </motion.article>)}
        </div></section>}

      <footer className="siteFooter">
        <div className="footGrid">
          <div className="footBrand">
            <div className="footLogo"><img src={`${BASE}/logo-website.png`} alt="APlusPaperGen logo"/><div><b>APlusPaperGen</b><span>by Shami Academy</span></div></div>
            <p>Board-pattern papers for Classes 9–12 in minutes — 65,458 questions, Past Papers, Pairing Scheme, Smart Syllabus and E-Sheets, in English, Urdu and Bilingual.</p>
            <a className="footWa" href={waLink(cfg)} target="_blank" rel="noreferrer">💬 WhatsApp: {waDisplay(cfg)}</a>
          </div>
          <nav className="footCol" aria-label="Quick links"><h4>Quick Links</h4>
            {allNav.map(([pg,,label])=><button key={pg} onClick={()=>{setPage(pg);window.scrollTo({top:0,behavior:'smooth'})}}>{label}</button>)}
            <button className="footGhazali" onClick={goGhazali}>📘 Ghazali Model Papers</button>
          </nav>
          <nav className="footCol" aria-label="Legal"><h4>Legal</h4>
            <a href={`${BASE}/privacy.html?v=61`}>Privacy Policy</a>
            <a href={`${BASE}/terms.html?v=61`}>Terms &amp; Conditions</a>
            <a href={`${BASE}/disclaimer.html?v=61`}>Disclaimer</a>
          </nav>
          <div className="footCol"><h4>For Teachers</h4>
            <p>Quarter, Half, 75% and Full Book board-pattern papers, your own institute name and logo on every paper, print-ready A4.</p>
            <button className="footCta" onClick={()=>goPage('make')}>+ New Paper</button>
          </div>
        </div>
        <div className="footBar">
          <span>© {new Date().getFullYear()} APlusPaperGen by Shami Academy. All rights reserved.</span>
          <span>This is an independent service, not affiliated with any board.</span>
        </div>
      </footer>
    </main>

    {preview&&<motion.div className="modal" initial={{opacity:0}} animate={{opacity:1}}><motion.div className="sheetWrap" initial={{y:50,opacity:0}} animate={{y:0,opacity:1}} transition={{type:'spring',stiffness:120,damping:18}}>
      <div className="sheetBar"><button onClick={closeOverlay}>← Back</button>
        <span className="sheetBarInfo">{medium} medium · {paperStyle}</span>
        <button className="primary" onClick={()=>window.print()}>Print / PDF Save</button></div>
      {(()=>{ const rtl=medium==='Urdu'
        const qBody=(q:Q)=> <>
          <span dir={rtl?'rtl':'ltr'}><Tex text={q.question}/></span>
          {medium==='Bilingual'&&pairOf(q)&&<span dir="rtl" className="urduLine block"><Tex text={pairOf(q)!.question}/></span>}
          {q.options&&<span className="sheetOpts">{q.options.map((o,i)=><span key={i}>({'ABCD'[i]}) <Tex text={o}/>
            {medium==='Bilingual'&&pairOf(q)?.options?.[i]?<span dir="rtl" className="urduLine"> · {pairOf(q)!.options![i]}</span>:null}</span>)}</span>}
        </>
        const sections = boardSecs
          ? boardSecs.map(sec=>({title:sec.label,marks:sec.attempt*sec.each,
              items:sec.items.map(it=>({q:it.q,prefix:it.prefix,marks:it.prefix?null:sec.each}))}))
          : ([['mcq','Q.1  Multiple Choice Questions'],['short','Q.2  Short Questions'],['long','Q.3  Long Questions'],['quick','Quick Check']] as const)
              .map(([t,title])=>{ const items=picked.filter(q=>normType(q.type)===t)
                return {title,marks:items.reduce((sum,q)=>sum+marksOf(q,longPart),0),
                  items:items.map(q=>({q,prefix:null as string|null,marks:marksOf(q,longPart)}))} })
              .filter(sec=>sec.items.length)
        const sheetInner=<>
          {logo&&<img className="sheetLogo" src={logo} alt=""/>}
          <h2 dir="auto">{institute||'Institute Name'}</h2><p className="sheetSub">APlusPaperGen by Shami Academy</p>
          <div className="sheetMeta"><span>CLASS: {cls}</span><span>SUBJECT: {subject}</span>
            <span>TIME: {paperTime||(boardSecs?patternFor(cls,subject)[1]:'—')}</span><span>MARKS: {totalMarks}</span></div>
          <p className="sheetDate">Date: {paperDate}</p>
          <p className="studentLine">Name: __________________ &nbsp; Class: __________ &nbsp; Roll No: __________ &nbsp; Date: __________</p>
          {sections.map((sec,si)=><section key={si}>
            <h3 dir={rtl?'rtl':'ltr'}>{sec.title} <span>({sec.marks})</span></h3>
            {paperStyle==='boardtable'||paperStyle==='compact'
              ? <table className="paperTable"><thead><tr><th>Q#</th><th>Question</th><th>Marks</th></tr></thead>
                <tbody>{sec.items.map((it,i)=><tr key={it.q.id+i}><td>{it.prefix||i+1}</td>
                  <td>{qBody(it.q)}</td><td>{it.marks??''}</td></tr>)}</tbody></table>
              : <ol>{sec.items.map((it,i)=><li key={it.q.id+i}>
                  {it.prefix?<b>{it.prefix} </b>:null}{qBody(it.q)}
                  {it.marks!=null&&<em>{it.marks}</em>}</li>)}</ol>}
          </section>)}
          <p className="sheetFoot">APlusPaperGen by Shami Academy · apluspapergen.online</p>
        </>
        return paperStyle==='landscape'
          ? <div className="sheet landscape" style={{fontSize}}><div className="landHalf">{sheetInner}</div>
              <div className="landCut"/><div className="landHalf">{sheetInner}</div></div>
          : <div className={`sheet ${paperStyle}`} style={{fontSize}} dir={rtl?'rtl':'ltr'}>{sheetInner}</div>
      })()}
    </motion.div></motion.div>}

    {esPreview&&<motion.div className="modal" initial={{opacity:0}} animate={{opacity:1}}><div className="sheetWrap">
      <div className="sheetBar"><button onClick={closeOverlay}>← Back</button>
        <button className="primary" onClick={()=>window.print()}>Print / PDF Save</button></div>
      {(()=>{ const pat=patternFor(esCls,esSubject)
        const mcqSec=pat[2].find((x:any)=>x[1]==='mcq'); const mcqN=mcqSec?mcqSec[2]:15
        const rtl=/urdu|islamiyat|tarjuma|pakistan|ikhlaqiyat|civics|home economics/i.test(esSubject)
        const head=<><h2 dir="auto">{institute||'Institute Name'}</h2><p className="sheetSub">{esBoard}</p>
          <div className="sheetMeta"><span>CLASS: {esCls}</span><span>SUBJECT: {esSubject}</span>
          <span>TIME: {pat[1]}</span><span>MARKS: {pat[0]}</span></div>
          <p className="studentLine">Name: __________________ &nbsp; Roll No: __________ &nbsp; Date: __________</p></>
        const pages:any[]=[]
        pages.push(<div className="esPage" key="mcq">{head}<h3>MCQ Response Part</h3>
          <p className="esNote">For each question, fill only one circle completely with a blue or black pen.</p>
          <div className="esMcqGrid">{Array.from({length:mcqN},(_,i)=>
            <div key={i} className="esMcqRow"><b>{i+1}.</b>{['A','B','C','D'].map(l=><span key={l} className="bubble">{l}</span>)}</div>)}</div>
          <div className="esAward"><span>MCQ Marks <i/></span><span>Subjective Marks <i/></span><span>Total <i/></span></div></div>)
        pat[2].forEach((sec:any,si:number)=>{ if(sec[1]==='mcq') return
          const given=sec[1]==='long'&&sec[4]?sec[4].split(';').length
            :(sec[4]?Object.values(distObj(sec[4])).reduce((a:number,b:number)=>a+b,0):(sec[5]||sec[2]))
          const perPage=sec[1]==='long'?1:(sec[3]<=1?5:sec[3]>=4?2:3)
          for(let i=0;i<given;i+=perPage){
            const blocks=Array.from({length:Math.min(perPage,given-i)},(_,j)=>i+j)
            pages.push(<div className="esPage" key={si+'-'+i}>{head}
              <h3 dir={rtl?'rtl':'ltr'}>{sec[0]}</h3>
              {blocks.map(b=><div key={b} className="esBlock">
                <div className="esBlockHead"><span className="bubble big">{b+1}</span>
                  {sec[1]==='long'&&<><span className="bubble">(a)</span><span className="bubble">(b)</span></>}
                  <small>{sec[3]} marks</small></div>
                {Array.from({length:sec[1]==='long'?22:sec[3]<=1?3:8},(_,l)=><div key={l} className="esLine"/>)}</div>)}
            </div>) } })
        const rough=(esCls==='11'||esCls==='12')?(/math/i.test(esSubject)?2:4):3
        for(let i=0;i<rough;i++) pages.push(<div className="esPage" key={'rough'+i}>{head}<h3>Rough Work</h3>
          {Array.from({length:26},(_,l)=><div key={l} className="esLine"/>)}</div>)
        return <div className="sheet esheet">{pages.map((pg,i)=>
          <div key={i}>{pg}<p className="sheetFoot">{institute||'Institute'} · Page {i+1} of {pages.length} · Practice E-Sheet</p></div>)}</div>
      })()}
    </div></motion.div>}
      {viewer&&<DocViewer doc={viewer} onClose={closeOverlay}/>}
    {cfg.maintenance&&<div className="maintenanceOverlay" role="alertdialog" aria-label="Maintenance">
      <div className="maintenanceCard">
        <div className="maintenanceIcon">🛠️</div>
        <h2>Under Maintenance</h2>
        <p>{cfg.maintenanceMsg||'The website is temporarily unavailable for maintenance. Please try again shortly.'}</p>
        <a className="waBtn maintenanceWa" href={waLink(cfg)} target="_blank" rel="noreferrer">Contact on WhatsApp</a>
      </div>
    </div>}
  </div>
}
