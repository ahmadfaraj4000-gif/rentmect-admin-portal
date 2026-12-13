import React, { useEffect, useRef, useState } from 'react';
import { Car, Clock3, LockKeyhole, UserRound, ShieldCheck } from 'lucide-react';
import { rentalDayShortcut } from './rentalBillingTime';
import { countdown, checkoutClock } from './checkoutClock';
import './available-cars.css';

const PAGE_SIZE = 6;

async function readPage(client, trip, filter, count, signal) {
  let query = client.rpc('admin_available_car_cards', {
    p_pickup_date: trip.pickupDate, p_pickup_time: trip.pickupTime,
    p_return_date: trip.returnDate, p_return_time: trip.returnTime,
  });
  if (filter === 'available') query = query.or('available.eq.true,hold.not.is.null');
  if (filter === 'unavailable') query = query.eq('available',false);
  if (filter === 'booking') query = query.not('hold','is',null);
  const { data, error } = await query.order('vehicle_id').limit(count+1).abortSignal(signal);
  if (error) throw error;
  const received=Date.now();
  const matches = data.slice(0,count);
  if (!matches.length) return { cars: [], more: false };

  const details = await client.from('vehicles')
    .select('id,name,plate_number,daily_rate,vehicle_type,photo:image_urls->>0')
    .in('id', matches.map(row => row.vehicle_id)).abortSignal(signal);
  if (details.error) throw details.error;
  const byId = new Map(details.data.map(car => [car.id, car]));
  const cars = matches.map(row => {
    const car = byId.get(row.vehicle_id);
    if (!car) throw new Error('The fleet changed. Refresh the results.');
    return { ...car, ...row, offset: Date.parse(row.server_time)-received };
  });
  return { cars, more: data.length > count };
}

export default function AvailableCars({ client, refreshKey, policy, getWindow, dateInput, formatTime, timeOptions, getImage, onBook }) {
  const [mode, setMode] = useState('scheduled');
  const [anchor, setAnchor] = useState(Date.now);
  const [customTrip, setCustomTrip] = useState(null);
  const minimumDays = Number(policy.minimum_rental_days || 1);
  const notice = Number(policy.advance_notice_minutes || 0);
  function tripStartingAt(time) {
    const pickup = new Date(time);
    return { pickupDate: dateInput(pickup), pickupTime: formatTime(pickup),
      ...rentalDayShortcut(pickup, minimumDays) };
  }
  const delay = mode === 'now' ? 0 : Math.max(120, notice);
  const pickupTime = (Math.floor(anchor / 60000) + delay + (mode === 'now' ? 0 : 1)) * 60000;
  const trip = React.useMemo(() => customTrip || tripStartingAt(pickupTime),
    [customTrip, pickupTime, minimumDays, dateInput, formatTime]);
  const [filter, setFilter] = useState('available');
  const [revision, setRevision] = useState(0);
  const bookingWindow = mode === 'now' ? { valid: true }
    : getWindow(trip, { ...policy, advance_notice_minutes: Math.max(120, notice) });
  const key = JSON.stringify([trip, filter, revision, refreshKey]);

  function updateTrip(field, value) {
    setMode('scheduled');
    setCustomTrip({ ...trip, [field]: value });
  }
  function chooseMode(next) {
    setAnchor(Date.now());
    setCustomTrip(null);
    setMode(next);
    setFilter('available');
    setRevision(r => r + 1);
  }
  function bookSelected(id, selectedTrip) {
    // Immediate availability is measured from this minute. The booking form
    // requires a future pickup and still enforces the configured notice.
    const earliestPickup = (Math.floor(Date.now() / 60000) + notice + 1) * 60000;
    onBook(id, mode === 'now' ? tripStartingAt(earliestPickup) : selectedTrip);
  }
  return <section className="available-cars">
    <div className="ac-controls">
      <div className="ac-heading"><h2>Rental window</h2><span>Eastern time</span></div>
      <div className="ac-fields">
        {['pickup', 'return'].map(side => <React.Fragment key={side}>
          <label>{side === 'pickup' ? 'Pickup date' : 'Return date'}<input type="date" value={trip[side + 'Date']} onChange={e => updateTrip(side + 'Date', e.target.value)} /></label>
          <label>{side === 'pickup' ? 'Pickup time' : 'Return time'}<select value={trip[side + 'Time']} onChange={e => updateTrip(side + 'Time', e.target.value)}>{timeOptions(trip[side + 'Time']).map(time => <option key={time}>{time}</option>)}</select></label>
        </React.Fragment>)}
      </div>
      <div className="ac-actions">
        <label>Show <select value={filter} onChange={e => { setFilter(e.target.value); }}>
          <option value="available">Available + in progress</option><option value="booking">Booking in progress</option><option value="all">All cars</option><option value="unavailable">Unavailable cars</option>
        </select></label>
        <button className="secondary-btn" aria-pressed={mode === 'now'} onClick={() => chooseMode('now')}>Available Now</button>
        <button className="secondary-btn" aria-pressed={mode === 'scheduled'} onClick={() => chooseMode('scheduled')}>Available Cars</button>
      </div>
    </div>
    {!bookingWindow.valid ? <p role="status">{bookingWindow.error}</p> : (
      <FleetResults key={key} client={client} trip={trip} filter={filter} getImage={getImage} onBook={bookSelected} />
    )}
  </section>;
}

