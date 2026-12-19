(() => {
  const api="/frozenserver2/_admin/api/";
  const bar=document.getElementById("workspace");
  // Keep editor shortcuts from acting on the page behind a modal.
  document.addEventListener("keydown", event=>{
    if (!event.target.closest?.("dialog[open]")) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==="s") event.preventDefault();
    event.stopImmediatePropagation();
  });
  let revision=Number(bar.dataset.revision), drafts=[];
  bar.innerHTML=`<style>
    #workspace {display:flex;align-items:center;gap:8px;padding:8px 3%;background:#112c42;color:white;flex-wrap:wrap;font:500 13px Inter,sans-serif}
    #workspace span {margin-right:auto}
    #workspace button,#workspace a {font:inherit;color:inherit;background:transparent;border:1px solid #ffffff60;border-radius:6px;padding:6px 10px;text-decoration:none;cursor:pointer}
    #workspace button:hover,#workspace a:hover {background:#ffffff22}
    #workspace button:disabled {opacity:.45;cursor:default}
    #workspace #publish {background:#a5f3e5;color:#123544;font-weight:700}
    #workspace dialog.history {width:min(620px,calc(100vw - 32px));max-height:min(78dvh,680px);padding:0;border:1px solid #dce6f0;border-radius:16px;background:#f6f9fc;color:#142d4b;box-shadow:0 24px 70px #071a3340,0 2px 8px #071a331f;overflow:hidden;font-family:Inter,"Segoe UI",sans-serif}
    #workspace dialog.history[open] {display:flex;flex-direction:column}
    #workspace dialog.history::backdrop {background:#00162999;backdrop-filter:blur(2px)}
    #workspace dialog.history > *+* {margin-top:0}
    #workspace dialog.history .history-head {flex:none;display:flex;align-items:flex-start;justify-content:space-between;gap:20px;padding:24px 26px 20px;background:#fff;border-bottom:1px solid #e1eaf3}
    #workspace dialog.history .history-title {flex:1;min-width:0}
    #workspace dialog.history h2 {margin:0;font-size:21px;font-weight:700;line-height:1.25;letter-spacing:-.01em;color:#12304c}
    #workspace dialog.history .history-note {margin-top:7px;max-width:48ch;font-size:13.5px;font-weight:400;line-height:1.55;color:#526987}
    #workspace dialog.history .history-close {flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:32px;padding:6px 12px;border:1px solid #c8d4e2;border-radius:8px;background:#fff;color:#274664;font:600 13px/1 Inter,"Segoe UI",sans-serif;white-space:nowrap;cursor:pointer}
    #workspace dialog.history .history-close:hover {background:#eef6ff;border-color:#9fc7e8;color:#12304c}
    #workspace dialog.history .history-close:focus-visible {outline:3px solid #56ccff;outline-offset:2px}
    #workspace dialog.history #rows {flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:grid;gap:8px;padding:14px}
    #workspace dialog.history .history-row {display:flex;align-items:center;justify-content:space-between;gap:16px;padding:11px 12px 11px 15px;border:1px solid #e0e9f3;border-radius:10px;background:#fff}
    #workspace dialog.history .history-row.current {border-color:#bfdcf3;background:#eef7ff}
    #workspace dialog.history .history-meta {display:grid;gap:3px;min-width:0}
    #workspace dialog.history .history-meta strong {font-size:13.5px;font-weight:600;line-height:1.4;overflow-wrap:anywhere}
    #workspace dialog.history .history-meta small {font-size:12.5px;font-weight:400;line-height:1.4;color:#5b718d}
    #workspace dialog.history .history-row button {flex:none;min-height:32px;padding:6px 12px;border:1px solid #b7cbe0;border-radius:7px;background:#fff;color:#12304c;font:600 12.5px/1 Inter,"Segoe UI",sans-serif;white-space:nowrap;cursor:pointer}
    #workspace dialog.history .history-row button:hover {background:#e7f3ff;border-color:#7fb5df}
    #workspace dialog.history .history-row button:focus-visible {outline:3px solid #56ccff;outline-offset:2px}
    #workspace dialog.history .history-row button:disabled {opacity:1;border-color:#b9d9f1;background:#dcefff;color:#104989;cursor:default}
    @media(max-width:480px) {
      #workspace dialog.history .history-head {padding:20px 18px 16px;gap:12px}
      #workspace dialog.history #rows {padding:10px}
      #workspace dialog.history .history-row {padding:10px 10px 10px 12px}
    }
  </style>
  <span role="status">Loading workspace…</span>
  <a href="/frozenserver2/" target="_blank" rel="noopener">Preview</a>
  <a id="liveSite" target="_blank" rel="noopener">Live site</a>
  <button id="versions">History</button><button id="discard" disabled>Discard drafts</button>
  <button id="publish" disabled>Publish drafts</button><button id="signout">Sign out</button>
  <dialog class="history" aria-labelledby="historyTitle">
    <div class="history-head">
      <div class="history-title">
        <h2 id="historyTitle">History</h2>
        <div class="history-note">Restore replaces all saved drafts and private plans. The live site stays unchanged until you publish.</div>
      </div>
      <button id="closeHistory" class="history-close" type="button">Close</button>
    </div>
    <div id="rows" role="list"></div>
  </dialog>`;
  const find=s=>bar.querySelector(s);
  find("#liveSite").href=bar.dataset.site+"/frozenserver2/";
  function status(info) {
    drafts=info.drafts;
    window.showMapTime?.(info.mapUpdated);
    find("span").textContent=drafts.length?"Private drafts · "+drafts.join(", "):"No pending drafts";
    find("#publish").disabled=find("#discard").disabled=!drafts.length;
  }
  window.workspaceFetch=async (url,opts={})=>{
    const post=opts.method==="POST";
    if (post) opts.headers={...opts.headers,"If-Match":String(revision),"X-Admin":"1"};
    try {
      const res=await fetch(url,opts);
      if (post && res.ok) {
        const info=await res.clone().json();
        if (info.revision) { revision=info.revision; status(info); }
      }
      if ([401,409].includes(res.status)) find("span").textContent=(await res.clone().json()).errors[0];
      return res;
    } catch {
      return Response.json({ok:false,errors:["Connection lost. Check the server and retry."]},{status:503});
    }
  };
  async function act(key,question,data={}) {
    const labels={publish:"Publish",discard:"Discard",restore:"Restore",logout:"Sign out"};
    const reload=key!=="publish";
    const warning=reload && ui.hasUnsavedChanges()?"\n\nYou will lose unsaved edits in this tab.":"";
    if (!await ui.confirm(question+warning,{title:labels[key],ok:labels[key],danger:reload})) return;
    const history=find("dialog");
    if (history.open) history.close();
    document.body.inert=true;
    try {
      const res=await workspaceFetch(api+key,{method:"POST",body:JSON.stringify(data)});
      if (!res.ok) return ui.alert((await res.json()).errors.join("\n"),{title:"Action failed",error:true});
      if (reload) {
        ui.reload({logout:"Signed out.",discard:"Drafts discarded.",restore:"Workspace restored."}[key]);
      } else ui.toast("Drafts published.",{kind:"ok"});
    } finally {
      document.body.inert=false;
    }
  }
  find("#publish").onclick=()=>act("publish","Publish all saved drafts? Unsaved edits are excluded.\n\n"+drafts.join(", "));
  find("#discard").onclick=()=>act("discard","Discard all saved drafts and reload?\n\n"+drafts.join(", "));
  find("#signout").onclick=()=>act("logout","Sign out of Frozen Server 2?");
  find("#closeHistory").onclick=()=>find("dialog").close();
  find("#versions").onclick=async ()=>{
    const res=await workspaceFetch(api+"history");
    if (!res.ok) return ui.toast("Could not load history.",{kind:"error"});
    find("#rows").replaceChildren();
    for (const row of await res.json()) {
      const p=document.createElement("div"), label=document.createElement("div"), title=document.createElement("strong"), date=document.createElement("small");
      p.className="history-row"+(row.id===revision?" current":"");
      p.setAttribute("role","listitem");
      label.className="history-meta";
      title.textContent="#"+row.id+" · "+row.action;
      date.textContent=new Date(row.saved).toLocaleString();
      label.append(title,date);
      const btn=document.createElement("button");
      btn.type="button";
      btn.textContent=row.id===revision?"Current":"Restore";
      btn.disabled=row.id===revision;
      if (row.id===revision) btn.setAttribute("aria-current","true");
      else btn.setAttribute("aria-label","Restore revision #"+row.id);
      btn.onclick=()=>act("restore","Replace your drafts and private plans with revision #"+row.id+" and reload?",{id:row.id});
      p.append(label,btn);
      find("#rows").append(p);
    }
    find("dialog").showModal();
  };
  workspaceFetch(api+"status").then(r=>r.json()).then(info=>{
    if (info.revision===revision) status(info);
    else find("span").textContent="Workspace changed. Reload before editing.";
  });
})();
