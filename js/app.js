(() => {
  "use strict";
  const FIREBASE_URL = (window.FIREBASE_CONFIG?.databaseURL || "").replace(/\/$/, "");
  const $ = id => document.getElementById(id);
  let products = {}, movements = {}, pendingRequests = {}, scanner = null, scannerRunning = false, editingCode = null, lastScannedCode = "";

  const cleanCode = value => String(value || "").trim();
  const productKey = code => "c_" + encodeURIComponent(cleanCode(code)).replaceAll(".", "%2E").replaceAll("$", "%24").replaceAll("#", "%23").replaceAll("[", "%5B").replaceAll("]", "%5D").replaceAll("/", "%2F");
  const safe = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const money = value => "$" + Number(value || 0).toLocaleString("es-CL");
  const dateText = value => value ? new Date(value).toLocaleString("es-CL") : "—";
  const setMessage = (id, text, type="info") => { const note=window.DEMO_MODE && type==="ok" ? " (modo local: no se envió a Firebase)" : ""; $(id).innerHTML = text ? `<div class="message ${type}">${safe(text+note)}</div>` : ""; };

  const LOCAL_KEY = "iot_inventory_demo_data_v1";
  function localRoot(){ try{return JSON.parse(localStorage.getItem(LOCAL_KEY)||"{}");}catch(e){return {}; } }
  function localDb(path,method="GET",body=null){
    const root=localRoot(),parts=path.split("/").filter(Boolean);let node=root;
    if(method==="GET"){for(const part of parts){if(node==null)return null;node=node[part];}return node??null;}
    // PATCH en la raíz: escritura de varias rutas a la vez (igual que Firebase multi-path update)
    if(method==="PATCH" && parts.length===0){
      for(const [p,v] of Object.entries(body||{})){const ps=p.split("/").filter(Boolean);let n=root;for(let i=0;i<ps.length-1;i++){n[ps[i]]??={};n=n[ps[i]];}if(v===null)delete n[ps[ps.length-1]];else n[ps[ps.length-1]]=v;}
      localStorage.setItem(LOCAL_KEY,JSON.stringify(root));return body;
    }
    for(let i=0;i<parts.length-1;i++){node[parts[i]]??={};node=node[parts[i]];}
    const key=parts[parts.length-1];if(method==="DELETE")delete node[key];else{node[key]=body;}
    localStorage.setItem(LOCAL_KEY,JSON.stringify(root));return body;
  }
  async function db(path, method="GET", body=null) {
    if(window.DEMO_MODE || !FIREBASE_URL) return localDb(path,method,body);
    const separator=path.includes("?")?"&":"?";
    const currentToken=window.FIREBASE_GET_TOKEN?await window.FIREBASE_GET_TOKEN():window.FIREBASE_AUTH_TOKEN;
    const authQuery=currentToken?`${separator}auth=${encodeURIComponent(currentToken)}`:"";
    const response=await fetch(`${FIREBASE_URL}/${path?path+".json":".json"}${authQuery}`,{method,headers:{"Content-Type":"application/json"},body:body===null?undefined:JSON.stringify(body)});
    if(!response.ok)throw new Error(`Firebase respondió ${response.status}. Revisa conexión y reglas de la base de datos.`);
    return response.status===204?null:response.json();
  }
  function showConnectionMode(){
    const el=$("connectionStatus"); if(!el)return;
    if(window.DEMO_MODE || !FIREBASE_URL){el.textContent="● Modo de prueba local (sin Firebase)";el.style.color="#ffd18a";}
    else{el.textContent="● Firebase conectado";el.style.color="#b8f5d0";}
  }

  function updateDashboard() {
    const list = Object.values(products || {}), moves = Object.values(movements || {});
    $("metricProducts").textContent = list.length;
    $("metricStock").textContent = list.reduce((sum,p)=>sum+Number(p.stock||0),0);
    $("metricLow").textContent = list.filter(p=>Number(p.stock||0)<=Number(p.minimum||0)).length;
    $("metricMoves").textContent = moves.length;
  }
  function renderProducts() {
    const filter = $("productFilter").value.toLowerCase();
    const rows = Object.entries(products || {}).filter(([key,p]) => `${p.code||""} ${p.name||""} ${p.category||""}`.toLowerCase().includes(filter))
      .sort((a,b)=>String(a[1].name||"").localeCompare(String(b[1].name||"")));
    $("productsTable").innerHTML = rows.map(([key,p])=>{
      const stock=Number(p.stock||0), min=Number(p.minimum||0);
      const state=stock<=0?'<span class="pill out">Agotado</span>':stock<=min?'<span class="pill low">Stock bajo</span>':'<span class="pill ok">Disponible</span>';
      const actions = window.CURRENT_USER?.role === "admin" ? `<div class="actions"><button class="btn secondary small-btn" data-edit="${safe(key)}">Editar</button><button class="btn danger small-btn" data-delete="${safe(key)}">Eliminar</button></div>` : "Solo lectura";
      return `<tr><td>${safe(p.code)}</td><td><strong>${safe(p.name)}</strong><br><span class="muted">${safe(p.category||"Sin categoría")}</span></td><td>${stock}</td><td>${state}</td><td>${actions}</td></tr>`;
    }).join("");
    $("productsEmpty").classList.toggle("hidden",rows.length>0); updateDashboard();
  }
  function renderHistory() {
    const rows=Object.values(movements||{}).sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0));
    $("historyTable").innerHTML=rows.map(m=>`<tr><td>${safe(dateText(m.createdAt))}</td><td>${safe(m.code)}</td><td>${safe(m.name||"—")}</td><td><span class="pill ${m.type==="entrada"?"ok":"low"}">${safe(m.type)}</span></td><td>${Number(m.quantity||0)}</td><td>${safe(m.user||"—")}</td></tr>`).join("");
    $("historyEmpty").classList.toggle("hidden",rows.length>0); updateDashboard();
  }
  function renderLowStockAlerts() {
    if (!$("lowStockAlerts")) return;
    const low = Object.values(products || {}).filter(p => Number(p.stock||0) <= Number(p.minimum||0))
      .sort((a,b)=>Number(a.stock||0)-Number(b.stock||0));
    $("lowStockCount").textContent = `${low.length} alertas`;
    $("lowStockAlerts").innerHTML = low.length
      ? `<ul class="alert-list">${low.map(p=>`<li><strong>${safe(p.name)}</strong> — quedan <b>${Number(p.stock||0)}</b> unidades (mínimo: ${Number(p.minimum||0)}).</li>`).join("")}</ul>`
      : "No hay productos con stock bajo.";
    $("lowStockAlerts").classList.toggle("empty", low.length===0);
  }

  function renderRequests() {
    if (!$("requestsTable")) return;
    const entries = Object.entries(pendingRequests||{}).filter(([k,r])=>(r.status||"pending")==="pending").sort((a,b)=>Number(a[1].createdAt||0)-Number(b[1].createdAt||0));
    $("pendingCount").textContent = `${entries.length} pendientes`;
    $("requestsTable").innerHTML = entries.map(([key,r])=>`<tr>
      <td>${safe(dateText(r.createdAt))}</td><td>${safe(r.code)}</td>
      <td><strong>${safe(r.name)}</strong><br><span class="muted">${safe(r.category||"Sin categoría")}</span></td>
      <td>${Number(r.stock||0)}</td><td>${safe(r.requestedBy||"Trabajador")}</td>
      <td><div class="actions"><button class="btn small-btn" data-approve="${safe(key)}">Aprobar</button><button class="btn danger small-btn" data-reject="${safe(key)}">Rechazar</button></div></td>
    </tr>`).join("");
    $("requestsEmpty").classList.toggle("hidden",entries.length>0);
  }

  // Trabajador: ver el resultado de sus propias solicitudes
  function renderMyRequests() {
    if (!$("myRequestsTable")) return;
    const uid = window.CURRENT_USER?.uid;
    const label = {pending:'<span class="pill low">Pendiente</span>',approved:'<span class="pill ok">Aprobada</span>',rejected:'<span class="pill out">Rechazada</span>'};
    const rows = Object.values(pendingRequests||{}).filter(r=>r.requestedByUid===uid).sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0));
    $("myRequestsTable").innerHTML = rows.map(r=>`<tr><td>${safe(dateText(r.createdAt))}</td><td>${safe(r.code)}</td><td>${safe(r.name)}</td><td>${label[r.status||"pending"]||safe(r.status)}</td><td>${safe(r.reviewedBy||"—")}</td></tr>`).join("");
    $("myRequestsEmpty").classList.toggle("hidden", rows.length>0);
  }

  async function refreshData() {
    try {
      if(!window.DEMO_MODE && FIREBASE_URL){
        const [p,m,r]=await Promise.all([db("products"),window.CURRENT_USER?.role==="admin"?db("movements"):Promise.resolve({}),db("pendingProducts")]);
        products=p||{};movements=m||{};pendingRequests=r||{};
      } else {
        products=localDb("products")||{};movements=localDb("movements")||{};pendingRequests=localDb("pendingProducts")||{};
      }
      renderProducts();
      if(window.CURRENT_USER?.role==="admin"){renderHistory();renderRequests();renderLowStockAlerts();}
      showConnectionMode();
      renderMyRequests();
    }catch(error){
      // Con sesión de Firebase NO se cambia a modo local: así nunca se guarda en el navegador creyendo que fue a Firebase.
      console.error(error);
      const el=$("connectionStatus"); if(el){el.textContent="● Sin conexión con Firebase";el.style.color="#ffb4b4";}
      setMessage("scanMessage","No se pudo leer Firebase ("+(error.message||"error")+"). Revisa internet y reglas. Los cambios NO se están guardando.","error");
    }
  }
  function switchTab(name) {
    document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===name));
    document.querySelectorAll(".tab-content").forEach(s=>s.classList.toggle("hidden",s.id!==`tab-${name}`));
  }
  document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>switchTab(b.dataset.tab)));

  async function sendDeviceEvent(status,code,name) {
    try { await db("device/event","PUT",{id:String(Date.now()),status,code,name:name||"",createdAt:Date.now(),source:window.DEMO_MODE?"local":"web"}); }
    catch(error) { console.warn("No se pudo enviar evento al dispositivo:",error); }
  }
  async function findProduct(code) {
    code=cleanCode(code);
    if(!code){setMessage("scanMessage","Ingresa o escanea un código.","error");return;}
    $("movementCode").value=code; lastScannedCode=code;
    const found=Object.values(products).find(p=>cleanCode(p.code)===code);
    if(found){
      $("scanResult").classList.remove("hidden");
      $("scanResult").innerHTML=`<strong>Producto encontrado: ${safe(found.name)}</strong><br>Código: ${safe(found.code)}<br>Stock actual: ${Number(found.stock||0)}<br>Precio: ${money(found.price)}<br>Categoría: ${safe(found.category||"Sin categoría")}`;
      setMessage("scanMessage","Producto registrado en el inventario.","ok");
      await sendDeviceEvent("EXISTING",code,found.name);
    } else {
      $("scanResult").classList.remove("hidden");
      $("scanResult").innerHTML=`<strong>Producto no registrado</strong><br>Código leído: ${safe(code)}<br>Envía una solicitud para que el administrador lo revise.`;
      setMessage("scanMessage","Código nuevo. Completa la solicitud para que el administrador la revise.","info");
      await sendDeviceEvent("NEW",code,""); switchTab("products");
      if (window.CURRENT_USER?.role === "admin") { $("productCode").value=code; $("productName").focus(); }
      else if ($("requestCode")) { $("requestCode").value=code; $("requestName").focus(); }
    }
    $("manualCode").value=code;
  }
  $("searchCode").addEventListener("click",()=>findProduct($("manualCode").value));
  $("manualCode").addEventListener("keydown",e=>{if(e.key==="Enter")findProduct($("manualCode").value)});

  $("startScanner").addEventListener("click",async()=>{
    if(!window.isSecureContext && location.hostname!=="localhost"){
      setMessage("scanMessage","La cámara requiere HTTPS. Publica la página con Firebase Hosting y abre el enlace seguro.","error");return;
    }
    try {
      if(!window.Html5Qrcode)throw new Error("No se pudo cargar la biblioteca del escáner. Revisa tu conexión a internet.");
      if(!scanner)scanner=new Html5Qrcode("reader");
      await scanner.start({facingMode:"environment"},{fps:10,qrbox:{width:250,height:180}},decodedText=>{
        if(decodedText && decodedText!==lastScannedCode){
          lastScannedCode=decodedText;
          scanner.stop().then(()=>{scannerRunning=false;$("startScanner").disabled=false;$("stopScanner").disabled=true;findProduct(decodedText);})
            .catch(()=>findProduct(decodedText));
        }
      },()=>{});
      scannerRunning=true;$("startScanner").disabled=true;$("stopScanner").disabled=false;
      setMessage("scanMessage","Cámara activada. Apunta al código del producto.","ok");
    } catch(error) {setMessage("scanMessage",error.message||"No se pudo activar la cámara. Revisa los permisos del navegador.","error");}
  });
  $("stopScanner").addEventListener("click",async()=>{
    if(scanner&&scannerRunning){try{await scanner.stop();}catch(error){} scannerRunning=false;}
    $("startScanner").disabled=false;$("stopScanner").disabled=true;
  });

  if ($("productForm")) {
    $("productForm").addEventListener("submit",async e=>{
      e.preventDefault();
      if (window.CURRENT_USER?.role !== "admin") { setMessage("productMessage","Solo el administrador puede registrar o modificar productos.","error"); return; }
      const code=cleanCode($("productCode").value),name=cleanCode($("productName").value);
      if(!code||!name){setMessage("productMessage","Código y nombre son obligatorios.","error");return;}
      const duplicate=Object.entries(products).find(([key,p])=>cleanCode(p.code)===code && key!==editingCode);
      if(duplicate){setMessage("productMessage","Ese código ya está registrado.","error");return;}
      const existing=editingCode?products[editingCode]:null;
      const item={code,name,category:cleanCode($("productCategory").value),price:Number($("productPrice").value||0),
        stock:Number($("productStock").value||0),minimum:Number($("productMinimum").value||0),
        createdAt:existing?.createdAt||Date.now(),updatedAt:Date.now()};
      try {
        await db(`products/${productKey(code)}`,"PUT",item);
        if(editingCode&&editingCode!==productKey(code))await db(`products/${editingCode}`,"DELETE");
        await refreshData(); setMessage("productMessage",editingCode?"Producto actualizado correctamente.":"Producto registrado correctamente.","ok");
        if(!editingCode)await sendDeviceEvent("REGISTERED",code,name); resetProductForm();
      } catch(error){setMessage("productMessage",error.message,"error");}
    });
    function resetProductForm(){
      editingCode=null;$("productForm").reset();$("productPrice").value=0;$("productStock").value=0;$("productMinimum").value=5;
      $("productFormTitle").textContent="Registrar producto";$("saveProductBtn").textContent="Guardar producto";$("cancelEdit").classList.add("hidden");
    }
    $("cancelEdit").addEventListener("click",resetProductForm);
    $("productsTable").addEventListener("click",async e=>{
      if (window.CURRENT_USER?.role !== "admin") return;
      const edit=e.target.closest("[data-edit]"),del=e.target.closest("[data-delete]");
      if(edit){
        const key=edit.dataset.edit,p=products[key];if(!p)return;
        editingCode=key;$("productCode").value=p.code||"";$("productName").value=p.name||"";$("productCategory").value=p.category||"";
        $("productPrice").value=p.price||0;$("productStock").value=p.stock||0;$("productMinimum").value=p.minimum||0;
        $("productFormTitle").textContent="Editar producto";$("saveProductBtn").textContent="Actualizar producto";$("cancelEdit").classList.remove("hidden");
        window.scrollTo({top:0,behavior:"smooth"});
      }
      if(del){
        const key=del.dataset.delete,p=products[key];if(!p)return;
        if(confirm(`¿Eliminar el producto ${p.name}? Sus movimientos históricos se conservarán.`)){
          try{await db(`products/${key}`,"DELETE");await refreshData();setMessage("productMessage","Producto eliminado.","ok");}
          catch(error){setMessage("productMessage",error.message,"error");}
        }
      }
    });
  }
  $("productFilter").addEventListener("input",renderProducts);

  if ($("workerRequestForm")) {
    $("workerRequestForm").addEventListener("submit", async e => {
      e.preventDefault();
      const code=cleanCode($("requestCode").value), name=cleanCode($("requestName").value);
      const duplicate=Object.values(products||{}).some(p=>cleanCode(p.code)===code);
      const alreadyPending=Object.values(pendingRequests||{}).some(p=>cleanCode(p.code)===code && (p.status||"pending")==="pending");
      if(!code||!name){setMessage("workerRequestMessage","El código y el nombre son obligatorios.","error");return;}
      if(duplicate||alreadyPending){setMessage("workerRequestMessage",duplicate?"Ese producto ya está registrado.":"Ya existe una solicitud pendiente para ese código.","error");return;}
      const stock=Number($("requestStock").value), minimum=Number($("requestMinimum").value);
      if(!Number.isInteger(stock)||stock<0||!Number.isInteger(minimum)||minimum<0){setMessage("workerRequestMessage","Las cantidades deben ser números enteros iguales o mayores que cero.","error");return;}
      const requestKey="r_"+Date.now()+"_"+Math.random().toString(36).slice(2,7);
      const request={code,name,category:cleanCode($("requestCategory").value),price:Number($("requestPrice").value||0),stock,minimum,
        requestedBy:window.CURRENT_USER?.name||window.CURRENT_USER?.email||"Trabajador",
        requestedByUid:window.CURRENT_USER?.uid||"",createdAt:Date.now(),status:"pending"};
      try{
        await db(`pendingProducts/${requestKey}`,"PUT",request);
        $("workerRequestForm").reset(); $("requestStock").value=0; $("requestMinimum").value=5; $("requestPrice").value=0;
        setMessage("workerRequestMessage","Solicitud enviada. El producto se agregará al inventario cuando el administrador la apruebe.","ok");
      }catch(error){setMessage("workerRequestMessage",error.message,"error");}
    });
  }

  const reviewFields=(key,status)=>({[`pendingProducts/${key}/status`]:status,[`pendingProducts/${key}/reviewedBy`]:window.CURRENT_USER?.name||window.CURRENT_USER?.email||"Administrador",[`pendingProducts/${key}/reviewedAt`]:Date.now()});
  if ($("requestsTable")) {
    $("requestsTable").addEventListener("click", async e => {
      const approve=e.target.closest("[data-approve]"), reject=e.target.closest("[data-reject]");
      const key=approve?.dataset.approve || reject?.dataset.reject;
      if(!key || !pendingRequests[key]) return;
      const request=pendingRequests[key];
      try{
        if(approve){
          const duplicate=Object.values(products||{}).some(p=>cleanCode(p.code)===cleanCode(request.code));
          if(duplicate) throw new Error("Ya existe un producto con ese código. Revisa el inventario antes de aprobar.");
          const item={code:request.code,name:request.name,category:request.category||"",price:Number(request.price||0),
            stock:Number(request.stock||0),minimum:Number(request.minimum||0),createdAt:Date.now(),approvedAt:Date.now(),
            approvedBy:window.CURRENT_USER?.name||window.CURRENT_USER?.email||"Administrador"};
          // Se guarda el producto y se marca la solicitud como aprobada en una sola operación
          await db("","PATCH",{[`products/${productKey(request.code)}`]:item,...reviewFields(key,"approved")});
          await sendDeviceEvent("REGISTERED",request.code,request.name);
          setMessage("requestMessage",`Producto "${request.name}" aprobado y guardado en el inventario.`,"ok");
        } else {
          // La solicitud no se borra: queda como "rechazada" para que el trabajador vea el resultado
          await db("","PATCH",reviewFields(key,"rejected"));
          setMessage("requestMessage",`Solicitud de "${request.name}" rechazada.`,"info");
        }
        await refreshData();
      }catch(error){setMessage("requestMessage",error.message,"error");}
    });
  }

  $("saveMovement").addEventListener("click",async()=>{
    const code=cleanCode($("movementCode").value),type=$("movementType").value,quantity=Number($("movementQuantity").value);
    const p=Object.values(products).find(x=>cleanCode(x.code)===code);
    if(!p){setMessage("movementMessage","El código no corresponde a un producto registrado.","error");return;}
    if(!Number.isInteger(quantity)||quantity<1){setMessage("movementMessage","La cantidad debe ser un entero mayor que cero.","error");return;}
    $("saveMovement").disabled=true;
    try{
      // Se lee el stock actual desde la base de datos (no el de pantalla) para no pisar cambios de otro usuario
      const fresh=await db(`products/${productKey(code)}/stock`);
      const current=Number(fresh ?? p.stock ?? 0),next=type==="entrada"?current+quantity:current-quantity;
      if(next<0){setMessage("movementMessage",`Stock insuficiente. Disponible: ${current}.`,"error");return;}
      const now=Date.now(),moveKey=`m_${now}_${Math.random().toString(36).slice(2,6)}`;
      // Stock y movimiento se guardan juntos (operación atómica): o se guardan los dos o ninguno
      await db("","PATCH",{
        [`products/${productKey(code)}/stock`]:next,
        [`movements/${moveKey}`]:{code,name:p.name,type,quantity,stockBefore:current,stockAfter:next,
          user:window.CURRENT_USER?.name || window.CURRENT_USER?.email || cleanCode($("movementUser").value),
          userUid:window.CURRENT_USER?.uid||"",createdAt:now}
      });
      await sendDeviceEvent(type==="entrada"?"ENTRADA":"SALIDA",code,p.name);await refreshData();
      setMessage("movementMessage",`${type==="entrada"?"Entrada":"Salida"} registrada. Nuevo stock: ${next}.`,"ok");$("movementQuantity").value=1;
    }catch(error){setMessage("movementMessage",error.message,"error");}
    finally{$("saveMovement").disabled=false;}
  });
  if ($("exportCsv")) $("exportCsv").addEventListener("click",()=>{
    if (window.CURRENT_USER?.role !== "admin") return;
    const rows=[["Fecha","Código","Producto","Tipo","Cantidad","Stock anterior","Stock nuevo","Responsable"]];
    Object.values(movements||{}).sort((a,b)=>Number(a.createdAt||0)-Number(b.createdAt||0)).forEach(m=>rows.push([dateText(m.createdAt),m.code,m.name,m.type,m.quantity,m.stockBefore,m.stockAfter,m.user]));
    const csv=rows.map(row=>row.map(v=>`"${String(v??"").replaceAll('"','""')}"`).join(";")).join("\r\n");
    const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8;"}),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="historial_inventario.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });

  if (window.CURRENT_USER) $("movementUser").value = window.CURRENT_USER.name || window.CURRENT_USER.email;
  showConnectionMode(); refreshData(); setInterval(refreshData,10000);
})();
