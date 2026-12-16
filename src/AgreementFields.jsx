import React,{useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {agreementMarkup} from './lib/agreementCopy.js'
import {choices,dollars,fieldCopy} from './lib/fieldCopy.js'

export function useAgreementFields(client,rental,enabled,signed){
  const [record,set]=useState(null),[issue,warn]=useState(''),[attempt,retry]=useState(0)
  const [draft,edit]=useState(null),[consent,accept]=useState(false)
  useEffect(()=>{
    if(!enabled)return
    let active=true
    set(null);warn('')
    async function load(){
      const {data,error}=await client.rpc('agreement_fields',{rid:rental.id})
      if(!active)return
      if(error||!data?.key)throw Error('Could not load saved agreement fields.')
      if(data.signed!==signed||signed&&Date.parse(data.signedAt)!==Date.parse(rental.agreement_signed_at))throw Error('Agreement changed. Reopen this rental.')
      set(data)
    }
    load().catch(e=>{if(active)warn(e.message)})
    return ()=>{active=false}
  },[enabled,rental.id,rental.agreement_signed_at,signed,attempt])
  async function save(){
    const changes=Object.fromEntries(Object.entries(draft).map(([k,v])=>[k,v.trim()]).filter(([,v])=>v))
    const {data,error}=await client.rpc('agreement_fields',{rid:rental.id,expected_key:record.key,expected_revision:record.revision,changes,attest:consent})
    if(error||!data?.key)throw Error(error?.message||'Could not save fields.')
    set(data);edit(null);accept(false)
  }
  return {record,issue,reload:()=>retry(attempt+1),draft,edit,consent,accept,save}
}

const Page=React.memo(function Page({html,attach}){
  return <div ref={attach} dangerouslySetInnerHTML={{__html:html}}/>
})

export function AgreementEditor({source,options,fields,busy}){
  const [node,attach]=useState(null)
  const {text,slots}=fieldCopy(source,{...options,editable:true})
  const html=agreementMarkup(text,options.signedAt).replace(/<p>rmFieldSlot([a-zA-Z0-9]+)<\/p>/g,'<div data-slot="$1"></div>')
  const {draft,edit}=fields
  return <><Page html={html} attach={attach}/>
    {node&&slots.map(({key,label})=>{
      const target=node.querySelector('[data-slot="'+key+'"]')
      if(!target)return null
      const value=draft[key]||''
      function change(input){
        fields.accept(false)
        edit(current=>({...current,[key]:input}))
      }
      return createPortal(<span className="field-entry" role="group" aria-label={label}>
        <strong>{label}{dollars.includes(key)?' ($)':''}</strong>
        {choices[key]?choices[key].map(v=><button type="button" disabled={busy} key={v} aria-pressed={value===v} onClick={()=>change(v)}>{v}</button>):
        <input disabled={busy} aria-label={label} type={key==='expiry'?'date':'text'} inputMode={dollars.includes(key)?'decimal':key==='odometer'?'numeric':'text'} maxLength={160} value={value} placeholder="Optional" onChange={e=>change(e.target.value)}/>}
        <button disabled={busy} type="button" aria-pressed={!value} onClick={()=>change('')}>Skip</button>
      </span>,target,key)
    })}
  </>
}
