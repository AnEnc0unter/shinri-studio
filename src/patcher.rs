use crate::asar::AsarArchive;
use std::collections::HashMap;
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const MOD_CSS: &[u8] = include_bytes!("../assets/shinri-custom.css");
const MOD_JS: &[u8] = include_bytes!("../assets/shinri-custom.js");

const MAIN_RI_TARGET: &str = "function Ri(){d.app.isPackaged&&(Mi(),Ni(),setInterval(()=>{Ni()},ji))}";
const MAIN_IPC_TARGET: &str = "d.ipcMain.handle(`stApiGet`,(e,t)=>Yi(t))";
const MAIN_READY_TARGET: &str = "d.app.whenReady().then(async()=>{";
const MAIN_CLOSE_TARGET: &str = "d.ipcMain.on(`window-control`,(e,t)=>{switch(t){case`close`:pi({restoreAfterGame:!0});break;case`minimize`:H?.hide();break}})";
const MAIN_SPAWN_TARGET: &str = "let r=(0,v.spawn)(t.stubPath,t.args,{cwd:t.hostDir,env:t.env,detached:!0,stdio:`ignore`,windowsHide:!1});";
const MAIN_HIDE_TARGET: &str = "H.on(`hide`,()=>{H?.webContents.send(`hubWindowVisible`,!1)})";

const HTML_HEAD_TARGET: &str = "</head>";
const HTML_HEAD_PATCH: &str = r#"  <link rel="stylesheet" href="./shinri-custom.css">
  <script defer src="./shinri-custom.js"></script>
</head>"#;

