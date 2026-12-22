import {confirmAction} from './confirmAction.js'
import React, { useCallback, useEffect, useRef, useState } from 'react';

import {createPortal} from 'react-dom';
import {Diagram,parts} from './VehicleDiagram.jsx';
import { useSectionPages } from './useSectionPages.js';
import './inspection-photos.css';

import {extensions, isVideo, prepareMedia, validateMedia} from './inspectionMedia.js';
import InspectionVideoThumbnail from './InspectionVideoThumbnail.jsx';

function InspectionPhotoDialog({ client, bucketName = 'rental-inspections', folder, title, names, initialName, page, onClose }) {
  const dialog = useRef(null);
  const [index, setIndex] = useState(() => names.indexOf(initialName));
  const [image, setImage] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const name = names[index];
  const kind = isVideo(name) ? 'video' : 'photo';

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await client.storage.from(bucketName).createSignedUrl(folder ? folder + '/' + name : name, isVideo(name) ? 1800 : 120);
        if (error) throw error;
        if (active) setImage({ name, url: data.signedUrl });
      } catch (e) {
        if (active) setImage({ name, error: e.message || 'Media could not be loaded.' });
      }
    }
    load();
    return () => { active = false; };
  }, [client, bucketName, folder, name, attempt]);

  async function move(step) {
    if (page.loading) return;
    if (step === 1 && index === names.length - 1 && page.more) {
      const batch = await page.next();
      if (batch.length) setIndex(names.length);
      return;
    }
    setIndex(current => (current + step + names.length) % names.length);
  }

  return <dialog ref={dialog} className="inspection-photo-dialog" aria-label={title}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onKeyDown={event => {
      if (event.target.tagName === "VIDEO" || names.length === 1 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      move(event.key === 'ArrowRight' ? 1 : -1);
    }}>
    <header><strong>{title}</strong><button type="button" autoFocus onClick={onClose}>Close {kind}</button></header>
    <div className="inspection-photo-canvas">
      {image?.name !== name ? <span role="status">Loading {kind}…</span>
        : image.error ? <div role="alert">{image.error} {image.url && <a href={image.url} target="_blank" rel="noreferrer">Open video</a>} <button type="button" onClick={() => { setImage(null); setAttempt(n => n + 1); }}>Retry</button></div>
        : isVideo(name) ? <video key={name} controls playsInline autoPlay src={image.url}
            aria-label={title + ' video ' + (index + 1)}
            onError={() => setImage({ name, url: image.url, error: 'Video playback failed on this device.' })}/>
        : <>{!image.loaded && <span className="inspection-image-status" role="status">Loading {kind}…</span>}<img key={name} src={image.url} alt={title + ' · ' + (index + 1) + ' of ' + names.length}
            onLoad={() => setImage(current => current?.name === name ? { ...current, loaded: true } : current)}
            onError={() => setImage({ name, error: 'This photo could not be displayed.' })}/></>}
    </div>
    {names.length > 1 && <footer>
      <button type="button" aria-label="Previous media" onClick={() => move(-1)}>←</button>
      <span aria-live="polite">{page.loading ? 'Loading…' : (index + 1) + ' of ' + names.length + (page.more ? '+' : '')}</span>
      <button type="button" aria-label="Next media" onClick={() => move(1)}>→</button>
    </footer>}
    {page.error && <p role="alert">{page.error} <button type="button" onClick={() => move(1)}>Retry</button></p>}
  </dialog>;
}

