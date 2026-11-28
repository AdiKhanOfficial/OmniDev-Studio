/**
 * OmniDev Studio — Advanced Reverse-Engineering (self-contained, no external tools)
 *
 *  pe_imports    - PE import/export table + imphash
 *  elf_symbols   - ELF symbols + needed libraries
 *  macho_info    - Mach-O header, segments, linked dylibs
 *  wasm_info     - WebAssembly module sections, imports, exports
 *  find_crypto   - locate crypto constants (AES/SHA/MD5/Base64) in a binary
 *  fuzzy_hash    - imphash + a piecewise similarity digest for clustering
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const workspaceManager = require('../workspace');

function resolvePath(rel) {
  const root = workspaceManager.getWorkspace() || process.cwd();
  return path.isAbsolute(rel) ? rel : path.join(root, rel);
}
function readFull(rel, max = 100 * 1024 * 1024) {
  const abs = resolvePath(rel);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${rel}`);
  const st = fs.statSync(abs);
  if (st.size > max) throw new Error(`File too large (${st.size} bytes) for in-memory parsing.`);
  return fs.readFileSync(abs);
}
function cstr(buf, off) {
  let e = off;
  while (e < buf.length && buf[e] !== 0) e++;
  return buf.toString('latin1', off, e);
}

// ─── PE ──────────────────────────────────────────────────────────────────────
function parsePE(buf) {
  if (buf.length < 0x40 || buf[0] !== 0x4d || buf[1] !== 0x5a) throw new Error('Not a PE file (missing MZ).');
  const e_lfanew = buf.readUInt32LE(0x3c);
  if (buf.readUInt32LE(e_lfanew) !== 0x00004550) throw new Error('Invalid PE header.');
  const fileHdr = e_lfanew + 4;
  const numSections = buf.readUInt16LE(fileHdr + 2);
  const sizeOpt = buf.readUInt16LE(fileHdr + 16);
  const opt = fileHdr + 20;
  const magic = buf.readUInt16LE(opt);
  const pe32plus = magic === 0x20b;
  const ddOff = opt + (pe32plus ? 112 : 96);
  const dataDir = (i) => ({ rva: buf.readUInt32LE(ddOff + i * 8), size: buf.readUInt32LE(ddOff + i * 8 + 4) });
  const secOff = opt + sizeOpt;
  const sections = [];
  for (let i = 0; i < numSections; i++) {
    const s = secOff + i * 40;
    if (s + 40 > buf.length) break;
    sections.push({
      name: cstr(buf, s).replace(/\0.*$/, ''),
      vsize: buf.readUInt32LE(s + 8), vaddr: buf.readUInt32LE(s + 12),
      rawSize: buf.readUInt32LE(s + 16), rawPtr: buf.readUInt32LE(s + 20)
    });
  }
  const rva2off = (rva) => {
    for (const s of sections) {
      const span = Math.max(s.vsize, s.rawSize);
      if (rva >= s.vaddr && rva < s.vaddr + span) return rva - s.vaddr + s.rawPtr;
    }
    return null;
  };
  return { buf, pe32plus, sections, dataDir, rva2off };
}

function peImports(pe) {
  const { buf, pe32plus, dataDir, rva2off } = pe;
  const dir = dataDir(1); // import
  const imports = [];
  const imphashParts = [];
  if (dir.rva) {
    let off = rva2off(dir.rva);
    for (let d = 0; off && d < 2000; d++, off += 20) {
      if (off + 20 > buf.length) break;
      const origThunk = buf.readUInt32LE(off);
      const nameRva = buf.readUInt32LE(off + 12);
      const firstThunk = buf.readUInt32LE(off + 16);
      if (origThunk === 0 && nameRva === 0 && firstThunk === 0) break;
      const nameOff = rva2off(nameRva);
      if (nameOff == null) continue;
      const dll = cstr(buf, nameOff);
      const dllKey = dll.toLowerCase().replace(/\.(dll|ocx|sys|drv)$/i, '');
      const funcs = [];
      let t = rva2off(origThunk || firstThunk);
      const step = pe32plus ? 8 : 4;
      for (let k = 0; t && k < 5000; k++, t += step) {
        if (t + step > buf.length) break;
        const val = pe32plus ? buf.readBigUInt64LE(t) : BigInt(buf.readUInt32LE(t));
        if (val === 0n) break;
        const ordinalFlag = pe32plus ? (val & 0x8000000000000000n) : (val & 0x80000000n);
        let fname;
        if (ordinalFlag) { fname = 'ord' + (val & 0xffffn).toString(); }
        else { const o = rva2off(Number(val & 0x7fffffffn)); fname = o != null ? cstr(buf, o + 2) : '?'; }
        funcs.push(fname);
        imphashParts.push(`${dllKey}.${fname.toLowerCase()}`);
      }
      imports.push({ dll, functions: funcs });
    }
  }
  const imphash = imphashParts.length ? crypto.createHash('md5').update(imphashParts.join(',')).digest('hex') : null;
  return { imports, imphash };
}

function peExports(pe) {
  const { buf, dataDir, rva2off } = pe;
  const dir = dataDir(0);
  if (!dir.rva) return [];
  const off = rva2off(dir.rva);
  if (off == null) return [];
  const numNames = buf.readUInt32LE(off + 24);
  const namesRva = buf.readUInt32LE(off + 32);
  const namesOff = rva2off(namesRva);
  const out = [];
  if (namesOff != null) {
    for (let i = 0; i < numNames && i < 5000; i++) {
      const nRva = buf.readUInt32LE(namesOff + i * 4);
      const nOff = rva2off(nRva);
      if (nOff != null) out.push(cstr(buf, nOff));
    }
  }
  return out;
}

// ─── ELF ─────────────────────────────────────────────────────────────────────
function parseELF(buf) {
  if (buf.length < 64 || buf[0] !== 0x7f || buf[1] !== 0x45) throw new Error('Not an ELF file.');
  const is64 = buf[4] === 2;
  const le = buf[5] === 1;
  const u16 = (o) => le ? buf.readUInt16LE(o) : buf.readUInt16BE(o);
  const u32 = (o) => le ? buf.readUInt32LE(o) : buf.readUInt32BE(o);
  const u64 = (o) => Number(le ? buf.readBigUInt64LE(o) : buf.readBigUInt64BE(o));
  const shoff = is64 ? u64(0x28) : u32(0x20);
  const shentsize = is64 ? u16(0x3a) : u16(0x2e);
  const shnum = is64 ? u16(0x3c) : u16(0x30);
  const shstrndx = is64 ? u16(0x3e) : u16(0x32);
  const sections = [];
  for (let i = 0; i < shnum; i++) {
    const s = shoff + i * shentsize;
    if (s + shentsize > buf.length) break;
    sections.push(is64
      ? { nameOff: u32(s), type: u32(s + 4), offset: u64(s + 24), size: u64(s + 32), link: u32(s + 40), entsize: u64(s + 56) }
      : { nameOff: u32(s), type: u32(s + 4), offset: u32(s + 16), size: u32(s + 20), link: u32(s + 24), entsize: u32(s + 36) });
  }
  const shstr = sections[shstrndx];
  sections.forEach(s => { s.name = shstr ? cstr(buf, shstr.offset + s.nameOff) : ''; });
  return { buf, is64, u16, u32, u64, sections };
}

function elfSymbols(elf) {
  const { buf, is64, u32, u64, sections } = elf;
  const syms = [];
  const needed = [];
  for (const sec of sections) {
    if (sec.type === 2 || sec.type === 11) { // SYMTAB / DYNSYM
      const str = sections[sec.link];
      const ents = is64 ? 24 : 16;
      const count = Math.floor(sec.size / ents);
      for (let i = 0; i < count && syms.length < 4000; i++) {
        const o = sec.offset + i * ents;
        const nameOff = u32(o);
        const name = str ? cstr(buf, str.offset + nameOff) : '';
        if (name) syms.push(name);
      }
    }
  }
  // DT_NEEDED from .dynamic
  const dyn = sections.find(s => s.type === 6);
  const dynstr = sections.find(s => s.name === '.dynstr');
  if (dyn && dynstr) {
    const ents = is64 ? 16 : 8;
    for (let o = dyn.offset; o + ents <= dyn.offset + dyn.size; o += ents) {
      const tag = is64 ? u64(o) : u32(o);
      const val = is64 ? u64(o + 8) : u32(o + 4);
      if (tag === 1) needed.push(cstr(buf, dynstr.offset + val)); // DT_NEEDED
      if (tag === 0) break;
    }
  }
  return { symbol_count: syms.length, symbols: [...new Set(syms)].slice(0, 300), needed_libraries: needed };
}

module.exports = {
  pe_imports: async ({ path: p }) => {
    const pe = parsePE(readFull(p));
    const { imports, imphash } = peImports(pe);
    return { file: p, imphash, dll_count: imports.length, imports, exports: peExports(pe), sections: pe.sections.map(s => s.name) };
  },

  elf_symbols: async ({ path: p }) => {
    const elf = parseELF(readFull(p));
    return { file: p, ...elfSymbols(elf), sections: elf.sections.map(s => s.name).filter(Boolean) };
  },

  macho_info: async ({ path: p }) => {
    const buf = readFull(p);
    const magic = buf.readUInt32BE(0);
    const fat = magic === 0xcafebabe || magic === 0xbebafeca;
    const is64 = magic === 0xfeedfacf || magic === 0xcffaedfe;
    const le = magic === 0xcefaedfe || magic === 0xcffaedfe;
    if (!fat && !is64 && magic !== 0xfeedface && magic !== 0xcefaedfe) throw new Error('Not a Mach-O file.');
    if (fat) return { file: p, type: 'fat/universal binary', note: 'Contains multiple architectures.' };
    const u32 = (o) => le ? buf.readUInt32LE(o) : buf.readUInt32BE(o);
    const ncmds = u32(16);
    const dylibs = [];
    const segments = [];
    let off = is64 ? 32 : 28;
    for (let i = 0; i < ncmds && off < buf.length; i++) {
      const cmd = u32(off); const size = u32(off + 4);
      if (cmd === 0x0c || cmd === 0x0d || cmd === 0x1f) { // LC_LOAD_DYLIB / ID_DYLIB / REEXPORT
        const nameOff = u32(off + 8);
        dylibs.push(cstr(buf, off + nameOff));
      } else if (cmd === 0x19 || cmd === 0x01) { // LC_SEGMENT_64 / LC_SEGMENT
        segments.push(cstr(buf, off + 8).replace(/\0.*$/, ''));
      }
      if (!size) break;
      off += size;
    }
    const cpu = u32(4);
    const cpuName = { 0x01000007: 'x86_64', 7: 'x86', 0x0100000c: 'arm64', 12: 'arm' }[cpu] || ('cpu ' + cpu);
    return { file: p, format: is64 ? 'Mach-O 64-bit' : 'Mach-O 32-bit', arch: cpuName, load_commands: ncmds, segments, linked_dylibs: dylibs };
  },

  wasm_info: async ({ path: p }) => {
    const buf = readFull(p);
    if (buf.readUInt32LE(0) !== 0x6d736100) throw new Error('Not a WebAssembly (.wasm) file.');
    const version = buf.readUInt32LE(4);
    let o = 8;
    const readU = () => { let r = 0, s = 0, b; do { b = buf[o++]; r |= (b & 0x7f) << s; s += 7; } while (b & 0x80); return r >>> 0; };
    const readName = () => { const n = readU(); const str = buf.toString('utf8', o, o + n); o += n; return str; };
    const SEC = { 1: 'Type', 2: 'Import', 3: 'Function', 4: 'Table', 5: 'Memory', 6: 'Global', 7: 'Export', 10: 'Code' };
    const sections = []; const imports = []; const exports = []; let funcCount = 0;
    while (o < buf.length) {
      const id = buf[o++]; const size = readU(); const end = o + size;
      sections.push(SEC[id] || ('sec' + id));
      if (id === 2) { const n = readU(); for (let i = 0; i < n && o < end; i++) { const mod = readName(); const field = readName(); const kind = buf[o++]; o++; imports.push(`${mod}.${field}`); } }
      else if (id === 7) { const n = readU(); for (let i = 0; i < n && o < end; i++) { const name = readName(); const kind = buf[o++]; readU(); exports.push(name); } }
      else if (id === 3) { funcCount = readU(); }
      o = end;
    }
    return { file: p, version, sections, function_count: funcCount, imports: imports.slice(0, 200), exports: exports.slice(0, 200) };
  },

  find_crypto: async ({ path: p }) => {
    const buf = readFull(p);
    const sigs = [
      { name: 'AES S-box', hex: '637c777bf26b6fc5' },
      { name: 'AES inverse S-box', hex: '52096ad53036a538' },
      { name: 'SHA-256 init (H0)', hex: '67e6096a' },
      { name: 'SHA-1/MD5 init (A)', hex: '0123456789abcdef' },
      { name: 'SHA-512 init', hex: '08c9bcf367e6096a' },
      { name: 'Base64 alphabet', hex: Buffer.from('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/').toString('hex') },
      { name: 'zlib header', hex: '789c' },
      { name: 'CRC32 table seed', hex: '00000000772073962ee46954' }
    ];
    const found = [];
    for (const s of sigs) {
      const needle = Buffer.from(s.hex, 'hex');
      const idx = buf.indexOf(needle);
      if (idx !== -1) found.push({ constant: s.name, offset: idx, offset_hex: '0x' + idx.toString(16) });
    }
    return { file: p, matches: found.length, found, note: found.length ? 'Crypto/encoding constants detected — likely uses these algorithms.' : 'No common crypto constants found (may be custom or obfuscated).' };
  },

  fuzzy_hash: async ({ path: p }) => {
    const buf = readFull(p);
    const result = { file: p, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
    // imphash for PE
    try { const pe = parsePE(buf); result.imphash = peImports(pe).imphash; } catch (_) {}
    // Piecewise similarity digest: hash 64 equal chunks → one char each
    const CH = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+/';
    const blocks = 64;
    const sz = Math.max(1, Math.floor(buf.length / blocks));
    let digest = '';
    for (let i = 0; i < blocks; i++) {
      const slice = buf.subarray(i * sz, Math.min(buf.length, (i + 1) * sz));
      let sum = 0; for (let j = 0; j < slice.length; j++) sum = (sum + slice[j] * (j + 1)) & 0x3fffffff;
      digest += CH[sum % 64];
    }
    result.fuzzy_digest = `${blocks}:${digest}`;
    result.note = 'Compare fuzzy_digest / imphash across samples to cluster related binaries.';
    return result;
  },

  re_triage: async ({ path: p, yara_rules = null }) => {
    const rev = require('./reversing');
    const report = { file: p, generated_at: new Date().toISOString(), sections: {} };
    const safe = async (name, fn) => { try { report.sections[name] = await fn(); } catch (e) { report.sections[name] = { error: e.message }; } };

    await safe('identify', () => rev.file_identify({ path: p }));
    await safe('hashes', () => rev.hash_file({ path: p, algorithms: ['md5', 'sha1', 'sha256'] }));
    await safe('entropy', () => rev.entropy_analysis({ path: p, chunk_size: 4096 }));
    await safe('iocs', () => rev.extract_urls({ path: p }));
    await safe('fuzzy', () => module.exports.fuzzy_hash({ path: p }));
    await safe('crypto', () => module.exports.find_crypto({ path: p }));

    // Format-specific
    const buf = readFull(p, 64 * 1024 * 1024);
    if (buf[0] === 0x4d && buf[1] === 0x5a) {
      await safe('pe_security', () => rev.checksec_binary({ path: p }));
      await safe('pe_imports', () => module.exports.pe_imports({ path: p }));
      // Flag suspicious imports
      try {
        const imps = (report.sections.pe_imports.imports || []).flatMap(d => d.functions.map(f => f.toLowerCase()));
        const sus = ['virtualalloc', 'virtualprotect', 'writeprocessmemory', 'createremotethread', 'loadlibrarya', 'getprocaddress', 'winexec', 'urldownloadtofile', 'internetopen', 'regsetvalue', 'cryptencrypt', 'setwindowshookex', 'ntunmapviewofsection'];
        report.sections.suspicious_imports = sus.filter(s => imps.some(i => i.includes(s)));
      } catch (_) {}
    } else if (buf[0] === 0x7f && buf[1] === 0x45) {
      await safe('elf_security', () => rev.checksec_binary({ path: p }));
      await safe('elf_symbols', () => module.exports.elf_symbols({ path: p }));
    }

    if (yara_rules) await safe('yara', () => rev.yara_scan({ path: p, rules_path: yara_rules }));

    const ent = report.sections.entropy;
    report.verdict = {
      packed_likely: ent && ent.overall_entropy ? ent.overall_entropy > 7.0 : null,
      suspicious_api_count: (report.sections.suspicious_imports || []).length,
      summary: 'Automated triage — review suspicious_imports, entropy (packing), and IOCs.'
    };
    return report;
  }
};
