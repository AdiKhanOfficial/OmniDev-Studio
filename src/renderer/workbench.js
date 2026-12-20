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
    nav.append(node('strong', 'OmniDev Studio'));
    for (const name of Object.keys(pages))
      nav.append(btn(name, () => show(name), name === key ? 'selected' : ''));
    const page = node('div', null, 'wb-page');
    main.append(div(node('h2', key), btn('Close  ×', close)), page);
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
      list = node('div'),
      order = select(['Recently modified', 'Name']);
    order.onchange = () => q.oninput();
    page.append(
      div(
        q,
        order,
        btn('New file', () => fileAction('new', '')),
        btn('New folder', () => fileAction('folder', '')),
      ),
      list,
    );
    q.oninput = () => {
      list.replaceChildren();
      for (const item of hubIndex
        .filter((i) => i.path.toLowerCase().includes(q.value.toLowerCase()))
        .sort((a, b) =>
          order.selectedIndex ? a.path.localeCompare(b.path) : (b.modified || 0) - (a.modified || 0),
        )
        .slice(0, 100)) {
        const go = btn(
          item.path,
          () => {
            if (mode === 'split') return split(item.path);
            close();
            return open(item.path, item.name);
          },
          'wb-grow',
        );
        list.append(
          div(
            go,
            node('small', item.modified ? new Date(item.modified).toLocaleString() : ''),
            btn('•••', () => menu(page, item.path, false)),
          ),
        );
      }
    };
    q.onkeydown = (e) => {
      if (e.key === 'Enter') list.querySelector('button')?.click();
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
      list = node('div'),
      info = note('Search UTF-8 files up to 1 MB each. Review before applying.');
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
          const line = div(
            btn(
              path + ' · ' + (parts.length - 1),
              () => {
                close();
                return open(path, path);
              },
              'wb-grow',
            ),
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
          scanned +
          ' scanned · ' +
          skipped +
          ' skipped · ' +
          list.childElementCount +
          ' matching files';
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
    page.append(div(q, v, button, all), info, list);
    q.focus();
  }
  async function source(page) {
    const git = (action, args) => call('git', { action, ...args });
    const data = await git('status');
    const view = node('div'),
      log = pre(data.log),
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
        branches,
        btn('Switch', () => act('switch', { value: branches.value })),
        btn('New branch', async () => {
          const value = await ask('Branch name');
          if (value) await act('branch', { value });
        }),
        btn('Pull', () => act('pull')),
        btn('Push', () => act('push')),
      ),
    );
    const message = field('Commit message');
    page.append(
      div(
        message,
        btn(
          'Commit staged',
          () => message.value.trim() && act('commit', { value: message.value }),
          'primary',
        ),
      ),
      note(data.status.length + ' changed files'),
      view,
    );
    for (const line of data.status) {
      const path = line.slice(3),
        code = line.slice(0, 2),
        row = div(
          btn(
            line,
            async () => view.replaceChildren(diff(await git('diff', { path, newFile: code === '??' }))),
            'wb-grow',
          ),
        );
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
      page.append(row);
    }
    page.append(node('h3', 'Recent commits'), log);
  }
  async function activity(page) {
    const data = await call('summary'),
      list = node('div'),
      sessions = select(['All sessions', ...new Set(data.events.map((e) => e.session.slice(0, 8)))]);
    page.append(
      div(
        sessions,
        btn('Refresh', () => show('Activity')),
        btn('Recovery', () => show('Recovery')),
      ),
      list,
    );
    const draw = async () => {
      const a = await call('summary');
      if (!page.isConnected) return;
      list.replaceChildren();
      for (const e of a.events
        .filter((e) => sessions.selectedIndex === 0 || e.session.startsWith(sessions.value))
        .slice(0, 200)) {
        list.append(
          div(
            node('small', new Date(e.at).toLocaleString()),
            node('b', e.client),
            node('span', e.tool + ' ' + (e.file || ''), 'wb-grow'),
            node(
              'span',
              e.ms == null ? '' : (e.success ? '✓ ' : 'Failed ') + e.ms + ' ms',
              e.success === false ? 'minus' : 'plus',
            ),
          ),
        );
      }
      if (!list.childElementCount) list.append(note('New MCP calls will appear here.'));
    };
    sessions.onchange = () => draw().catch(fail);
    await draw();
    if (page.isConnected) timer = setInterval(() => draw().catch(fail), 3500);
  }
  async function review(page) {
    const entries = await call('review'),
      pane = node('div'),
      list = node('div');
    page.append(
      note(
        'Direct MCP file edits · latest 300 retained across workspaces · up to 8 MB each. Undo skips accepted changes and stops on conflicts.',
      ),
      pane,
      list,
    );
    const seen = new Set();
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
      if (!seen.has(r.session)) {
        seen.add(r.session);
        list.append(
          div(
            node('h3', 'Session ' + r.session.slice(0, 8)),
            btn('Undo pending edits', () => run('session'), 'danger'),
          ),
        );
      }
      const line = div(
        btn(r.file, () => run('diff'), 'wb-grow'),
        node('small', r.kind + ' · ' + r.client + ' · ' + new Date(r.at).toLocaleString()),
      );
      if (!r.undone && !r.accepted)
        line.append(
          btn('Accept', () => run('accept')),
          btn('Undo', () => run('undo')),
        );
      else line.append(r.undone ? 'Undone' : 'Accepted');
      list.append(line);
    }
    if (!entries.length)
      list.append(note('No tracked changes yet. Older file snapshots are under Recovery.'));
  }
  async function recovery(page) {
    const rows = await call('changes'),
      view = node('div'),
      filter = field('Filter backups'),
      list = node('div');
    page.append(
      div(
        filter,
        btn('Checkpoints', () => {
          close();
          activateRailPane('pane-checkpoints');
        }),
      ),
      note('Compare a saved version with the current file. Restores replace the entire file.'),
      view,
      list,
    );
    filter.oninput = () => {
      list.replaceChildren();
      for (const r of rows
        .filter((r) => r.path.toLowerCase().includes(filter.value.toLowerCase()))
        .slice(0, 200)) {
        list.append(
          div(
            btn(
              r.path,
              async () => {
                view.replaceChildren(diff(await call('changes', { id: r.id })));
                view.scrollIntoView();
              },
              'wb-grow',
            ),
            node('small', r.action + ' · ' + new Date(r.at).toLocaleString()),
            btn('Restore', async () => {
              if (docs.size) throw Error('Close open files before restoring');
              if (confirm('Restore ' + r.path + ' from this backup?')) {
                await call('changes', { id: r.id, restore: true });
                await loadFileTree();
                await show('Recovery');
              }
            }),
          ),
        );
      }
      if (!list.childElementCount) list.append(note('No matching backups.'));
    };
    filter.oninput();
  }
  async function clients(page) {
    const a = await call('summary'),
      p = a.policy;
    const mode = select(['normal', 'readonly', 'blocked']);
    mode.value = p.mode;
    const paths = field('Protected relative paths, one per line', p.protected.join('\n'), 'textarea');
    let auto = p.auto;
    page.append(
      div(
        node('h3', a.paused ? 'MCP paused' : 'MCP enabled'),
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
          'danger',
        ),
      ),
      node('h3', 'Workspace policy'),
      div(
        mode,
        check('Checkpoint before first tracked file change each app session', auto, (x) => (auto = x)),
      ),
      paths,
      note(
        'Read-only allows read_file and get_file_info. Protected paths limit MCP to direct file tools. Desktop commands remain manual.',
      ),
      btn(
        'Save policy',
        async () => {
          await call('policy', { mode: mode.value, protected: paths.value.split('\n'), auto });
          await show('MCP access');
        },
        'primary',
      ),
    );
    const name = field('Client name'),
      days = field('Days', '7'),
      scope = select(['readonly', 'normal']),
      secret = node('div');
    page.append(
      node('h3', 'Workspace client keys'),
      note(
        'Normal follows your workspace permissions. The generated link grants access. Keep it private.',
      ),
      div(
        name,
        scope,
        'Days',
        days,
        btn('Create key', async () => {
          const url = await call('issue', { name: name.value, days: days.value, mode: scope.value });
          secret.replaceChildren(
            note('Copy this link now. It will not be shown again.'),
            btn('Copy link', () => require('electron').clipboard.writeText(url)),
            btn('Show QR', async () => {
              const img = node('img');
              img.src = await require('qrcode').toDataURL(url);
              secret.append(img);
            }),
            btn('Done', () => show('MCP access')),
          );
        }),
      ),
      secret,
    );
    for (const c of a.clients)
      page.append(
        div(
          node('b', c.name),
          node(
            'span',
            c.mode +
              ' · ' +
              (c.requests || 0) +
              ' requests · ' +
              (c.online
                ? 'SSE online'
                : c.last
                  ? 'Last ' + new Date(c.last).toLocaleString()
                  : 'Unused') +
              ' · Expires ' +
              new Date(c.expires).toLocaleDateString(),
            'wb-grow',
          ),
          btn('Revoke', async () => {
            if (confirm('Revoke ' + c.name + '?')) {
              await call('revoke', { id: c.id });
              await show('MCP access');
            }
          }),
        ),
      );
  }
  function terminal(page, id) {
    if (!sessions.size || id === 'new') {
      const key = crypto.randomUUID();
      sessions.set(key, { name: 'Shell ' + (sessions.size + 1), text: '' });
      id = key;
    }
    if (!sessions.has(id)) id = sessions.keys().next().value;
    const s = sessions.get(id),
      tabs = div(),
      output = pre(s.text || 'Run a command in ' + state.activeProject.path),
      input = field('Enter a command');
    for (const [k, t] of sessions)
      tabs.append(btn(t.name, () => show('Terminal', k), k === id ? 'selected' : ''));
    tabs.append(
      btn('+', () => show('Terminal', 'new')),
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
    page.append(tabs, output, div(input, run));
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
    page.append(
      node('h3', d.types.join(' · ') || 'General workspace'),
      note(state.activeProject.path),
      note(
        (d.env ? 'Environment file detected' : 'No root .env') +
          ' · ' +
          (d.db ? 'Database files detected' : 'No database files detected'),
      ),
      div(
        btn('Local servers', () => {
          close();
          activateRailPane('pane-preview');
        }),
        btn('Database', () => {
          close();
          activateRailPane('pane-db');
        }),
        btn('Automation', () => {
          $('btn-rail-settings').click();
          document.querySelector('[data-settings-section="automation"]').click();
          close();
        }),
        btn('Edit .env', () => {
          close();
          return open('.env', '.env');
        }),
      ),
    );
    for (const server of servers?.candidates || [])
      if (server.alive && server.port)
        page.append(
          btn('Open ' + server.url, () => {
            close();
            activateRailPane('pane-preview');
            loadPreview(server.url);
          }),
        );
    const run = async (cmd) => {
      if (confirm('Run ' + cmd + ' in this workspace?')) {
        await show('Terminal', 'new');
        const v = main.querySelector('input');
        v.value = cmd;
        v.nextSibling.click();
      }
    };
    page.append(node('h3', 'Development scripts'));
    for (const script of d.scripts)
      if (/^[\w:.-]+$/.test(script)) page.append(btn(script, () => run('npm run ' + script)));
    page.append(
      node('h3', d.deps.length + ' dependencies · ' + d.missing.length + ' missing locally'),
      note(d.missing.join(', ') || 'No missing root packages detected.'),
    );
    if (d.deps.length) page.append(btn('Install dependencies', () => run('npm install')));
    page.append(pre(d.deps.join('\n') || 'No npm packages'));
  }

  function utilities(page) {
    const url = field('https://…'),
      method = select(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
      headers = field('JSON request headers', '{}', 'textarea'),
      input = field('JSON or request body', '', 'textarea'),
      out = pre('');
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
    page.append(
      div(method, url, send),
      headers,
      input,
      div(
        btn('Format JSON', () => (input.value = JSON.stringify(JSON.parse(input.value), null, 2))),
        btn('Minify', () => (input.value = JSON.stringify(JSON.parse(input.value)))),
        btn('Server log', () => {
          close();
          document.querySelector('[data-panel="tab-server-output"]').click();
        }),
      ),
      out,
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
    const info = await call('desktop'),
      themes = select(V2_THEMES);
    themes.value = document.documentElement.dataset.theme;
    themes.onchange = () => applyThemeV2(themes.value);
    page.append(
      node('h3', 'Appearance'),
      div(
        'Theme',
        themes,
        check('Terminal on top', prefs.top, (v) => toggle('top')),
        check('Right sidebar', prefs.right, (v) => toggle('right')),
        check('Focus mode', prefs.focus, (v) => toggle('focus')),
        btn('Reset layout', () => {
          for (const k of ['top', 'right', 'focus', 'hide', 'width', 'height']) delete prefs[k];
          $('sidebar-panel').style.width = '';
          $('bottom-panel').style.height = '';
          persist();
          layout();
          return show('Preferences');
        }),
      ),
    );
    page.append(
      node('h3', 'Desktop · ' + info.version),
      check('Start with Windows', info.startup, (v) => call('startup', { value: v })),
      check('Notify when jobs finish', prefs.notify, (v) => {
        prefs.notify = v;
        persist();
        if (v) return call('notify');
      }),
      check('Check for updates at launch', prefs.updates, (v) => {
        prefs.updates = v;
        persist();
      }),
      btn('Check for updates', async () => {
        let result = await call('updates');
        if (result.startsWith('Available') && confirm(result + '. Download?'))
          result = await call('updates', { download: true });
        error.textContent = result;
      }),
      btn('Minimize to tray', () => {
        close();
        ipcRenderer.send('window-minimize-to-tray');
      }),
    );
    page.append(node('h3', 'Shortcuts · Ctrl + key'));
    for (const [name, key] of Object.entries(keys)) {
      const input = field('Key', prefs[name + 'Key'] || key);
      page.append(
        div(
          node('span', name, 'wb-grow'),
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
            error.textContent = 'Saved';
          }),
        ),
      );
    }
  }
  function welcome(page) {
    page.append(
      node('h3', 'Start a project'),
      note('Open a trusted project folder. Use Ctrl+P for files and Ctrl+K for the command palette.'),
      btn('Open folder', () => {
        close();
        $('btn-w-open-folder').click();
      }),
      node('h3', 'Connect a client'),
      note(
        'Choose local or public access in Settings. Use MCP access for expiring links scoped to a workspace.',
      ),
      btn('Connection settings', () => {
        close();
        $('btn-rail-settings').click();
      }),
      node('h3', 'Review changes'),
      note(
        'Activity shows new MCP calls. Recovery compares file backups. Enable automatic checkpoints in MCP access for a session restore point.',
      ),
      btn(
        'Finish',
        () => {
          prefs.welcome = true;
          persist();
          close();
        },
        'primary',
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
