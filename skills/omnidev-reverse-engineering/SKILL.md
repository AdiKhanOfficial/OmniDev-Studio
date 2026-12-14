---
name: omnidev-reverse-engineering
description: Reverse-engineer and analyze unknown or suspicious binaries (EXE/DLL, ELF, Mach-O, APK/DEX, JAR, .NET, WASM, shellcode) using OmniDev Studio's built-in RE MCP tools. Use this whenever the task involves malware triage, binary analysis, unpacking, decompilation, patching, firmware/APK modification, CTF challenges, string/IOC extraction, or identifying what an unknown file does.
---

# OmniDev Reverse Engineering

This skill teaches you to drive OmniDev Studio's reverse-engineering MCP tools. OmniDev exposes a large RE toolset over MCP — prefer these tools over writing ad-hoc scripts, and prefer the self-contained parsers (no external install needed) before reaching for heavyweight tools.

## Golden path: triage first

For ANY unknown binary, start with **`re_triage`** — a one-shot report that identifies format, hashes, entropy (packing), IOCs, crypto constants, imphash, PE/ELF security + imports, and flags suspicious APIs. It is the fastest way to orient. Only after triage do you drill in with specific tools.

```
re_triage({ path: "samples/unknown.bin" })
```

## Tool map

**Identify & inspect (no external tools needed):**
- `file_identify` — detect format/arch via magic bytes
- `hex_dump` — hex + ASCII dump of a region
- `strings_extract` — printable ASCII strings
- `extract_urls` — URLs, IPs, domains, emails, registry keys (ASCII + UTF-16)
- `entropy_analysis` — find packed/encrypted regions (entropy > 7.0)
- `hash_file` / `fuzzy_hash` — MD5/SHA + imphash + fuzzy digest for clustering
- `find_pattern` — hex / ascii / utf16le / regex search with wildcard bytes
- `find_crypto` — locate AES/SHA/MD5/Base64/zlib/CRC constants

**Headers & structure (no external tools needed):**
- `pe_info` / `pe_imports` — PE headers, sections, imports/exports, imphash
- `elf_info` / `elf_symbols` — ELF headers, symbols, needed libs
- `macho_info` — Mach-O segments and dylibs (fat/universal aware)
- `wasm_info` — WebAssembly sections, imports, exports
- `checksec_binary` — ASLR/NX/PIE/Canary/RELRO/CFG mitigations

**Deobfuscation / analysis:**
- `decode_payload` — Base64/Hex/URL/HTML/ROT13/ROT47/Base32/unicode, chainable
- `xor_bruteforce` — single-byte XOR brute force with scoring
- `disassemble_bytes` — x86/x64 disassembly of hex bytes (shellcode/CTF)
- `compare_files` — byte-level diff / similarity for patch analysis

**Power tools (need an external binary — install on demand, see below):**
- `run_r2` — radare2 commands (`aaa; afl`, `pdf @ main`, `iz`, `iE`, `pdc`)
- `ghidra_decompile` — Ghidra headless decompilation
- `capa_analyze` — Mandiant capa capabilities + MITRE ATT&CK
- `floss_strings` — obfuscated/stack/encoded strings
- `detect_packer` — Detect It Easy packer/compiler ID
- `upx_unpack` — unpack UPX
- `frida_ps` / `frida_trace` — dynamic instrumentation of live processes
- `yara_scan` — scan with YARA rules (file or inline)

**Rebuild / patch / repackage:**
- APK: `apk_info`, `apk_decode`, `smali_patch`, `apk_rebuild`, `apk_sign`
- Java/Android: `jadx_decompile`, `jar_extract`, `jar_rebuild`, `java_compile`
- .NET: `dotnet_decompile`
- Native: `patch_binary`, `extract_section`
- Web: `unminify_js`

## Installing external tools

The power tools need an external binary on PATH. Two ways:

1. **UI (preferred for the user):** open the **Reverse Engineering** pane in OmniDev's sidebar and click **Install** on the tool — it installs via winget/scoop/pip/npm/dotnet and shows progress in the Jobs pane.
2. **From an agent:** call `install_re_tool({ tool: "radare2" })` to check/auto-install, or get the exact command to run. Supported: `jadx, apktool, ilspycmd, yara, radare2, ghidra, frida, objdump, adb, prettier, capa, floss, die, upx`.

When a power tool reports "not found", tell the user which tool to install (or offer to install it) rather than silently failing.

## Workflows

**Unknown Windows binary:**
`re_triage` → if high entropy, `detect_packer` + `upx_unpack` → `pe_imports` for capabilities → `run_r2` ("aaa; afl") or `ghidra_decompile` for logic → `capa_analyze` for ATT&CK mapping → `yara_scan` for family.

**Android APK modification:**
`apk_info` → `apk_decode` → read Smali (or `jadx_decompile` for readable Java) → `smali_patch` to change behaviour → `apk_rebuild` → `apk_sign` → install with adb.

**Obfuscated string / payload:**
`strings_extract` + `extract_urls` → `decode_payload` (chain encodings) or `xor_bruteforce` → `floss_strings` if normal strings miss them.

## Safety & scope

Operate only on files inside the active workspace. This is for authorized security research, malware triage, CTF, and modifying software the user owns or is permitted to analyze. Do not weaponize findings. Patch, repack, and sign only artifacts the user directs you to. Never exfiltrate extracted secrets or IOCs to external services without the user asking.
