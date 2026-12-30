export function ema(values, period){
  if(values.length<period) return NaN;
  const k=2/(period+1); let v=values.slice(0,period).reduce((a,b)=>a+b,0)/period;
  for(let i=period;i<values.length;i++) v=values[i]*k+v*(1-k);
  return v;
}
export function rsi(values, period=14){
  if(values.length<=period) return NaN;
  let gain=0,loss=0;
  for(let i=1;i<=period;i++){const d=values[i]-values[i-1]; if(d>=0)gain+=d;else loss-=d;}
  gain/=period;loss/=period;
  for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];gain=(gain*(period-1)+Math.max(0,d))/period;loss=(loss*(period-1)+Math.max(0,-d))/period;}
  if(loss===0)return 100;return 100-100/(1+gain/loss);
}
export function macd(values){
  const fast=ema(values,12),slow=ema(values,26);
  if(!Number.isFinite(fast)||!Number.isFinite(slow))return {line:NaN,signal:NaN,hist:NaN};
  const line=fast-slow;
  const series=[];
  for(let i=25;i<values.length;i++)series.push(ema(values.slice(0,i+1),12)-ema(values.slice(0,i+1),26));
  const signal=ema(series,9);
  return {line,signal,hist:line-signal};
}
export function bollinger(values,period=20,mult=2){
  const a=values.slice(-period);if(a.length<period)return {upper:NaN,mid:NaN,lower:NaN};
  const mid=a.reduce((x,y)=>x+y,0)/period;
  const sd=Math.sqrt(a.reduce((s,x)=>s+(x-mid)**2,0)/period);
  return {upper:mid+mult*sd,mid,lower:mid-mult*sd};
}
export function atr(candles,period=14){
  if(candles.length<period+1)return NaN;
  const trs=[];
  for(let i=1;i<candles.length;i++){const c=candles[i],p=candles[i-1];trs.push(Math.max(c.high-c.low,Math.abs(c.high-p.close),Math.abs(c.low-p.close)));}
  return trs.slice(-period).reduce((a,b)=>a+b,0)/period;
}
export function adx(candles,period=14){
  if(candles.length<period+2)return NaN;
  let tr=0,pdm=0,mdm=0;
  for(let i=candles.length-period;i<candles.length;i++){
    const c=candles[i],p=candles[i-1],up=c.high-p.high,down=p.low-c.low;
    tr+=Math.max(c.high-c.low,Math.abs(c.high-p.close),Math.abs(c.low-p.close));
    if(up>down&&up>0)pdm+=up;if(down>up&&down>0)mdm+=down;
  }
  if(!tr)return 0;const pdi=100*pdm/tr,mdi=100*mdm/tr;
  return 100*Math.abs(pdi-mdi)/(pdi+mdi||1);
}
export function candlePattern(candles){
  const c=candles.at(-1),p=candles.at(-2);if(!c||!p)return "Datos insuficientes";
  const body=Math.abs(c.close-c.open),range=Math.max(c.high-c.low,1e-12),upper=c.high-Math.max(c.open,c.close),lower=Math.min(c.open,c.close)-c.low;
  if(body/range<.08)return "Doji";
  if(body>Math.abs(p.close-p.open)*1.15 && c.close>c.open && p.close<p.open && c.close>p.open && c.open<p.close)return "Envolvente alcista";
  if(body>Math.abs(p.close-p.open)*1.15 && c.close<c.open && p.close>p.open && c.open>p.close && c.close<p.open)return "Envolvente bajista";
  if(lower>body*2&&upper<body*.8)return "Hammer / rechazo inferior";
  if(upper>body*2&&lower<body*.8)return "Shooting Star / rechazo superior";
  if(c.close>c.open&&body/range>.75)return "Vela alcista de cuerpo amplio";
  if(c.close<c.open&&body/range>.75)return "Vela bajista de cuerpo amplio";
  return "Sin patrón dominante";
}
export function evaluate(candles){
  if(candles.length<35)throw new Error("Se necesitan al menos 35 velas cerradas para un análisis inicial.");
  const closes=candles.map(c=>c.close),last=candles.at(-1),prev=candles.at(-2);
  const e9=ema(closes,9),e21=ema(closes,21),e50=ema(closes,Math.min(50,closes.length-1));
  const rv=rsi(closes,14),m=macd(closes),b=bollinger(closes),a=atr(candles),dx=adx(candles),pattern=candlePattern(candles);
  let trend=0,momentum=0,meanrev=0,price=0,structure=0;
  if(e9>e21)trend+=1;else trend-=1;
  if(e21>e50)trend+=1;else trend-=1;
  if(rv>55)momentum+=1;else if(rv<45)momentum-=1;
  if(m.hist>0)momentum+=1;else if(m.hist<0)momentum-=1;
  if(last.close>b.upper)meanrev-=1;else if(last.close<b.lower)meanrev+=1;
  if(rv>75)meanrev-=1;if(rv<25)meanrev+=1;
  const body=last.close-last.open;
  if(body>0)price+=1;else if(body<0)price-=1;
  if(pattern.includes("alcista")||pattern.includes("inferior"))price+=1;
  if(pattern.includes("bajista")||pattern.includes("superior"))price-=1;
  if(last.high>prev.high&&last.low>prev.low)structure+=1;
  if(last.high<prev.high&&last.low<prev.low)structure-=1;
  const components=[
    {name:"Tendencia EMA",score:trend,detail:`EMA 9 ${e9>e21?"sobre":"bajo"} EMA 21; EMA 21 ${e21>e50?"sobre":"bajo"} EMA 50.`},
    {name:"Momentum RSI / MACD",score:momentum,detail:`RSI(14): ${rv.toFixed(1)}; histograma MACD: ${m.hist.toPrecision(4)}.`},
    {name:"Bandas / reversión",score:meanrev,detail:`Precio frente a bandas; zona ${last.close>b.upper?"sobre banda superior":last.close<b.lower?"bajo banda inferior":"dentro de bandas"}.`},
    {name:"Acción del precio",score:price,detail:`Patrón detectado: ${pattern}.`},
    {name:"Estructura inmediata",score:structure,detail:"Comparación de máximo y mínimo con la vela cerrada anterior."}
  ];
  const weighted=trend*1.25+momentum*1.1+meanrev*.7+price*1.2+structure*.8;
  const max=1.25*2+1.1*2+.7*2+1.2*2+.8;
  const normalized=weighted/max;
  const direction=normalized>.16?"BUY":normalized<-.16?"SELL":"WAIT";
  const confidence=Math.round(Math.min(92,50+Math.abs(normalized)*42));
  return {direction,confidence,score:normalized,components,metrics:{rsi:rv,ema9:e9,ema21:e21,ema50:e50,macd:m.hist,atr:a,adx:dx,pattern},reference:last};
}