function FleetResults({ client, trip, filter, getImage, onBook }) {
  const [cars, setCars] = useState([]);
  const [count,setCount]=useState(PAGE_SIZE);
  const [revision,refresh]=React.useReducer(n=>n+1,0);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [notice,setNotice]=useState('');
  const nextButton = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    let busy=false, timer;
    async function read() {
      if (busy || controller.signal.aborted) return;
      clearTimeout(timer);
      if (document.hidden) { timer=setTimeout(read,15000);return; }
      busy=true;
      let delay=15000;
      try {
        const result=await readPage(client,trip,filter,count,controller.signal);
        if(controller.signal.aborted) return;
        setCars(result.cars);
        setError('');
        setStatus(result.more ? 'ready' : 'done');
        for(const car of result.cars) if(car.hold) {
          delay=Math.min(delay, Math.max(1000, Date.parse(car.hold.expires)-Date.now()-car.offset+150));
        }
      } catch(reason) {
        if(!controller.signal.aborted) {
          setError(reason.message || 'Availability could not be checked.');
          setStatus('error');
        }
      } finally {
        busy=false;
        if(!controller.signal.aborted) timer=setTimeout(read,delay);
      }
    }
    read();
    window.addEventListener('focus',read);
    return ()=>{controller.abort();clearTimeout(timer);window.removeEventListener('focus',read);};
  }, [client,trip,filter,count,revision]);

  function loadMore() {
    setStatus('loading');
    setCount(n=>n+PAGE_SIZE);
  }

  useEffect(() => {
    if (status !== 'ready') return;
    // Wait for a scroll even when the first six cards fit on a tall screen.
    function onScroll() {
      const rect = nextButton.current?.getBoundingClientRect();
      if (rect && rect.top <= window.innerHeight + 100 && rect.bottom >= 0) loadMore();
    }
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [status, cars]);

  return <>
    {notice && <p role="status" className="ac-notice">{notice}</p>}
    <div className="ac-grid">{cars.map(car => {
      const image = car.photo || getImage(car);
      if(car.hold) return <CheckoutCard key={car.hold.id} car={car} image={image} client={client} stale={status==='error'}
        onResult={message=>{setNotice(message);refresh();}}/>;
      return <article className="ac-card" key={car.id}>
        <div className="ac-photo">{image ? <img src={image} alt={car.name} loading="lazy" /> : <Car aria-label="Photo unavailable" />}</div>
        <div className="ac-info"><div className="ac-title">
          <h3>{car.name}</h3><span className={'ac-status' + (car.available ? ' open' : '')}><span>{car.available ? 'Available' : 'Unavailable'}</span></span>
          </div><p>{[car.vehicle_type, car.plate_number && 'Plate ' + car.plate_number].filter(Boolean).join(' · ')}</p>
          {!car.available && <p>{car.reason}</p>}
          <div className="ac-book"><strong>${Number(car.daily_rate).toFixed(2)} <small>/ day</small></strong>
            {car.available && <button className="primary-btn" disabled={status==='error'} onClick={() => onBook(car.id, trip)}>Book Now</button>}
          </div>
        </div>
      </article>;
    })}</div>
    {status === 'done' && !cars.length && <p role="status">No cars match this rental window and filter.</p>}
    {status === 'loading' && <p role="status">{cars.length ? 'Loading more cars…' : 'Checking availability…'}</p>}
    {status === 'error' && <p role="alert">{error} <button onClick={refresh}>Retry</button></p>}
    {status === 'ready' && <button ref={nextButton} className="ac-more secondary-btn" onClick={loadMore}>Load more cars</button>}
  </>;
}

