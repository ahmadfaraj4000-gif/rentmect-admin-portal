export function countdown(seconds) {
  return [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
export function checkoutClock(hold,now) {
  const end=Date.parse(hold.expires);
  const seconds=t=>Math.max(0,Math.ceil((t-now)/1000));
  const left=seconds(end), wait=seconds(Date.parse(hold.unlock));
  return {left,wait,progress:Math.min(100,Math.max(0,100*(end-now)/(end-Date.parse(hold.start)))),
    enabled:left>0 && wait===0 && hold.can_release===true && ['guest','signed'].includes(hold.stage)};
}
