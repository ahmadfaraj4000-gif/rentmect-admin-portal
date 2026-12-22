import React, {useEffect, useState} from 'react';

export default function InspectionVideoThumbnail({client, path, disabled, onOpen}) {
  const [src, setSrc] = useState('');
  const [duration, setDuration] = useState('');
  useEffect(() => {
    let active = true;
    client.storage.from('rental-inspections').createSignedUrl(path, 300)
      .then(({data}) => { if (active && data?.signedUrl) setSrc(data.signedUrl); })
      .catch(() => {}); // The full viewer can retry with a fresh URL.
    return () => { active = false; };
  }, [client, path]);
  return <button type="button" className="inspection-thumb" aria-label="Play video" disabled={disabled} onClick={onOpen}>
    {src && <video muted playsInline preload="metadata" aria-hidden="true" src={src+'#t=0.1'}
      onLoadedMetadata={({currentTarget}) => {
        const seconds = Math.round(currentTarget.duration);
        if (Number.isFinite(seconds)) setDuration(Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));
      }}/>}
    <span>▶ {duration || 'Video'}</span>
  </button>;
}