const dateTime=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const stages={guest:'Guest checkout',signed:'Customer signed in',processing:'Payment processing'};
function CheckoutCard({car,image,client,stale,onResult}) {
  const h=car.hold;
  const [now,setNow]=useState(Date.now);
  const [busy,setBusy]=useState(false);
  const [confirming,setConfirming]=useState(false);
  const dialog=useRef(null);
  const [version,setVersion]=useState('');
  useEffect(()=>{
    const tick=setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(tick);
  },[]);
  const {left,wait,progress,enabled}=checkoutClock(h,now+car.offset);
  const processing=h.stage==='processing';
  const ready=enabled && !busy && !stale;
  const changed=version!==h.version;
  function open(confirm) {
    setVersion(h.version);
    setConfirming(confirm);
    dialog.current.showModal();
  }
  async function release() {
    if(!ready || changed || !confirming) return;
    setBusy(true);
    try {
      const {error}=await client.rpc('admin_release_checkout_hold',{p_id:h.id,p_vehicle_id:car.id,p_version:version});
      if(error) throw error;
      onResult('Hold released for '+car.name+'. Availability will refresh automatically.');
    } catch {
      onResult('Release could not be confirmed for '+car.name+'. Check the updated booking before trying again.');
    } finally {
      dialog.current?.close();
      setBusy(false);
    }
  }
  const trip=dateTime.format(new Date(h.pickup))+' → '+dateTime.format(new Date(h.return));
  const StageIcon=processing ? ShieldCheck : UserRound;
  return <article className={'ac-card ac-checkout'+(!wait&&!processing?' ac-late':'')}>
    <div className="ac-photo">{image ? <img src={image} alt={car.name} loading="lazy"/> : <Car aria-label="Photo unavailable"/>}
      <span className="ac-badge"><i/>Booking in progress</span>
    </div>
    <div className="ac-info">
      <div className="ac-title"><h3>{car.name}</h3><strong>${Number(car.daily_rate).toFixed(2)} <small>/ day</small></strong></div>
      <p>{[car.vehicle_type, car.plate_number && 'Plate '+car.plate_number].filter(Boolean).join(' · ')}</p>
      <div className="ac-clock" title="Time remaining on the customer’s checkout">
        <div><span><StageIcon size={16}/>{stages[h.stage]}</span><strong role="timer" aria-label="Time remaining"><Clock3 size={16}/>{countdown(left)}</strong></div>
        <div className="ac-track"><i style={{width:progress+'%'}}/></div>
        <div className="ac-trip">{trip}</div>
      </div>
      <div className="ac-hold-actions">
        <button type="button" onClick={()=>open(false)}>View details</button>
        {ready ? <button type="button" className="ac-release" onClick={()=>open(true)}>Release hold</button>
          : <span><LockKeyhole size={13}/>{!left || stale ? 'Checking status' : busy ? 'Releasing…' : processing ? 'Payment protected' : !h.can_release ? 'Release restricted' : 'Release in '+countdown(wait)}</span>}
      </div>
    </div>
    <dialog ref={dialog} className="ac-dialog" aria-label="Checkout details" onCancel={e=>{if(busy)e.preventDefault();}}>
      <h3>{confirming?'Release this hold?':car.name}</h3>
      <p>{confirming?car.name+' · ':''}{stages[h.stage]}</p>
      <p>{[h.name,h.phone].filter(Boolean).join(' · ')}</p>
      <p>{trip} ET</p>
      <p>{countdown(left)} remaining · Ends {dateTime.format(new Date(h.expires))} ET</p>
      {changed ? <p role="alert">The checkout changed. Close this window and review the new status.</p>
        : confirming ? <p>This ends the customer’s unpaid checkout. They will need to start again.</p>
        : processing && <p>A payment attempt is open or awaiting confirmation. Release is locked.</p>}
      <div className="ac-hold-actions">
        <button type="button" disabled={busy} onClick={()=>dialog.current.close()}>{confirming?'Keep hold':'Close'}</button>
        {ready && !changed && <button type="button" className="ac-release" onClick={()=>confirming?release():setConfirming(true)}>{confirming?'Confirm release':'Release hold'}</button>}
      </div>
    </dialog>
  </article>;
}
