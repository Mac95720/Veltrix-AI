import {evaluate} from "./indicators.js";
import {loadState,saveState,clearStats,saveApiKey,deleteApiKey} from "./storage.js";
const VERSION="1.0.0", API="https://api.twelvedata.com/time_series";
const $=id=>document.getElementById(id);
let state=loadState(),bars=[],autoMode=false,manualQueued=false,pending=null,lastClosedKey="",manualGateStart=null,autoGateStart=null,lastFetchAt=0,radarTimer=60,radarBusy=false,installPrompt=null,swReg=null,toastTimer=null;
const intervalMs={"1min":60000,"5min":300000,"15min":900000,"30min":1800000,"1h":3600000,"4h":14400000,"1day":86400000};
const intervalLabel={"1min":"1 minuto","5min":"5 minutos","15min":"15 minutos","30min":"30 minutos","1h":"1 hora","4h":"4 horas","1day":"Diario"};
const radarAssets=["EUR/USD","GBP/USD","USD/JPY","AUD/USD","USD/CAD","USD/CHF"];
let selectedAsset=$("assetSelect").value,selectedInterval=$("intervalSelect").value;
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),3200);}
function setConnection(ok,msg){$("connectionDot").style.background=ok?"#22c58b":"#77869c";$("connectionText").textContent=msg;$("apiStatus").textContent=ok?"Conectada":"Sin configurar";}
function fmtTime(d){return new Date(d).toLocaleTimeString("es-CL",{hour:"2-digit",minute:"2-digit",second:"2-digit"});}
function fmtPrice(v){return Number(v).toLocaleString("en-US",{maximumFractionDigits:6});}
function parseTime(s){return new Date(s.replace(" ","T")+"Z").getTime();}
function showMarket(){
  const isForex=selectedAsset.includes("/");
  $("marketType").textContent=isForex?"Forex":"Acción / ETF";
  $("otcState").textContent="OTC: no confirmado por Twelve Data";
  if(isForex){
    const now=new Date(),day=now.getUTCDay(),mins=now.getUTCHours()*60+now.getUTCMinutes();
    const open=(day===0&&mins>=21)||(day>=1&&day<=4)||(day===5&&mins<21);
    $("marketOpenState").textContent="Estado estimado: "+(open?"abierto":"cerrado");
    $("marketNote").textContent="Forex suele operar de domingo a viernes, con horarios que varían por intermediario y festivos. El estado mostrado es orientativo; verifica el horario de tu proveedor.";
  }else{$("marketOpenState").textContent="Estado: consultar bolsa";$("marketNote").textContent="El horario de acciones/ETF depende de la bolsa, festivos y zona horaria. No se inferirá un horario si el proveedor no lo confirma.";}
}
async function fetchBars(symbol,interval,outputsize=120){
  if(!state.apiKey)throw new Error("Introduce tu API Key de Twelve Data.");
  const url=new URL(API);url.searchParams.set("symbol",symbol);url.searchParams.set("interval",interval);url.searchParams.set("outputsize",String(outputsize));url.searchParams.set("timezone","UTC");url.searchParams.set("format","JSON");url.searchParams.set("apikey",state.apiKey);
  const r=await fetch(url.toString());if(!r.ok)throw new Error("Error HTTP "+r.status);
  const data=await r.json();if(data.status==="error"||data.code)throw new Error(data.message||"Twelve Data devolvió un error.");
  if(!Array.isArray(data.values))throw new Error("No se recibieron velas para este activo/temporalidad.");
  return data.values.map(v=>({time:parseTime(v.datetime),open:+v.open,high:+v.high,low:+v.low,close:+v.close,volume:+(v.volume||0)})).filter(c=>Number.isFinite(c.time)&&[c.open,c.high,c.low,c.close].every(Number.isFinite)).sort((a,b)=>a.time-b.time);
}
function closedCandles(all,now=Date.now()){
  const ms=intervalMs[selectedInterval];return all.filter(c=>c.time+ms<=now+1000);
}
function currentBarStart(now=Date.now()){const ms=intervalMs[selectedInterval];return Math.floor(now/ms)*ms;}
function drawChart(data){
  const canvas=$("candleChart"),ctx=canvas.getContext("2d"),rect=canvas.getBoundingClientRect(),dpr=window.devicePixelRatio||1;
  canvas.width=Math.max(1,rect.width*dpr);canvas.height=Math.max(1,rect.height*dpr);ctx.scale(dpr,dpr);
  const w=rect.width,h=rect.height;ctx.clearRect(0,0,w,h);if(!data.length){$("chartEmpty").style.display="grid";return;}
  $("chartEmpty").style.display="none";const slice=data.slice(-48),min=Math.min(...slice.map(x=>x.low)),max=Math.max(...slice.map(x=>x.high)),pad=(max-min)*.08||.0001,lo=min-pad,hi=max+pad;
  const y=v=>h-((v-lo)/(hi-lo))*h,step=w/slice.length,cw=Math.max(3,step*.52);
  ctx.strokeStyle="#263b56";ctx.lineWidth=1;
  for(let i=0;i<5;i++){const yy=i*h/4;ctx.beginPath();ctx.moveTo(0,yy);ctx.lineTo(w,yy);ctx.stroke();}
  slice.forEach((c,i)=>{const x=i*step+step/2,up=c.close>=c.open,col=up?"#25c995":"#f06b75";ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=1.3;ctx.beginPath();ctx.moveTo(x,y(c.high));ctx.lineTo(x,y(c.low));ctx.stroke();const top=y(Math.max(c.open,c.close)),bottom=y(Math.min(c.open,c.close));ctx.fillRect(x-cw/2,top,cw,Math.max(1,bottom-top));});
  ctx.fillStyle="#8196b2";ctx.font="10px DM Sans";ctx.fillText(fmtPrice(max),5,12);ctx.fillText(fmtPrice(min),5,h-4);
}
function renderTimer(){
  const ms=intervalMs[selectedInterval],now=Date.now(),start=currentBarStart(now),remain=Math.max(0,start+ms-now),elapsed=ms-remain;
  const total=Math.ceil(remain/1000),mm=String(Math.floor(total/60)).padStart(2,"0"),ss=String(total%60).padStart(2,"0");
  $("countdown").textContent=selectedInterval==="1day"?`${Math.floor(total/3600)}h ${mm}m`:`${mm}:${ss}`;
  $("candleProgress").style.width=(elapsed/ms*100)+"%";$("candleProgressText").textContent=Math.floor(elapsed/ms*100)+"% transcurrido";
}
function updateStats(){
  const h=state.history,w=h.filter(x=>x.result==="WIN").length,l=h.filter(x=>x.result==="LOSS").length,d=h.filter(x=>x.result==="DOJI").length,wait=h.filter(x=>x.direction==="WAIT").length,eligible=w+l;
  $("wins").textContent=w;$("losses").textContent=l;$("dojis").textContent=d;$("waits").textContent=wait;$("accuracy").textContent=eligible?((w/eligible)*100).toFixed(1)+"%":"—";$("statsFoot").textContent=`${h.length} registros · ${eligible} predicciones direccionales evaluables.`;
  $("historyList").innerHTML=h.length?h.slice(-12).reverse().map(x=>`<div class="history-item"><div><strong>${esc(x.asset)} · ${esc(x.interval)}</strong><br><span>${new Date(x.createdAt).toLocaleString("es-CL")} · ${x.direction==="BUY"?"COMPRAR":x.direction==="SELL"?"VENDER":"ESPERAR"}</span></div><strong class="${x.result==="WIN"?"result-win":x.result==="LOSS"?"result-loss":x.result==="DOJI"?"result-doji":""}">${x.result==="WIN"?"ACIERTO":x.result==="LOSS"?"FALLO":x.result==="DOJI"?"DOJI":x.result==="WAIT"?"ESPERAR":"PENDIENTE"}</strong></div>`).join(""):'<div class="empty-state">Todavía no hay predicciones.</div>';
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function renderPrediction(p){
  const buy=p.direction==="BUY",sell=p.direction==="SELL",word=buy?"COMPRAR":sell?"VENDER":"ESPERAR";
  $("signalBox").className="signal "+(buy?"buy":sell?"sell":"wait");$("signalIcon").textContent=buy?"↗":sell?"↘":"Ⅱ";$("signalWord").textContent=word;$("signalSub").textContent=buy?"Sesgo alcista estimado":sell?"Sesgo bajista estimado":"No hay ventaja técnica suficiente";
  $("confidence").textContent=p.confidence+" / 100";$("confidenceBar").style.width=p.confidence+"%";$("predAsset").textContent=p.asset;$("predInterval").textContent=intervalLabel[p.interval]||p.interval;$("referenceCandle").textContent=fmtTime(p.referenceTime);$("predictionState").textContent=p.status;
  $("explanation").innerHTML=`<strong>${word}</strong>: el motor combina tendencia, momentum, bandas, acción del precio y estructura inmediata. Índice de consenso: ${p.confidence}/100 (no es una probabilidad calibrada de acierto). La predicción queda congelada y se evaluará contra el cierre de la siguiente vela completa.`;
  $("strategyBreakdown").innerHTML=p.components.map(c=>`<div class="strategy-chip"><strong>${esc(c.name)} · ${c.score>0?"+":""}${c.score}</strong><span>${esc(c.detail)}</span></div>`).join("");
}
function createPrediction(closed){
  const result=evaluate(closed),ref=closed.at(-1),obj={id:crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random(),asset:selectedAsset,interval:selectedInterval,direction:result.direction,confidence:result.confidence,score:result.score,components:result.components,referenceTime:ref.time,referenceClose:ref.close,targetTime:ref.time+intervalMs[selectedInterval],createdAt:Date.now(),status:"Pendiente",result:null};
  state.pending.push(obj);saveState(state);pending=obj;renderPrediction(obj);$("queueNote").textContent=`Predicción registrada para la vela que comienza después de ${fmtTime(ref.time)}.`;
  if(obj.direction==="WAIT"){obj.status="Esperando cierre (sin señal direccional)";}
  return obj;
}
function evaluatePending(closed){
  for(const p of state.pending){
    if(p.result||p.asset!==selectedAsset||p.interval!==selectedInterval)continue;
    const target=closed.find(c=>c.time===p.targetTime);if(!target)continue;
    const delta=target.close-p.referenceClose,range=Math.max(target.high-target.low,Math.abs(target.close)*1e-8),doji=Math.abs(target.close-target.open)<=range*.1;
    let result;if(p.direction==="WAIT")result="WAIT";else if(doji)result="DOJI";else if((p.direction==="BUY"&&delta>0)||(p.direction==="SELL"&&delta<0))result="WIN";else result="LOSS";
    p.result=result;p.status=result==="WIN"?"Acierto":result==="LOSS"?"Fallo":result==="DOJI"?"Doji":"Esperar";p.closedAt=Date.now();p.targetClose=target.close;
    state.history.push({...p});saveState(state);toast(`Predicción evaluada: ${p.status}`);
  }
  updateStats();
}
async function refreshMain(){
  if(!state.apiKey){setConnection(false,"Sin API Key");return;}
  try{
    const all=await fetchBars(selectedAsset,selectedInterval,120);bars=all;lastFetchAt=Date.now();const closed=closedCandles(all);
    if(!closed.length)throw new Error("Todavía no hay velas cerradas disponibles.");
    setConnection(true,"Datos conectados");$("dataUpdated").textContent="Actualizado "+fmtTime(lastFetchAt);$("chartTitle").textContent=selectedAsset+" · "+intervalLabel[selectedInterval];drawChart(all);showMarket();
    const newest=closed.at(-1),key=selectedAsset+"|"+selectedInterval+"|"+newest.time;
    if(key!==lastClosedKey){
      lastClosedKey=key;
      evaluatePending(closed);
      const gate=manualQueued?manualGateStart:autoGateStart;
      if((manualQueued||autoMode)&&gate!==null&&newest.time>=gate){
        if(manualQueued){manualQueued=false;manualGateStart=null;$("manualBtn").disabled=autoMode;}
        await waitLatency();
        const fresh=closedCandles(bars);
        if(fresh.length>=35){const p=createPrediction(fresh);if(p.direction==="WAIT")$("queueNote").textContent="El motor recomienda ESPERAR; se registrará el cierre para estadísticas de señales neutras.";}
        else toast("Datos insuficientes para analizar.");
      }
    }
  }catch(e){setConnection(false,"Error de datos");$("apiMessage").textContent=e.message;toast(e.message);}
}
function waitLatency(){const ms=Number($("latencySelect").value)*1000;return new Promise(r=>setTimeout(r,ms));}
function queueManual(){
  if(!state.apiKey){toast("Configura primero Twelve Data.");return;}if(manualQueued||autoMode){toast("Ya existe un análisis en espera o automático.");return;}
  manualQueued=true;manualGateStart=currentBarStart();$("manualBtn").disabled=true;$("queueNote").textContent="Solicitud recibida. Esperando el cierre completo de la vela actual…";toast("Análisis programado para el próximo cierre de vela.");
}
function setAuto(on){
  autoMode=on;$("manualBtn").disabled=on||manualQueued;$("autoBtn").textContent=on?"DETENER ANÁLISIS AUTOMÁTICO":"INICIAR ANÁLISIS AUTOMÁTICO";$("autoBtn").classList.toggle("btn-primary",on);$("autoBtn").classList.toggle("btn-outline",!on);
  if(on){if(!state.apiKey){autoMode=false;$("manualBtn").disabled=manualQueued;$("autoBtn").textContent="INICIAR ANÁLISIS AUTOMÁTICO";toast("Configura primero Twelve Data.");return;}autoGateStart=currentBarStart();$("queueNote").textContent="Modo automático activo: esperando el próximo cierre de vela para el primer análisis.";toast("Análisis automático activado.");}
  else{autoGateStart=null;$("queueNote").textContent="Análisis automático detenido.";}
}
async function testApi(key){
  const old=state.apiKey;state.apiKey=key;
  try{await fetchBars("EUR/USD","1min",5);saveApiKey(state,key);setConnection(true,"Datos conectados");$("apiMessage").textContent="Conexión correcta. La clave quedó guardada en este navegador.";toast("API Key validada y guardada.");return true;}
  catch(e){state.apiKey=old;$("apiMessage").textContent=e.message;toast("No se pudo validar la API Key.");return false;}
}
async function runRadar(){
  if(radarBusy||!state.apiKey)return;radarBusy=true;$("radarResults").innerHTML='<div class="empty-state">Analizando cesta de activos…</div>';
  const interval=$("radarInterval").value,results=[];
  for(const asset of radarAssets){
    try{const all=await fetchBars(asset,interval,90),closed=all.filter(c=>c.time+intervalMs[interval]<=Date.now()+1000);if(closed.length>=35){const e=evaluate(closed);results.push({asset,score:e.confidence,direction:e.direction,raw:e.score});}}
    catch(err){results.push({asset,error:err.message});}
  }
  results.sort((a,b)=>(b.raw??-9)-(a.raw??-9));$("radarResults").innerHTML=results.length?results.map((r,i)=>`<div class="radar-item"><div class="rank">${i+1}</div><div><div class="radar-name">${esc(r.asset)}</div><div class="radar-sub">${r.error?"Datos no disponibles":"Forex · "+intervalLabel[interval]}</div></div><div class="radar-score">${r.error?"—":r.score+"/100"}</div><div class="radar-action">${r.error?"NO DISPONIBLE":r.direction==="BUY"?"COMPRAR":r.direction==="SELL"?"VENDER":"ESPERAR"}</div></div>`).join(""):'<div class="empty-state">No hay datos suficientes para el radar.</div>';
  radarBusy=false;radarTimer=60;
}
function renderApi(){if(state.apiKey){$("apiKeyInput").value="";$("apiKeyInput").placeholder="API Key guardada · introduce otra para reemplazar";setConnection(true,"Clave guardada");}else{setConnection(false,"Sin API Key");}}
function resetStats(){
  if(!confirm("¿Reiniciar todas las estadísticas e historial evaluado? Las predicciones pendientes se conservarán."))return;
  clearStats(state);updateStats();toast("Estadísticas reiniciadas. Predicciones pendientes conservadas.");
}
function deleteKey(){
  if(!confirm("¿Eliminar la API Key guardada en este navegador?"))return;
  deleteApiKey(state);$("apiKeyInput").value="";setConnection(false,"Sin API Key");$("apiMessage").textContent="API Key eliminada de este navegador.";toast("API Key eliminada.");
}
function registerPWA(){
  if("serviceWorker"in navigator){navigator.serviceWorker.register("./sw.js").then(r=>{swReg=r;}).catch(()=>{$("updateStatus").textContent="No se pudo registrar el Service Worker";});}
  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("installBtn").disabled=false;});
  window.addEventListener("appinstalled",()=>{toast("VELTRIX AI instalada.");$("installBtn").textContent="Aplicación instalada";});
}
async function installApp(){
  if(installPrompt){installPrompt.prompt();const choice=await installPrompt.userChoice;installPrompt=null;toast(choice.outcome==="accepted"?"Instalación aceptada.":"Instalación cancelada.");}
  else toast("En Android: menú ⋮ del navegador → Instalar aplicación o Añadir a pantalla principal. En iPhone: Compartir → Añadir a pantalla de inicio.");
}
async function checkUpdate(){
  $("updateStatus").textContent="Comprobando…";
  try{
    if(swReg){await swReg.update();if(swReg.waiting){$("updateStatus").textContent="Actualización lista";if(confirm("Hay una actualización lista. ¿Actualizar y recargar ahora?")){swReg.waiting.postMessage({type:"SKIP_WAITING"});navigator.serviceWorker.addEventListener("controllerchange",()=>location.reload(),{once:true});}return;}}
    const r=await fetch("./version.json?check="+Date.now(),{cache:"no-store"});if(r.ok){const v=await r.json();$("updateStatus").textContent=v.version===VERSION?"Estás al día":"Nueva versión disponible: "+v.version;if(v.version!==VERSION&&confirm("Hay una nueva versión ("+v.version+"). ¿Recargar para actualizar?"))location.reload();else toast(v.version===VERSION?"VELTRIX AI está actualizado.":"Hay una versión nueva publicada.");}
  }catch(e){$("updateStatus").textContent="No se pudo verificar";toast("No se pudo comprobar la versión.");}
}
function uninstallHelp(){alert("Android: mantén pulsado el icono de VELTRIX AI y elige Desinstalar, o ve a Ajustes → Aplicaciones → VELTRIX AI → Desinstalar. En Chrome de escritorio: abre la app, usa el menú de la aplicación y selecciona Desinstalar VELTRIX AI. Los pasos pueden variar según dispositivo.");}
function bind(){
  $("assetSelect").addEventListener("change",async e=>{selectedAsset=e.target.value;lastClosedKey="";bars=[];pending=null;if(manualQueued)manualGateStart=currentBarStart();if(autoMode)autoGateStart=currentBarStart();$("chartTitle").textContent=selectedAsset+" · "+intervalLabel[selectedInterval];showMarket();if(state.apiKey)await refreshMain();});
  $("intervalSelect").addEventListener("change",async e=>{selectedInterval=e.target.value;lastClosedKey="";bars=[];pending=null;if(manualQueued)manualGateStart=currentBarStart();if(autoMode)autoGateStart=currentBarStart();$("chartTitle").textContent=selectedAsset+" · "+intervalLabel[selectedInterval];if(state.apiKey)await refreshMain();});
  $("manualBtn").addEventListener("click",queueManual);$("autoBtn").addEventListener("click",()=>setAuto(!autoMode));
  $("saveApiBtn").addEventListener("click",async()=>{const k=$("apiKeyInput").value.trim();if(!k){toast("Introduce una API Key.");return;}if(await testApi(k)){await refreshMain();}});
  $("deleteApiBtn").addEventListener("click",deleteKey);$("resetStatsBtn").addEventListener("click",resetStats);
  $("radarNowBtn").addEventListener("click",runRadar);$("installBtn").addEventListener("click",installApp);$("checkUpdateBtn").addEventListener("click",checkUpdate);$("uninstallHelpBtn").addEventListener("click",uninstallHelp);
}
function restorePending(){const candidates=state.pending.filter(p=>!p.result);if(candidates.length){const p=candidates.at(-1);if(p.asset===selectedAsset&&p.interval===selectedInterval){pending=p;renderPrediction(p);$("queueNote").textContent="Predicción pendiente restaurada. Se evaluará cuando se reciba el cierre objetivo.";}}}
function init(){
  $("appVersion").textContent=VERSION;$("versionBadge").textContent="v"+VERSION;$("apiKeyInput").value="";renderApi();updateStats();showMarket();bind();registerPWA();restorePending();
  setInterval(renderTimer,250);setInterval(()=>{if(state.apiKey)refreshMain();},10000);
  setInterval(()=>{radarTimer--;if(radarTimer<=0){radarTimer=60;runRadar();}$("radarCountdown").textContent=radarTimer+" s";},1000);
  if(state.apiKey){refreshMain();runRadar();}
  window.addEventListener("resize",()=>drawChart(bars));
}
init();
