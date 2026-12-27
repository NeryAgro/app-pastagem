/* Clima e umidade por área (centro do KML).
   - Open-Meteo: chuva diária dos 15 dias passados e dos 15 próximos. ATENÇÃO: gratuito só para uso não comercial.
   - NASA POWER: umidade do solo (atraso de alguns dias; célula de cerca de 50 km).
   A coordenada enviada é arredondada (cerca de 1 km). */
(function(){
  const PRE = "aep-clima3:", VALE = 60*60*1000, mem = {};
  const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const n1 = v => v.toLocaleString("pt-BR",{minimumFractionDigits:1,maximumFractionDigits:1});
  const p2 = n => String(n).padStart(2,"0");
  const ymd = d => `${d.getFullYear()}${p2(d.getMonth()+1)}${p2(d.getDate())}`;
  const dm = s => `${s.slice(6,8)}/${s.slice(4,6)}`;
  const chave = (lat,lon) => `${(+lat).toFixed(2)},${(+lon).toFixed(2)}`;
  function ler(k){ if(mem[k]) return mem[k]; try{ return mem[k]=JSON.parse(localStorage.getItem(PRE+k))||null; }catch(e){ return null; } }
  function guardar(k,v){ mem[k]=v; try{ localStorage.setItem(PRE+k,JSON.stringify(v)); }catch(e){} }
  async function json(u){ const c=new AbortController(), t=setTimeout(()=>c.abort(),25000);
    try{ const r=await fetch(u,{signal:c.signal}); if(!r.ok) throw new Error("HTTP "+r.status); return await r.json(); } finally{ clearTimeout(t); } }

  function lerNasa(j){ const p=j.properties.parameter, out=[];
    Object.keys(p.PRECTOTCORR).sort().forEach(d=>{ const c=p.PRECTOTCORR[d], s=p.GWETTOP[d], r=p.GWETROOT[d]; if([c,s,r].every(v=>typeof v==="number"&&v>-900)) out.push({d,chuva:c,sup:s,raiz:r}); });
    if(!out.length) throw new Error("sem dados"); return out.slice(-15); }
  function lerChuva(j){ const t=j.daily, out=t.time.map((d,i)=>({d:d.replace(/-/g,""),mm:t.precipitation_sum[i]})).filter(x=>typeof x.mm==="number"); if(!out.length) throw new Error("sem dados"); return out; }
  async function buscar(lat,lon,forcar){ const k=chave(lat,lon), ant=ler(k)||{}, agora=Date.now();
    if(!forcar&&ant.em&&agora-ant.em<VALE&&ant.nasa&&ant.chuva) return ant;
    const [la,lo]=k.split(","), ini=new Date(agora-21*864e5), fim=new Date(agora);
    const uc=`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&daily=precipitation_sum&past_days=15&forecast_days=16&timezone=auto`;
    const [a,c]=await Promise.allSettled([
      json(`https://power.larc.nasa.gov/api/temporal/daily/point?parameters=PRECTOTCORR,GWETTOP,GWETROOT&community=AG&longitude=${lo}&latitude=${la}&start=${ymd(ini)}&end=${ymd(fim)}&format=JSON`).then(lerNasa),
      json(uc).catch(()=>json(uc)).then(lerChuva)]);
    const ok=x=>x.status==="fulfilled", todos=ok(a)&&ok(c);
    const v={nasa:ok(a)?a.value:ant.nasa||null, chuva:ok(c)?c.value:ant.chuva||null, chuvaEm:ok(c)?agora:ant.chuvaEm||0, em:todos?agora:0};
    if(v.nasa||v.chuva) guardar(k,v);
    return {...v, falhou:[!ok(c)&&"chuva",!ok(a)&&"NASA"].filter(Boolean)}; }

  /* Veranico: 10 ou mais dias seguidos com menos de 5 mm por dia. Atenção: de 7 a 9 dias. */
  const TIT=[["ok","Sem sinal de veranico"],["warn","Atenção: confirme antes de programar"],["bad","Risco de veranico: avalie adiar"]];
  const REGRAS=[{lim:5,at:7,ver:10}];
  function seqs(l,lim){ const o=[]; let u=null; l.forEach((x,i)=>{ if(x.mm<lim){ if(u) u.fim=i; else o.push(u={ini:i,fim:i}); } else u=null; }); return o; }
  // de/ate: trecho avaliado. A sequência conta os dias anteriores, mas precisa ter 3 dias dentro do trecho.
  function julgar(l,de,ate,passado){ let pior={n:0}; REGRAS.forEach(r=>seqs(l,r.lim).forEach(q=>{ if(passado&&q.fim>ate) q.fim=ate; const dentro=Math.min(q.fim,ate)-Math.max(q.ini,de)+1, dias=q.fim-q.ini+1; if(dentro<3) return;
      let n=dias>=r.ver?2:dias>=r.at?1:0; const acabou=passado&&q.fim<ate; if(n===2&&acabou) n=1; else if(n===1&&acabou) n=0;
      if(n>pior.n||(n===pior.n&&n&&dias>pior.dias)) pior={n,dias,lim:r.lim,ini:l[q.ini].d,fim:l[q.fim].d,acabou,ver:dias>=r.ver}; }));
    return pior; }
  function analisar(v,hoje=ymd(new Date())){ if(!v.chuva) return null; const l=v.chuva, ih=l.findIndex(x=>x.d>=hoje); if(ih<0) return null;
    const pi=Math.max(0,ih-15), ff=Math.min(l.length-1,ih+14), pas=l.slice(pi,ih), fut=l.slice(ih,ff+1), som=a=>a.reduce((s,x)=>s+x.mm,0);
    const o={pas,fut,tp:som(pas),tf:som(fut),p:pas.length?julgar(l,pi,ih-1,true):{n:0},f:julgar(l,ih,ff,false)};
    o.n=Math.max(o.p.n,o.f.n); return o; }

  function frase(q,bom){ if(!q.n) return bom; const t=`${q.dias} dias seguidos com menos de ${q.lim} mm (${dm(q.ini)} a ${dm(q.fim)})`; return q.ver?(q.acabou?`Veranico que já terminou: ${t}`:`Veranico: ${t}`):`Atenção: ${t}`; }
  function htmlChuva(v){ const o=analisar(v); if(!o) return `<p class="note">Chuva dos 15 dias indisponível agora. Atualize com internet.</p>`;
    const T=TIT[o.n], todos=[...o.pas,...o.fut], mx=Math.max(10,...todos.map(x=>x.mm));
    const bar=(x,c)=>`<div class="${c}" title="${dm(x.d)}: ${n1(x.mm)} mm"><i style="height:${Math.max(2,x.mm/mx*64).toFixed(0)}px"></i></div>`;
    const lado=(t,l,tot,q,bom)=>`<div class="cl-l"><span>${t}</span><b>${n1(tot)} mm</b><p class="${q.n?"n"+q.n:""}">${frase(q,bom)}</p></div>`;
    return `<div class="cl-v ${T[0]}">${T[1]}</div>
    <div class="cl-2">${lado(`Últimos ${o.pas.length} dias`,o.pas,o.tp,o.p,"Sem sequência seca em andamento")}${lado(`Próximos ${o.fut.length} dias`,o.fut,o.tf,o.f,"Sem sequência seca prevista")}</div>
    <div class="cl-bars" role="img" aria-label="Chuva por dia: ${o.pas.length} dias passados e ${o.fut.length} previstos">${o.pas.map(x=>bar(x,"pas")).join("")}<span class="cl-hj"></span>${o.fut.map((x,i)=>bar(x,i<7?"fut":"fut longe")).join("")}</div>
    <div class="cl-eixo"><span>${o.pas.length?dm(o.pas[0].d):""}</span><span>Hoje, ${dm(o.fut[0].d)}</span><span>${dm(o.fut[o.fut.length-1].d)}</span></div>
    <p class="note cl-leg">Barra mais alta: ${n1(Math.max(...todos.map(x=>x.mm)))} mm. Barras claras (após o 7º dia): previsão menos segura, consulte de novo.</p>`; }
  function htmlSolo(v){ if(!v.nasa) return `<p class="note">Umidade do solo (NASA) indisponível agora.</p>`;
    const l=v.nasa, u=l[l.length-1], a=l[0]; const dif=(x,y)=>{ const d=Math.round((x-y)*100); return d>=3?"subindo":d<=-3?"caindo":"estável"; }, pc=x=>Math.round(x*100)+"%";
    return `<div class="cl-2"><div class="cl-l"><span>Superfície</span><b>${pc(u.sup)}</b><p>${dif(u.sup,a.sup)} desde ${dm(a.d)}</p></div><div class="cl-l"><span>Zona da raiz</span><b>${pc(u.raiz)}</b><p>${dif(u.raiz,a.raiz)} desde ${dm(a.d)}</p></div></div>
    <p class="note cl-leg">NASA, até ${dm(u.d)}. 0% = seco, 100% = encharcado. Média de uma região de cerca de 50 km, não do pasto.</p>`; }
  /* Resumo para a ficha de aplicação (tela e PDF). Consulta com internet; sem internet usa o guardado, se tiver até 3 dias. */
  const VELHO=3*864e5;
  async function resumo(ct,max=15000){ const k=chave(ct[1],ct[0]), [la,lo]=k.split(",");
    try{ if(navigator.onLine!==false) await Promise.race([buscar(la,lo),new Promise(f=>setTimeout(f,max))]); }catch(e){}
    const v=ler(k); if(!v||!v.chuvaEm||Date.now()-v.chuvaEm>VELHO) return null; const o=analisar(v); if(!o) return null;
    const curta=q=>!q.n?"Sem sequência seca":`${q.dias} dias seguidos < ${q.lim} mm\n${dm(q.ini)} a ${dm(q.fim)}`, u=v.nasa&&v.nasa[v.nasa.length-1];
    return {n:o.n, titulo:TIT[o.n][1], tp:n1(o.tp)+" mm", tf:n1(o.tf)+" mm", np:o.p.n, nf:o.f.n, fp:curta(o.p), ff:curta(o.f), pas:o.pas, fut:o.fut, dp:o.pas.length, df:o.fut.length,
      em:new Date(v.chuvaEm).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}), solo:u?{sup:Math.round(u.sup*100),raiz:Math.round(u.raiz*100),ate:dm(u.d)}:null}; }
  function corpo(k,est,mini){ const [la,lo]=k.split(","), v=ler(k);
    const t=v&&v.chuvaEm;
    const wd=new Date(Date.now()-5*864e5), W=`https://worldview.earthdata.nasa.gov/?v=${(+lo-2).toFixed(2)},${(+la-2).toFixed(2)},${(+lo+2).toFixed(2)},${(+la+2).toFixed(2)}&l=Reference_Labels_15m,Reference_Features_15m,SMAP_L4_Analyzed_Surface_Soil_Moisture&t=${wd.getFullYear()}-${p2(wd.getMonth()+1)}-${p2(wd.getDate())}`;
    return `<div class="row spread"><h2>${mini?esc(mini):"Clima e umidade"}</h2><button type="button" data-clima="${k}" ${est==="busca"?"disabled":""}>${est==="busca"?"Buscando…":v?"Atualizar":"Consultar"}</button></div>
    ${est&&est!=="busca"?`<p class="chip warn" style="align-self:flex-start">${esc(est)}</p>`:""}
    ${v?`${htmlChuva(v)}<h3>Umidade do solo</h3>${htmlSolo(v)}
    <p class="note cl-leg">${t?`Chuva consultada em ${new Date(t).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}. `:""}Confirme a campo e siga a bula.<br>Fontes: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> e <a href="https://power.larc.nasa.gov/" target="_blank" rel="noopener">NASA POWER</a> (CC BY 4.0). <a href="${W}" target="_blank" rel="noopener">Ver mapa no NASA Worldview</a></p>`
    :`<p class="note">Mostra a chuva dos últimos 15 dias e a prevista para os próximos 15, para identificar solo seco ou veranico. Precisa de internet; depois fica guardado no aparelho.</p>`}`; }
  function html(ct,titulo){ if(!ct||!isFinite(ct[0])||!isFinite(ct[1])) return ""; const k=chave(ct[1],ct[0]); return `<section class="card section clima" data-clima-box="${k}" data-clima-tit="${esc(titulo||"")}">${corpo(k,"",titulo)}</section>`; }
  function pinta(k,est){ document.querySelectorAll(`[data-clima-box="${k}"]`).forEach(e=>{ e.innerHTML=corpo(k,est,e.dataset.climaTit); }); }
  document.addEventListener("click",async e=>{ 
    const b=e.target.closest("[data-clima]"); if(!b) return; const k=b.dataset.clima, [la,lo]=k.split(","); pinta(k,"busca");
    const v=await buscar(la,lo); pinta(k, v.falhou&&v.falhou.length?`Não consegui atualizar: ${v.falhou.join(" e ")}. ${ler(k)?"Mostrando o que está guardado.":"Verifique a internet e tente de novo."}`:""); });
  window.Clima={html,resumo,_lerNasa:lerNasa,_analisar:analisar};
})();