const MAIN_HELPERS: &str = r#"
let scMediaPort=0,scMediaServer=null;
function scConfigPath(){return(0,m.join)(d.app.getPath("userData"),"shinri-custom.json")}
function scLibPath(){return(0,m.join)(d.app.getPath("userData"),"shinri-studio-library.json")}
function scReadJson(fp,fb){try{if((0,p.existsSync)(fp))return JSON.parse((0,p.readFileSync)(fp,"utf8"))}catch{}return fb}
function scWriteJson(fp,val){try{(0,p.writeFileSync)(fp,JSON.stringify(val,null,2),"utf8");return!0}catch{return!1}}
function scReadConfig(){return scReadJson(scConfigPath(),{blockAutoUpdate:!0})}
function scWriteConfig(e){return scWriteJson(scConfigPath(),e)}
function scReadLib(){return scReadJson(scLibPath(),{folder:"",items:[]})}
function scWriteLib(e){return scWriteJson(scLibPath(),e)}
function scMediaUrl(fp){return scMediaPort?`http://127.0.0.1:${scMediaPort}/media?p=${encodeURIComponent(fp)}`:_.pathToFileURL(fp).href}
function scMime(fp){let ext=(0,m.extname)(fp).toLowerCase();return({".mp4":"video/mp4",".m4v":"video/mp4",".webm":"video/webm",".mkv":"video/x-matroska",".mov":"video/quicktime",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".gif":"image/gif"})[ext]||"application/octet-stream"}
function scIsImage(fp){return[".png",".jpg",".jpeg",".webp",".gif"].includes((0,m.extname)(fp).toLowerCase())}
function scIsMedia(fp){return[".mp4",".m4v",".webm",".mkv",".mov",".png",".jpg",".jpeg",".webp",".gif"].includes((0,m.extname)(fp).toLowerCase())}
function scStartMediaServer(){
  if(scMediaServer)return Promise.resolve(scMediaPort);
  let http=require("node:http");
  return new Promise(resolve=>{
    let srv=http.createServer((req,res)=>{
      try{
        let u=new URL(req.url||"/","http://127.0.0.1");
        if(u.pathname!=="/media"){res.writeHead(404);res.end();return}
        let fp=u.searchParams.get("p")||"";
        if(!fp||!(0,p.existsSync)(fp)||!scIsMedia(fp)){res.writeHead(404);res.end();return}
        let st=(0,p.statSync)(fp),total=st.size,mime=scMime(fp),range=req.headers.range;
        let base={"Content-Type":mime,"Accept-Ranges":"bytes","Access-Control-Allow-Origin":"*","Cache-Control":scIsImage(fp)?"public, max-age=3600":"no-store"};
        if(range){
          let mt=/bytes=(\d*)-(\d*)/.exec(range);
          if(mt){
            let start=mt[1]?parseInt(mt[1],10):0,end=mt[2]?Math.min(total-1,parseInt(mt[2],10)):total-1;
            if(start>=total||start>end){res.writeHead(416,{"Content-Range":`bytes */${total}`});res.end();return}
            res.writeHead(206,{...base,"Content-Range":`bytes ${start}-${end}/${total}`,"Content-Length":end-start+1});
            let rs=(0,p.createReadStream)(fp,{start,end});
            res.on("close",()=>rs.destroy());
            rs.pipe(res);
            return;
          }
        }
        res.writeHead(200,{...base,"Content-Length":total});
        let rs=(0,p.createReadStream)(fp);
        res.on("close",()=>rs.destroy());
        rs.pipe(res);
      }catch{try{res.writeHead(500);res.end()}catch{}}
    });
    srv.listen(0,"127.0.0.1",()=>{scMediaServer=srv;scMediaPort=srv.address().port;resolve(scMediaPort)});
    srv.on("error",()=>resolve(0));
  });
}
function scScanFolder(dir){
  let found=[],skippedCount=0;
  if(!dir||!(0,p.existsSync)(dir))return{found,skippedCount};
  try{
    let entries=(0,p.readdirSync)(dir,{withFileTypes:!0});
    for(let ent of entries){
      let full=(0,m.join)(dir,ent.name);
      if(ent.isFile()&&scIsMedia(full)){
        let img=scIsImage(full);
        found.push({id:"file:"+full,title:(0,m.basename)(full,(0,m.extname)(full)),kind:img?"image":"video",badge:img?"IMG":"FILE",sub:"Из папки",mediaUrl:scMediaUrl(full),thumbUrl:img?scMediaUrl(full):"",removable:!1});
      }else if(ent.isDirectory()){
        let pj=(0,m.join)(full,"project.json");
        if(!(0,p.existsSync)(pj))continue;
        try{
          let meta=JSON.parse((0,p.readFileSync)(pj,"utf8")),tp=String(meta.type||"").toLowerCase(),fileRel=meta.file?String(meta.file):"";
          if(tp!=="video"||!fileRel){skippedCount++;continue}
          let mf=(0,m.join)(full,fileRel);
          if(!(0,p.existsSync)(mf)||!scIsMedia(mf)){skippedCount++;continue}
          let prevRel=meta.preview?String(meta.preview):"",pf=prevRel?(0,m.join)(full,prevRel):"",thumb=(pf&&(0,p.existsSync)(pf))?scMediaUrl(pf):"";
          found.push({id:"we:"+ent.name,title:meta.title||ent.name,kind:scIsImage(mf)?"image":"video",badge:"WE",sub:"Wallpaper Engine",mediaUrl:scMediaUrl(mf),thumbUrl:thumb,removable:!1});
        }catch{skippedCount++}
      }
    }
  }catch{}
  return{found,skippedCount};
}
function scBuildCatalog(){
  let lib=scReadLib(),items=[],seen=new Set;
  for(let it of Array.isArray(lib.items)?lib.items:[]){
    if(!it||!it.path||!(0,p.existsSync)(it.path))continue;
    let img=scIsImage(it.path);
    seen.add(it.id);
    items.push({id:it.id,title:it.title||(0,m.basename)(it.path),kind:img?"image":"video",badge:img?"IMG":"FILE",sub:"Добавлено вручную",mediaUrl:scMediaUrl(it.path),thumbUrl:img?scMediaUrl(it.path):"",removable:!0});
  }
  let scanned=scScanFolder(lib.folder);
  for(let it of scanned.found){if(!seen.has(it.id)){seen.add(it.id);items.push(it)}}
  return{folder:lib.folder||"",items,skippedCount:scanned.skippedCount};
}
function scDetectSteamWorkshop(){
  let cands=[];
  try{
    let out=v.execFileSync("reg.exe",["query","HKCU\\Software\\Valve\\Steam","/v","SteamPath"],{encoding:"utf8",windowsHide:!0,timeout:3e3});
    let mt=/SteamPath\s+REG_SZ\s+(.+)/i.exec(out);
    if(mt&&mt[1])cands.push(mt[1].trim().replace(/\//g,"\\"));
  }catch{}
  for(let p0 of["C:\\Program Files (x86)\\Steam","C:\\Program Files\\Steam","D:\\Steam","D:\\steam","E:\\Steam"])cands.push(p0);
  let roots=[];
  for(let st of cands){
    if(!st||!(0,p.existsSync)(st))continue;
    roots.push(st);
    let vdf=(0,m.join)(st,"steamapps","libraryfolders.vdf");
    if((0,p.existsSync)(vdf)){
      try{
        let txt=(0,p.readFileSync)(vdf,"utf8");
        for(let mt of txt.matchAll(/"path"\s+"([^"]+)"/g))roots.push(mt[1].replace(/\\\\/g,"\\"));
      }catch{}
    }
  }
  for(let r of roots){
    let ws=(0,m.join)(r,"steamapps","workshop","content","431960");
    if((0,p.existsSync)(ws))return ws;
  }
  return"";
}
"#;

const MAIN_RI_PATCH: &str = "function Ri(){let e=scReadConfig();if(e&&e.blockAutoUpdate!==!1)return;d.app.isPackaged&&(Mi(),Ni(),setInterval(()=>{Ni()},ji))}";

const MAIN_IPC_PATCH: &str = r#",d.ipcMain.handle("bpe:getCatalog",async()=>{await scStartMediaServer();return scBuildCatalog()}),d.ipcMain.handle("bpe:pickCustomMedia",async()=>{await scStartMediaServer();if(!H)return null;let res=await d.dialog.showOpenDialog(H,{title:"Выбор обоев",properties:["openFile"],filters:[{name:"Видео и изображения",extensions:["mp4","webm","mkv","mov","m4v","png","jpg","jpeg","webp","gif"]}]});if(!res||res.canceled||!res.filePaths[0])return null;let fp=res.filePaths[0],lib=scReadLib(),id="custom:"+Date.now(),title=(0,m.basename)(fp,(0,m.extname)(fp));lib.items=Array.isArray(lib.items)?lib.items.filter(x=>x.path!==fp):[];lib.items.unshift({id,title,path:fp});scWriteLib(lib);return{addedId:id,catalog:scBuildCatalog()}}),d.ipcMain.handle("bpe:pickWallpaperFolder",async()=>{await scStartMediaServer();if(!H)return scBuildCatalog();let res=await d.dialog.showOpenDialog(H,{title:"Выбор папки с обоями или Wallpaper Engine (431960)",properties:["openDirectory"]});if(!res||res.canceled||!res.filePaths[0])return scBuildCatalog();let lib=scReadLib();lib.folder=res.filePaths[0];scWriteLib(lib);return scBuildCatalog()}),d.ipcMain.handle("bpe:scanSteamWE",async()=>{await scStartMediaServer();let ws=scDetectSteamWorkshop();if(ws){let lib=scReadLib();lib.folder=ws;scWriteLib(lib)}return scBuildCatalog()}),d.ipcMain.handle("bpe:removeCustomItem",async(e,id)=>{await scStartMediaServer();let lib=scReadLib();lib.items=Array.isArray(lib.items)?lib.items.filter(x=>x.id!==id):[];scWriteLib(lib);return scBuildCatalog()}),d.ipcMain.handle("bpe:getCustomConfig",()=>scReadConfig()),d.ipcMain.handle("bpe:setCustomConfig",(e,t)=>{if(!t||typeof t!="object")return!1;return scWriteConfig(t)}),d.ipcMain.handle("bpe:applyWindowTweaks",(e,t)=>{if(!H||!t||typeof t!="object")return!1;try{H.setAlwaysOnTop(Boolean(t.alwaysOnTop));let op=Math.max(0.45,Math.min(1,(Number(t.windowOpacity)||100)/100));H.setOpacity(op);return!0}catch{return!1}}),d.ipcMain.handle("bpe:getSysStats",()=>{let tot=x.totalmem(),free=x.freemem(),pct=tot>0?Math.round(((tot-free)/tot)*100):0;return{ramUsedPct:pct,ramFreeGB:+(free/1073741824).toFixed(1),ramTotalGB:+(tot/1073741824).toFixed(1),gmodPid:ai.getPid()??null}}),d.ipcMain.handle("bpe:checkHubUpdateNow",async()=>{Mi();return await Ni()}),d.ipcMain.handle("bpe:trimMemory",async()=>{try{if(H){await H.webContents.session.clearCache();H.webContents.setBackgroundThrottling(!0)}return!0}catch{return!1}}),d.ipcMain.handle("bpe:getNetDiag",()=>{let ifaces=x.networkInterfaces(),vpn=[],virtualNics=[],lan=[];for(let[name,addrs]of Object.entries(ifaces)){let lo=name.toLowerCase();for(let a of addrs||[]){if(a.family!=="IPv4"||a.internal)continue;let item=`${name} (${a.address})`;if(/happ|xray|tun|tap|wintun|wireguard|vpn|warp/.test(lo)||a.address.startsWith("172.18.")||a.address.startsWith("172.19."))vpn.push(item);else if(/virtualbox|vmware|hyper-v|vethernet/.test(lo)||a.address.startsWith("169.254."))virtualNics.push(item);else lan.push(item)}}return{vpn,virtualNics,lan}}),d.app.commandLine.appendSwitch("js-flags","--max-old-space-size=256"),d.app.commandLine.appendSwitch("renderer-process-limit","1")"#;

const MAIN_HIDE_PATCH: &str = r#"H.on(`hide`,()=>{H?.webContents.send(`hubWindowVisible`,!1),H?.webContents.setBackgroundThrottling(!0),H?.webContents.session.clearCache().catch(()=>{})})"#;

const MAIN_CLOSE_PATCH: &str = r#"d.ipcMain.on(`window-control`,(e,t)=>{switch(t){case`close`:{if(scReadConfig().closeToTray){H?.hide();break}pi({restoreAfterGame:!0});break}case`minimize`:H?.hide();break}})"#;

const MAIN_SPAWN_PATCH: &str = r#"let scCfg=scReadConfig(),scNet=scCfg.gmodNetFix!==!1?["+rate","786432","+cl_cmdrate","66","+cl_updaterate","66","+net_maxroutable","1200","+net_splitpacket_maxrate","1048576","+cl_resend","2","+cl_timeout","60"]:[],scExtra=[...scNet,...(typeof scCfg.gmodLaunchArgs=="string"?scCfg.gmodLaunchArgs.trim().split(/\s+/).filter(Boolean):[])],r=(0,v.spawn)(t.stubPath,scExtra.length?[...t.args,...scExtra]:t.args,{cwd:t.hostDir,env:t.env,detached:!0,stdio:`ignore`,windowsHide:!1});if(scCfg.gmodHighPriority&&r.pid){try{v.execFile("powershell.exe",["-NoProfile","-Command",`(Get-Process -Id ${r.pid} -ErrorAction SilentlyContinue).PriorityClass = 'High'`],{windowsHide:!0},()=>{})}catch{}}"#;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TargetKind {
    Empty,
    Invalid(String),
    Clean,
    ModInstalled { has_backup: bool },
}

#[derive(Clone, Debug)]
pub struct TargetStatus {
    pub kind: TargetKind,
    pub hub_running: bool,
}

pub fn detect_hub_roots() -> Vec<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        candidates.push(PathBuf::from(&local_app).join("Programs").join("Shinri Hub"));
        candidates.push(PathBuf::from(&local_app).join("Shinri Hub"));
    }
    if let Ok(pf) = std::env::var("ProgramFiles") {
        candidates.push(PathBuf::from(&pf).join("Shinri Hub"));
    }
    if let Ok(pf86) = std::env::var("ProgramFiles(x86)") {
        candidates.push(PathBuf::from(&pf86).join("Shinri Hub"));
    }
    for drive in ["C", "D", "E", "F"] {
        candidates.push(PathBuf::from(format!("{drive}:\\Shinri Hub")));
        candidates.push(PathBuf::from(format!("{drive}:\\shinri\\Shinri Hub")));
        candidates.push(PathBuf::from(format!("{drive}:\\Games\\Shinri Hub")));
    }

    for reg_root in [
        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall",
        r"HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall",
        r"HKLM\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
    ] {
        if let Ok(out) = Command::new("reg.exe")
            .args(["query", reg_root, "/s", "/f", "Shinri Hub", "/d"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                let trimmed = line.trim();
                if trimmed.contains("REG_SZ") && (trimmed.contains("InstallLocation") || trimmed.contains("DisplayIcon")) {
                    if let Some((_, val)) = trimmed.split_once("REG_SZ") {
                        let cleaned = val.trim().trim_matches('"').split(',').next().unwrap_or("").trim();
                        let p = PathBuf::from(cleaned);
                        if p.is_file() {
                            if let Some(parent) = p.parent() {
                                candidates.push(parent.to_path_buf());
                            }
                        } else if p.is_dir() {
                            candidates.push(p);
                        }
                    }
                }
            }
        }
    }

    let mut out = Vec::new();
    for c in candidates {
        if is_valid_hub_root(&c) && !out.contains(&c) {
            out.push(c);
        }
    }
    out
}

