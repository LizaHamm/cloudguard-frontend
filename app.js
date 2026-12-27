const $=id=>document.getElementById(id);
const state={token:sessionStorage.getItem("cloudguard_token"),user:null,phase:1,services:[],tech:[],offset:0,selected:null};
const labels={OPEN:"Ouvert",IN_PROGRESS:"En cours",RESOLVED:"Résolu",LOW:"Faible",MEDIUM:"Moyenne",HIGH:"Élevée",CRITICAL:"Critique",ADMIN:"Administrateur",TECHNICIAN:"Technicien",SUPERVISOR:"Superviseur",CREATED:"Création",STATUS_CHANGED:"Statut modifié",PRIORITY_CHANGED:"Priorité modifiée",ASSIGNMENT_CHANGED:"Affectation modifiée"};
const txt=x=>labels[x]??x??"—";
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;}
function notice(msg="",error=false){$("notice").textContent=msg;$("notice").classList.toggle("error",error);}
function date(v){return v?new Date(v).toLocaleString("fr-FR"):"—";}
function logout(msg=""){state.token=null;state.user=null;mlReset();state.selected=null;sessionStorage.removeItem("cloudguard_token");$("workspace").hidden=true;$("profile").hidden=true;$("login-page").hidden=false;$("login-form").reset();notice(msg);}
async function api(path,options={}){
 const headers={...options.headers};if(state.token)headers.Authorization="Bearer "+state.token;
 if(options.body)headers["Content-Type"]="application/json";
 const r=await fetch(path,{...options,headers});const data=await r.json().catch(()=>({}));
 if(!r.ok){if(r.status===401&&state.token)logout("Session expirée, reconnectez-vous.");let msg=typeof data.detail==="string"?data.detail:Array.isArray(data.detail)?data.detail.map(e=>e.msg).join(" · "):"Erreur HTTP "+r.status;throw Error(msg);}
 return data;
}
function selectOptions(select,arr,empty){select.replaceChildren();if(empty!==undefined){const o=el("option",empty);o.value="";select.append(o);}arr.forEach(x=>{const o=el("option",x.name);o.value=x.id;select.append(o);});}
async function boot(){
 const h=await api("/health");state.phase=h.phase;
 if(!state.token)return;
 state.user=await api("/api/auth/me");
 mlReset();
 $("profile").hidden=false;$("user-label").textContent=state.user.name+" · "+txt(state.user.role);
 $("login-page").hidden=true;$("workspace").hidden=false;$("phase-label").textContent="CloudGuard · TP"+state.phase;
 $("new-panel").hidden=state.user.role==="SUPERVISOR";
 $("dashboard").hidden=state.phase!==2||state.user.role==="TECHNICIAN";
 $("detail-panel").hidden=true;state.selected=null;state.offset=0;
 state.services=await api("/api/services");selectOptions($("create-service"),state.services);selectOptions($("filter-service"),state.services,"Tous");
 if(state.phase===2&&state.user.role==="ADMIN")state.tech=await api("/api/technicians");else state.tech=[];
 await refresh();
}
async function refresh(){await list();if(!$("dashboard").hidden)await dashboard();if(state.selected!==null)await detail(state.selected,false);}
async function list(){
 const f=new FormData($("filter-form")), q=new URLSearchParams({limit:20,offset:state.offset});
 for(const [k,v] of f)if(v)q.set(k,v);
 const rows=await api("/api/incidents?"+q);const target=$("incident-rows");target.replaceChildren();
 for(const i of rows){const tr=el("tr");const title=el("td");if(state.phase===2){const b=el("button","#"+i.id+" · "+i.title);b.addEventListener("click",()=>run(()=>detail(i.id)));title.append(b);}else title.textContent="#"+i.id+" · "+i.title;tr.append(title,el("td",i.service_name));for(const k of ["priority","status"]){const cell=el("td");cell.append(el("span",txt(i[k]),"chip "+i[k]));tr.append(cell);}tr.append(el("td",i.assignee_name??"Non affecté"));target.append(tr);}
 if(!rows.length){const tr=el("tr"),td=el("td","Aucun incident correspondant.");td.colSpan=5;tr.append(td);target.append(tr);}
 $("prev").disabled=state.offset===0;$("next").disabled=rows.length<20;$("page-label").textContent="Page "+(state.offset/20+1);
}
function bars(id,data){const target=$(id);target.replaceChildren();const max=Math.max(1,...Object.values(data));for(const [k,v]of Object.entries(data)){const r=el("div",undefined,"bar-row"),track=el("div",undefined,"track"),bar=el("div",undefined,"bar");bar.style.width=(100*v/max)+"%";track.append(bar);r.append(el("span",txt(k)),track,el("strong",v));target.append(r);}}
async function dashboard(){const d=await api("/api/stats"),metrics=$("metrics");metrics.replaceChildren();for(const [k,v]of [["Total",d.total],["Ouverts",d.by_status.OPEN],["Résolus",d.resolved],["Critiques non résolus",d.critical_unresolved.length],["Taux de résolution",d.total?(100*d.resolved/d.total).toFixed(1)+" %":"—"],["Temps moyen de résolution",d.mean_resolution_hours==null?"—":Number(d.mean_resolution_hours).toFixed(2)+" h"]]){const card=el("div",undefined,"metric");card.append(el("span",k),el("strong",v));metrics.append(card);}bars("status-chart",d.by_status);bars("priority-chart",d.by_priority);bars("service-chart",Object.fromEntries(d.by_service.map(x=>[x.name,x.total])));const ul=$("critical-list");ul.replaceChildren();if(!d.critical_unresolved.length)ul.append(el("li","Aucun incident critique non résolu."));for(const i of d.critical_unresolved){const li=el("li"),b=el("button","#"+i.id+" · "+i.title,"secondary");b.onclick=()=>run(()=>detail(i.id));li.append(b);ul.append(li);}}
function field(form,name,label,options,current){const l=el("label",label),select=el("select");select.name=name;for(const [value,text]of options){const o=el("option",text);o.value=value;select.append(o);}select.value=current??"";l.append(select);form.append(l);}
async function detail(id,scroll=true){
 const d=await api("/api/incidents/"+id);state.selected=id;$("detail-panel").hidden=false;$("detail-title").textContent="#"+id+" · "+d.title;$("detail-description").textContent=d.description;
 const m=$("detail-meta");m.replaceChildren();for(const v of ["Service : "+d.service_name,"Déclarant : "+d.creator_name,"Technicien : "+(d.assignee_name??"Non affecté"),"Priorité : "+txt(d.priority),"Statut : "+txt(d.status),"Créé : "+date(d.created_at),"Résolu : "+date(d.resolved_at)])m.append(el("span",v,"chip"));
 const f=$("update-form");f.replaceChildren();const admin=state.user.role==="ADMIN";const can=admin||(state.user.role==="TECHNICIAN"&&d.assigned_to===state.user.id);f.hidden=!can;const next={OPEN:"IN_PROGRESS",IN_PROGRESS:"RESOLVED"}[d.status];if(can){
  if(admin){field(f,"assigned_to","Technicien",[["","Non affecté"],...state.tech.map(t=>[String(t.id),t.name])],d.assigned_to==null?"":String(d.assigned_to));field(f,"priority","Priorité",["LOW","MEDIUM","HIGH","CRITICAL"].map(p=>[p,txt(p)]),d.priority);}
  field(f,"status","Statut",[[d.status,txt(d.status)],...(next?[[next,txt(next)]]:[])],d.status);
  const b=el("button","Enregistrer");b.type="submit";f.append(b);
  f.onsubmit=e=>{e.preventDefault();void run(async()=>{const changes={};const value=new FormData(f);for(const [k,v]of value){const normalized=k==="assigned_to"?(v?Number(v):null):v;if(normalized!==d[k])changes[k]=normalized;}if(!Object.keys(changes).length){notice("Aucune modification.");return;}await api("/api/incidents/"+id,{method:"PATCH",body:JSON.stringify(changes)});notice("Incident mis à jour.");await refresh();});};
 }
 const hist=await api("/api/incidents/"+id+"/history"),tbody=$("history-rows");tbody.replaceChildren();for(const e of hist){const tr=el("tr");for(const v of [date(e.created_at),e.author,txt(e.action),txt(e.before_value),txt(e.after_value)])tr.append(el("td",v));tbody.append(tr);}
 if(scroll)$("detail-panel").scrollIntoView({behavior:"smooth",block:"start"});
}
function run(fn){notice();fn().catch(e=>notice(e.message,true));}
$("login-form").onsubmit=e=>{e.preventDefault();void run(async()=>{const f=Object.fromEntries(new FormData(e.target));const d=await api("/api/auth/login",{method:"POST",body:JSON.stringify(f)});state.token=d.access_token;sessionStorage.setItem("cloudguard_token",state.token);await boot();});};
$("logout").onclick=()=>logout("Vous êtes déconnecté.");
$("reload").onclick=()=>run(refresh);
$("filter-form").onsubmit=e=>{e.preventDefault();state.offset=0;void run(list);};
$("prev").onclick=()=>{state.offset=Math.max(0,state.offset-20);void run(list);};
$("next").onclick=()=>{state.offset+=20;void run(list);};
$("close-detail").onclick=()=>{state.selected=null;$("detail-panel").hidden=true;};
$("create-form").onsubmit=e=>{e.preventDefault();void run(async()=>{const body=Object.fromEntries(new FormData(e.target));body.service_id=Number(body.service_id);await api("/api/incidents",{method:"POST",body:JSON.stringify(body)});e.target.reset();$("filter-form").reset();state.offset=0;notice("Nouvel incident enregistré.");await refresh();});};

