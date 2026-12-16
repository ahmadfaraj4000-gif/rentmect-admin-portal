import React from 'react'
export const parts={Exterior:['Front bumper','Hood','Windshield','Roof','Rear glass','Trunk','Rear bumper','Left front door','Left rear door','Right front door','Right rear door','Wheel','Mirror'],Interior:['Dashboard','Steering wheel','Driver seat','Passenger seat','Console','Rear bench','Floor','Headliner','Door panel']}
export function Diagram({side,marks,place,select,selected}){
 const outside=side==='Exterior'
 return <svg className="diagram" viewBox="0 0 640 308" role="img" aria-label={side+' condition diagram. Front on left.'} onClick={e=>{
 if(!place)return
 const el=e.currentTarget,p=new DOMPoint(e.clientX,e.clientY).matrixTransform(el.getScreenCTM().inverse())
 const x=Math.max(0,Math.min(100,p.x/6.4)),y=Math.max(0,Math.min(100,p.y/3.08))
 const wheel=(x>=17&&x<=30||x>=71&&x<=83)&&(y<=20||y>=79)
 const area=outside?(wheel?11:x>=29&&x<=34&&(y<23||y>77)?12:(x<15?0:x<30?1:x>85?6:x>73?5:y<29?(x<50?9:10):y>71?(x<50?7:8):x<41?2:x<62?3:4)):(Math.hypot(p.x-166,p.y-210)<28?1:x<27?0:y<19||y>80?8:x<53&&y>44&&y<54?4:x<51?(y<50?3:2):x<61?6:5)
 place({side,x,y,area:parts[side][area]})}}>
 <g fill="#ffffff" stroke="#256046" strokeWidth="2.5" strokeLinejoin="round">
 <path d="M58 81Q71 52 137 51L467 48Q544 48 578 79Q602 106 597 184Q593 249 528 252L122 254Q61 253 50 208Q37 140 58 81Z"/>
 {outside?<><g fill="#123f2f">{[113,455].flatMap(x=>[37,244].map(y=><rect key={x+y} x={x} y={y} width="76" height="22" rx="8"/>))}</g>
 <path d="M75 97Q86 74 178 81L213 94L213 213L168 222Q100 226 75 207Z"/>
 <path fill="#b4dfc8" d="M185 79L269 92Q249 151 269 214L185 227Q152 151 185 79Z M414 89L483 80Q512 151 483 226L414 214Q434 150 414 89Z"/>
 <path d="M270 94H411Q428 154 411 211H270Q253 155 270 94Z M489 80L548 90L559 202L489 226"/>
 <path fill="#b4dfc8" d="M202 69L448 64L409 83L268 84Z M203 236L449 238L410 221L264 221Z"/>
 <path d="M326 51V84M326 221V253M210 68L205 28Q183 23 192 59Z M210 237L205 277Q183 282 192 245Z"/>
 <path fill="#fff" d="M55 99Q65 68 107 65L85 91Z M56 204L85 213L107 240Q66 234 56 204Z"/>
 <path fill="#238257" d="M563 76Q591 88 587 122L567 110Z M565 231Q591 214 587 184L567 195Z"/></>:<>
 <rect x="100" y="67" width="65" height="170" rx="24" fill="#e0f2e7"/><circle cx="166" cy="210" r="24" fill="none" strokeWidth="7"/>
 {[64,169].map(y=><g key={y}><rect x="214" y={y} width="105" height="70" rx="18"/><rect x="294" y={y+8} width="30" height="54" rx="12" fill="#a7d6bc"/></g>)}
 <rect x="191" y="141" width="146" height="21" rx="10"/><rect x="394" y="65" width="116" height="173" rx="22" fill="#e0f2e7"/><path d="M393 120H510M393 180H510M478 65V238"/>
 </>}
 </g><g fontSize="19" fontWeight="600" textAnchor="middle" fill="#164632"><text x="320" y="30">Passenger side</text><text x="320" y="291">Driver side</text><text transform="translate(30,154) rotate(-90)">Front</text></g>
 {marks.map((m,i)=>m.side===side&&<g key={m.id||m.key||i} onClick={m.key&&select?e=>{e.stopPropagation();select(m)}:undefined} transform={'translate('+m.x*6.4+' '+m.y*3.08+')'}><circle r={selected&&selected===m.key?19:15} fill={m.id?'#073e27':'#087544'} stroke="white" strokeWidth="3"/><text textAnchor="middle" fontSize="15" y="5" fill="white">{m.id||m.key?i+1:'+'}</text></g>)}</svg>
}
