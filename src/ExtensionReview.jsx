import React, { useState } from 'react';

export default function ExtensionReview({ request, rental, manualAttempt = false, packet, vehicles, onClose, onDecide, onReview, onOpen, onUpload, onSend, onRecordSwitch, onCancelApproval, money, formatRentalDate, coverageLabel, useDialogFocus }) {
  const ref = useDialogFocus(onClose);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rate = String(request.agreed_daily_rate ?? rental.vehicles?.daily_rate ?? '');
  const sameVehicle = request.request_kind === 'same_vehicle_extension';
  const approved = request.status === 'approved' || request.status === 'approved_pending_payment';
  const insured = packet?.status === 'approved';
  const replacement = vehicles.find(v => v.id === request.replacement_vehicle_id);
  const expired = request.payment_due_at && Date.parse(request.payment_due_at) <= Date.now();
  async function run(action) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (err) { setError(err.message || 'Please refresh the rental and try again.'); }
    finally { setBusy(false); }
  }
  return <div className="admin-modal-backdrop rental-amendment-backdrop">
    <section ref={ref} className="admin-modal rental-amendment-modal extension-review" role="dialog" aria-modal="true" aria-label="Extension request">
      <header className="admin-modal-header">
        <div><strong>{approved ? "Extension approved" : "Review extension"}</strong>
          <span>{rental.vehicles?.name} · {rental.profiles?.full_name}</span></div>
        <button type="button" disabled={busy} onClick={onClose} aria-label="Close">×</button>
      </header>
      <div className="rental-amendment-scroll">
        {manualAttempt && request.status === 'pending' && <p role="alert" className="extension-pending-notice">
          {sameVehicle ? 'The customer already submitted an extension request.' : 'The customer already submitted a vehicle switch request.'} Please approve or decline it before extending the rental manually.
        </p>}
        <div className="extension-return"><small>{approved ? 'Approved return' : 'Requested return'} · Eastern</small>
          <strong>{formatRentalDate(request.requested_return_date, request.requested_return_time)}</strong>
        </div>
        {replacement && <p>Switch to {replacement.name}</p>}
        {request.customer_note && <p>{request.customer_note}</p>}
        {(!approved || !insured) && <fieldset disabled={busy} className="rental-amendment-grid">
          <legend>Extension insurance · {insured ? 'Approved' : packet ? 'Review required' : 'Missing'}</legend>
          {packet?.documents.map(doc => <button type="button" key={doc.id} onClick={() => run(() => onOpen(doc))}>Open {coverageLabel(doc.insurance_coverage_type)}</button>)}
          {!packet && onUpload && <button type="button" onClick={onUpload}>Add insurance</button>}
          {packet && !insured && <button type="button" className="approve-packet" onClick={() => run(() => onReview(packet.representative.id, 'approved'))}>Approve insurance packet</button>}
        </fieldset>}
        {!insured && <p role="alert">Review and approve the complete insurance packet before proceeding.</p>}
        {request.status === 'approved' && <p>{money(request.extension_total_amount)} added to the rental balance.</p>}
        {request.status === 'approved_pending_payment' ? <>
          <p className="extension-amount"><strong>{money(request.extension_total_amount)} due</strong>
            {request.payment_due_at && <small>Pay by {new Date(request.payment_due_at).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})} ET</small>}
          </p>
          {!rental.agreement_signed && <p role="alert">The customer must sign the updated agreement before payment.</p>}
          {expired && <p role="alert">This online payment window has expired.</p>}
          <div className="row-actions extension-payment-actions">
            {!sameVehicle && onRecordSwitch && <button type="button" disabled={busy || !insured} onClick={() => run(onRecordSwitch)}>Record vehicle switch receipt</button>}
            <button type="button" disabled={busy || !insured || expired} onClick={onSend}>Send payment link</button>
          </div>
        </> : null}
        {approved && onCancelApproval && <button type="button" className="extension-cancel" disabled={busy} onClick={() => run(onCancelApproval)}>Cancel approved extension</button>}
        {error && <p role="alert" className="form-error">{error}</p>}
      </div>
      {!approved && <footer className="rental-amendment-actions">
        <button disabled={busy} onClick={() => run(() => onDecide(false))}>Decline</button>
        <button className="primary-btn" disabled={busy || !insured || (sameVehicle && !rate.trim())} onClick={() => run(() => onDecide(true, rate))}>Approve extension</button>
      </footer>}
    </section>
  </div>;
}
