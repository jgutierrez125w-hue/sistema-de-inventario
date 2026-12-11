(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const config = window.FIREBASE_CONFIG || {};
  const configured = !!(config.apiKey && config.appId && !String(config.apiKey).includes("PEGA_AQUI") && !String(config.appId).includes("PEGA_AQUI"));
  let selectedRole = "admin", auth = null, firebaseReady = false;
  const demoUsersKey = "iot_demo_users_v1";
  const demoUsers = () => JSON.parse(localStorage.getItem(demoUsersKey) || JSON.stringify([
    {name:"Administrador de prueba",email:"admin@demo.cl",password:"admin123",role:"admin"},
    {name:"Trabajador de prueba",email:"trabajador@demo.cl",password:"worker123",role:"worker"}
  ]));
  const message = (text,type="info") => { $("authMessage").innerHTML = text ? `<div class="message ${type}">${text}</div>` : ""; };
  const roleLabel = role => role === "admin" ? "administrador" : "trabajador";
  const setRegisterMode = show => { $("loginForm").classList.toggle("hidden",show); $("forgotBtn").classList.toggle("hidden",show); $("showRegisterBtn").classList.toggle("hidden",show); $("registerForm").classList.toggle("hidden",!show); message(""); };
  const setModeNotice = () => { if (!firebaseReady) message("Modo de prueba local: los datos se guardan en este navegador, no en Firebase. Administrador: admin@demo.cl / admin123. Trabajador: trabajador@demo.cl / worker123.","info"); };
  (async()=>{
    if(configured){
      try {
        const {initializeApp}=await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js");
        const {getAuth}=await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");
        auth=getAuth(initializeApp(config)); firebaseReady=true;
      } catch(e){ console.warn("Firebase no disponible; se habilita modo de prueba local.",e); }
    }
    setModeNotice();
  })();
  document.querySelectorAll(".role-option").forEach(button=>button.addEventListener("click",()=>{selectedRole=button.dataset.role;document.querySelectorAll(".role-option").forEach(b=>b.classList.toggle("selected",b===button));$("loginBtn").textContent=`Ingresar como ${roleLabel(selectedRole)}`;}));
  $("showRegisterBtn").addEventListener("click",()=>setRegisterMode(true)); $("cancelRegisterBtn").addEventListener("click",()=>setRegisterMode(false));
  $("loginForm").addEventListener("submit",async event=>{
    event.preventDefault(); message(""); $("loginBtn").disabled=true;
    const email=$("email").value.trim().toLowerCase(), password=$("password").value;
    try {
      if(firebaseReady){
        try {
          const {signInWithEmailAndPassword,signOut}=await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");
          const credential=await signInWithEmailAndPassword(auth,email,password),token=await credential.user.getIdToken();
          const response=await fetch(`${config.databaseURL}/users/${encodeURIComponent(credential.user.uid)}.json?auth=${encodeURIComponent(token)}`);
          if(!response.ok) throw new Error("No se pudo comprobar el rol en Firebase.");
          const profile=await response.json();
          if(!profile?.role) {await signOut(auth);throw new Error("La cuenta no tiene un rol asignado. Solicita al administrador que la habilite.");}
          if(profile.role!==selectedRole){await signOut(auth);throw new Error(`Esta cuenta está registrada como ${roleLabel(profile.role)}. Selecciona el acceso correcto.`);}
          location.href=profile.role==="admin"?"admin.html":"worker.html"; return;
        } catch(error){ if(error.code?.startsWith("auth/") || error.message.includes("no tiene un rol") || error.message.includes("registrada")) throw error; console.warn("No se pudo conectar con Firebase; se usará la sesión local de prueba.",error); }
      }
      const user=demoUsers().find(u=>u.email.toLowerCase()===email && u.password===password);
      if(!user) throw new Error("Correo o contraseña incorrectos. En modo de prueba usa las cuentas indicadas en pantalla.");
      if(user.role!==selectedRole) throw new Error(`Esta cuenta es de ${roleLabel(user.role)}. Selecciona el acceso correcto.`);
      localStorage.setItem("iot_demo_session",JSON.stringify({uid:"demo_"+user.role,email:user.email,role:user.role,name:user.name,mode:"demo"}));
      location.href=user.role==="admin"?"admin.html":"worker.html";
    } catch(error){ const errors={"auth/invalid-credential":"El correo o la contraseña son incorrectos.","auth/user-not-found":"No existe una cuenta con ese correo.","auth/wrong-password":"La contraseña es incorrecta.","auth/too-many-requests":"Demasiados intentos. Intenta más tarde.","auth/invalid-email":"El correo electrónico no es válido."}; message(errors[error.code]||error.message||"No se pudo iniciar sesión.","error"); }
    finally{$("loginBtn").disabled=false;}
  });
  $("registerForm").addEventListener("submit",async event=>{
    event.preventDefault(); message(""); const name=$("registerName").value.trim(),email=$("registerEmail").value.trim().toLowerCase(),password=$("registerPassword").value;
    if(password!==$("registerPasswordConfirm").value){message("Las contraseñas no coinciden.","error");return;} if(password.length<6){message("La contraseña debe tener al menos 6 caracteres.","error");return;}
    $("registerBtn").disabled=true;
    try{
      if(firebaseReady){
        try{const {createUserWithEmailAndPassword}=await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");const credential=await createUserWithEmailAndPassword(auth,email,password),token=await credential.user.getIdToken();const res=await fetch(`${config.databaseURL}/users/${encodeURIComponent(credential.user.uid)}.json?auth=${encodeURIComponent(token)}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,email,role:"worker",createdAt:Date.now()})});if(!res.ok)throw new Error("La cuenta se creó, pero no se guardó el perfil en la base de datos.");location.href="worker.html";return;}catch(error){if(error.code?.startsWith("auth/")||error.message.includes("cuenta se creó"))throw error;}
      }
      const users=demoUsers(); if(users.some(u=>u.email.toLowerCase()===email))throw new Error("Ese correo ya está registrado."); users.push({name,email,password,role:"worker"});localStorage.setItem(demoUsersKey,JSON.stringify(users));message("Cuenta de trabajador creada en modo local. Ya puedes iniciar sesión.","ok");setRegisterMode(false);$("email").value=email;
    }catch(error){message(error.code==="auth/email-already-in-use"?"Ese correo ya tiene una cuenta.":error.message||"No se pudo crear la cuenta.","error");}finally{$("registerBtn").disabled=false;}
  });
  $("forgotBtn").addEventListener("click",async()=>{const email=$("email").value.trim();if(!email){message("Escribe tu correo electrónico primero.","info");$("email").focus();return;}if(!firebaseReady){message("La recuperación por correo requiere Firebase conectado y configurado. En modo local puedes crear otra cuenta de prueba.","error");return;}try{const {sendPasswordResetEmail}=await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");await sendPasswordResetEmail(auth,email);message("Firebase enviará un enlace para restablecer la contraseña. Revisa también spam.","ok");}catch(e){message("No se pudo enviar el correo. Revisa Firebase Authentication y la dirección ingresada.","error");}});
})();