function PhotoStage({ client, rentalId, staffName, stage, onBusy }) {
  const folder = rentalId + '/' + stage;
  const bucket = client.storage.from('rental-inspections');
  const read = useCallback(async (offset, limit, signal) => {
    const { data, error } = await client.storage.from('rental-inspections').list(folder, {
      offset, limit, sortBy: { column: 'created_at', order: 'desc' },
    }, { signal });
    if (error) throw error;
    return data;
  }, [client, folder]);
  const page = useSectionPages(read, 10, folder);
  const photos = page.rows;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState('');
  const [deleteName, setDeleteName] = useState('');
  const input = useRef(null);
  const camera = useRef(null);
  const [choices, setChoices] = useState(false);
  const [progress, setProgress] = useState('');
  const [compression, setCompression] = useState('');
  const viewButton = useRef(null);
  async function upload(event) {
    const files = Array.from(event.target.files);
    event.target.value = '';
    if (!files.length || busy) return;
    setChoices(false);
    onBusy(true);setBusy(true);
    setError('');
    const failures = [];
    let completed = 0;
    const photos = files.filter(file => !file.type.startsWith('video/'));
    const videos = files.filter(file => file.type.startsWith('video/'));
    function report() {
      setProgress('Uploading · ' + completed + ' of ' + files.length + ' processed');
    }
    async function worker(queue) {
      while (queue.length) {
        const file = queue.shift();
        const video = file.type.startsWith('video/');
        try {
          validateMedia(file);
          const body = await prepareMedia(file, fraction =>
            setCompression('Compressing video · ' + Math.round(fraction * 100) + '%'));
          if (video) setCompression('');
          const path = folder + '/' + staffName + '-' + crypto.randomUUID() + '.' + extensions[body.type];
          const {error} = await bucket.upload(path, body, {contentType:body.type, upsert:false});
          if (error) throw Error(file.name + ' · ' + error.message);
        } catch (e) { failures.push(e.message); }
        if (video) setCompression('');
        completed++;
        report();
      }
    }
    try {
      report();
      // Upload photos alongside videos, but run only one video encoder at a time.
      await Promise.all([worker(photos), worker(photos), worker(videos)]);
      if (failures.length) setError(failures.join(' '));
    } finally { setProgress(''); onBusy(false);setBusy(false); page.refresh(); }
  }

  async function remove(name) {
    onBusy(true);setBusy(true);
    setError('');
    try {
      const { data, error } = await bucket.remove([folder + '/' + name]);
      if (error) throw error;
      if (!data?.length) throw Error('Media could not be deleted. Refresh media to check its status.');
      setDeleteName('');
    } catch (e) { setError(e.message); }
    finally { onBusy(false);setBusy(false); page.refresh(); }
  }

  const title = stage === 'pickup' ? 'Pickup media' : 'Return media';
  return <section className="inspection-stage" aria-label={title}>
    <div className="inspection-stage-heading">
      <h4>{title}</h4>
      <input ref={input} type="file" multiple accept={Object.keys(extensions).join(',')} hidden onChange={upload}/>
      <input ref={camera} type="file" accept="video/*" capture="environment" hidden onChange={upload}/>
      <button type="button" className="inspection-add" disabled={busy || !!deleteName || !staffName}
        onClick={() => matchMedia('(any-pointer: coarse)').matches ? setChoices(!choices) : input.current?.click()}>
        {progress ? 'Uploading…' : 'Upload Media'}
      </button>
    </div>
    {choices && <div className="inspection-choices">
      <button type="button" onClick={() => input.current?.click()}>Choose photos or videos</button>
      <button type="button" onClick={() => camera.current?.click()}>Record video</button>
      <button type="button" onClick={() => setChoices(false)}>Cancel</button>
    </div>}
    <small className="inspection-limits">Photos up to 20 MB · MP4, MOV or WebM up to 250 MB each (50 MB after compression)</small>
    {progress && <p role="status">{progress}{compression && <><br/>{compression}</>}</p>}
    {photos.map(photo => <div className="inspection-photo-row" key={photo.name}>
      {isVideo(photo.name) && <InspectionVideoThumbnail client={client} disabled={busy} path={folder+'/'+photo.name}
        onOpen={event => { viewButton.current = event.currentTarget; setPreview(photo.name); }}/>}
      <small>Uploaded by {photo.name.split('-')[0]} · {new Date(photo.created_at).toLocaleString('en-US', { timeZone: 'America/New_York' })} ET</small>
      <div className="inspection-photo-actions">
        <button type="button" className="secondary-btn" disabled={busy} onClick={event => {
          viewButton.current = event.currentTarget;
          setPreview(photo.name);
        }}>{isVideo(photo.name) ? 'View video' : 'View photo'}</button>
        <button type="button" className="inspection-delete" disabled={busy} onClick={() => setDeleteName(photo.name)}>Delete {isVideo(photo.name) ? 'video' : 'photo'}</button>
      </div>
      {deleteName === photo.name && <div className="inspection-confirm">
        <strong>Permanently delete this {stage} {isVideo(photo.name) ? 'video' : 'photo'}?</strong>
        <div className="inspection-photo-actions">
          <button type="button" className="secondary-btn" disabled={busy} onClick={() => setDeleteName('')}>Cancel</button>
          <button type="button" className="inspection-delete-confirm" disabled={busy} onClick={() => remove(photo.name)}>{busy ? 'Deleting…' : 'Delete permanently'}</button>
        </div>
      </div>}
    </div>)}
    {page.loading && <small role="status">Loading media list…</small>}
    {page.error && <p role="alert">{page.error} <button type="button" onClick={page.next}>Retry</button></p>}
    {page.more && !page.error && <button type="button" className="secondary-btn" disabled={page.loading} onClick={page.next}>Load more {title.toLowerCase()}</button>}
    {preview && <InspectionPhotoDialog {...{ client, folder, title }} initialName={preview} names={photos.map(item => item.name)} page={page} onClose={() => { setPreview(''); requestAnimationFrame(() => viewButton.current?.focus()); }}/>}
    {error && <p role="alert">{error} <button type="button" onClick={() => { setError(''); page.refresh(); }}>Refresh media</button></p>}
  </section>;
}

