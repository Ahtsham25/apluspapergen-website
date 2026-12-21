import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence, useInView } from 'framer-motion'

const BASE = 'https://apluspapergen.online'
const WA = 'https://wa.me/923087179003'

type Q = { id:string; class:string; subject:string; medium:string; chapter_no:number; chapter:string; section:string; type:string; question_no:number; question:string; options?:string[] }
type SubjectInfo = { count:number; file:string; mediums:string[] }
type IndexData = { total:number; classes:Record<string,{total:number;subjects:Record<string,SubjectInfo>}> }
type Doc = { section:string; class:string; title:string; url:string; pages?:number }
type Past = { board:string; class:string; subject:string; group:string; type:string; url:string }
type Page = 'home'|'make'|'past'|'material'|'saved'|'premium'

const normType = (t:string) => ['general','exercise_short'].includes(t) ? 'short' : t
const marksOf = (q:Q, longPart:number) => normType(q.type)==='mcq' ? 1 : normType(q.type)==='long' ? longPart*2 : 2
const shuffle = <T,>(a:T[]) => [...a].sort(()=>Math.random()-0.5)
const isExercise = (q:Q) => /exercise|descriptive|numerical|multiple choice|short questions/i.test(q.section||'')

function CountUp({to}:{to:number}){
  const ref=useRef<HTMLSpanElement>(null); const inView=useInView(ref,{once:true}); const [n,setN]=useState(0)
  useEffect(()=>{ if(!inView) return; const t0=performance.now()
    const tick=(t:number)=>{ const k=Math.min(1,(t-t0)/1400); setN(Math.round(to*(1-Math.pow(1-k,3)))); if(k<1) requestAnimationFrame(tick) }
    requestAnimationFrame(tick); const f=setTimeout(()=>setN(to),1700); return ()=>clearTimeout(f) },[inView,to])
  return <span ref={ref}>{n.toLocaleString()}</span>
}
const fadeUp={hidden:{opacity:0,y:28},show:(i:number=0)=>({opacity:1,y:0,transition:{delay:i*0.09,duration:.55,ease:[.22,1,.36,1] as const}})}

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
  const [paperStyle,setPaperStyle]=useState<'standard'|'board'|'compact'>('board')
  const [ownText,setOwnText]=useState('')
  const [saved,setSaved]=useState<any[]>(()=>JSON.parse(localStorage.getItem('apg-saved')||'[]'))
  const [docs,setDocs]=useState<Doc[]>([])
  const [past,setPast]=useState<Past[]>([])
  const [pastQ,setPastQ]=useState(''); const [pastCls,setPastCls]=useState('9')
  const [notice,setNotice]=useState('')

  useEffect(()=>{ fetch(`${BASE}/data/index.json`).then(r=>r.json()).then(setIndex).catch(()=>setErr('Question bank load nahi hua — internet check karein.')) },[])
  useEffect(()=>{ if(page==='material'&&!docs.length) fetch(`${BASE}/docs.json`).then(r=>r.json()).then(setDocs).catch(()=>{})
    if(page==='past'&&!past.length) fetch(`${BASE}/past_papers.json`).then(r=>r.json()).then(setPast).catch(()=>{}) },[page])
  useEffect(()=>{ localStorage.setItem('apg-institute',institute) },[institute])

  const subjects = index?.classes[cls]?.subjects || {}
  const subjectNames = Object.keys(subjects).sort()

  async function openSubject(name:string){
    setSubject(name); setPicked([]); setChapters([]); setSearch('')
    const info=subjects[name]; if(!info) return
    setMedium(info.mediums.includes('English')?'English':info.mediums[0])
    setLoading(true)
    try{ const data:Q[]=await (await fetch(`${BASE}/data/${info.file}`)).json(); setQuestions(data) }
    catch{ setErr('Subject load nahi hua.') } finally{ setLoading(false) }
  }
  const chapterList = useMemo(()=>{
    const m=new Map<number,string>()
    questions.filter(q=>q.medium===medium&&q.chapter_no>0).forEach(q=>m.set(q.chapter_no,q.chapter))
    return [...m.entries()].sort((a,b)=>a[0]-b[0])
  },[questions,medium])
  const visible = useMemo(()=> questions.filter(q=>{
    if(q.medium!==medium) return false
    if(mode==='past') { if(!/past|model/i.test(q.section)) return false }
    else if(chapters.length && !chapters.includes(q.chapter_no)) return false
    if(normType(q.type)!==typeTab) return false
    if(search && !q.question.toLowerCase().includes(search.toLowerCase())) return false
    return true
  }).slice(0,300),[questions,medium,chapters,typeTab,search,mode])

  const totalMarks = picked.reduce((s,q)=>s+marksOf(q,longPart),0)
  const countBy = (t:string)=>picked.filter(q=>normType(q.type)===t).length
  const togglePick=(q:Q)=> setPicked(p=> p.some(x=>x.id===q.id)? p.filter(x=>x.id!==q.id):[...p,q])

  function autoPick(){
    if(mode==='board'){ setPage('premium'); setNotice('Board Pattern Paper website par Premium se khulta hai.'); return }
    const pool=questions.filter(q=>q.medium===medium&&(mode==='past'?/past|model/i.test(q.section):(!chapters.length||chapters.includes(q.chapter_no))))
    const take=(t:string,n:number)=>{
      const all=pool.filter(q=>normType(q.type)===t)
      if(t==='short'&&['9','11'].includes(cls)){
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
    setNotice('Auto Pick ho gaya — har dafa naye sawal aayenge, aap ki hidayat ke mutabiq.')
  }
  function savePaper(){
    const item={id:Date.now(),title:`Class ${cls} ${subject}`,date:new Date().toLocaleDateString(),cls,subject,medium,ids:picked.map(q=>q.id),questions:picked}
    const next=[item,...saved].slice(0,50); setSaved(next); localStorage.setItem('apg-saved',JSON.stringify(next)); setNotice('Paper save ho gaya.')
  }
  function addOwn(){
    if(!ownText.trim()) return
    const q:Q={id:'own-'+Date.now(),class:cls,subject,medium,chapter_no:0,chapter:'Teacher Question',section:'Own Question',type:typeTab,question_no:0,question:ownText.trim(),options:typeTab==='mcq'?['A','B','C','D']:undefined}
    setPicked(p=>[...p,q]); setOwnText('')
  }

  const nav:[Page,string,string][]=[['home','⌂','Dashboard'],['make','✎','Make Paper'],['past','▤','Past Papers'],['material','▦','Board Material'],['saved','▣','Saved Papers'],['premium','♛','Premium']]

  return <div className="shell">
    <aside className="side">
      <div className="brand"><img src={`${BASE}/logo.png`} alt=""/><div><b>APlusPaperGen</b><span>by Shami Academy</span></div></div>
      <nav>{nav.map(([p,icon,label])=><button key={p} className={page===p?'active':''} onClick={()=>setPage(p)}><i>{icon}</i>{label}</button>)}</nav>
      <div className="sideStat"><b>{index?index.total.toLocaleString():'…'}</b><span>questions · Classes 9–12</span></div>
      <a className="waBtn" href={WA} target="_blank">WhatsApp par rabta</a>
    </aside>

    <main>
      <motion.header className="top" key={page} initial={{opacity:0,y:-14}} animate={{opacity:1,y:0}} transition={{duration:.4}}>
        <div><h1>{page==='home'?'Assalam-o-Alaikum, Teacher Sahib':nav.find(n=>n[0]===page)?.[2]}</h1>
        <p>{page==='home'?'Board pattern paper, past papers aur E-Sheet — sab ek hi jagah.':'APlusPaperGen by Shami Academy'}</p></div>
        <button className="primary" onClick={()=>setPage('make')}>+ Naya Paper</button>
      </motion.header>
      {err&&<div className="alert">{err}</div>}
      {notice&&<div className="notice" onClick={()=>setNotice('')}>{notice} ✕</div>}

      {page==='home'&&<>
        <section className="hero"><div className="blob b1"/><div className="blob b2"/>
          <motion.div variants={fadeUp} initial="hidden" animate="show"><span className="eyebrow">PAIRING SCHEME 2027 · PUNJAB BOARDS</span>
          <h2>Paper banana ab<br/><em>chand minute</em> ka kaam.</h2>
          <p>Quarter, Half ya Full Book — board pattern ke mutabiq sawal khud muntakhib hon, ya apni marzi se chunein. Institute ke naam ke saath print-ready paper.</p>
          <div className="heroBtns"><button className="primary big" onClick={()=>setPage('make')}>Paper Banana Shuru Karein →</button>
          <button className="ghost big" onClick={()=>setPage('past')}>Past Papers Dekhein</button></div></motion.div>
          <motion.div className="heroCard" initial={{opacity:0,rotate:6,y:40}} animate={{opacity:1,rotate:0,y:0}} transition={{duration:.8,delay:.25,ease:[.22,1,.36,1]}}><div className="paperMock"><b>{institute||'Your Institute Name'}</b><span>Class 10 · Biology · Board Pattern</span>
            {['Q.1  Multiple Choice Questions  (20)','Q.2  Short Questions  (40)','Q.3  Long Questions  (40)'].map(s=><p key={s}>{s}</p>)}
            <div className="mockLine"/><div className="mockLine short"/></div></motion.div>
        </section>
        <section className="stats">
          <motion.div variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} custom={0}><b><CountUp to={index?.total||65458}/></b><span>Sawal Bank</span></motion.div>
          <motion.div variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} custom={1}><b><CountUp to={765}/></b><span>Past Papers 2026</span></motion.div>
          <motion.div variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} custom={2}><b>9–12</b><span>Classes</span></motion.div>
          <motion.div variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} custom={3}><b><CountUp to={6}/></b><span>Paper Styles</span></motion.div>
        </section>
        <div className="marquee"><div className="marqueeTrack">{[...Array(2)].map((_,k)=><span key={k}>Biology ✦ Chemistry ✦ Physics ✦ Mathematics ✦ English ✦ Urdu ✦ Islamiyat ✦ Computer Science ✦ Pakistan Studies ✦ Tarjuma-tul-Quran ✦&nbsp;</span>)}</div></div>
        <h3 className="secTitle">Class chunein</h3>
        <div className="classGrid">{['9','10','11','12'].map(c=>
          <motion.button key={c} className="classCard" variants={fadeUp} initial="hidden" whileInView="show" viewport={{once:true}} custom={+c-9} whileHover={{y:-6,scale:1.02}} whileTap={{scale:.97}} onClick={()=>{setCls(c);setSubject('');setPage('make')}}>
            <b>Class {c}</b><span>{index?.classes[c]?.total.toLocaleString()||''} sawal</span>
            <small>{Object.keys(index?.classes[c]?.subjects||{}).length} subjects →</small></motion.button>)}
        </div>
        <div className="featureGrid">
          {[['Board Pattern','Pairing Scheme 2027 ke mutabiq MCQ, Short aur Long ki taqseem.'],
            ['Past & Model Papers','2026 ke tamam Punjab boards ke asal papers, muft.'],
            ['E-Sheet Maker','Institute ke naam aur logo ke saath bubble sheet.'],
            ['Smart Syllabus','2026-27 ke deleted topics khud bahar.']].map(([t,d])=>
            <motion.article key={t} variants={fadeUp} initial='hidden' whileInView='show' viewport={{once:true}} whileHover={{y:-5}}><h4>{t}</h4><p>{d}</p></motion.article>)}
        </div>
      </>}

      {page==='make'&&<section className="work">
        <div className="panel controls">
          <label>Paper ki qisam</label>
          <div className="seg">{([['board','Board Pattern'],['own','Own Pattern'],['past','Past / Model']] as const).map(([m,l])=>
            <button key={m} className={mode===m?'on':''} onClick={()=>setMode(m)}>{l}</button>)}</div>
          <label>Class</label>
          <div className="seg">{['9','10','11','12'].map(c=><button key={c} className={cls===c?'on':''} onClick={()=>{setCls(c);setSubject('');setQuestions([]);setPicked([])}}>{c}</button>)}</div>
          <label>Subject</label>
          <div className="subjects">{subjectNames.map(s=>
            <button key={s} className={subject===s?'on':''} onClick={()=>openSubject(s)}>{s}<small>{subjects[s].count.toLocaleString()}</small></button>)}</div>
          {subject&&<><label>Medium</label>
          <div className="seg">{subjects[subject].mediums.map(m=><button key={m} className={medium===m?'on':''} onClick={()=>{setMedium(m);setPicked([]);setChapters([])}}>{m}</button>)}</div>
          <label>Chapters <small>(pehla free, baqi Premium)</small></label>
          <div className="chapters">{chapterList.map(([no,name],i)=>
            <button key={no} className={chapters.includes(no)?'on':''} onClick={()=>{
              if(i>0){setPage('premium');setNotice('Ye chapter Premium se khulega.');return}
              setChapters(c=>c.includes(no)?c.filter(x=>x!==no):[...c,no])}}>
              {i>0?'🔒 ':''}{name}</button>)}</div></>}
          <label>Institute ka naam</label>
          <input value={institute} onChange={e=>setInstitute(e.target.value)} placeholder="e.g. Shami Academy"/>
          <label>Long question ke har part ke marks</label>
          <input type="number" min={1} max={10} value={longPart} onChange={e=>setLongPart(+e.target.value||4)}/>
        </div>

        <div className="panel picker">
          {!subject?<div className="empty"><h3>Pehle subject chunein</h3><p>Class {cls} ke subjects bayein taraf hain.</p></div>:
          loading?<div className="empty">Sawal load ho rahe hain…</div>:<>
          <div className="pickerHead"><h3>Class {cls} · {subject} · {medium}</h3>
            <input placeholder="Sawal talash karein…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
          <div className="seg types">{[['mcq','MCQ · 1'],['short','Short · 2'],['long','Long'],['quick','Quick Check · 2']].map(([t,l])=>
            <button key={t} className={typeTab===t?'on':''} onClick={()=>setTypeTab(t)}>{l}</button>)}</div>
          <div className="ownRow"><input placeholder="Apna sawal likhein…" value={ownText} onChange={e=>setOwnText(e.target.value)}/>
            <button onClick={addOwn}>+ Shamil</button></div>
          <div className="qlist">{visible.map(q=>
            <motion.article key={q.id} layout initial={{opacity:0,y:14}} animate={{opacity:1,y:0}} transition={{duration:.3}} className={picked.some(x=>x.id===q.id)?'q picked':'q'} onClick={()=>togglePick(q)}>
              <div><span className="tag">{q.section}</span><span className="tag soft">{q.chapter}</span></div>
              <p dir={medium==='Urdu'?'rtl':'ltr'}>{q.question}</p>
              {q.options&&<ol className="opts">{q.options.map((o,i)=><li key={i}>{'ABCD'[i]}. {o}</li>)}</ol>}
              <b className="pickMark">{picked.some(x=>x.id===q.id)?'✓ Chuna gaya':'+ Chunein'}</b>
            </motion.article>)}
            {!visible.length&&<p className="empty">Is hisse mein sawal nahi mile.</p>}</div>
          </>}
        </div>

        <aside className="panel tray">
          <h3>Paper Tray</h3>
          <div className="trayNums"><div><b>{countBy('mcq')}</b><span>MCQ</span></div><div><b>{countBy('short')}</b><span>Short</span></div>
          <div><b>{countBy('long')}</b><span>Long</span></div><div><b>{totalMarks}</b><span>Total Marks</span></div></div>
          <button className="ghost wide" onClick={autoPick}>⚡ Auto Pick</button>
          <label>Paper style</label>
          <select value={paperStyle} onChange={e=>setPaperStyle(e.target.value as any)}>
            <option value="board">Board Style</option><option value="standard">Standard</option><option value="compact">Compact Table</option></select>
          <button className="primary wide" disabled={!picked.length} onClick={()=>setPreview(true)}>Paper Preview →</button>
          <button className="ghost wide" disabled={!picked.length} onClick={savePaper}>Save Paper</button>
          <button className="ghost wide" disabled={!picked.length} onClick={()=>setPicked([])}>Tray Khali Karein</button>
        </aside>
      </section>}

      {page==='past'&&<section className="panel">
        <div className="pickerHead"><div className="seg">{['9','11'].map(c=><button key={c} className={pastCls===c?'on':''} onClick={()=>setPastCls(c)}>Class {c}</button>)}
          <button disabled>10 · Jald</button><button disabled>12 · Jald</button></div>
          <input placeholder="Board ya subject talash karein…" value={pastQ} onChange={e=>setPastQ(e.target.value)}/></div>
        <div className="docGrid">{past.filter(p=>p.class===pastCls&&(!pastQ||(p.board+p.subject).toLowerCase().includes(pastQ.toLowerCase()))).slice(0,120).map((p,i)=>
          <a key={i} className="docCard" href={p.url} target="_blank"><b>{p.subject}</b><span>{p.board} · {p.group} · {p.type}</span><small>Kholein / Download →</small></a>)}
        </div>{!past.length&&<p className="empty">Past Papers load ho rahe hain…</p>}</section>}

      {page==='material'&&<section className="panel">
        {['pairing','smart','model','test'].map(sec=>{const items=docs.filter(d=>d.section===sec); if(!items.length)return null
          return <div key={sec}><h3 className="secTitle">{{pairing:'Pairing Scheme',smart:'Smart Syllabus 2026-27',model:'Model Papers',test:'PECTAA Provided Test Series'}[sec]}</h3>
          <div className="docGrid">{items.map((d,i)=><a key={i} className="docCard" href={d.url} target="_blank"><b>{d.title}</b>
            <span>Class {d.class}{d.pages?` · ${d.pages} pages`:''} · FREE</span><small>Kholein / Download →</small></a>)}</div></div>})}
        {!docs.length&&<p className="empty">Board Material load ho raha hai…</p>}</section>}

      {page==='saved'&&<section className="panel"><div className="docGrid">
        {saved.map(s=><article key={s.id} className="docCard"><b>{s.title}</b><span>{s.date} · {s.questions?.length||0} sawal</span>
          <button className="ghost" onClick={()=>{setCls(s.cls);setSubject(s.subject);setMedium(s.medium);setPicked(s.questions||[]);setPage('make')}}>Dobara Kholein</button></article>)}
        {!saved.length&&<p className="empty">Abhi koi paper save nahi hua.</p>}</div></section>}

      {page==='premium'&&<section>
        <div className="hero small"><div><span className="eyebrow">PREMIUM</span><h2>Tamam chapters,<br/><em>bina rukawat.</em></h2>
        <p>Board Pattern, tamam chapters aur unlimited E-Sheet. Activation aap ki Gmail par, ek device ke liye.</p></div></div>
        <div className="priceGrid">
          {[['Matric','Classes 9 + 10'],['Inter','Classes 11 + 12']].map(([name,sub])=>
          <article key={name} className="priceCard"><h3>{name} Package</h3><p>{sub}</p>
            <ul><li>Rs 500 / month</li><li>Rs 1,000 / 3 months</li><li>Rs 4,000 / year</li></ul>
            <a className="primary wide center" href={`${WA}?text=${encodeURIComponent('Assalam-o-Alaikum, mujhe APlusPaperGen '+name+' Premium chahiye.')}`} target="_blank">WhatsApp par Kharidein</a>
          </article>)}
        </div></section>}

      <footer>APlusPaperGen by Shami Academy · <a href={`${BASE}/privacy.html`}>Privacy</a> · <a href={`${BASE}/terms.html`}>Terms</a> · <a href={`${BASE}/disclaimer.html`}>Disclaimer</a>
        <span>Ye ek independent service hai, kisi board se wabasta nahi.</span></footer>
    </main>

    {preview&&<motion.div className="modal" initial={{opacity:0}} animate={{opacity:1}}><motion.div className="sheetWrap" initial={{y:50,opacity:0}} animate={{y:0,opacity:1}} transition={{type:'spring',stiffness:120,damping:18}}>
      <div className="sheetBar"><button onClick={()=>setPreview(false)}>← Wapas</button>
        <button className="primary" onClick={()=>window.print()}>Print / PDF Save</button></div>
      <div className={`sheet ${paperStyle}`}>
        <h2>{institute||'Institute Name'}</h2><p className="sheetSub">APlusPaperGen by Shami Academy</p>
        <div className="sheetMeta"><span>Class: {cls}</span><span>Subject: {subject}</span><span>Total Marks: {totalMarks}</span></div>
        <p className="studentLine">Name: __________________ &nbsp; Class: __________ &nbsp; Roll No: __________</p>
        {([['mcq','Q.1  Multiple Choice Questions'],['short','Q.2  Short Questions'],['long','Q.3  Long Questions'],['quick','Quick Check']] as const).map(([t,title])=>{
          const items=picked.filter(q=>normType(q.type)===t); if(!items.length)return null
          return <section key={t}><h3>{title} <span>({items.reduce((s,q)=>s+marksOf(q,longPart),0)})</span></h3>
            <ol>{items.map(q=><li key={q.id}><span dir={medium==='Urdu'?'rtl':'ltr'}>{q.question}</span>
              <em>{marksOf(q,longPart)}</em>
              {q.options&&<div className="sheetOpts">{q.options.map((o,i)=><span key={i}>({'ABCD'[i]}) {o}</span>)}</div>}</li>)}</ol></section>})}
      </div></motion.div></motion.div>}
  </div>
}