pub fn is_valid_hub_root(root: &Path) -> bool {
    root.join("Shinri Hub.exe").is_file() && root.join("resources").join("app.asar").is_file()
}

pub fn is_hub_running() -> bool {
    Command::new("tasklist.exe")
        .args(["/FI", "IMAGENAME eq Shinri Hub.exe", "/NH"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_ascii_lowercase().contains("shinri hub.exe"))
        .unwrap_or(false)
}

pub fn close_hub_process() -> Result<(), String> {
    let status = Command::new("taskkill.exe")
        .args(["/IM", "Shinri Hub.exe", "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Не удалось запустить taskkill: {e}"))?;
    if !status.success() && is_hub_running() {
        return Err("Не удалось закрыть Shinri Hub.exe. Закройте его вручную.".to_string());
    }
    std::thread::sleep(std::time::Duration::from_millis(350));
    Ok(())
}

pub fn inspect_target(root: &Path) -> TargetStatus {
    let hub_running = is_hub_running();
    if root.as_os_str().is_empty() {
        return TargetStatus {
            kind: TargetKind::Empty,
            hub_running,
        };
    }
    if !root.exists() {
        return TargetStatus {
            kind: TargetKind::Invalid("Указанная папка не существует".to_string()),
            hub_running,
        };
    }
    if !root.join("Shinri Hub.exe").is_file() {
        return TargetStatus {
            kind: TargetKind::Invalid("В папке нет Shinri Hub.exe. Укажите именно корневую папку лаунчера.".to_string()),
            hub_running,
        };
    }
    let asar_path = root.join("resources").join("app.asar");
    if !asar_path.is_file() {
        return TargetStatus {
            kind: TargetKind::Invalid("Не найден файл resources\\app.asar".to_string()),
            hub_running,
        };
    }
    let bak_exists = root.join("resources").join("app.asar.bak").is_file();
    let installed = match AsarArchive::from_file(&asar_path) {
        Ok(arc) => arc.has_file("packages/renderer/dist/shinri-custom.js"),
        Err(_) => false,
    };
    let kind = if installed {
        TargetKind::ModInstalled {
            has_backup: bak_exists,
        }
    } else {
        TargetKind::Clean
    };
    TargetStatus { kind, hub_running }
}

pub fn install_mod(
    root: &Path,
    create_backup: bool,
    clean_userdata: bool,
    close_if_running: bool,
    log: &mut Vec<String>,
) -> Result<(), String> {
    install_mod_inner(root, create_backup, clean_userdata, true, close_if_running, log)
}

fn install_mod_inner(
    root: &Path,
    create_backup: bool,
    clean_userdata: bool,
    check_running: bool,
    close_if_running: bool,
    log: &mut Vec<String>,
) -> Result<(), String> {
    if !is_valid_hub_root(root) {
        return Err("Указана неверная корневая папка Shinri Hub".to_string());
    }

    if check_running && is_hub_running() {
        if close_if_running {
            log.push("Завершение запущенного Shinri Hub...".to_string());
            close_hub_process()?;
        } else {
            return Err("Shinri Hub сейчас запущен. Закройте его перед установкой.".to_string());
        }
    }

    let resources_dir = root.join("resources");
    let asar_path = resources_dir.join("app.asar");
    let backup_path = resources_dir.join("app.asar.bak");

    let source_path = if backup_path.is_file() {
        log.push("Найден чистый бэкап app.asar.bak — ставим мод на оригинал...".to_string());
        backup_path.clone()
    } else {
        let probe = AsarArchive::from_file(&asar_path)?;
        if probe.has_file("packages/renderer/dist/shinri-custom.js") {
            return Err("В app.asar уже установлен мод, но отсутствует app.asar.bak. Переустановите или проверьте файлы хаба.".to_string());
        }
        if create_backup {
            log.push("Создание резервной копии resources\\app.asar.bak...".to_string());
            fs::copy(&asar_path, &backup_path)
                .map_err(|e| format!("Ошибка создания бэкапа app.asar.bak: {e}"))?;
        }
        asar_path.clone()
    };

    log.push("Чтение структуры app.asar...".to_string());
    let archive = AsarArchive::from_file(&source_path)?;

    let main_bytes = archive.read_file_bytes("packages/main/dist/index.cjs")?;
    let mut main_code = String::from_utf8(main_bytes)
        .map_err(|_| "Файл packages/main/dist/index.cjs не является UTF-8".to_string())?;

    if !main_code.contains(MAIN_RI_TARGET)
        || !main_code.contains(MAIN_IPC_TARGET)
        || !main_code.contains(MAIN_READY_TARGET)
        || !main_code.contains(MAIN_CLOSE_TARGET)
        || !main_code.contains(MAIN_SPAWN_TARGET)
        || !main_code.contains(MAIN_HIDE_TARGET)
    {
        return Err("Версия Shinri Hub несовместима с патчем (не найдены якоря в index.cjs).".to_string());
    }

    let html_bytes = archive.read_file_bytes("packages/renderer/dist/index.html")?;
    let mut html_code = String::from_utf8(html_bytes)
        .map_err(|_| "Файл packages/renderer/dist/index.html не является UTF-8".to_string())?;

    if !html_code.contains(HTML_HEAD_TARGET) {
        return Err("Версия Shinri Hub несовместима с патчем (не найден CSS-якорь в index.html).".to_string());
    }

    log.push("Внедрение патча в main/index.cjs и renderer/index.html...".to_string());
    let ri_replacement = format!("{MAIN_HELPERS}{MAIN_RI_PATCH}");
    main_code = main_code.replacen(MAIN_RI_TARGET, &ri_replacement, 1);
    main_code = main_code.replacen(MAIN_IPC_TARGET, &format!("{MAIN_IPC_TARGET}{MAIN_IPC_PATCH}"), 1);
    main_code = main_code.replacen(
        MAIN_READY_TARGET,
        &format!("{MAIN_READY_TARGET}await scStartMediaServer(),"),
        1,
    );
    main_code = main_code.replacen(MAIN_CLOSE_TARGET, MAIN_CLOSE_PATCH, 1);
    main_code = main_code.replacen(MAIN_SPAWN_TARGET, MAIN_SPAWN_PATCH, 1);
    main_code = main_code.replacen(MAIN_HIDE_TARGET, MAIN_HIDE_PATCH, 1);

    html_code = html_code.replacen(HTML_HEAD_TARGET, HTML_HEAD_PATCH, 1);

    let mut overrides = HashMap::new();
    overrides.insert("packages/main/dist/index.cjs".to_string(), main_code.into_bytes());
    overrides.insert("packages/renderer/dist/index.html".to_string(), html_code.into_bytes());
    overrides.insert("packages/renderer/dist/shinri-custom.css".to_string(), MOD_CSS.to_vec());
    overrides.insert("packages/renderer/dist/shinri-custom.js".to_string(), MOD_JS.to_vec());

    log.push("Пересборка и проверка SHA256-хешей app.asar...".to_string());
    archive.repack_to_file(&asar_path, &overrides, &[])?;

    if clean_userdata {
        clear_mod_userdata(log);
    }

    log.push("Готово! Мод Shinri Studio успешно установлен.".to_string());
    Ok(())
}

pub fn uninstall_mod(root: &Path, close_if_running: bool, log: &mut Vec<String>) -> Result<(), String> {
    uninstall_mod_inner(root, true, close_if_running, log)
}

fn uninstall_mod_inner(
    root: &Path,
    check_running: bool,
    close_if_running: bool,
    log: &mut Vec<String>,
) -> Result<(), String> {
    if !is_valid_hub_root(root) {
        return Err("Указана неверная корневая папка Shinri Hub".to_string());
    }

    if check_running && is_hub_running() {
        if close_if_running {
            log.push("Завершение запущенного Shinri Hub...".to_string());
            close_hub_process()?;
        } else {
            return Err("Shinri Hub сейчас запущен. Закройте его перед удалением мода.".to_string());
        }
    }

    let resources_dir = root.join("resources");
    let asar_path = resources_dir.join("app.asar");
    let backup_path = resources_dir.join("app.asar.bak");

    if backup_path.is_file() {
        log.push("Восстановление оригинального app.asar из app.asar.bak...".to_string());
        fs::copy(&backup_path, &asar_path)
            .map_err(|e| format!("Ошибка восстановления app.asar: {e}"))?;
        let _ = fs::remove_file(&backup_path);
        log.push("Оригинальный Shinri Hub полностью восстановлен.".to_string());
        return Ok(());
    }

    Err("Не найден файл резервной копии resources\\app.asar.bak.".to_string())
}

fn clear_mod_userdata(log: &mut Vec<String>) {
    if let Ok(appdata) = std::env::var("APPDATA") {
        let base = PathBuf::from(appdata);
        for sub in ["st-hub", "Shinri Trial"] {
            let dir = base.join(sub);
            for name in ["shinri-custom.json", "shinri-studio-library.json"] {
                let p = dir.join(name);
                if p.is_file() && fs::remove_file(&p).is_ok() {
                    log.push(format!("Очищен прошлый профиль настроек мода ({sub}): {name}"));
                }
            }
        }
    }
}

pub fn launch_hub(root: &Path) -> Result<(), String> {
    let exe = root.join("Shinri Hub.exe");
    if !exe.is_file() {
        return Err("Не найден Shinri Hub.exe".to_string());
    }
    Command::new(exe)
        .spawn()
        .map_err(|e| format!("Не удалось запустить Shinri Hub: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn install_reinstall_and_uninstall_roundtrip() {
        let Ok(orig_str) = std::env::var("SHINRI_TEST_ORIG_ASAR") else {
            return;
        };
        let orig = PathBuf::from(orig_str);
        if !orig.is_file() {
            return;
        }
        let tmp_root = std::env::temp_dir().join("shinri_installer_test_hub");
        let res_dir = tmp_root.join("resources");
        let _ = fs::remove_dir_all(&tmp_root);
        fs::create_dir_all(&res_dir).unwrap();
        fs::write(tmp_root.join("Shinri Hub.exe"), b"stub").unwrap();
        fs::copy(&orig, res_dir.join("app.asar")).unwrap();

        let st1 = inspect_target(&tmp_root);
        assert_eq!(st1.kind, TargetKind::Clean);

        let mut logs = Vec::new();
        install_mod_inner(&tmp_root, true, false, false, false, &mut logs).unwrap();
        assert!(res_dir.join("app.asar.bak").is_file());

        let st2 = inspect_target(&tmp_root);
        assert_eq!(st2.kind, TargetKind::ModInstalled { has_backup: true });

        let patched = AsarArchive::from_file(&res_dir.join("app.asar")).unwrap();
        assert!(patched.has_file("packages/renderer/dist/shinri-custom.css"));
        assert!(patched.has_file("packages/renderer/dist/shinri-custom.js"));
        let main_js = String::from_utf8(patched.read_file_bytes("packages/main/dist/index.cjs").unwrap()).unwrap();
        assert!(main_js.contains("bpe:scanSteamWE"));
        assert!(main_js.contains("bpe:applyWindowTweaks"));
        assert!(main_js.contains("bpe:getSysStats"));
        assert!(main_js.contains("bpe:getNetDiag"));
        assert!(main_js.contains("gmodLaunchArgs"));
        assert!(main_js.contains("gmodNetFix"));
        assert!(main_js.contains("closeToTray"));
        assert!(!main_js.contains("monika-newtab"));

        let check_js_path = tmp_root.join("check_main.cjs");
        fs::write(&check_js_path, main_js.as_bytes()).unwrap();
        let node_status = Command::new("node")
            .args(["--check", check_js_path.to_str().unwrap()])
            .status()
            .unwrap();
        assert!(node_status.success());

        let mut logs2 = Vec::new();
        install_mod_inner(&tmp_root, true, false, false, false, &mut logs2).unwrap();

        let mut logs3 = Vec::new();
        uninstall_mod_inner(&tmp_root, false, false, &mut logs3).unwrap();
        let st3 = inspect_target(&tmp_root);
        assert_eq!(st3.kind, TargetKind::Clean);
        assert!(!res_dir.join("app.asar.bak").exists());

        let _ = fs::remove_dir_all(&tmp_root);
    }
}