function CustomerPickupReport({client,rentalId}) {
  const [record,setRecord] = useState(null);
  const [error,setError] = useState(false);
  const [preview,setPreview] = useState('');
  const [revision,refresh] = useState(0);
  useEffect(()=>{
    let active=true;
    client.rpc('read_pickup_report',{p_rental:rentalId}).then(({data,error})=>{
      if(active){setRecord(data);setError(Boolean(error));}
    }).catch(()=>{if(active)setError(true)});
    return ()=>{active=false;};
  },[client,rentalId,revision]);
  if(error)return <p role="alert">Customer inspection unavailable. <button type="button" onClick={()=>refresh(n=>n+1)}>Retry</button></p>;
  if(!record?.report)return <p>No customer report available.</p>;
  const {photos,marks,signature,mileage,fuel,clear}=record.report;
  return <section>
    <h4>Customer pickup · {Object.keys(photos).length}/8 photos</h4>
    {signature ? <p>Signed by {signature.name} · {new Date(signature.at).toLocaleString()} · {mileage} mi · Fuel {fuel}</p> : <p>Waiting for signature</p>}
    {clear&&<p>No visible damage reported</p>}
    {['Exterior','Interior'].map(side=><Diagram key={side} side={side} marks={marks}/>)}
    {marks.map((m,i)=><p key={i}>{i+1}. {m.side} · {m.area} · {m.severity} · {m.note}</p>)}
    {Object.entries(photos).map(([label,path])=><button key={label} type="button" onClick={()=>setPreview(path)}>{label}</button>)}
    {preview&&<InspectionPhotoDialog client={client} bucketName="customer-pickup" folder="" title="Customer pickup" names={Object.values(photos)} initialName={preview} page={{more:false}} onClose={()=>setPreview('')}/>}
  </section>;
}

