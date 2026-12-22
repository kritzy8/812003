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
    #workspace #usage {overflow:auto;padding:18px;display:grid;gap:10px;font-variant-numeric:tabular-nums}
    #workspace #usage .history-row {flex-wrap:wrap;gap:5px 12px}
    #workspace #usage .history-row strong {color:#12304c}
    #workspace #usage h3 {font-size:14px;margin:8px 0 0}
    #workspace #usage .history-note {margin:0;max-width:none}
    #workspace #usage .usage-bar {display:flex;height:10px;border-radius:6px;overflow:hidden;background:#dce6f0}
    #workspace #usage button {background:white;color:#12304c;border:1px solid #b7cbe0;padding:9px 12px;font-weight:600}
    #workspace #usage button:hover {background:#eef6ff}
    #workspace #usage button.primary {background:#136d63;color:white;border-color:#136d63}
    #workspace #usage button.danger {color:#a22337;border-color:#e5b6be}
    #workspace #usage button:focus-visible {outline:3px solid #189bcc;outline-offset:2px}
    #workspace #usage .media-review {display:grid;gap:10px;min-width:0;overflow-wrap:anywhere}
    #workspace #usage .media-card {padding:14px;background:white;border:1px solid #dce6f0;border-radius:10px;display:grid;gap:8px;min-width:0}
    #workspace #usage .media-actions {display:flex;flex-wrap:wrap;gap:8px}
    #workspace #usage summary {cursor:pointer;line-height:1.5;font-weight:600}
    #workspace #usage .media-review small {color:#526987;line-height:1.5}
    #workspace #deploymentContent {overflow:auto;padding:18px;display:grid;gap:12px}
    #workspace #deploymentContent .history-note {margin:0;max-width:none}
    #workspace #deploymentContent .deployment-folder {display:grid;gap:8px;min-width:0;padding:14px;background:white;border:1px solid #dce6f0;border-radius:10px}
    #workspace #deploymentContent input {width:100%;box-sizing:border-box;padding:8px;border:1px solid #b7cbe0;border-radius:6px;background:#f6f9fc;color:#12304c;font:13px/1.5 Inter,sans-serif}
    #workspace #deploymentContent button {width:fit-content;background:white;color:#12304c;border:1px solid #b7cbe0;padding:9px 12px;font-weight:600}
    #workspace #deploymentContent button.primary {background:#136d63;color:white;border-color:#136d63}
    #workspace #deploymentContent .deployment-error {color:#a22337;overflow-wrap:anywhere}
    @media(max-width:480px) {
      #workspace dialog.history .history-head {padding:20px 18px 16px;gap:12px}
      #workspace dialog.history #rows {padding:10px}
      #workspace dialog.history .history-row {padding:10px 10px 10px 12px}
    }
  </style>
  <span role="status">Loading workspace…</span>
  <a href="/frozenserver2/" target="_blank" rel="noopener">Preview</a>
  <a id="liveSite" target="_blank" rel="noopener">Live site</a>
  <button id="versions">History</button><button id="showStorage">Storage</button><button id="showDeployment">Deployment</button><button id="discard" disabled>Discard drafts</button>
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
  </dialog>
  <dialog class="history" id="storageDialog" aria-labelledby="storageTitle">
    <div class="history-head">
      <div class="history-title"><h2 id="storageTitle">CMS storage</h2>
        <div class="history-note">Database usage across the live site, drafts and history. Backups and site files are separate.</div>
      </div>
      <button type="button" class="history-close">Close</button>
    </div>
    <div id="usage" aria-live="polite"></div>
  </dialog>
  <dialog class="history" id="deploymentDialog" aria-labelledby="deploymentTitle">
    <div class="history-head">
      <div class="history-title"><h2 id="deploymentTitle">Static site deployment</h2>
        <div class="history-note">Published CMS data and website files for uploading through FileZilla.</div></div>
      <button type="button" class="history-close">Close</button>
    </div>
    <div id="deploymentContent" aria-live="polite"></div>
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
      if (post && res.ok && res.headers.get("content-type")?.includes("application/json")) {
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
      } else {
        const info=await res.json();
        if (info.deployment?.error) ui.toast("Drafts published locally. Deployment export failed. Open Deployment to retry.",{kind:"error",ms:7000});
        else ui.toast(info.deployment?"Drafts published locally. FileZilla export ready.":"Drafts published.",{kind:"ok"});
      }
    } finally {
      document.body.inert=false;
    }
  }
  find("#publish").onclick=()=>act("publish","Publish all saved drafts? Unsaved edits are excluded.\n\n"+drafts.join(", "));
  find("#discard").onclick=()=>act("discard","Discard all saved drafts and reload?\n\n"+drafts.join(", "));
  find("#signout").onclick=()=>act("logout","Sign out of Frozen Server 2?");
  find("#closeHistory").onclick=()=>find("dialog").close();
  const deployment=find("#deploymentDialog"), deploymentContent=find("#deploymentContent");
  deployment.querySelector("button").onclick=()=>deployment.close();
  find("#showDeployment").onclick=()=>showDeployment();
  async function showDeployment(rebuild=false) {
    if (!deployment.open) deployment.showModal();
    deploymentContent.textContent=rebuild?"Building deployment export…":"Loading deployment status…";
    const response=await workspaceFetch(api+"deployment",rebuild?{method:"POST",body:"{}"}:{});
    if (!response.ok) {
      deploymentContent.textContent=(await response.json()).errors?.join("\n") || "Could not load deployment status.";
      return;
    }
    const info=await response.json();
    deploymentContent.replaceChildren();
    const add=(tag,text,cls="",parent=deploymentContent)=>{
      const el=document.createElement(tag); el.textContent=text; el.className=cls; parent.append(el); return el;
    };
    if (!info.enabled) {
      add("p","Static export is disabled for this CMS instance.","history-note");
      return;
    }
    if (info.error) add("p","Export failed. "+info.error,"deployment-error");
    const release=(title,value)=>{
      if (!value) return;
      const box=add("div","","deployment-folder");
      add("strong",title,"",box);
      const date=new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Bangkok"}).format(new Date(value.date));
      add("small",`${date} (Bangkok) · ${value.files.toLocaleString("en-US")} files · ${(value.bytes/1e6).toFixed(2)} MB · Revision #${value.revision}`,"history-note",box);
      const input=add("input","","",box);
      input.readOnly=true; input.value=value.folder; input.setAttribute("aria-label",title+" folder path");
      const copy=add("button","Copy folder path","",box);
      copy.onclick=async()=>{
        try { await navigator.clipboard.writeText(input.value); ui.toast("Folder path copied.",{kind:"ok"}); }
        catch { input.focus(); input.select(); ui.toast("Folder path selected. Press Ctrl+C to copy.",{kind:"info"}); }
      };
    };
    if (info.latest) release(info.error?"Last successful export":"Ready to upload",info.latest);
    else add("p","No successful export yet.","history-note");
    release("Previous export",info.previous);
    add("p","Paste the folder path into FileZilla's Local site field. Open the website's remote web root, then upload the frozenserver2 and webapp folders. Allow existing files in those folders to be overwritten.","history-note");
    add("p","Publishing automatically builds an export. Rebuild after frontend changes or to retry a failed export. The export uses the published version of the CMS.","history-note");
    const build=add("button","Rebuild deployment","primary");
    build.onclick=()=>showDeployment(true);
  }
  const storage=find("#storageDialog"), usage=find("#usage");
  storage.querySelector("button").onclick=()=>storage.close();
  find("#showStorage").onclick=()=>showStorage();
  async function showStorage(review=false) {
    usage.textContent="Measuring storage…";
    if (!storage.open) storage.showModal();
    const response=await workspaceFetch(api+"storage");
    if (!response.ok) {
      usage.textContent="Could not load storage. Close and try again.";
      return;
    }
    const {database,reusable,wal,history,media,privatePaths,categories}=await response.json();
    const mb=n=>(n/1e6).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+" MB";
    const count=n=>n.toLocaleString("en-US");
    const paths=categories.reduce((n,c)=>n+c.paths,0);
    const saved=categories.reduce((n,c)=>n+c.size,0)-media.size;
    usage.replaceChildren();
    const add=(tag,cls,text,parent=usage)=>{
      const el=document.createElement(tag);
      el.className=cls;
      el.textContent=text;
      parent.append(el);
      return el;
    };
    const row=(label,size)=>{
      const box=add("div","history-row",label);
      add("strong","",mb(size),box);
    };
    add("h3","","Database · "+mb(database));
    const meter=add("div","usage-bar","");
    meter.setAttribute("aria-hidden","true");
    for (const [size,color] of [[media.size,"#087c77"],[history.size,"#3876ba"]]) {
      const part=add("div","","",meter);
      part.style.cssText="background:"+color+";width:"+(size/database*100)+"%";
    }
    row("Media · "+count(media.entries)+" unique files",media.size);
    row("History · "+history.entries+" of 50 revisions",history.size);
    row("Indexes and database overhead",database-media.size-history.size-reusable);
    row("Space available for reuse",reusable);
    add("div","history-note","SQLite also has a temporary write log of "+mb(wal)+".");
    add("h3","","Media by URL · "+count(paths)+" total, "+count(privatePaths)+" private");
    for (const c of categories) row(c.label+" · "+count(c.paths)+" URLs",c.size);
    add("div","history-note","These totals count each URL separately. Sharing identical files saves "+mb(saved)+" of image data.");
    const section=add("div","media-review","");
    const button=(parent,label,cls,fn)=>{
      const btn=add("button",cls,label,parent);
      btn.type="button";
      btn.onclick=fn;
      return btn;
    };
    const note=(parent,text)=>add("div","history-note",text,parent);
    const actionUrl=(action,id)=>api+"media-"+action+"?id="+encodeURIComponent(id);
    const error=async res=>ui.alert((await res.json()).errors[0],{title:"Media review"});
    async function download(item,btn) {
      btn.disabled=true;
      try {
        const res=await workspaceFetch(actionUrl("export",item.id),{method:"POST"});
        if (!res.ok) return await error(res);
        const link=document.createElement("a");
        link.download=item.id.split("/").at(-1)+".fs2media";
        link.href=URL.createObjectURL(await res.blob());
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),60000);
        btn.textContent="Download again";
      } finally { btn.disabled=false; }
    }
    async function transfer(item,file,restore) {
      if (!file) return;
      if (!restore && ui.hasUnsavedChanges())
        return ui.alert("Save your edits before removing media.",{title:"Unsaved changes"});
      const title=restore?"Restore archived media?":"Remove media from the server?";
      const warning=restore?"These URLs will be public again. Existing files cannot be overwritten.":
        "Old links and open maps may stop working. Save edits in all tabs and keep this file somewhere safe. The server verifies the file and checks all saved references again before removal.";
      if (!await ui.confirm(item.id+"\n"+count(item.paths)+" URLs · "+file.name+"\n\n"+warning,
          {title,ok:restore?"Restore":"Verify and remove",danger:!restore})) return;
      const buttons=section.querySelectorAll("button");
      buttons.forEach(b=>b.disabled=true);
      const status=note(section,"Verifying archive…");
      try {
        const res=await workspaceFetch(actionUrl(restore?"restore":"remove",item.id),{method:"POST",body:file});
        if (!res.ok) return await error(res);
        const info=await res.json();
        if (storage.open) await showStorage(true);
        ui.toast(restore?"Public media restored.":info.compacted?"Media archived and database compacted.":"Media archived. SQLite can reuse the space.",{kind:"ok"});
      } finally {
        buttons.forEach(b=>b.disabled=false);
        status.remove();
      }
    }
    function card(item,restore) {
      const box=add("div","media-card","",section);
      const kind=item.tiles||item.cities?"Superseded map":"Unreferenced media";
      add("strong","",restore?"Archived · "+new Date(item.saved).toLocaleDateString():kind,box);
      add("small","",item.id,box);
      if (restore) note(box,count(item.paths)+" URLs · Select the original .fs2media file.");
      else {
        note(box,(item.tiles||item.cities?item.tiles+" tiles and "+item.cities+" city images":"1 URL")+
          " · "+mb(item.size)+" of images · "+mb(item.reclaim)+" reclaimable");
        note(box,"Download the archive, then select that saved file to verify and remove this group.");
      }
      const actions=add("div","media-actions","",box);
      const input=add("input","","",box);
      input.type="file";
      input.accept=".fs2media";
      input.hidden=true;
      input.onchange=()=>{ const file=input.files[0]; input.value=""; transfer(item,file,restore); };
      if (!restore) button(actions,"Download archive","primary",e=>download(item,e.currentTarget));
      button(actions,restore?"Choose file to restore":"Choose file to remove",restore?"primary":"danger",()=>input.click());
    }
    async function scan() {
      section.textContent="Checking saved references…";
      const res=await workspaceFetch(api+"media-usage");
      section.replaceChildren();
      if (!res.ok) {
        button(section,"Retry media scan","",scan);
        return error(res);
      }
      const {counts,held,shared,candidates,archives}=await res.json();
      add("h3","","Media review",section);
      note(section,Object.entries(counts).map(([label,n])=>label+" · "+count(n)).join("  /  "));
      note(section,count(shared)+" URLs share image data. History, plans, private uploads and bundled files are protected. External links and unsaved edits cannot be detected.");
      if (held.length) {
        const details=add("details","","",section);
        add("summary","","Protected groups without direct references",details);
        for (const group of held) note(details,group.id+" · "+group.paths+" · "+group.reason);
      }
      if (!candidates.length) note(section,"No media eligible for removal.");
      for (const item of candidates) card(item,false);
      for (const item of archives) card(item,true);
      button(section,"Scan again","",scan);
      usage.scrollTop=section.offsetTop-usage.offsetTop;
    }
    if (review) return scan();
    button(section,"Review and archive media","primary",scan);
    usage.scrollTop=0;
  }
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
