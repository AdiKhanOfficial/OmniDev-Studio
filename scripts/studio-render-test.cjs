const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'),
  fs = require('fs'),
  os = require('os');
const base = path.resolve(__dirname, process.env.TEST_ASAR || '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-render-'));
app.setPath('userData', tmp);
app.whenReady().then(async () => {
  try {
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: false,
        sandbox: false,
        webviewTag: true,
      },
    });
    const p = { name: 'Sample', id: 'test', path: tmp };
    const issues = [];
    win.webContents.on('console-message', (e, ...args) => {
      if (e.level === 'error' || args[0] === 3) issues.push(e.message || args[1]);
    });
    process.chdir(tmp);
    require('child_process').execFileSync('git', ['init', '-q'], { cwd: tmp });
    const workspace = require(base + '/src/main/workspace');
    workspace.setWorkspace(tmp);
    require(base + '/src/main/projects').getActive = () => p;
    require(base + '/src/main/workbench').install(() => win);
    ipcMain.handle('get-app-state', () => ({
      projects: [p],
      activeProject: p,
      settings: { tunnelType: 'local' },
      mcpUrl: 'http://127.0.0.1:1/mcp/fake',
    }));
    for (const k of [
      'preview-detect',
      'checkpoints-list',
      'db-discover',
      'get-plugins',
      'get-audit-log',
      'get-tool-policies',
      'get-tools-catalog',
    ])
      ipcMain.handle(k, () => []);
    await win.loadFile(path.resolve(base, 'src/renderer/index.html'));
    const js = (code) => win.webContents.executeJavaScript(code);
    await js(
      "window.fetch=async()=>({ok:true,json:async()=>({tree:[{name:'a.js',path:'a.js'}],content:'abc'})});loadFileTree()",
    );
    for (const w of [1033, 1322, 1920]) {
      win.setContentSize(w, w === 1033 ? 757 : 880);
      const results = await js(
        "(async()=>{const a=[];for(const k of ['Project','Search','Files','Source control','Review','Activity','Recovery','MCP access','Utilities','Terminal','Preferences','Welcome']){await desk.show(k);const e=document.querySelector('.wb-error');if(e.textContent)a.push(e.textContent);const b=document.querySelector('.wb-page');if(b.scrollWidth>b.clientWidth+1)a.push(k+' overflow')}document.querySelector('dialog').close();return a})()",
      );
      console.log(w, results);
      issues.push(...results);
      await new Promise((r) => setTimeout(r, 60));
    }
    console.log(
      await js(
        "(async()=>{await desk.open('a.js','a.js');cmEditor.setValue('keep');await desk.open('b.js','b.js');await desk.open('a.js','a.js');return [state.currentFile,cmEditor.getValue(),desk.dirty()]})()",
      ),
    );
    const extra = await js(`(async()=>{
 const errors=[];
 if(state.currentFile!=='a.js'||cmEditor.getValue()!=='keep'||!desk.dirty())errors.push('Tab state failed');
 const byId=id=>document.getElementById(id);
 byId('studio-home').click();
 if(!byId('screen-blank').classList.contains('active'))errors.push('Home');
 const x=byId('sidebar-panel').offsetLeft;
 byId('hub-recent').click();
 if(byId('sidebar-panel').offsetLeft!==x)errors.push('Recent sidebar');
 byId('recent-back').click();
 document.dispatchEvent(new KeyboardEvent('keydown',{key:'p',ctrlKey:true,bubbles:true}));
 if(document.querySelector('.wb-main h2')?.textContent!=='Files')errors.push('Shortcut');
 document.querySelector('dialog').close();
 for(const name of ['diff','qrcode','dompurify','marked','exceljs'])try{require(name)}catch(e){errors.push(name+': '+e.message)}
 return errors;
 })()`);
    issues.push(...extra);
    const terminal = await js(`(async()=>{
 await desk.show('Terminal');
 const input=document.querySelector('.wb-page input');input.value='echo WORKBENCH_TEST';
 input.nextSibling.click();
 for(let i=0;i<50;i++){
   await new Promise(r=>setTimeout(r,100));
   const out=document.querySelector('.wb-console').textContent;
   if(out.split('WORKBENCH_TEST').length>2)return true;
 }
 return false
 })()`);
    if (!terminal) issues.push('Shell test failed');
    require(base + '/src/main/workbench').stop();
    console.log('issues', issues.slice(0, 8));
    app.exit(issues.length ? 1 : 0);
  } catch (e) {
    console.error(e);
    app.exit(1);
  }
});
