(async()=>{
  "use strict";
  const config=window.FIREBASE_CONFIG||{}, currentPage=location.pathname.split("/").pop().toLowerCase();
  const demo=()=>{try{return JSON.parse(localStorage.getItem("iot_demo_session")||"null");}catch(e){return null;}};
  const start=async(user)=>{
    const isAdmin=user.role==="admin", correctPage=isAdmin?"admin.html":"worker.html";
    if(currentPage!==correctPage){location.replace(correctPage);return;}
    window.CURRENT_USER=user; window.DEMO_MODE=user.mode==="demo";
    document.body.classList.add(isAdmin?"role-admin":"role-worker");
    document.getElementById("loggedUser").textContent=`${user.name||user.email} · ${isAdmin?"Administrador":"Trabajador"}${window.DEMO_MODE?" · PRUEBA LOCAL":""}`;
    if(!isAdmin){document.querySelector("#productForm")?.closest(".panel")?.classList.add("hidden");document.getElementById("exportCsv")?.classList.add("hidden");document.querySelector('[data-tab="history"]')?.classList.add("hidden");document.querySelector('[data-tab="requests"]')?.classList.add("hidden");document.getElementById("metricMoves")?.closest(".card")?.classList.add("hidden");}
    document.getElementById("logoutBtn").addEventListener("click",async()=>{if(user.mode==="demo")localStorage.removeItem("iot_demo_session");if(user.auth){try{const {signOut}=await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");await signOut(user.auth);}catch(e){}}location.replace("login.html");});
    await import("./app.js");
  };
  const session=demo();
  if(session){await start(session);return;}
  const configured=!!(config.apiKey&&config.appId&&!String(config.apiKey).includes("PEGA_AQUI")&&!String(config.appId).includes("PEGA_AQUI"));
  if(configured){
    try{
      const {initializeApp}=await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js");const {getAuth,onAuthStateChanged,signOut}=await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");
      const auth=getAuth(initializeApp(config));onAuthStateChanged(auth,async user=>{
        if(!user){location.replace("login.html");return;}
        try{const token=await user.getIdToken(),response=await fetch(`${config.databaseURL}/users/${encodeURIComponent(user.uid)}.json?auth=${encodeURIComponent(token)}`);if(!response.ok)throw new Error("No se pudo validar el perfil.");const profile=await response.json();if(!profile||!["admin","worker"].includes(profile.role)){await signOut(auth);location.replace("login.html");return;}window.FIREBASE_AUTH_TOKEN=token;window.FIREBASE_GET_TOKEN=()=>user.getIdToken();await start({uid:user.uid,email:user.email||"",role:profile.role,name:profile.name||user.email||"",mode:"firebase",auth});}catch(e){console.error(e);location.replace("login.html");}
      });
      return;
    }catch(e){console.warn("Firebase Auth no disponible; revisa la sesión de prueba local.",e);}
  }
  location.replace("login.html");
})();
