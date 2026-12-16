import React, {useState,useEffect} from 'react'
import {agreementMarkup} from '../lib/agreementCopy.js'

export default function AgreementHistory({client,rental,download}) {
  const [rows,setRows]=useState([]), [id,setId]=useState(''), [saved,setSaved]=useState(null)
  const [error,setError]=useState(''), [retry,setRetry]=useState(0)
  useEffect(()=>{
    let active=true
    setError(''); setSaved(null)
    const query=client.from('rental_signatures').select(id ?
      'id,signed_at,signature_name,agreement_version,agreement_snapshot,agreement_hash' :
      'id,signed_at,agreement_version').eq('rental_id',rental.id).eq('user_id',rental.user_id)
    const req=id ? query.eq('id',id).single() : query.order('signed_at',{ascending:false})
    Promise.resolve(req).then(({data,error})=>{
      if(error)throw error
      if(active)id ? setSaved({...data,agreement_signed_at:data.signed_at,agreement_signature_name:data.signature_name}) : setRows(data)
    }).catch(()=>{if(active)setError('Could not retrieve signed versions.')})
    return ()=>{active=false}
  },[rental.id,rental.user_id,id,retry,client])
  if(error)return <p role="alert">{error} <button type="button" onClick={()=>setRetry(retry+1)}>Retry</button></p>
  if(!rows.length)return null
  const paper=saved?.agreement_version?.startsWith('paper:')
  return <details className="paper-agreement-choice">
    <summary>Signed agreement history ({rows.length})</summary>
    <label>Stored version<select value={id} onChange={e=>{setSaved(null);setId(e.target.value)}}>
      <option value="">Select a signed copy</option>
      {rows.map((s,i)=><option value={s.id} key={s.id}>#{rows.length-i} · {new Date(s.signed_at).toLocaleString()} · {s.agreement_version?.startsWith('paper:')?'Paper':'Electronic'}</option>)}
    </select></label>
    {id && !saved && <p role="status">Loading signed copy…</p>}
    {saved && <><button type="button" onClick={()=>download({...rental,...saved,id:rental.id})}>Download selected copy</button>
    {!paper && <div style={{maxHeight:'45vh',overflow:'auto'}} dangerouslySetInnerHTML={{__html:agreementMarkup(saved.agreement_snapshot,saved.signed_at)}}/>}</>}
  </details>
}
