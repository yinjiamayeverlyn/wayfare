import {CarFront,Ticket,ArrowUpRight,UploadCloud} from "lucide-react"
import {cash,dateLabel,type PageContext} from "./Records"
import {T} from "./language"
export function Home({go,c,p,data}:PageContext&{go:(i:number)=>void}){
const money=(v:number)=>cash(c,v)
const count=data.entries.reduce((n,e)=>n+e.files.length,0)
return <>
<div className="actions justify-between"><div><h2>{c.name}</h2><p>{[c.person,[dateLabel(c.start,p),dateLabel(c.end,p)].filter(Boolean).join(" – ")].filter(Boolean).join(" · ")}</p></div>
<button className="primary" onClick={()=>go(2)}><UploadCloud/><T>Upload documents</T></button></div>
<article className="hero">
<div className="actions justify-between"><strong><T>Total claim</T></strong><span>{count} <T>files</T></span></div>
<div className="text-4xl font-semibold my-3">{money(data.overall)}</div>
<button onClick={()=>go(3)}><T>All records</T> <ArrowUpRight/></button>
</article>
{!!data.missingAmounts&&<p className="warn">{data.missingAmounts} <T>items excluded from totals because a distance, amount or receipt is missing or invalid.</T></p>}
<div className="grid md:grid-cols-2 gap-4">
<article><div className="actions justify-between"><h3><CarFront/> <T>Self-drive claims</T></h3><button onClick={()=>go(4)}>{data.assigned.length} <T>journeys</T> <ArrowUpRight/></button></div>
<div className="text-2xl font-semibold my-3">{money(data.driveTotal)}</div>
<div className="metric"><T>{c.basis}</T><strong>{data.distance??"—"} KM</strong></div>
<div className="metric"><T>Rate per KM</T><strong>{money(c.rate)}</strong></div>
<div className="metric"><T>Mileage</T><strong>{money(data.mileage)}</strong></div>
<div className="metric"><T>Tolls</T><strong>{money(data.tollTotal)}</strong></div>
<button className="link" onClick={()=>go(9)}><T>Change distance source</T></button></article>
<article><div className="actions justify-between"><h3><Ticket/> <T>Grab claims</T></h3><button onClick={()=>go(5)}>{data.grabs.length} <T>trips</T> <ArrowUpRight/></button></div>
<div className="text-2xl font-semibold my-3">{money(data.grabTotal)}</div>
<p><T>Actual total paid, including any tolls.</T></p></article>
</div></>}