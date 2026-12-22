import React, { useEffect, useRef, useState, useId } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, RotateCcw, X } from 'lucide-react';
import './booking-actions.css';

export function localDay(value) {
  const day = new Date(value + 'T12:00:00');
  return Number.isNaN(day.getTime()) ? value : day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function ActionDialog({ title, busy, close, children, restore = false }) {
  const ref = useRef(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return createPortal(<dialog className="booking-action" ref={ref} aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <div className="booking-action-heading">
      <span>{restore ? <RotateCcw size={21}/> : <CalendarClock size={21}/>}</span>
      <h3 id={heading}>{title}</h3>
      <button type="button" disabled={busy} aria-label="Close dialog" onClick={close}><X size={18}/></button>
    </div>
    {children}
  </dialog>, document.body);
}

function schedule({ start_date, start_time, end_date, end_time }) {
  return { start_date, start_time, end_date, end_time };
}

export function MaintenanceConflict({ block, vehicle, client, onChange, overlaps, times }) {
  const [open, setOpen] = useState(true);
  const [mode, setMode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(() => ({
    ...schedule(block), start_time: block.start_time || '12:00 AM', end_time: block.end_time || '11:59 PM',
  }));
  function select(value) { setError(''); setMode(value); }
  function close() { select(''); setOpen(false); }
  async function save(event) {
    event.preventDefault();
    event.stopPropagation(); // Portal events still bubble through the booking form in React.
    if (busy || !mode) return;
    if (mode === 'move' && overlaps({ ...block, ...draft })) {
      setError('Choose maintenance times outside this booking.'); return;
    }
    setBusy(true);
    setError('');
    try {
      const { data, error } = await client.rpc('admin_change_booking_maintenance', {
        p_id: block.id, p_vehicle_id: vehicle.id, p_expected: schedule(block),
        p_schedule: mode === 'move' ? draft : null,
      });
      if (error || data?.id !== block.id) throw Error(error?.message || 'Refresh availability and try again.');
      onChange(data);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  if (!open) return <button type="button" className="secondary-btn" onClick={() => setOpen(true)}>Manage maintenance hold</button>;
  return <ActionDialog title={mode === 'move' ? 'Reschedule maintenance' : mode === 'cancel' ? 'Cancel maintenance hold?' : 'Maintenance conflicts with this booking'} busy={busy} close={close}>
    <div className="booking-action-summary">
      <strong>{vehicle.name} · {block.label || 'Maintenance'}</strong>
      <span>From {localDay(block.start_date)} at {block.start_time || '12:00 AM'} ET</span>
      <span>Until {localDay(block.end_date)} at {block.end_time || '11:59 PM'} ET</span>
    </div>
    <form onSubmit={save}>
      {!mode && <div className="booking-action-options">
        <button type="button" className="primary-btn" onClick={() => select('move')}>Reschedule maintenance</button>
        <button type="button" className="secondary-btn booking-action-danger" onClick={() => select('cancel')}>Cancel maintenance hold</button>
      </div>}
      {mode === 'cancel' && <p>Remove this hold from the fleet calendar for its entire duration?</p>}
      {mode === 'move' && <fieldset disabled={busy}>
        <legend>New maintenance window (Eastern)</legend>
        {['start','end'].map(key => <div key={key}>
          <label>{key === 'start' ? 'Start date' : 'End date'}
            <input required type="date" value={draft[key+'_date']} onChange={e => setDraft({...draft,[key+'_date']:e.target.value})}/>
          </label>
          <label>{key === 'start' ? 'Start time' : 'End time'}
            <select value={draft[key+'_time']} onChange={e => setDraft({...draft,[key+'_time']:e.target.value})}>
              {times(draft[key+'_time']).map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
        </div>)}
      </fieldset>}
      {error && <p role="alert">{error}</p>}
      <div className="booking-action-buttons">
        <button type="button" className="secondary-btn" disabled={busy} onClick={() => mode ? select('') : close()}>{mode ? 'Back' : 'Keep hold'}</button>
        {mode && <button type="submit" className={mode === 'cancel' ? 'primary-btn booking-action-danger' : 'primary-btn'} disabled={busy}>{busy ? 'Saving…' : mode === 'move' ? 'Save new times' : 'Confirm cancellation'}</button>}
      </div>
    </form>
  </ActionDialog>;
}
