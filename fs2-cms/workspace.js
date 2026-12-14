(() => {
  const api="/frozenserver2/_admin/api/";
  const bar=document.getElementById("workspace");
  let revision=Number(bar.dataset.revision), drafts=[];
  bar.innerHTML=`<style>
    #workspace {display:flex;align-items:center;gap:8px;padding:8px 3%;background:#112c42;color:white;flex-wrap:wrap;font:500 13px Inter,sans-serif}
    #workspace span {margin-right:auto}
    #workspace button,#workspace a {font:inherit;color:inherit;background:transparent;border:1px solid #ffffff60;border-radius:6px;padding:6px 10px;text-decoration:none;cursor:pointer}
    #workspace button:hover,#workspace a:hover {background:#ffffff22}
    #workspace button:disabled {opacity:.45;cursor:default}
    #workspace #publish {background:#a5f3e5;color:#123544;font-weight:700}
    #workspace dialog {margin:auto;background:var(--surface,#fff);color:var(--ink,#123);width:min(620px,94vw);max-height:78vh;padding:24px;border:0;border-radius:12px}
    #workspace dialog::backdrop {background:#00162999}
    #workspace dialog button {border-color:currentColor}
    #workspace dialog p {display:flex;align-items:center;gap:12px;justify-content:space-between;padding:12px 0;border-bottom:1px solid #8884}
    #workspace dialog small {display:block;margin-top:4px}
  </style>
  <span role="status">Loading workspace…</span>
  <a href="/frozenserver2/" target="_blank" rel="noopener">Preview</a>
  <a id="liveSite" target="_blank" rel="noopener">Live site</a>
  <button id="versions">History</button><button id="discard" disabled>Discard drafts</button>
  <button id="publish" disabled>Publish drafts</button><button id="signout">Sign out</button>
  <dialog><button id="closeHistory" style="float:right">Close</button><h2>History</h2>
  Restore replaces all saved drafts and private plans. The live site stays unchanged until you publish.
  <div id="rows"></div></dialog>`;
  const find=s=>bar.querySelector(s);
  find("#liveSite").href=bar.dataset.site+"/frozenserver2/";
  function status(info) {
    drafts=info.drafts;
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
    if (!confirm(question)) return;
    const previous=revision;
    const res=await workspaceFetch(api+key,{method:"POST",body:JSON.stringify(data)});
    if (!res.ok) return alert((await res.json()).errors.join("\n"));
    if (key!=="publish") {
      // If an unsaved-changes prompt cancels the reload, this tab is stale.
      revision=previous;
      find("span").textContent="Reload to see the updated workspace.";
      location.reload();
    }
  }
  find("#publish").onclick=()=>act("publish","Publish all saved drafts? Unsaved edits are excluded.\n\n"+drafts.join(", "));
  find("#discard").onclick=()=>act("discard","Discard all saved drafts and reload?\n\n"+drafts.join(", "));
  find("#signout").onclick=()=>act("logout","Sign out of Frozen Server 2?");
  find("#closeHistory").onclick=()=>find("dialog").close();
  find("#versions").onclick=async ()=>{
    const res=await workspaceFetch(api+"history");
    if (!res.ok) return;
    find("#rows").replaceChildren();
    for (const row of await res.json()) {
      const p=document.createElement("p"), label=document.createElement("div");
      label.textContent="#"+row.id+" · "+row.action;
      const date=document.createElement("small");
      date.textContent=new Date(row.saved).toLocaleString();
      label.append(date);
      const btn=document.createElement("button");
      btn.textContent=row.id===revision?"Current":"Restore";
      btn.disabled=row.id===revision;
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
