const KEY="veltrix_ai_state_v1";
export function loadState(){try{return JSON.parse(localStorage.getItem(KEY))||{history:[],pending:[],apiKey:"",settings:{}};}catch{return {history:[],pending:[],apiKey:"",settings:{}};}}
export function saveState(s){localStorage.setItem(KEY,JSON.stringify(s));}
export function clearStats(s){s.history=[];saveState(s);}
export function saveApiKey(s,key){s.apiKey=key;saveState(s);}
export function deleteApiKey(s){s.apiKey="";saveState(s);}
