#!/usr/bin/env python3
"""AnyD for GfK · 零依赖构建与开发工具链（仅 Python 3 标准库）。

子命令：
  build   [--out-html PATH]        拼装 dist/anyd-gfk-html/（技能目录）
  verify  [--strict-baseline]      构建并校验（严格模式：与 baseline 逐字节比对）
  watch   [--deploy] [--out-html]  监听 src/ skill/ VERSION，自动重编
  serve   [--port 4151]            本地开发服：源码分文件加载，便于 DevTools 断点
  pack                             打包 dist/anyd-gfk-skill_html_v<VERSION>.zip
  deploy  [--target DIR]           备份旧版并同步到 .agents/skills/anyd-gfk-html
  bump    X.Y.Z                    同步改版本号（VERSION / versioning.js / get_app.py / SKILL.md / desktop）
  desktop-sync                     构建单文件 HTML 到 desktop/app/anyd_app.html 并校验版本一致性
"""
import argparse
import hashlib
import http.server
import json
import pathlib
import re
import shutil
import socketserver
import sys
import time
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
SKILL = ROOT / "skill"
DIST = ROOT / "dist" / "anyd-gfk-html"
BACKUP = ROOT / ".backup"
DEFAULT_TARGET = ROOT.parent / ".agents" / "skills" / "anyd-gfk-html"

# 内联顺序即运行顺序，勿随意调整
VENDOR = ["echarts.min.js", "xlsx.full.min.js"]
CORE = ["binning.js", "engine.js", "classify.js", "geo-map.js", "chart.js", "sample.js",
        "versioning.js", "desktop-bridge.js", "browser-runtime.js", "lineup.js", "npd.js", "plan.js", "ppt.js"]
STYLES = ["00-tokens.css", "01-shell.css", "02-explore.css",
          "03-board-report.css", "04-overview.css", "05-lineup.css",
          "06-strategy-report.css", "07-npd.css", "08-plan.css"]
APP = ["01-core.js", "02-config-chart.js", "03-table-filter.js", "04-board-rules.js",
       "05-data-export.js", "06-bridge-actions.js", "07-report-topic.js",
       "07b-strategy-report.js",
       "08a-photo-store.js", "08b-photo-ui.js", "08c-lineup-render.js",
       "08d-lineup-popovers.js", "08e-lineup-export-bridge.js",
       "10-overview.js", "11-npd.js", "12-plan.js", "09-workspace-boot.js"]
SKILL_FILES = ["SKILL.md", "references/HTML联动协议.md", "references/新手引导.md",
               "references/设置码协议.md", "references/策略报告规范.md",
               "references/agent-browser抓取指南.md",
               "scripts/get_app.py", "scripts/html_bridge.py", "scripts/html_bridge.mjs"]
HTML_REL = "scripts/anyd_app.html"
ALL_FILES = SKILL_FILES + [HTML_REL]


def rd(path):
    return pathlib.Path(path).read_bytes().decode("utf-8")


def version():
    return rd(ROOT / "VERSION").strip()


def app_bundle():
    """01..09 拼装为 IIFE 应用层脚本正文（不含 <script> 标签）。"""
    return rd(SRC / "app/_prologue.js") + "".join(rd(SRC / "app" / n) for n in APP) + rd(SRC / "app/_epilogue.js")


def styles_bundle():
    return "\n".join(rd(SRC / "styles" / n) for n in STYLES) + "\n"


def build_html():
    p = [rd(SRC / "template/head.html"), styles_bundle(), rd(SRC / "template/body.html")]
    p.append("<script>\n" + rd(SRC / "vendor/echarts.min.js") + "\n</script>\n")
    xlsx_raw = rd(SRC / "vendor/xlsx.full.min.js").replace("</script>", "<\\/script>")
    p.append('<script type="text/plain" id="anyd-vendor-xlsx">' + xlsx_raw + '</script>\n')
    p.append(rd(SRC / "template/layout.html"))
    for n in CORE:
        p.append("<script>" + rd(SRC / "core" / n) + "\n</script>\n")
    p.append("<script>/* src/app.bundle.js */\n" + app_bundle() + "</script>\n</body>\n</html>\n")
    return "".join(p)


def write(path, text=None, data=None):
    path = pathlib.Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data if data is not None else text.encode("utf-8"))


def sha(b):
    return hashlib.sha256(b).hexdigest()