// CLOUDGUARD ML DASHBOARD
let mlRequest = 0;

function mlAllowed() {
  return state.phase === 2 && state.user !== null &&
    ["ADMIN", "SUPERVISOR"].includes(state.user.role);
}

function mlReset() {
  mlRequest += 1;
  $("ml-panel").hidden = true;
  $("ml-navigation").hidden = !mlAllowed();
  $("ml-toggle").textContent = "Analyse ML";
  $("ml-toggle").ariaExpanded = "false";
  $("ml-status").textContent = "";
  $("ml-metrics").replaceChildren();
  $("ml-rows").replaceChildren();
}

function mlMetricValue(data, key) {
  if (data === null || typeof data !== "object") return undefined;
  if (Object.hasOwn(data, key)) return data[key];
  for (const child of Object.values(data)) {
    const value = mlMetricValue(child, key);
    if (value !== undefined) return value;
  }
  return undefined;
}

function mlLogRows(data) {
  if (data === null || typeof data !== "object") return [];
  if (Object.hasOwn(data, "log_count") && Object.hasOwn(data, "is_synthetic")) return [data];
  return Object.values(data).flatMap(mlLogRows);
}

function mlCountRealLogs(stats) {
  const rows = mlLogRows(stats);
  if (!rows.length) return undefined;
  return rows.filter(row => row.is_synthetic === false)
    .reduce((sum, row) => sum + Number(row.log_count), 0);
}

