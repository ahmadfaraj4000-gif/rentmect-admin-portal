import React, { useState } from 'react';
import { ActionDialog, localDay } from './BookingActions.jsx';

export default function UndoReturn({ client, rental, onComplete, onClose, depositReview = false }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function undo(event) {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const result = await client.rpc('undo_rental_return', { p_rental_id:rental.id, p_code:depositReview ? null : code, p_inspected_at:rental.inspection_completed_at });
      if (result.error || result.data?.error) throw Error(result.error?.message || result.data.error);
      if (!['reversed', 'already_reversed'].includes(result.data?.status)) throw Error('Refresh the rental and check its status.');
      onClose();
      await onComplete(depositReview ? 'all' : result.data.origin_tab);
    } catch (e) { setError(e.message); }
    finally { setCode(''); setBusy(false); }
  }
  return <ActionDialog restore title="Are you sure you want to restore?" busy={busy} close={onClose}>
    <form onSubmit={undo}>
      <div className="booking-action-summary">
        <strong>{rental.profiles?.full_name || rental.customer_name_snapshot || 'Rental'} · {rental.vehicles?.name}</strong>
        {rental.return_date && <span>Original return · {localDay(rental.return_date)} {rental.return_time} ET</span>}
      </div>
      <p>The vehicle will be assigned back to this renter. The original return date and billing schedule will stay in place.</p>
      {!depositReview && <label>Recovery code
        <input type="password" value={code} autoComplete="off" maxLength={32} required onChange={e => setCode(e.target.value)}/>
      </label>}
      {error && <p role="alert">{error}</p>}
      <div className="booking-action-buttons">
        <button type="button" className="secondary-btn" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="primary-btn" disabled={busy || (!depositReview && !code)}>{busy ? 'Restoring…' : 'Restore rental'}</button>
      </div>
    </form>
  </ActionDialog>;
}