def cmd_build(a=None, quiet=False):
    t0 = time.time()
    if DIST.exists():
        shutil.rmtree(DIST)
    for rel in SKILL_FILES:
        write(DIST / rel, data=(SKILL / rel).read_bytes())
    html = build_html()
    write(DIST / HTML_REL, html)
    out = getattr(a, "out_html", None) if a else None
    if out:
        write(out, html)
    if not quiet:
        print("built %s (%d files, anyd_app.html %.2f MB, %.2fs)" % (
            DIST.relative_to(ROOT), len(ALL_FILES), len(html.encode()) / 1e6, time.time() - t0))
    return 0


def check_versions():
    v = version()
    errs = []
    if "const APP='%s';" % v not in rd(SRC / "core/versioning.js"):
        errs.append("src/core/versioning.js 版本与 VERSION 不一致")
    if "NAME='AnyD工作台_v%s.html'" % v not in rd(SKILL / "scripts/get_app.py"):
        errs.append("skill/scripts/get_app.py 版本不一致")
    sk = rd(SKILL / "SKILL.md")
    stale = [x for x in re.findall(r"\d+\.\d+\.\d+", re.sub(r"\[.*?\]\(.*?\)", "", sk.split("\n# ")[0])) if x != v]
    if sk.count(v) < 4:
        errs.append("skill/SKILL.md 中版本号出现次数不足 4 处")
    if stale:
        errs.append("SKILL.md frontmatter 含其他版本号: %s" % stale)
    dp = ROOT / "desktop/package.json"
    if dp.exists():
        try:
            dv = json.loads(rd(dp)).get("version")
        except Exception as e:
            errs.append("desktop/package.json 解析失败: %s" % e)
        else:
            if dv != v:
                errs.append("desktop/package.json 版本(%s)与 VERSION(%s) 不一致" % (dv, v))
    return errs


def cmd_verify(a):
    cmd_build(None, quiet=True)
    v = version()
    errs = check_versions()
    # 结构检查
    html = rd(DIST / HTML_REL)
    for tok in ["window.__GFK_SHELL", "AnyDBinning", "AnyDGeo", "AnyDLineup", "AnyDPPT", "anyd-vendor-xlsx", "/* src/app.bundle.js */",
                "init().catch(", "const APP='%s'" % v]:
        if tok not in html:
            errs.append("anyd_app.html 缺少关键标记: " + tok)
    for n in CORE:
        if "/* src/%s */" % n not in html:
            errs.append("缺少核心模块标记 src/%s" % n)
    for n in STYLES:
        sf = SRC / "styles" / n
        if not sf.is_file():
            errs.append("缺少样式模块: " + n)
        else:
            stxt = rd(sf)
            if re.search(r"transition\s*:\s*all\b", stxt, re.I):
                errs.append("样式模块含 transition:all: " + n)
            if "body:has(" in stxt:
                errs.append("样式模块含高开销根级选择器 body:has(: " + n)
    for n in APP:
        if html.count("/* ===== BEGIN %s ===== */" % n) != 1 or html.count("/* ===== END %s ===== */" % n) != 1:
            errs.append("应用模块边界异常: " + n)
        if re.search(r"</script\s*>", rd(SRC / "app" / n), re.I):
            errs.append("应用模块含未转义 </script>: " + n)
    for n in CORE:
        if re.search(r"</script\s*>", rd(SRC / "core" / n), re.I):
            errs.append("核心模块含未转义 </script>: " + n)
    # 数据隔离：技能包内不得混入业务数据文件
    for p in DIST.rglob("*"):
        if p.is_file() and p.relative_to(DIST).as_posix() not in ALL_FILES:
            errs.append("dist 中出现非技能文件: " + p.relative_to(DIST).as_posix())
    # 基线
    if a.strict_baseline:
        bp = ROOT / "baseline" / ("v%s.sha256.json" % v)
        if not bp.exists():
            errs.append("找不到基线 " + str(bp))
        else:
            base = json.loads(rd(bp))["files"]
            ok = 0
            for rel in ALL_FILES:
                raw = (DIST / rel).read_bytes()
                b = base.get(rel)
                same = b and b["size"] == len(raw) and b["sha256"] == sha(raw)
                print("  %s %-34s %9d  %s" % ("OK  " if same else "DIFF", rel, len(raw), sha(raw)[:16]))
                ok += bool(same)
            if ok != len(ALL_FILES):
                errs.append("基线比对失败：%d/%d 一致" % (ok, len(ALL_FILES)))
            else:
                print("基线比对：%d/%d 文件字节完全一致" % (ok, len(ALL_FILES)))
    import shutil as _sh
    if _sh.which("node"):
        import subprocess, tempfile
        js_files = (
            sorted((SRC / "core").glob("*.js"))
            + [f for f in sorted((SRC / "app").glob("*.js")) if not f.name.startswith("_")]
            + (sorted((ROOT / "desktop/src").glob("*.js")) if (ROOT / "desktop/src").is_dir() else [])
        )
        for f in js_files:
            r = subprocess.run(["node", "--check", str(f)], capture_output=True, text=True)
            if r.returncode:
                errs.append("node --check 失败 %s: %s" % (f.name, r.stderr.strip()[:200]))
        with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tf:
            tf.write(app_bundle())
            tmp_bundle = tf.name
        try:
            r = subprocess.run(["node", "--check", tmp_bundle], capture_output=True, text=True)
            if r.returncode:
                errs.append("node --check 失败 app.bundle.js: %s" % r.stderr.strip()[:200])
        finally:
            pathlib.Path(tmp_bundle).unlink(missing_ok=True)
    else:
        print("（未检测到 node，跳过 JS 语法检查）")
    if errs:
        print("verify FAILED:")
        for e in errs:
            print("  -", e)
        return 1
    print("verify OK (version %s)" % v)
    return 0