function mlRenderMetrics(stats) {
  const values = [
    ["Logs réels enregistrés", mlCountRealLogs(stats)],
    ["Prédictions (ensemble)", mlMetricValue(stats, "total_predictions")],
    ["Prédictions signalées", mlMetricValue(stats, "anomaly_predictions")],
    ["Incidents ML associés", mlMetricValue(stats, "generated_incidents")],
  ];
  const metrics = $("ml-metrics");
  metrics.replaceChildren();
  for (const [label, value] of values) {
    const card = el("div", undefined, "metric");
    card.append(el("span", label), el("strong", value == null ? "—" : value));
    metrics.append(card);
  }
}

function mlPredictions(result) {
  if (Array.isArray(result)) return result;
  for (const key of ["predictions", "items", "results", "data"]) {
    if (Array.isArray(result?.[key])) return result[key];
  }
  throw Error("Format des prédictions ML non reconnu.");
}

function mlDecimal(value) {
  return value == null ? "—" : Number(value).toFixed(3);
}

function mlConfidence(value) {
  return value == null ? "—" : (100 * Number(value)).toFixed(1) + " %";
}

function mlRenderPredictions(rows) {
  const target = $("ml-rows");
  target.replaceChildren();
  for (const p of rows) {
    const tr = el("tr");
    const detection = p.is_anomaly ? "Signalée" : "Normale";
    const source = p.is_synthetic === true ? "Synthétique" : "Réelle";
    const detected = el("td");
    detected.append(el("span", detection, p.is_anomaly ? "chip HIGH" : "chip RESOLVED"));
    const priority = el("td");
    priority.append(el("span", txt(p.predicted_priority), "chip " + (p.predicted_priority ?? "")));
    tr.append(
      el("td", date(p.predicted_at)),
      el("td", p.service_name ?? "—"),
      el("td", (p.log_source ?? "—") + " · " + source),
      detected,
      el("td", mlDecimal(p.anomaly_score)),
      priority,
      el("td", mlConfidence(p.confidence)),
      el("td", p.recommended_technician_name ?? "Non proposé"),
      el("td", p.incident_id == null ? "Non lié" : "#" + p.incident_id)
    );
    target.append(tr);
  }
  if (!rows.length) {
    const tr = el("tr");
    const td = el("td", "Aucune prédiction disponible.");
    td.colSpan = 9;
    tr.append(td);
    target.append(tr);
  }
}

async function mlLoad() {
  if (!mlAllowed() || $("ml-panel").hidden) return;
  const request = ++mlRequest;
  $("ml-status").textContent = "Chargement des résultats ML…";
  $("ml-refresh").disabled = true;
  try {
    const [stats, predictions] = await Promise.all([
      api("/api/ml/stats"),
      api("/api/ml/predictions?limit=50&offset=0"),
    ]);
    if (request !== mlRequest) return;
    const rows = mlPredictions(predictions);
    mlRenderMetrics(stats);
    mlRenderPredictions(rows);
    $("ml-status").textContent = "Résultats actualisés · " + rows.length + " prédiction(s) affichée(s).";
  } catch (error) {
    if (request !== mlRequest) return;
    $("ml-metrics").replaceChildren();
    $("ml-rows").replaceChildren();
    $("ml-status").textContent = "Impossible de charger le ML : " + error.message;
  } finally {
    if (request === mlRequest) $("ml-refresh").disabled = false;
  }
}

$("ml-toggle").onclick = () => {
  if (!mlAllowed()) return;
  if (!$("ml-panel").hidden) {
    mlReset();
    return;
  }
  $("ml-panel").hidden = false;
  $("ml-toggle").textContent = "Fermer l'analyse ML";
  $("ml-toggle").ariaExpanded = "true";
  return mlLoad();
};

$("ml-refresh").onclick = mlLoad;

void run(boot);
