import sys, subprocess, time
from playwright.sync_api import sync_playwright
root=sys.argv[1]
srv=subprocess.Popen([sys.executable,"-m","http.server","8765","-d",root],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
B="http://localhost:8765/"
errs=[]
try:
  with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page()
    pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.route("**/*", lambda r: r.abort() if ("gstatic" in r.request.url or "unpkg" in r.request.url) else r.continue_())
    def login(email,pw,role):
      pg.goto(B+"login.html"); pg.wait_for_timeout(800)
      pg.click(f'.role-option[data-role="{role}"]')
      pg.fill("#email",email); pg.fill("#password",pw); pg.click("#loginBtn"); pg.wait_for_timeout(1500)
    # admin crea producto
    login("admin@demo.cl","admin123","admin"); print("admin url:",pg.url)
    pg.click('[data-tab="products"]')
    pg.fill("#productCode","111"); pg.fill("#productName","Tornillo"); pg.fill("#productStock","10"); pg.fill("#productMinimum","3")
    pg.click("#saveProductBtn"); pg.wait_for_timeout(800); print("prod:",pg.inner_text("#productMessage"))
    pg.click("#logoutBtn"); pg.wait_for_timeout(800)
    # trabajador: salida y solicitud
    login("trabajador@demo.cl","worker123","worker"); print("worker url:",pg.url)
    print("moves card visible:",pg.is_visible("#metricMoves"))
    pg.fill("#movementCode","111"); pg.select_option("#movementType","salida"); pg.fill("#movementQuantity","8")
    pg.click("#saveMovement"); pg.wait_for_timeout(800); print("mov:",pg.inner_text("#movementMessage"))
    pg.click('[data-tab="products"]')
    pg.fill("#requestCode","222"); pg.fill("#requestName","Tuerca"); pg.click("#sendRequestBtn"); pg.wait_for_timeout(800)
    pg.fill("#requestCode","333"); pg.fill("#requestName","Clavo"); pg.click("#sendRequestBtn"); pg.wait_for_timeout(800)
    print("req:",pg.inner_text("#workerRequestMessage"))
    pg.click("#logoutBtn"); pg.wait_for_timeout(800)
    # admin aprueba una, rechaza otra
    login("admin@demo.cl","admin123","admin")
    pg.click('[data-tab="requests"]'); pg.wait_for_timeout(300)
    pg.click('[data-approve]'); pg.wait_for_timeout(800); print("approve:",pg.inner_text("#requestMessage"))
    pg.click('[data-reject]'); pg.wait_for_timeout(800); print("reject:",pg.inner_text("#requestMessage"))
    pg.click('[data-tab="history"]'); print("history:",pg.inner_text("#historyTable"))
    pg.click('[data-tab="products"]'); print("alerts:",pg.inner_text("#lowStockAlerts")); print("inv:",pg.inner_text("#productsTable"))
    print("device event:",pg.evaluate("JSON.parse(localStorage.getItem('iot_inventory_demo_data_v1')).device"))
    pg.click("#logoutBtn"); pg.wait_for_timeout(800)
    login("trabajador@demo.cl","worker123","worker"); pg.click('[data-tab="products"]')
    print("mis solicitudes:",pg.inner_text("#myRequestsTable"))
    pg.set_viewport_size({"width":390,"height":800}); pg.screenshot(path="captura_trabajador_celular.png",full_page=True)
    br.close()
finally:
  srv.terminate()
print("JS errors:",errs)
