'use strict';
const desk = (() => {
  const $ = (id) => document.getElementById(id);
  function node(t, txt, cls) {
    const el = document.createElement(t);
    if (txt != null) el.textContent = txt;
    if (cls) el.className = cls;
    return el;
  }
  const div = (...items) => {
    const el = node('div', null, 'wb-line');
    el.append(...items);
    return el;
  };
  const note = (t) => node('p', t, 'wb-note');
  const WB_NS = 'http://www.w3.org/2000/svg';
  function wbIcon(d, size = 16) {
    const s = document.createElementNS(WB_NS, 'svg');
    for (const [k, v] of Object.entries({
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    }))
      s.setAttribute(k, v);
    const p = document.createElementNS(WB_NS, 'path');
    p.setAttribute('d', d);
    s.append(p);
    return s;
  }
  const wbBox = (cls, ...items) => {
    const el = node('div', null, cls);
    el.append(...items.filter((x) => x !== null && x !== undefined && x !== ''));
    return el;
  };
  const wbField = (label, el) => wbBox('wb-field', node('span', label, 'wb-label'), el);
  function wbSplit(p) {
    const parts = String(p).replaceAll('\\', '/').replace(/\/$/, '').split('/');
    const name = parts.pop();
    return [name || String(p), parts.join('/')];
  }
  function wbFile(path) {
    const [name, dir] = wbSplit(path);
    return [wbIcon(WB_ICONS.Files, 15), wbBox('wb-stack', node('strong', name), node('small', dir || '.'))];
  }
  const WB_ICONS = {
    Project: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    Files: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
    Search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
    'Source control': 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
    Activity: 'M22 12h-4l-3 9L9 3l-3 9H2',
    Review: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
    Recovery: 'M1 4v6h6M3.5 15a9 9 0 1 0 2.1-9.4L1 10',
    'MCP access': 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
    Terminal: 'M4 17l6-6-6-6M12 19h8',
    Utilities:
      'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z',
    Preferences: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
    Welcome: 'M3 10l9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 22V12h6v10',
    logo: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
    servers: 'M3 5h18v6H3zM3 13h18v6H3zM7 8h.01M7 16h.01',
    db: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
    bolt: 'M13 2L3 14h9l-1 8 10-12h-9z',
    pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
    play: 'M6 4l14 8-14 8z',
    info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
    swap: 'M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3',
    link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  };
  const WB_NAV = [
    ['Workspace', ['Project', 'Files', 'Search', 'Source control']],
    ['AI changes', ['Activity', 'Review', 'Recovery', 'MCP access']],
    ['Tools', ['Terminal', 'Utilities']],
    ['App', ['Preferences', 'Welcome']],
  ];
  const WB_SUB = {
    Project: 'Overview, quick actions and scripts for this workspace',
    Files: 'Find, create and manage workspace files',
    Search: 'Find and replace literal text across the workspace',
    'Source control': 'Branches, changes and commits',
    Activity: 'Every MCP call and connection, newest first',
    Review: 'File edits made through MCP, waiting for you to keep or undo',
    Recovery: 'Compare a saved version with the current file, then restore it',
    'MCP access': 'Control what connected AI clients can do in this workspace',
    Terminal: 'Shells running in this workspace folder',
    Utilities: 'HTTP requests and JSON tools',
    Preferences: 'Appearance, desktop behaviour and keyboard shortcuts',
    Welcome: 'Set up a workspace your AI clients can work in',
  };
  const field = (hint, v = '', tag = 'input') => {
    const el = node(tag);
    el.placeholder = hint;
    el.setAttribute('aria-label', hint);
    el.value = v;
    return el;
  };
  const select = (items) => {
    const el = node('select');
    for (const item of items) el.add(new Option(item, item));
    return el;
  };
  const project = () => state.activeProject?.id;
  const call = (op, args = {}) => ipcRenderer.invoke('studio', { ...args, op, project: project() });
  const prefs = JSON.parse(localStorage.getItem('studio.prefs') || '{}');
  const persist = () => localStorage.setItem('studio.prefs', JSON.stringify(prefs));
  const modal = node('dialog', null, 'workbench'),
    nav = node('nav'),
    main = node('div', null, 'wb-main'),
    error = node('div', null, 'wb-error');
  const body = node('section');
  body.append(main, error);
  modal.append(nav, body);
  document.body.append(modal);
  let active = '',
    timer,
    current,
    hubStats,
    sideEditor,
    sideFile,
    openSeq = 0;
  const docs = new Map(),
    sessions = new Map(),
    sqlHistory = [],
    profiles = new Map();
  function fail(e) {
    const msg = e.message || String(e);
    if (modal.open) error.textContent = msg;
    else showToast(msg);
  }
  function btn(t, fn, cls) {
    const b = node('button', t, cls);
    b.type = 'button';
    b.onclick = async (e) => {
      e.stopPropagation();
      error.textContent = '';
      try {
        await fn(e);
      } catch (err) {
        fail(err);
      }
    };
    return b;
  }
  function close() {
    modal.close();
  }
  modal.onclose = () => {
    if (modal.open) return;
    clearInterval(timer);
    main.replaceChildren();
    active = '';
  };
  function pre(value) {
    const p = node('pre');
    p.textContent = value || 'No output';
    return p;
  }
  function diff(value) {
    const box = node('pre', null, 'wb-diff');
    for (const line of value.split('\n').slice(0, 3000))
      box.append(
        node('span', line + '\n', line.startsWith('+') ? 'plus' : line.startsWith('-') ? 'minus' : ''),
      );
    return box;
  }
  function check(label, value, fn) {
    const input = node('input');
    input.type = 'checkbox';
    input.checked = value;
    input.onchange = () => Promise.resolve(fn(input.checked)).catch(fail);
    const l = node('label');
    l.append(input, ' ' + label);
    return l;
  }
  function download(name, value) {
    const link = node('a');
    link.download = name;
    link.href = URL.createObjectURL(new Blob([value]));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }
  async function show(key, ...args) {
    clearInterval(timer);
    error.textContent = '';
    active = key;
    main.replaceChildren();
    nav.replaceChildren();
    nav.append(
      wbBox(
        'wb-brand',
        wbBox('wb-logo', wbIcon(WB_ICONS.logo, 16)),
        wbBox('wb-stack', node('strong', 'OmniDev Studio'), node('small', 'Developer tools')),
      ),
    );
    for (const [group, names] of WB_NAV) {
      nav.append(node('span', group, 'wb-group'));
      for (const name of names) {
        if (!pages[name]) continue;
        const b = btn('', () => show(name), name === key ? 'selected' : '');
        b.append(wbIcon(WB_ICONS[name] || WB_ICONS.Files), node('span', name));
        if (name === key) b.setAttribute('aria-current', 'page');
        nav.append(b);
      }
    }
    const page = node('div', null, 'wb-page wb-p-' + key.toLowerCase().replace(/[^a-z]+/g, '-'));
    main.append(
      div(wbBox('wb-title', node('h2', key), node('p', WB_SUB[key] || '', 'wb-sub')), btn('Close  ×', close)),
      page,
    );
    if (!modal.open) modal.showModal();
    try {
      if (!project() && !['Preferences', 'Utilities', 'Welcome'].includes(key))
        throw Error('Open a workspace first');
      await pages[key](page, ...args);
    } catch (e) {
      fail(e);
    }
  }
  function dirty() {
    return [...docs.values()].some((d) => !d.isClean());
  }
  function leave() {
    return !dirty() || confirm('Discard unsaved changes in open files?');
  }
  function reset() {
    openSeq++;
    if (cmEditor) cmEditor.swapDoc(new CodeMirror.Doc(''));
    sideEditor?.setValue('');
    docs.clear();
    sessions.clear();
    profiles.clear();
    profile.length = 1;
    sqlHistory.length = 0;
    history.length = 1;
    rows = [];
    hints.replaceChildren();
    sql.value = '';
    sideFile = null;
    $('studio-side').hidden = true;
    if (modal.open) close();
    $('studio-info').replaceChildren();
    marks.clear();
    if (!project()) return;
    const id = project();
    Promise.all([call('inspect'), call('git', { action: 'summary' }).catch(() => null)])
      .then(([data, g]) => {
        if (project() !== id) return;
        hubStats = data;
        const branch = g?.branches.find((b) => b.startsWith('*'))?.slice(1);
        const summary = [
          ...data.types.slice(0, 3),
          branch && '⑂ ' + branch + ' · ' + g.status.length + ' changed',
          data.missing.length && data.missing.length + ' missing',
        ].filter(Boolean);
        $('studio-info').replaceChildren(...summary.map((t) => node('span', t)));
      })
      .catch(() => {});
  }
  function attach(path, name, doc) {
    cmEditor.swapDoc(doc);
    state.currentFile = path;
    const m = getEditorMode(name);
    sbEditorModeLabel.textContent = m.label;
    codeFileName.textContent = path.split(/[\\/]/).join('  ›  ');
    showScreen('screen-code-editor');
    renderEditorTab(path, name);
  }
  async function open(path, name) {
    if (!project()) return;
    const n = ++openSeq,
      id = project();
    if (/\.(png|jpe?g|gif|webp|pdf)$/i.test(path)) return show('Files', path);
    if (!docs.has(path)) {
      const res = await workspaceFetch('file?path=' + encodeURIComponent(path));
      const data = await res.json();
      if (n !== openSeq || id !== project()) return;
      if (!res.ok || data.error) throw Error(data.error || 'File unavailable');
      if (data.content?.includes('\0') || data.content?.includes('\ufffd'))
        throw Error('Binary or unsupported encoding');
      const d = new CodeMirror.Doc(data.content || '', getEditorMode(name).mode);
      d.studioVersion = data.version;
      d.markClean();
      docs.set(path, d);
      d.on('change', () => {
        const t = [...editorTabsRail.children].find((t) => t.dataset.tab === path);
        if (t) t.classList.toggle('dirty', !d.isClean());
      });
    }
    initCodeMirror();
    attach(path, name, docs.get(path));
  }
  function remove(path) {
    const d = docs.get(path);
    if (d && !d.isClean() && !confirm('Discard edits to ' + path + '?')) return false;
    docs.delete(path);
    if (state.currentFile === path) state.currentFile = null;
    return true;
  }
  async function split(f) {
    if (!f) {
      $('studio-side').hidden = true;
      sideFile = null;
      return;
    }
    const id = project(),
      s = docs.get(f)?.getValue() ?? (await call('file', { action: 'read', path: f }));
    if (id !== project()) return;
    close();
    sideFile = f;
    $('studio-side').hidden = false;
    if (!sideEditor)
      sideEditor = CodeMirror($('studio-side'), {
        readOnly: true,
        lineNumbers: true,
        theme: 'material-darker',
      });
    sideEditor.setOption('mode', getEditorMode(f).mode);
    sideEditor.setValue(s);
    sideEditor.refresh();
    cmEditor?.refresh();
  }
  async function files(page, f, mode) {
    if (f) {
      const raw = await call('file', { path: f, action: 'preview' }),
        ext = f.split('.').pop().toLowerCase();
      page.append(node('h3', f));
      if (ext === 'md') {
        const md = new TextDecoder().decode(Uint8Array.from(atob(raw), (x) => x.charCodeAt(0)));
        const el = node('article');
        el.innerHTML = require('dompurify').sanitize(require('marked').parse(md), {
          USE_PROFILES: { html: true },
          FORBID_TAGS: ['img', 'style', 'form', 'input', 'video', 'audio', 'source', 'link'],
          FORBID_ATTR: ['href', 'style', 'id', 'name', 'src', 'srcset'],
        });
        page.append(el);
      } else if (ext === 'pdf') {
        const view = node('iframe');
        view.setAttribute('sandbox', 'allow-same-origin');
        view.src = 'data:application/pdf;base64,' + raw;
        page.append(
          view,
          btn('Open in system viewer', () =>
            require('electron').shell.openPath(require('path').resolve(state.activeProject.path, f)),
          ),
        );
      } else if (/^(png|jpeg|jpg|gif|webp)$/.test(ext)) {
        const img = node('img');
        img.src = 'data:image/' + ext + ';base64,' + raw;
        page.append(img);
      }
      return;
    }
    const q = field('Search name or path'),
      list = node('div', null, 'wb-table'),
      chips = wbBox('wb-chips'),
      order = select(['Recently modified', 'Name']);
    let folder = '';
    const counts = new Map();
    for (const i of hubIndex) {
      const parts = i.path.replaceAll('\\', '/').split('/');
      if (parts.length > 1) counts.set(parts[0], (counts.get(parts[0]) || 0) + 1);
    }
    const tops = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([k]) => k);
    const drawChips = () =>
      chips.replaceChildren(
        ...['', ...tops].map((name) =>
          btn(
            name || 'All',
            () => {
              folder = name;
              drawChips();
              q.oninput();
            },
            'wb-pill' + (folder === name ? ' selected' : ''),
          ),
        ),
      );
    drawChips();
    order.onchange = () => q.oninput();
    page.append(
      div(
        wbBox('wb-search', wbIcon(WB_ICONS.Search, 15), q),
        order,
        btn('+ File', () => fileAction('new', '')),
        btn('+ Folder', () => fileAction('folder', '')),
      ),
      chips,
      list,
    );
    q.oninput = () => {
      list.replaceChildren(
        wbBox('wb-thead wb-files-row', node('span', 'Name'), node('span', 'Modified'), node('span', '')),
      );
      for (const item of hubIndex
        .filter(
          (i) =>
            i.path.toLowerCase().includes(q.value.toLowerCase()) &&
            (!folder || i.path.replaceAll('\\', '/').startsWith(folder + '/')),
        )
        .sort((a, b) =>
          order.selectedIndex ? a.path.localeCompare(b.path) : (b.modified || 0) - (a.modified || 0),
        )
        .slice(0, 100)) {
        const go = btn(
          '',
          () => {
            if (mode === 'split') return split(item.path);
            close();
            return open(item.path, item.name);
          },
          'wb-grow wb-file',
        );
        go.title = item.path;
        go.append(...wbFile(item.path));
        const more = btn('•••', () => menu(page, item.path, false), 'wb-icon-btn');
        more.setAttribute('aria-label', 'More actions for ' + item.path);
        list.append(
          wbBox(
            'wb-files-row',
            go,
            node('small', item.modified ? new Date(item.modified).toLocaleString() : ''),
            more,
          ),
        );
      }
      if (list.childElementCount === 1) list.append(note('No matching files.'));
    };
    q.onkeydown = (e) => {
      if (e.key === 'Enter') list.querySelector('.wb-file')?.click();
    };
    q.oninput();
    q.focus();
  }
  async function ask(label, value = '') {
    const d = node('dialog', null, 'workbench wb-ask'),
      v = field(label, value);
    d.append(
      node('h3', label),
      v,
      div(
        btn('Cancel', () => d.close()),
        btn('Continue', () => d.close('ok'), 'primary'),
      ),
    );
    document.body.append(d);
    v.onkeydown = (e) => {
      if (e.key === 'Enter') d.close('ok');
    };
    d.showModal();
    v.select();
    return new Promise((resolve) => {
      d.onclose = () => {
        d.remove();
        resolve(d.returnValue === 'ok' ? v.value : null);
      };
    });
  }
  async function fileAction(action, path, isDir = false, to) {
    const dest = ['new', 'folder', 'move', 'copy', 'zip', 'extract'].includes(action);
    if (dest && to === undefined)
      to = await ask(
        'Workspace-relative destination',
        ['new', 'folder'].includes(action)
          ? isDir
            ? path + '/'
            : ''
          : action === 'zip'
            ? path + '.zip'
            : action === 'extract'
              ? path.replace(/\.zip$/i, '')
              : path,
      );
    if (dest && !to) return;
    if (
      ['move', 'trash'].includes(action) &&
      [...docs.keys()].some((p) => p === path || p.startsWith(path + '/'))
    )
      throw Error('Close affected editor tabs first.');
    if (action === 'trash' && !confirm('Move ' + path + ' to the recycle bin?')) return;
    await call('file', { action, path: ['new', 'folder'].includes(action) ? to : path, to });
    if (action !== 'show') {
      await loadFileTree();
      close();
      showToast('Explorer updated');
    }
  }
  function menu(page, path, isDir) {
    page.replaceChildren(node('h3', path));
    for (const [k, t] of Object.entries({
      new: 'New file',
      folder: 'New folder',
      move: 'Rename / move',
      copy: 'Duplicate',
      show: 'Reveal in Explorer',
      zip: 'Compress to ZIP',
      extract: 'Extract ZIP',
      trash: 'Recycle',
    })) {
      if (k === 'extract' && !/\.zip$/i.test(path)) continue;
      page.append(btn(t, () => fileAction(k, path, isDir), k === 'trash' ? 'danger' : ''));
    }
    for (const [t, v] of [
      ['Copy relative path', path],
      ['Copy absolute path', require('path').resolve(state.activeProject.path, path)],
    ])
      page.append(
        btn(t, () => {
          require('electron').clipboard.writeText(v);
          close();
        }),
      );
    if (/\.(png|jpeg|jpg|gif|webp|pdf|md)$/i.test(path))
      page.append(btn('Preview', () => files(page, path)));
  }
  let marks = new Map(),
    gitTimer;
  function markGit() {
    clearTimeout(gitTimer);
    const id = project();
    gitTimer = setTimeout(async () => {
      const git = await call('git', { action: 'summary' }).catch(() => null);
      if (project() !== id) return;
      marks = new Map((git?.status || []).map((line) => [line.slice(3), line.slice(0, 2).trim()]));
      renderHubChanges(git ? git.status || [] : null);
      document
        .querySelectorAll('.tree-row[data-file]')
        .forEach((row) => (row.dataset.change = marks.get(row.dataset.file) || ''));
    }, 500);
  }
  function wire(row, item) {
    row.dataset.file = item.path.replaceAll('\\', '/');
    row.dataset.change = marks.get(row.dataset.file) || '';
    row.oncontextmenu = async (e) => {
      e.preventDefault();
      await show('Files');
      menu(main.lastChild, item.path, item.isDirectory);
    };
    row.draggable = true;
    row.ondragstart = (e) => e.dataTransfer.setData('application/x-omni-path', item.path);
    if (item.isDirectory) {
      row.ondragover = (e) => e.preventDefault();
      row.ondrop = (e) => {
        e.preventDefault();
        const p = e.dataTransfer.getData('application/x-omni-path');
        if (p && confirm('Move ' + p + ' into ' + item.name + '?'))
          fileAction('move', p, false, item.path + '/' + p.split(/[\\/]/).pop()).catch(fail);
      };
    }
  }

  async function search(page) {
    const matches = [];
    const q = field('Literal text'),
      v = field('Replace with'),
      list = node('div', null, 'wb-col'),
      info = note('Search UTF-8 files up to 1 MB each. Review before applying.');
    list.append(
      wbBox(
        'wb-empty',
        wbBox('wb-logo lg', wbIcon(WB_ICONS.Search, 22)),
        node('strong', 'Search the whole workspace'),
        note('Matching files appear here with a count for each. Open a file, or replace in one file at a time.'),
      ),
    );
    const run = async () => {
      if (!q.value) return;
      matches.length = 0;
      list.replaceChildren();
      const term = q.value,
        id = project();
      let scanned = 0,
        skipped = 0;
      for (const { path } of hubIndex) {
        if (id !== project() || !page.isConnected || term !== q.value) return;
        if (/(^|\/)(\.env|node_modules\/)|\.(jpg|png|zip|pdf|exe|db|sqlite)$/i.test(path)) {
          skipped++;
          continue;
        }
        let s;
        try {
          s = await call('file', { action: 'read', path });
        } catch {
          skipped++;
          continue;
        }
        const parts = s.split(term);
        scanned++;
        if (parts.length > 1) {
          matches.push({
            path,
            term,
            hash: require('crypto').createHash('sha256').update(s).digest('hex'),
          });
          const go = btn(
            '',
            () => {
              close();
              return open(path, path);
            },
            'wb-grow wb-file',
          );
          go.title = path;
          go.append(...wbFile(path), node('span', parts.length - 1 + ' matches', 'wb-chip'));
          const line = wbBox(
            'wb-row wb-card-row',
            go,
            btn('Replace in file', async () => {
              if (docs.has(path)) throw Error('Close the editor tab first');
              if (
                !confirm(
                  'Replace ' +
                    (parts.length - 1) +
                    ' occurrences of ' +
                    term +
                    ' with "' +
                    v.value +
                    '" in ' +
                    path +
                    '?',
                )
              )
                return;
              await call('file', { action: 'write', path, original: s, value: parts.join(v.value) });
              line.remove();
            }),
          );
          list.append(line);
        }
        info.textContent =
          scanned + ' scanned · ' + skipped + ' skipped · ' + list.childElementCount + ' matching files';
      }
    };
    q.onkeydown = (e) => {
      if (e.key === 'Enter') button.click();
    };
    const button = btn('Search', run, 'primary');
    const all = btn('Replace all', async () => {
      const files = matches.slice(),
        value = v.value,
        id = project();
      if (!files.length || files.some((m) => m.term !== q.value)) throw Error('Run search first');
      if (files.some((m) => docs.has(m.path))) throw Error('Close matching files before replacing');
      if (
        !confirm(
          'Replace all matches of "' +
            q.value +
            '" with "' +
            value +
            '" in ' +
            files.length +
            ' files? Individual backups will be saved.',
        )
      )
        return;
      let completed = 0;
      for (const f of files) {
        if (id !== project() || !page.isConnected) return;
        const original = await call('file', { action: 'read', path: f.path });
        if (require('crypto').createHash('sha256').update(original).digest('hex') !== f.hash)
          throw Error('Stopped because ' + f.path + ' changed. ' + completed + ' files updated.');
        await call('file', {
          action: 'write',
          path: f.path,
          original,
          value: original.split(f.term).join(value),
        });
        completed++;
      }
      info.textContent = completed + ' files updated.';
      matches.length = 0;
      list.replaceChildren();
    });
    button.onclick = async () => {
      all.disabled = button.disabled = true;
      try {
        await run();
      } catch (e) {
        fail(e);
      } finally {
        all.disabled = button.disabled = false;
      }
    };
    page.append(
      wbBox(
        'wb-card',
        div(wbBox('wb-search', wbIcon(WB_ICONS.Search, 15), q), button),
        div(wbBox('wb-search', wbIcon(WB_ICONS.swap, 15), v), all),
        info,
      ),
      list,
    );
    q.focus();
  }
  async function source(page) {
    const git = (action, args) => call('git', { action, ...args });
    const data = await git('status');
    const view = node('div'),
      branches = select(data.branches.map((b) => b.slice(1)));
    const act = async (action, args = {}) => {
      if (!confirm('Git ' + action + ' ' + (args.path || args.value || '') + '?')) return;
      if (['switch', 'pull', 'ours', 'theirs'].includes(action) && docs.size)
        throw Error('Close editor tabs before changing files');
      await git(action, args);
      await loadFileTree();
      return show('Source control');
    };
    branches.value = data.branches.find((x) => x[0] === '*')?.slice(1) || '';
    page.append(
      div(
        wbBox('wb-branch', wbIcon(WB_ICONS['Source control'], 13), node('span', branches.value || 'detached')),
        branches,
        btn('Switch', () => act('switch', { value: branches.value })),
        btn('New branch', async () => {
          const value = await ask('Branch name');
          if (value) await act('branch', { value });
        }),
        btn('↓ Pull', () => act('pull')),
        btn('↑ Push', () => act('push')),
      ),
    );
    const changes = wbBox(
      'wb-card wb-list',
      wbBox(
        'wb-card-head',
        wbBox('wb-line', node('strong', 'Changes'), node('span', String(data.status.length), 'wb-count')),
      ),
    );
    for (const line of data.status) {
      const path = line.slice(3),
        code = line.slice(0, 2);
      const kind = code === '??' ? 'new' : /U|AA|DD|D/.test(code) ? 'del' : 'mod';
      const go = btn(
        '',
        async () => view.replaceChildren(diff(await git('diff', { path, newFile: code === '??' }))),
        'wb-grow wb-file',
      );
      const [name, dir] = wbSplit(path);
      go.title = line;
      go.append(
        node('span', code === '??' ? 'U' : code.trim(), 'wb-badge ' + kind),
        wbBox('wb-stack', node('strong', name), node('small', dir || (code === '??' ? 'untracked' : '.'))),
      );
      const row = wbBox('wb-row', go);
      if (code[1] !== ' ') row.append(btn('Stage', () => act('stage', { path })));
      if (![' ', '?'].includes(code[0])) row.append(btn('Unstage', () => act('unstage', { path })));
      if (/U|AA|DD/.test(code))
        row.append(
          btn('Edit conflict', () => {
            close();
            return open(path, path);
          }),
        );
      if (/U|AA|DD/.test(code))
        for (const side of ['ours', 'theirs']) row.append(btn(side, () => act(side, { path })));
      changes.append(row);
    }
    if (!data.status.length) changes.append(note('Working tree clean.'));
    const message = field('Commit message');
    const timeline = wbBox('wb-timeline');
    for (const l of String(data.log || '')
      .split('\n')
      .filter((x) => x.trim())
      .slice(0, 30)) {
      const m = l.match(/^([0-9a-f]{6,40})\s+(.*)$/i);
      timeline.append(
        wbBox(
          'wb-commit',
          node('span', null, 'wb-node'),
          wbBox('wb-stack', node('span', m ? m[2] : l), m ? node('code', m[1], 'wb-hash') : null),
        ),
      );
    }
    if (!timeline.childElementCount) timeline.append(note('No commits yet.'));
    page.append(
      wbBox(
        'wb-split',
        changes,
        wbBox(
          'wb-col',
          wbBox(
            'wb-card',
            wbField('Commit message', message),
            btn(
              'Commit staged',
              () => message.value.trim() && act('commit', { value: message.value }),
              'primary',
            ),
          ),
          view,
          node('h3', 'Recent commits'),
          timeline,
        ),
      ),
    );
  }
  async function activity(page) {
    const data = await call('summary'),
      list = node('div', null, 'wb-table'),
      tabs = wbBox('wb-seg'),
      sessions = select(['All sessions', ...new Set(data.events.map((e) => e.session.slice(0, 8)))]);
    let tab = 'All';
    const drawTabs = () =>
      tabs.replaceChildren(
        ...['All', 'Tool calls', 'Failed', 'Connections'].map((t) =>
          btn(
            t,
            () => {
              tab = t;
              drawTabs();
              return draw();
            },
            t === tab ? 'selected' : '',
          ),
        ),
      );
    page.append(
      div(
        sessions,
        tabs,
        node('span', null, 'wb-spacer'),
        btn('↻ Refresh', () => show('Activity')),
        btn('Clear', async () => {
          if (!confirm('Clear all activity logs for this workspace?')) return;
          await call('clear-events');
          show('Activity');
        }, 'danger'),
        btn('Recovery', () => show('Recovery')),
      ),
      list,
    );
    const keep = (e) =>
      tab === 'All' ||
      (tab === 'Failed' && e.success === false) ||
      (tab === 'Tool calls' && e.ms != null) ||
      (tab === 'Connections' && e.ms == null);
    const draw = async () => {
      const a = await call('summary');
      if (!page.isConnected) return;
      list.replaceChildren(
        wbBox(
          'wb-thead wb-act-row',
          node('span', 'Time'),
          node('span', 'Client'),
          node('span', 'Tool'),
          node('span', 'Target'),
          node('span', 'Result'),
        ),
      );
      for (const e of a.events
        .filter((e) => (sessions.selectedIndex === 0 || e.session.startsWith(sessions.value)) && keep(e))
        .slice(0, 200)) {
        const time = node('small', new Date(e.at).toLocaleTimeString(), 'wb-mono');
        time.title = new Date(e.at).toLocaleString();
        const target = node('span', e.file || '', 'wb-mono wb-muted wb-ellipsis');
        target.title = e.file || '';
        list.append(
          wbBox(
            'wb-act-row',
            time,
            node('b', e.client),
            node('span', e.tool, 'wb-mono wb-strong wb-ellipsis'),
            target,
            e.ms == null
              ? node('span', 'connection', 'wb-muted')
              : e.success === false
                ? node('span', 'Failed · ' + e.ms + ' ms', 'wb-pill-bad')
                : node('span', '✓ ' + e.ms + ' ms', 'plus wb-mono'),
          ),
        );
      }
      if (list.childElementCount === 1) list.append(note('New MCP calls will appear here.'));
    };
    drawTabs();
    sessions.onchange = () => draw().catch(fail);
    await draw();
    if (page.isConnected) timer = setInterval(() => draw().catch(fail), 3500);
  }
  async function review(page) {
    const entries = await call('review'),
      pane = node('div'),
      list = node('div', null, 'wb-col');
    page.append(
      wbBox(
        'wb-callout',
        wbIcon(WB_ICONS.info, 15),
        node(
          'span',
          'Direct MCP file edits · latest 300 retained across workspaces · up to 8 MB each. Undo skips accepted changes and stops on conflicts.',
        ),
      ),
      pane,
      list,
    );
    const pending = entries.filter(r => !r.undone && !r.accepted);
    if (pending.length) {
      list.append(wbBox('wb-line', node('span', null, 'wb-spacer'),
        btn('Accept All (' + pending.length + ')', async () => {
          if (!confirm('Accept all ' + pending.length + ' pending changes?')) return;
          await call('review', { action: 'acceptAll' });
          show('Review');
        }, 'accent'),
      ));
    }
    const cards = new Map();
    for (const r of entries) {
      const run = async (action) => {
        if (action === 'diff') {
          pane.replaceChildren(diff(await call('review', { action, id: r.id })));
          pane.scrollIntoView();
          return;
        }
        if (action !== 'accept' && docs.size)
          throw Error('Close open editor tabs before restoring files.');
        if (
          action !== 'accept' &&
          !confirm(
            action === 'session'
              ? 'Undo all remaining tracked file edits in this session, including newly created files?'
              : 'Undo this edit to ' + r.file + '?',
          )
        )
          return;
        await call('review', { id: r.id, action });
        await loadFileTree();
        await show('Review');
      };
      let card = cards.get(r.session);
      if (!card) {
        const pending = entries.filter((x) => x.session === r.session && !x.undone && !x.accepted).length;
        card = wbBox(
          'wb-card wb-list',
          wbBox(
            'wb-card-head',
            wbBox(
              'wb-line',
              node('strong', 'Session'),
              node('code', r.session.slice(0, 8), 'wb-hash'),
              node('small', pending + ' pending', 'wb-muted'),
            ),
            pending ? btn('Undo pending edits', () => run('session'), 'danger') : null,
          ),
        );
        cards.set(r.session, card);
        list.append(card);
      }
      const go = btn('', () => run('diff'), 'wb-grow wb-file');
      const [name, dir] = wbSplit(r.file);
      go.title = r.file;
      go.append(
        node('span', String(r.kind || '?')[0].toUpperCase(), 'wb-badge mod'),
        wbBox('wb-stack', node('strong', name), node('small', dir || '.')),
      );
      const line = wbBox('wb-row', go, node('small', r.client + ' · ' + new Date(r.at).toLocaleString()));
      if (!r.undone && !r.accepted)
        line.append(
          btn('Accept', () => run('accept'), 'accent'),
          btn('Undo', () => run('undo')),
        );
      else line.append(node('span', r.undone ? 'Undone' : 'Accepted', 'wb-muted'));
      card.append(line);
    }
    if (!entries.length)
      list.append(note('No tracked changes yet. Older file snapshots are under Recovery.'));
  }
  async function recovery(page) {
    const rows = await call('changes'),
      view = wbBox('wb-compare'),
      filter = field('Filter backups'),
      list = wbBox('wb-backups');
    view.append(
      wbBox(
        'wb-empty',
        wbBox('wb-logo lg', wbIcon(WB_ICONS.Recovery, 22)),
        node('strong', 'Pick a backup to compare'),
        note('Compare a saved version with the current file. Restores replace the entire file.'),
      ),
    );
    page.append(
      wbBox(
        'wb-split-side',
        wbBox(
          'wb-col',
          div(
            wbBox('wb-search', wbIcon(WB_ICONS.Search, 14), filter),
            btn('Checkpoints', () => {
              close();
              activateRailPane('pane-checkpoints');
            }),
          ),
          list,
        ),
        view,
      ),
    );
    filter.oninput = () => {
      list.replaceChildren();
      for (const r of rows
        .filter((r) => r.path.toLowerCase().includes(filter.value.toLowerCase()))
        .slice(0, 200)) {
        const [name, dir] = wbSplit(r.path);
        const when = r.action + ' · ' + new Date(r.at).toLocaleString();
        const item = btn(
          '',
          async () => {
            list.querySelectorAll('.selected').forEach((x) => x.classList.remove('selected'));
            item.classList.add('selected');
            const d = await call('changes', { id: r.id });
            view.replaceChildren(
              wbBox(
                'wb-compare-head',
                wbBox('wb-stack wb-grow', node('strong', r.path), node('small', when + ' · compared with the file on disk')),
                btn(
                  'Restore this version',
                  async () => {
                    if (docs.size) throw Error('Close open files before restoring');
                    if (confirm('Restore ' + r.path + ' from this backup?')) {
                      await call('changes', { id: r.id, restore: true });
                      await loadFileTree();
                      await show('Recovery');
                    }
                  },
                  'primary',
                ),
              ),
              diff(d),
              node('p', 'Restoring replaces the entire file with the saved version.', 'wb-warn'),
            );
          },
          'wb-backup',
        );
        item.title = r.path;
        item.append(node('strong', name), node('small', (dir || '.') + ' · ' + when));
        list.append(item);
      }
      if (!list.childElementCount) list.append(note('No matching backups.'));
    };
    filter.oninput();
  }
  async function clients(page) {
    const a = await call('summary'),
      p = a.policy;
    let mode = p.mode;
    const seg = wbBox('wb-seg');
    const labels = { normal: 'Normal', readonly: 'Read-only', blocked: 'Blocked' };
    const drawSeg = () =>
      seg.replaceChildren(
        ...Object.keys(labels).map((m) =>
          btn(
            labels[m],
            () => {
              mode = m;
              drawSeg();
            },
            m === mode ? 'selected' : '',
          ),
        ),
      );
    drawSeg();
    const paths = field('Protected relative paths, one per line', p.protected.join('\n'), 'textarea');
    let auto = p.auto;
    const banner = wbBox(
      'wb-card wb-banner' + (a.paused ? ' paused' : ''),
      node('span', null, 'wb-pulse'),
      wbBox(
        'wb-stack wb-grow',
        node('strong', a.paused ? 'MCP paused' : 'MCP enabled'),
        node(
          'small',
          a.paused
            ? 'Resume to let connected clients call tools again'
            : 'Connected clients can call tools in line with the policy below',
        ),
      ),
      btn(a.paused ? 'Resume' : 'Pause', async () => {
        await call('pause', { value: !a.paused });
        await show('MCP access');
      }),
      btn(
        'Emergency stop',
        async () => {
          if (
            confirm(
              'Block new tool calls and cancel tracked jobs and terminals? Existing untracked processes may continue.',
            )
          ) {
            await call('stop');
            await show('MCP access');
          }
        },
        'danger solid',
      ),
    );
    const policy = wbBox(
      'wb-card',
      node('h3', 'Workspace policy'),
      seg,
      check('Checkpoint before first tracked file change each app session', auto, (x) => (auto = x)),
      wbField('Protected paths', paths),
      note(
        'Read-only allows read_file and get_file_info. Protected paths limit MCP to direct file tools. Desktop commands remain manual.',
      ),
      btn(
        'Save policy',
        async () => {
          await call('policy', { mode, protected: paths.value.split('\n'), auto });
          await show('MCP access');
        },
        'primary wb-start',
      ),
    );
    const name = field('Client name'),
      days = field('Days', '7'),
      scope = select(['readonly', 'normal']),
      secret = node('div', null, 'wb-col');
    const keys = wbBox(
      'wb-card',
      node('h3', 'Workspace client keys'),
      note('Normal follows your workspace permissions. The generated link grants access. Keep it private.'),
      wbField('Client name', name),
      wbBox('wb-grid2', wbField('Access', scope), wbField('Expires after (days)', days)),
      btn(
        'Create key',
        async () => {
          const url = await call('issue', { name: name.value, days: days.value, mode: scope.value });
          secret.replaceChildren(
            note('Copy this link now. It will not be shown again.'),
            div(
              btn('Copy link', () => require('electron').clipboard.writeText(url)),
              btn('Show QR', async () => {
                const img = node('img');
                img.src = await require('qrcode').toDataURL(url);
                secret.append(img);
              }),
              btn('Done', () => show('MCP access')),
            ),
          );
        },
        'accent wb-start',
      ),
      secret,
    );
    const list = wbBox('wb-list');
    for (const c of a.clients)
      list.append(
        wbBox(
          'wb-row',
          wbBox(
            'wb-stack wb-grow',
            node('strong', c.name),
            node(
              'small',
              c.mode +
                ' · ' +
                (c.requests || 0) +
                ' requests · ' +
                (c.online ? 'SSE online' : c.last ? 'Last ' + new Date(c.last).toLocaleString() : 'Unused') +
                ' · Expires ' +
                new Date(c.expires).toLocaleDateString(),
            ),
          ),
          btn(
            'Revoke',
            async () => {
              if (confirm('Revoke ' + c.name + '?')) {
                await call('revoke', { id: c.id });
                await show('MCP access');
              }
            },
            'danger',
          ),
        ),
      );
    keys.append(a.clients.length ? list : wbBox('wb-empty small', node('span', 'No client keys yet', 'wb-muted')));
    page.append(banner, wbBox('wb-grid2', policy, keys));
  }
  function terminal(page, id) {
    if (!sessions.size || id === 'new') {
      const key = crypto.randomUUID();
      sessions.set(key, { name: 'Shell ' + (sessions.size + 1), text: '' });
      id = key;
    }
    if (!sessions.has(id)) id = sessions.keys().next().value;
    const s = sessions.get(id),
      tabs = wbBox('wb-tabs'),
      output = pre(s.text || 'Run a command in ' + state.activeProject.path),
      input = field('Enter a command');
    for (const [k, t] of sessions) {
      const b = btn('', () => show('Terminal', k), 'wb-tab' + (k === id ? ' selected' : ''));
      b.append(node('span', null, 'wb-dot-live'), node('span', t.name));
      tabs.append(b);
    }
    const add = btn('+', () => show('Terminal', 'new'), 'wb-icon-btn wb-add');
    add.setAttribute('aria-label', 'New shell');
    const cwd = node('small', state.activeProject.path, 'wb-mono wb-muted wb-ellipsis wb-grow');
    tabs.append(
      add,
      cwd,
      btn('End shell', async () => {
        await call('terminal', { id, action: 'close' });
        sessions.delete(id);
        await show('Terminal');
      }),
    );
    output.className = 'wb-console';
    s.el = output;
    const run = btn(
      'Run',
      async () => {
        if (!input.value.trim()) return;
        s.text += '\n> ' + input.value + '\n';
        output.textContent = s.text;
        await call('terminal', { id, value: input.value });
        input.value = '';
        input.focus();
      },
      'primary',
    );
    s.commands ??= [];
    let cursor = s.commands.length;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') {
        s.commands.push(input.value);
        cursor = s.commands.length;
        run.click();
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        cursor = Math.min(s.commands.length, Math.max(0, cursor + (e.key === 'ArrowUp' ? -1 : 1)));
        input.value = s.commands[cursor] || '';
      }
    };
    page.append(
      tabs,
      wbBox('wb-term', output, wbBox('wb-prompt', node('span', '❯', 'wb-caret'), input, run)),
    );
    input.focus();
    output.scrollTop = output.scrollHeight;
  }
  ipcRenderer.on('studio-output', (_, m) => {
    const s = sessions.get(m.id);
    if (!s) return;
    s.text = (s.text + m.text).slice(-150000);
    s.el.textContent = s.text;
    s.el.scrollTop = s.el.scrollHeight;
  });
  async function overview(page) {
    const d = await call('inspect');
    const servers = await ipcRenderer.invoke('preview-detect').catch(() => null);
    const root = state.activeProject.path;
    const chips = wbBox('wb-chips');
    for (const t of d.types.length ? d.types : ['General workspace']) chips.append(node('span', t, 'wb-chip'));
    page.append(
      wbBox(
        'wb-card wb-hero',
        wbBox('wb-logo lg', wbIcon(WB_ICONS.Project, 22)),
        wbBox(
          'wb-stack wb-grow',
          wbBox('wb-line', node('strong', root.split(/[\\/]/).filter(Boolean).pop() || root, 'wb-hero-name'), chips),
          node('code', root, 'wb-mono wb-muted'),
        ),
        wbBox(
          'wb-status-list',
          node('span', d.env ? 'Environment file detected' : 'No root .env', 'wb-dot ' + (d.env ? 'ok' : 'warn')),
          node('span', d.db ? 'Database files detected' : 'No database files detected', 'wb-dot' + (d.db ? ' ok' : '')),
        ),
      ),
    );
    const tile = (title, sub, icon, fn) => {
      const b = btn('', fn, 'wb-tile');
      b.append(wbIcon(icon, 18), node('strong', title), node('small', sub));
      return b;
    };
    page.append(
      wbBox(
        'wb-grid4',
        tile('Local servers', 'Start and watch ports', WB_ICONS.servers, () => {
          close();
          activateRailPane('pane-preview');
        }),
        tile('Database', 'SQLite and MySQL', WB_ICONS.db, () => {
          close();
          activateRailPane('pane-db');
        }),
        tile('Automation', 'Triggers and jobs', WB_ICONS.bolt, () => {
          $('btn-rail-settings').click();
          document.querySelector('[data-settings-section="automation"]').click();
          close();
        }),
        tile('Edit .env', 'Environment values', WB_ICONS.pen, () => {
          close();
          return open('.env', '.env');
        }),
      ),
    );
    const links = wbBox('wb-links');
    for (const server of servers?.candidates || [])
      if (server.alive && server.port) {
        const b = btn(
          '',
          () => {
            close();
            activateRailPane('pane-preview');
            loadPreview(server.url);
          },
          'wb-link',
        );
        b.append(node('code', server.url), node('span', 'Open ↗'));
        links.append(b);
      }
    if (links.childElementCount) page.append(links);
    const run = async (cmd) => {
      if (confirm('Run ' + cmd + ' in this workspace?')) {
        await show('Terminal', 'new');
        const v = main.querySelector('input');
        v.value = cmd;
        v.nextSibling.click();
      }
    };
    page.append(wbBox('wb-section-head', node('h3', 'Development scripts'), node('small', 'from package.json')));
    const grid = wbBox('wb-grid3');
    for (const script of d.scripts)
      if (/^[\w:.-]+$/.test(script)) {
        const group = /^build/.test(script)
          ? 'Build'
          : /^test/.test(script)
            ? 'Test'
            : /^(start|dev|serve)/.test(script)
              ? 'Run'
              : 'Script';
        const play = btn('', () => run('npm run ' + script), 'wb-play');
        play.setAttribute('aria-label', 'Run ' + script);
        play.title = 'npm run ' + script;
        play.append(wbIcon(WB_ICONS.play, 12));
        grid.append(wbBox('wb-script', wbBox('wb-stack wb-grow', node('strong', script), node('small', group)), play));
      }
    page.append(grid.childElementCount ? grid : note('No npm scripts found.'));
    page.append(
      wbBox(
        'wb-section-head',
        node('h3', d.deps.length + ' dependencies · ' + d.missing.length + ' missing locally'),
        d.deps.length ? btn('Install dependencies', () => run('npm install')) : null,
      ),
      note(d.missing.join(', ') || 'No missing root packages detected.'),
    );
    page.append(pre(d.deps.join('\n') || 'No npm packages'));
  }

  function utilities(page) {
    const url = field('https://…'),
      method = select(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
      headers = field('JSON request headers', '{}', 'textarea'),
      input = field('JSON or request body', '', 'textarea'),
      out = pre('No output yet. Status and body show here after you send.');
    const send = btn(
      'Send',
      async () => {
        const u = new URL(url.value);
        if (!['https:', 'http:'].includes(u.protocol)) throw Error('HTTP or HTTPS only');
        if (method.value !== 'GET' && !confirm(method.value + ' ' + u.origin + u.pathname + '?'))
          return;
        out.textContent = 'Sending…';
        const res = await fetch(u, {
          method: method.value,
          headers: JSON.parse(headers.value),
          body: method.value === 'GET' ? undefined : input.value,
          redirect: 'error',
          credentials: 'omit',
          signal: AbortSignal.timeout(20000),
        });
        out.textContent =
          res.status + ' ' + res.statusText + '\n' + (await res.text()).slice(0, 300000);
      },
      'primary',
    );
    url.onkeydown = (e) => {
      if (e.key === 'Enter') send.click();
    };
    page.append(
      wbBox('wb-bar', method, url, send),
      wbBox(
        'wb-grid2 wb-fill',
        wbBox(
          'wb-col',
          wbField('Headers', headers),
          wbField('Body', input),
          div(
            btn('{ } Format JSON', () => (input.value = JSON.stringify(JSON.parse(input.value), null, 2))),
            btn('Minify', () => (input.value = JSON.stringify(JSON.parse(input.value)))),
            btn('Server log', () => {
              close();
              document.querySelector('[data-panel="tab-server-output"]').click();
            }),
          ),
        ),
        wbBox(
          'wb-col',
          wbBox(
            'wb-section-head',
            node('span', 'Response', 'wb-label'),
            btn('Copy', () => require('electron').clipboard.writeText(out.textContent), 'wb-ghost'),
          ),
          out,
        ),
      ),
    );
  }
  function layout() {
    document.body.classList.toggle('wb-top', !!prefs.top);
    document.body.classList.toggle('wb-hide', !!prefs.hide);
    document.body.classList.toggle('wb-focus', !!prefs.focus);
    document.body.classList.toggle('wb-right', !!prefs.right);
    if (prefs.width) $('sidebar-panel').style.width = Math.min(innerWidth * 0.45, prefs.width) + 'px';
    if (prefs.height) $('bottom-panel').style.height = Math.min(innerHeight * 0.6, prefs.height) + 'px';
    requestAnimationFrame(() => cmEditor?.refresh());
  }
  function toggle(k) {
    prefs[k] = !prefs[k];
    persist();
    layout();
  }
  const keys = { files: 'p', search: 'shift+f', focus: 'shift+z', sidebar: 'b', terminal: '\x60' };
  async function settings(page) {
    const info = await call('desktop');
    const current = document.documentElement.dataset.theme;
    const art = {
      midnight: ['#11111a', '#222234', '#a996ff'],
      graphite: ['#101216', '#1c2129', '#53e2bc'],
      ocean: ['#0d1b2a', '#1b3450', '#5fc8ff'],
      light: ['#ffffff', '#e0e0ee', '#6249bd'],
      oled: ['#000000', '#111617', '#60edc7'],
    };
    const swatches = wbBox('wb-swatches');
    for (const t of V2_THEMES) {
      const [bg, card, acc] = art[t] || ['#111', '#222', '#888'];
      const b = btn(
        '',
        () => {
          applyThemeV2(t);
          return show('Preferences');
        },
        'wb-swatch' + (t === current ? ' selected' : ''),
      );
      const sw = node('span', null, 'wb-swatch-art'),
        bar = node('i'),
        dot = node('b');
      sw.style.background = bg;
      bar.style.background = card;
      dot.style.background = acc;
      sw.append(bar, dot);
      b.append(sw, node('span', (typeof V2_THEME_LABELS === 'object' && V2_THEME_LABELS[t]) || t));
      if (t === current) b.setAttribute('aria-pressed', 'true');
      swatches.append(b);
    }
    const pill = (label, k) =>
      btn(
        label,
        () => {
          toggle(k);
          return show('Preferences');
        },
        'wb-pill' + (prefs[k] ? ' selected' : ''),
      );
    page.append(
      wbBox(
        'wb-card',
        node('h3', 'Appearance'),
        swatches,
        div(
          node('span', 'Layout', 'wb-label'),
          pill('Terminal on top', 'top'),
          pill('Right sidebar', 'right'),
          pill('Focus mode', 'focus'),
          node('span', null, 'wb-spacer'),
          btn('Reset layout', () => {
            for (const k of ['top', 'right', 'focus', 'hide', 'width', 'height']) delete prefs[k];
            $('sidebar-panel').style.width = '';
            $('bottom-panel').style.height = '';
            persist();
            layout();
            return show('Preferences');
          }),
        ),
      ),
    );
    const row = (el) => {
      el.classList.add('wb-switch-row');
      return el;
    };
    const desktop = wbBox(
      'wb-card',
      wbBox('wb-line wb-between', node('h3', 'Desktop'), node('span', info.version, 'wb-chip')),
      info.packaged ? row(check('Start with Windows', info.startup, (v) => call('startup', { value: v }))) : '',
      row(
        check('Notify when jobs finish', prefs.notify, (v) => {
          prefs.notify = v;
          persist();
          if (v) return call('notify');
        }),
      ),
      row(
        check('Check for updates at launch', prefs.updates, (v) => {
          prefs.updates = v;
          persist();
        }),
      ),
      div(
        btn(
          'Check for updates',
          async () => {
            let result = await call('updates');
            if (result.startsWith('Available') && confirm(result + '. Download?'))
              result = await call('updates', { download: true });
            error.textContent = result;
          },
          'accent',
        ),
        btn('Minimize to tray', () => {
          close();
          ipcRenderer.send('window-minimize-to-tray');
        }),
      ),
    );
    const shortcuts = wbBox('wb-card', node('h3', 'Shortcuts'));
    for (const [name, key] of Object.entries(keys)) {
      const value = prefs[name + 'Key'] || key;
      const kbd = wbBox('wb-kbd');
      const draw = (v) =>
        kbd.replaceChildren(
          ...['Ctrl', ...v.split('+').map((x) => (x === 'shift' ? 'Shift' : x.toUpperCase()))].map((x) =>
            node('span', x),
          ),
        );
      draw(value);
      const input = field('Key for ' + name, value);
      shortcuts.append(
        wbBox(
          'wb-short',
          node('span', name),
          kbd,
          input,
          btn('Save', () => {
            const value = input.value.toLowerCase().trim();
            if (
              !/^(shift\+)?[a-z0-9\x60]$/.test(value) ||
              ['s', 'k', 'c', 'v', 'x', 'a', 'z', 'y', 'w', 'r'].includes(value) ||
              Object.keys(keys).some((k) => k !== name && (prefs[k + 'Key'] || keys[k]) === value)
            )
              throw Error('Reserved or duplicate combination');
            prefs[name + 'Key'] = value;
            persist();
            draw(value);
            error.textContent = 'Saved';
          }),
        ),
      );
    }
    page.append(wbBox('wb-grid2', desktop, shortcuts));
  }
  function welcome(page) {
    const step = (n, icon, title, text, label, fn) =>
      wbBox(
        'wb-card wb-step',
        wbBox('wb-line wb-between', wbBox('wb-logo', wbIcon(icon, 18)), node('span', n, 'wb-step-n')),
        node('strong', title),
        note(text),
        btn(label, fn),
      );
    page.append(
      wbBox(
        'wb-hero-text',
        node('span', 'Getting started', 'wb-chip'),
        node('h3', 'Welcome to OmniDev Studio', 'wb-display'),
        note('Three steps to a workspace your AI clients can work in safely.'),
      ),
      wbBox(
        'wb-grid3',
        step(
          '01',
          WB_ICONS.Project,
          'Start a project',
          'Open a trusted project folder. Use Ctrl+P for files and Ctrl+K for the command palette.',
          'Open folder',
          () => {
            close();
            $('btn-w-open-folder').click();
          },
        ),
        step(
          '02',
          WB_ICONS.link,
          'Connect a client',
          'Choose local or public access in Settings. Use MCP access for expiring links scoped to a workspace.',
          'Connection settings',
          () => {
            close();
            $('btn-rail-settings').click();
          },
        ),
        step(
          '03',
          WB_ICONS.Review,
          'Review changes',
          'Activity shows new MCP calls. Recovery compares file backups. Enable automatic checkpoints in MCP access for a session restore point.',
          'Open Activity',
          () => show('Activity'),
        ),
      ),
      wbBox(
        'wb-footer',
        note('You can come back here any time from the sidebar.'),
        btn(
          'Finish',
          () => {
            prefs.welcome = true;
            persist();
            close();
          },
          'primary',
        ),
      ),
    );
  }
  const pages = {
    Project: overview,
    Files: files,
    Search: search,
    'Source control': source,
    Activity: activity,
    Review: review,
    Recovery: recovery,
    'MCP access': clients,
    Terminal: terminal,
    Utilities: utilities,
    Preferences: settings,
    Welcome: welcome,
  };
  let rows = [],
    table = '',
    initial = '',
    dbReadonly = true;
  const profile = select(['Session connections']);
  profile.onchange = () => {
    const d = profiles.get(profile.value);
    if (!d) return;
    $('db-engine').value = d.engine;
    $('db-engine').onchange();
    if (d.engine === 'mysql')
      for (const [key, k] of Object.entries({
        host: 'host',
        port: 'port',
        user: 'user',
        pass: 'password',
        db: 'database',
      }))
        $('db-mysql-' + key).value = d[k] || '';
    else $('db-sqlite-file').value = d.database_file;
  };
  $('btn-db-load').before(
    div(
      profile,
      btn(
        'Remember',
        async () => {
          const label = await ask('Name for this connection until workspace closes');
          if (!label) return;
          if (!profiles.has(label)) profile.add(new Option(label, label));
          profiles.set(label, dbPayload());
          profile.value = label;
        },
        'wb-entry',
      ),
    ),
  );
  const sql = $('db-sql-input'),
    tools = node('div', null, 'wb-line wb-db');
  $('db-results-table').before(tools);
  const history = select(['SQL history']),
    format = select(['CSV', 'JSON', 'Excel']);
  const db = (action, args = {}) => call('database', { action, target: dbCurrent, table, ...args });
  function remember(query) {
    if (query && !sqlHistory.includes(query)) {
      sqlHistory.unshift(query);
      sqlHistory.length = Math.min(30, sqlHistory.length);
      history.length = 1;
      for (const s of sqlHistory) history.add(new Option(s, s));
    }
  }
  history.onchange = () => {
    if (history.selectedIndex) sql.value = history.value;
  };
  async function query(s) {
    rows = [];
    if (dbReadonly) {
      const result = await db('query', { sql: s });
      remember(s);
      return result;
    }
    if (!/^select\s/i.test(s) && !confirm('Execute this SQL with writes enabled?\n' + s))
      throw Error('Cancelled');
    const res = await ipcRenderer.invoke('db-query', { ...dbCurrent, sql: s });
    remember(s);
    return res;
  }
  async function exportRows() {
    if (!rows.length) throw Error('Run a query first');
    const cols = Object.keys(rows[0]);
    if (format.value === 'JSON') return download('results.json', JSON.stringify(rows, null, 2));
    if (format.value === 'Excel') {
      const book = new (require('exceljs').Workbook)(),
        sheet = book.addWorksheet('Results');
      sheet.addRow(cols);
      for (const r of rows)
        sheet.addRow(cols.map((c) => (typeof r[c] === 'object' ? JSON.stringify(r[c]) : r[c])));
      return download('results.xlsx', await book.xlsx.writeBuffer());
    }
    const quote = (x) =>
      '"' +
      String(x ?? '')
        .replace(/^\s*[=+\-@]/, (m) => "'" + m)
        .replaceAll('"', '""') +
      '"';
    download(
      'results.csv',
      '\ufeff' +
        [cols, ...rows.map((r) => cols.map((k) => r[k]))]
          .map((r) => r.map(quote).join(','))
          .join('\r\n'),
    );
  }
  function dbButton(t, f) {
    return btn(t, async () => {
      try {
        await f();
      } catch (e) {
        alert(e.message);
      }
    });
  }
  const lock = check('Read only', true, (v) => {
    dbReadonly = v;
  });
  tools.append(
    lock,
    history,
    format,
    dbButton('Export', exportRows),
    dbButton('Schema', async () => {
      display({ rows: await db('schema') }, true);
    }),
    dbButton('Backup', async () => {
      alert(await db('backup'));
    }),
    dbButton('Restore', async () => {
      if (dbReadonly) throw Error('Enable writes first');
      const backup =
        dbCurrent.engine === 'mysql'
          ? await ask('Generated MySQL backup ID')
          : await ask('Backup path relative to workspace', dbCurrent.database_file + '.');
      if (
        backup &&
        confirm(
          'Replace data in ' +
            (dbCurrent.database || dbCurrent.database_file) +
            ' from backup? A safety copy will be created first.',
        )
      ) {
        alert(await db('restore', { backup }));
        $('btn-db-run-sql').click();
      }
    }),
  );
  const hints = node('datalist');
  hints.id = 'studio-sql';
  sql.after(hints);
  sql.setAttribute('list', hints.id);
  function display(res, schema = false) {
    if (!schema && res.rows?.length)
      for (const c of Object.keys(res.rows[0])) {
        const snippet =
          'SELECT ' +
          dbQuoteIdent(c, dbCurrent.engine) +
          ' FROM ' +
          dbQuoteIdent(table, dbCurrent.engine) +
          ' LIMIT 100';
        if (![...hints.options].some((o) => o.value === snippet))
          hints.append(new Option(snippet, snippet));
      }
    rows = res.rows || [];
    if (schema) {
      const box = $('db-results-table');
      box.replaceChildren(pre(JSON.stringify(rows, null, 2)));
      return;
    }
    if (!dbReadonly && sql.value === initial && res.query_type !== 'MUTATION') {
      const cols = Object.keys(rows[0] || {});
      $('db-results-table')
        .querySelectorAll('tbody tr')
        .forEach((tr, i) =>
          [...tr.cells].forEach((td, j) => {
            td.title = 'Double-click to edit';
            td.ondblclick = async () => {
              try {
                if (dbReadonly || sql.value !== initial) return;
                const value = await ask('Edit ' + cols[j], td.textContent);
                if (value === null || value === td.textContent) return;
                if (confirm('Update this cell in ' + table + '?')) {
                  await db('cell', { row: rows[i], col: cols[j], value });
                  $('btn-db-run-sql').click();
                }
              } catch (e) {
                alert(e.message);
              }
            };
          }),
        );
    }
  }
  function dbOpen(t, s) {
    table = t;
    initial = s;
    rows = [];
    dbReadonly = true;
    lock.firstChild.checked = true;
    hints.replaceChildren(
      ...[
        s,
        'SELECT COUNT(*) FROM ' + dbQuoteIdent(t, dbCurrent.engine),
        'SELECT DISTINCT * FROM ' + dbQuoteIdent(t, dbCurrent.engine) + ' LIMIT 100',
        ...sqlHistory,
      ].map((x) => new Option(x, x)),
    );
  }
  const rail = btn('⌘', () => show(project() ? 'Project' : 'Preferences'), 'rail-icon');
  rail.title = 'Developer tools';
  rail.id = 'studio-tools';
  document.querySelector('.rail-bottom').prepend(rail);
  // Picking a pane on the rail always shows it, even when the sidebar was hidden.
  document.querySelector('.activity-rail').addEventListener('click', (e) => {
    if (prefs.hide && e.target.closest('.rail-icon[data-pane]')) toggle('hide');
  });
  const entry = btn('Workbench', () => show(project() ? 'Project' : 'Welcome'), 'wb-entry');
  $('btn-theme').before(entry);
  const panel = btn('◧', () => toggle('hide'), 'wb-entry');
  panel.title = 'Toggle sidebar';
  entry.before(panel);
  $('studio-info').onclick = () => show('Project');
  $('studio-split').onclick = () =>
    $('studio-side').hidden ? show('Files', null, 'split') : split(null);
  $('studio-shell').onclick = () => show('Terminal');
  document.addEventListener(
    'keydown',
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || modal.open || document.querySelector('dialog[open]')) return;
      const value = (e.shiftKey ? 'shift+' : '') + e.key.toLowerCase();
      for (const [k, key] of Object.entries(keys))
        if (value === (prefs[k + 'Key'] || key)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (k === 'focus' || k === 'sidebar') toggle(k === 'sidebar' ? 'hide' : 'focus');
          else show({ files: 'Files', search: 'Search', terminal: 'Terminal' }[k]);
        }
    },
    true,
  );
  for (const [id, k] of [
    ['sidebar-resizer', 'width'],
    ['panel-resizer', 'height'],
  ])
    $(id).addEventListener('mousedown', () =>
      window.addEventListener(
        'mouseup',
        () => {
          prefs[k] = k === 'width' ? $('sidebar-panel').offsetWidth : $('bottom-panel').offsetHeight;
          persist();
        },
        { once: true },
      ),
    );
  for (const bar of document.querySelectorAll('.sidebar-view .view-header,.panel-header-rail')) {
    bar.draggable = true;
    bar.title = bar.classList.contains('panel-header-rail')
      ? 'Drag to the top or bottom'
      : 'Drag to either side';
    bar.ondragstart = (e) =>
      e.dataTransfer.setData(
        'application/x-studio-panel',
        bar.classList.contains('panel-header-rail') ? 'top' : 'right',
      );
  }
  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer.types.includes('application/x-studio-panel')) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    const key = e.dataTransfer.getData('application/x-studio-panel');
    if (!['top', 'right'].includes(key)) return;
    e.preventDefault();
    prefs[key] = key === 'top' ? e.clientY < innerHeight / 2 : e.clientX > innerWidth / 2;
    persist();
    layout();
  });
  window.addEventListener('resize', layout);
  window.addEventListener('beforeunload', (e) => {
    if (dirty() && !leave()) e.returnValue = false;
  });
  layout();
  if (prefs.updates)
    call('updates')
      .then((r) => {
        if (r?.startsWith('Available')) showToast(r);
      })
      .catch(() => {});
  if (!prefs.welcome) {
    const guide = btn('Getting started', () => show('Welcome'), 'wb-entry');
    document.querySelector('.hero-left').append(guide);
  }
  const stats = node('span', null, 'wb-stats');
  document.querySelector('.panel-tools').prepend(stats);
  setInterval(() => {
    if (project() && !document.hidden)
      call('stats')
        .then((s) => (stats.textContent = 'CPU ' + s.cpu + '% · RAM ' + s.ram + '%'))
        .catch(() => {});
  }, 10000);
  return {
    markGit,
    open,
    remove,
    reset,
    leave,
    wire,
    show,
    query,
    display,
    dbOpen,
    dirty,
    docs,
    commands: () =>
      Object.keys(pages).map((label) => ({ kind: 'Studio', label, ic: '◇', run: () => show(label) })),
    notify: () => {
      if (prefs.notify) new Notification('OmniDev Studio', { body: 'Background job finished' });
    },
  };
})();