// Diagram coordinates in percent for part selection without a pointer.
const anchors={
 Exterior:[[10,50],[20,50],[32,50],[52,50],[71,50],[82,50],[91,50],[41,76],[61,76],[41,23],[61,23],[23,15],[31,12]],
 Interior:[[20,48],[26,68],[41,65],[41,33],[39,49],[70,48],[55,66],[57,33],[88,42]]
}
function VehicleInspection({client,rentalId,rental,children,close}){
  const dialog=useRef(null)
  const [stage,choose]=useState(['return_initiated','completed'].includes(rental.status)?'return':'pickup')
  const [side,flip]=useState('Exterior'),[drafts,update]=useState([])
  const [selected,focus]=useState(null)
  const draft=drafts.find(m=>m.key===selected&&m.side===side)
  function select(m){flip(m.side);focus(m.key)}
  function add(point){
    const m={stage,severity:'Minor',note:'',...point,key:crypto.randomUUID()}
    update(all=>[...all,m]);select(m)
  }
  function edit(mark){
    if(!draft)return add(mark)
    update(all=>all.flatMap(m=>m.key===selected?(mark?[mark]:[]):[m]))
  }
  const [staffName,staff]=useState(''),[marks,set]=useState(null)
  const [busy,lock]=useState(false),[error,warn]=useState(''),[attempt,retry]=useState(0)
  const vehicle=rental.vehicle_id||rental.vehicles?.id
  const writable=!['completed','cancelled'].includes(rental.status)
  const active=marks?.filter(m=>m.stage===stage)||[]
  useEffect(()=>{
    const modal=dialog.current
    modal.showModal()
    return ()=>modal.close()
  },[])
  useEffect(()=>{
    if(children)return
    let mounted=true
    async function read(){
      warn('')
      const auth=await client.rpc('rental_operations_staff_name')
      if(!auth.data||auth.error)throw Error('Rental operations access required.')
      if(!mounted)return
      staff(auth.data)
      if(!vehicle)throw Error('No assigned vehicle. Reopen the rental to check the assignment.')
      const response=await client.rpc('staff_vehicle_inspection',{rid:rentalId,vehicle})
      if(response.error)throw response.error
      if(mounted)set(response.data)
    }
    read().catch(e=>{if(mounted)warn(e.message)})
    return ()=>{mounted=false}
  },[attempt,client,rentalId,vehicle,children])
  async function save(remove_id){
    if(busy)return
    if(remove_id&&!await confirmAction('Remove your inspection mark?','Remove mark','Cancel'))return
    lock(true);warn('')
    try{
      for(const item of remove_id?[null]:drafts){
        const {key,...mark}=item||{}
        const {data,error}=await client.rpc('staff_vehicle_inspection',{rid:rentalId,vehicle,mark:item?mark:null,remove_id})
        if(error)throw error
        set(data)
        if(item)update(all=>all.filter(m=>m.key!==key))
      }
    }catch(e){warn(e.message)}finally{lock(false)}
  }
  async function leave(){
    if(!busy&&(!drafts.length||await confirmAction('Discard unsaved inspection marks?','Discard marks')))close()
  }
  return createPortal(<dialog ref={dialog} className="vehicle-review" aria-label="Vehicle inspection" onCancel={e=>{e.preventDefault();leave()}}>
    <header><div><small>Vehicle inspection</small><h3>{rental.vehicles?.name||'Assigned vehicle'} {rental.vehicles?.plate_number}</h3></div>
      <button type="button" disabled={busy} onClick={leave}>Close inspection</button>
    </header>
    {children||<>
      <div className="vi-switch">{['pickup','return','customer'].map(k=><button key={k} type="button" aria-pressed={stage===k} disabled={busy||!!drafts.length} onClick={()=>{choose(k);flip('Exterior')}}>{k==='pickup'?'Pickup':k==='return'?'Return':'Customer report'}</button>)}</div>
      {error&&<p role="alert">{error} <button type="button" onClick={()=>retry(attempt+1)}>Retry</button></p>}
      {staffName&&(stage==='customer'?<CustomerPickupReport client={client} rentalId={rentalId}/>:<>
        {marks&&<section className="vi-map"><div className="vi-visual">
          <div className="vi-switch">{['Exterior','Interior'].map(s=><button type="button" key={s} aria-pressed={s===side} disabled={busy} onClick={()=>flip(s)}>{s}</button>)}</div>
          {writable&&<p>Tap the vehicle or choose a part to record damage.</p>}
          <Diagram side={side} marks={[...active,...drafts]} place={writable&&!busy?add:null} select={!busy?select:null} selected={selected}/>
          </div><div className="vi-details">
          {writable&&<h3>Damage marks</h3>}
          {!!drafts.length&&<><p>Tap another spot to add a mark. Each mark needs a note.</p>
            <div className="vi-list">{drafts.map((m,i)=><button key={m.key} type="button" disabled={busy} aria-pressed={draft===m} onClick={()=>select(m)}>{active.length+i+1}. {m.area}{m.note.trim()?' ✓':' · Needs note'}</button>)}</div></>}
          {writable&&<label>Vehicle part<select disabled={busy} value={draft?.area||''} onChange={e=>{
            const area=e.target.value,[x,y]=anchors[side][parts[side].indexOf(area)]
            edit({stage,side,severity:'Minor',note:'',...draft,area,x,y})
          }}>
            <option value="" disabled>Choose a part</option>{parts[side].map(a=><option key={a}>{a}</option>)}
          </select></label>}
          {draft&&<div className="vi-editor">
            <label>Severity<select disabled={busy} value={draft.severity} onChange={e=>edit({...draft,severity:e.target.value})}>{['Minor','Moderate','Severe'].map(v=><option key={v}>{v}</option>)}</select></label>
            <label>Damage notes<textarea disabled={busy} value={draft.note} maxLength={1000} placeholder="Describe the damage" onChange={e=>edit({...draft,note:e.target.value})}/></label>
            <button type="button" disabled={busy} onClick={()=>edit(null)}>Remove draft</button>
          </div>}
          {!!drafts.length&&<button type="button" className="vi-save" disabled={busy||drafts.some(m=>!m.note.trim())} onClick={()=>save(null)}>{drafts.length===1?'Save mark':'Save all marks ('+drafts.length+')'}</button>}
          <div aria-live="polite">{active.map((m,i)=>m.side===side&&<article key={m.id}>
            <strong>{i+1}. {m.area} · {m.severity}</strong><p>{m.note}</p><small>{m.staff} · {new Date(m.created_at).toLocaleString()}</small>
            {m.mine&&writable&&<button type="button" disabled={busy||!!drafts.length} onClick={()=>save(m.id)}>Remove mark</button>}
          </article>)}</div>
        </div></section>}
        <PhotoStage key={stage} {...{client,rentalId,staffName,stage}} onBusy={lock}/>
      </>)}
      <footer><a href="?tab=vehicles&addVehicle=1" target="_blank" rel="noreferrer">+ Add new vehicle</a><small>Opens Fleet in a new tab. This rental stays assigned to its current vehicle.</small></footer>
    </>}
  </dialog>,document.body)
}
export default function InspectionPhotos({client,rentalId,rental={},children}){
 const [open,show]=useState(false)
 return <><button type="button" className="rental-card-supplement inspection-launch" aria-haspopup="dialog" onClick={()=>show(true)}>Vehicle inspection</button>
 {open&&<VehicleInspection key={rentalId} {...{client,rentalId,rental,children}} close={()=>show(false)}/>}</>
}