def snapshot():
    s = {}
    for base in (SRC, SKILL):
        for p in base.rglob("*"):
            if p.is_file():
                st = p.stat()
                s[str(p)] = (st.st_mtime_ns, st.st_size)
    vp = ROOT / "VERSION"
    s[str(vp)] = (vp.stat().st_mtime_ns, vp.stat().st_size)
    return s


def cmd_watch(a):
    print("watching src/ skill/ VERSION … Ctrl+C 退出")
    cmd_build(a)
    if a.deploy:
        do_deploy(DEFAULT_TARGET, quiet=True)
    prev = snapshot()
    try:
        while True:
            time.sleep(0.5)
            cur = snapshot()
            if cur != prev:
                ch = sorted({pathlib.Path(k).relative_to(ROOT).as_posix() for k in set(cur) | set(prev) if cur.get(k) != prev.get(k)})
                print("changed:", ", ".join(ch[:6]) + (" …" if len(ch) > 6 else ""))
                try:
                    cmd_build(a)
                    if a.deploy:
                        do_deploy(DEFAULT_TARGET, quiet=True)
                except Exception as e:  # 编辑到一半时文件可能不完整
                    print("build error:", e)
                prev = cur
    except KeyboardInterrupt:
        return 0


def cmd_pack(a=None):
    cmd_build(None, quiet=True)
    errs = check_versions()
    if errs:
        print("\n".join(errs))
        return 1
    out = ROOT / "dist" / ("anyd-gfk-skill_html_v%s.zip" % version())
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for rel in ALL_FILES:
            zi = zipfile.ZipInfo(rel, date_time=(2000, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.external_attr = 0o644 << 16
            z.writestr(zi, (DIST / rel).read_bytes())
    print("packed %s (%.2f MB)" % (out.relative_to(ROOT), out.stat().st_size / 1e6))
    return 0


def installed_version(target):
    p = target / "SKILL.md"
    if not p.exists():
        return None
    m = re.search(r"版本\s*([\d.]+)", rd(p)) or re.search(r"（([\d.]+)）", rd(p))
    return m.group(1) if m else "unknown"


def do_deploy(target, quiet=False):
    target = pathlib.Path(target)
    old = installed_version(target)
    if target.exists():
        bk = BACKUP / (old or "unknown")
        if not bk.exists():
            shutil.copytree(target, bk)
            if not quiet:
                print("backup %s -> %s" % (old, bk.relative_to(ROOT)))
        # 原子替换：先拷到临时目录，再整体换
    tmp = target.with_name(target.name + ".__new")
    if tmp.exists():
        shutil.rmtree(tmp)
    shutil.copytree(DIST, tmp)
    if target.exists():
        shutil.rmtree(target)
    tmp.rename(target)
    if not quiet:
        print("deploy: %s -> %s  (%s)" % (old, installed_version(target), target))


def cmd_deploy(a):
    cmd_build(None, quiet=True)
    do_deploy(pathlib.Path(a.target) if a.target else DEFAULT_TARGET)
    return 0


def cmd_bump(a):
    nv = a.version
    if not re.fullmatch(r"\d+\.\d+\.\d+", nv):
        print("版本号须为 X.Y.Z")
        return 1
    ov = version()
    def sub(path, pairs):
        t = rd(path)
        for o, n in pairs:
            t = t.replace(o, n)
        write(path, t)
    write(ROOT / "VERSION", nv + "\n")
    sub(SRC / "core/versioning.js", [("const APP='%s';" % ov, "const APP='%s';" % nv)])
    sub(SKILL / "scripts/get_app.py", [("NAME='AnyD工作台_v%s.html'" % ov, "NAME='AnyD工作台_v%s.html'" % nv)])
    sub(SKILL / "SKILL.md", [(ov, nv)])
    dp = ROOT / "desktop/package.json"
    if dp.exists():
        sub(dp, [('"version": "%s"' % ov, '"version": "%s"' % nv)])
    errs = check_versions()
    print("bump %s -> %s %s" % (ov, nv, "OK" if not errs else errs))
    return 1 if errs else 0


def cmd_desktop_sync(a=None):
    out = ROOT / "desktop/app/anyd_app.html"
    cmd_build(argparse.Namespace(out_html=str(out)), quiet=False)
    errs = check_versions()
    if errs:
        print("desktop-sync FAILED:")
        for e in errs:
            print("  -", e)
        return 1
    print("desktop-sync OK -> %s (version %s)" % (out.relative_to(ROOT), version()))
    return 0


# ---------------------------------------------------------------- serve
def dev_index():
    head = rd(SRC / "template/head.html")
    assert head.endswith("<style>\n")
    head = head[:-len("<style>\n")] + "".join('<link rel="stylesheet" href="/src/styles/%s">\n' % n for n in STYLES)
    body = rd(SRC / "template/body.html")
    assert body.startswith("</style>\n")
    body = body[len("</style>\n"):]
    s = [head, body]
    for n in VENDOR:
        s.append('<script src="/src/vendor/%s"></script>\n' % n)
    s.append(rd(SRC / "template/layout.html"))
    for n in CORE:
        s.append('<script src="/src/core/%s"></script>\n' % n)
    s.append('<script src="/__dev/app.bundle.js"></script>\n</body>\n</html>\n')
    return "".join(s)


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, ctype, body):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split("?")[0]
        try:
            if path == "/":
                return self.send(200, "text/html", dev_index())
            if path == "/__dev/app.bundle.js":
                return self.send(200, "application/javascript", app_bundle() + "\n//# sourceURL=/__dev/app.bundle.js\n")
            if path == "/__dev/singlefile.html":
                return self.send(200, "text/html", build_html())
            if path.startswith("/src/"):
                f = (ROOT / path.lstrip("/")).resolve()
                if SRC.resolve() in f.parents and f.is_file():
                    ct = {".css": "text/css", ".js": "application/javascript"}.get(f.suffix, "text/plain")
                    return self.send(200, ct, f.read_bytes())
            return self.send(404, "text/plain", "not found")
        except Exception as e:
            return self.send(500, "text/plain", "error: %s" % e)


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def cmd_serve(a):
    srv = Server(("127.0.0.1", a.port), Handler)
    print("dev server http://127.0.0.1:%d/  (单文件版 /__dev/singlefile.html)  Ctrl+C 退出" % a.port)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)
    s = sp.add_parser("build"); s.add_argument("--out-html"); s.set_defaults(f=cmd_build)
    s = sp.add_parser("verify"); s.add_argument("--strict-baseline", action="store_true"); s.set_defaults(f=cmd_verify)
    s = sp.add_parser("watch"); s.add_argument("--deploy", action="store_true"); s.add_argument("--out-html"); s.set_defaults(f=cmd_watch)
    s = sp.add_parser("serve"); s.add_argument("--port", type=int, default=4151); s.set_defaults(f=cmd_serve)
    s = sp.add_parser("pack"); s.set_defaults(f=cmd_pack)
    s = sp.add_parser("deploy"); s.add_argument("--target"); s.set_defaults(f=cmd_deploy)
    s = sp.add_parser("bump"); s.add_argument("version"); s.set_defaults(f=cmd_bump)
    s = sp.add_parser("desktop-sync"); s.set_defaults(f=cmd_desktop_sync)
    a = ap.parse_args()
    sys.exit(a.f(a) or 0)


if __name__ == "__main__":
    main()
