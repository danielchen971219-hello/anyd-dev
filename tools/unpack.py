#!/usr/bin/env python3
"""把官方发布的 anyd-gfk-skill_html_vX.Y.Z.zip 无损拆解为模块化源码工程（一次性使用）。

用法：python3 tools/unpack.py <skill.zip>

关键约束（保证与原包字节级一致）：
  * 只能用 raw.split("\\n") 切行，禁止 splitlines()（内联 echarts/xlsx 含 \\r \\u2028 \\u2029）。
  * 所有文本以 UTF-8 + LF 写出（write_bytes）。
"""
import hashlib
import json
import pathlib
import re
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SKILL_FILES = [
    "SKILL.md",
    "references/HTML联动协议.md",
    "references/新手引导.md",
    "references/设置码协议.md",
    "scripts/get_app.py",
    "scripts/html_bridge.py",
    "scripts/html_bridge.mjs",
]
APP_HTML = "scripts/anyd_app.html"


def w(rel, text):
    p = ROOT / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(text.encode("utf-8"))


def j(lines, a, b):
    """严格 LF 行号 a..b（1 基，含两端）拼回文本，不带末尾换行。"""
    return "\n".join(lines[a - 1:b])


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    z = zipfile.ZipFile(sys.argv[1])

    # ---- 基线哈希 ----
    base = {}
    for info in z.infolist():
        raw = z.read(info.filename)
        base[info.filename] = {"size": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
    ver = re.search(r"const APP='([^']+)'", z.read(APP_HTML).decode("utf-8")).group(1)
    w("baseline/v%s.sha256.json" % ver, json.dumps({"version": ver, "files": base}, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    w("VERSION", ver + "\n")

    # ---- 技能文件（原样字节）----
    for name in SKILL_FILES:
        p = ROOT / "skill" / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(z.read(name))

    # ---- anyd_app.html ----
    raw = z.read(APP_HTML).decode("utf-8")
    L = raw.split("\n")
    assert L[-1] == "" and raw.endswith("\n")
    L = L[:-1]  # 去掉末尾空串，行即 L[i-1]

    def find(pred, start=1):
        for i in range(start, len(L) + 1):
            if pred(L[i - 1]):
                return i
        raise SystemExit("marker not found")

    i_style = find(lambda s: s == "<style>")
    i_style_end = find(lambda s: s == "</style>", i_style)
    i_shell = find(lambda s: s.startswith('<script id="gfk-shell">'), i_style_end)
    assert L[i_shell].startswith("<script>") and L[i_shell] == "<script>"  # echarts 起始行
    i_ech_start = i_shell + 1
    i_ech_end = find(lambda s: s == "</script>", i_ech_start)
    assert L[i_ech_end].startswith("<script>/*! xlsx.js")
    i_xlsx_start = i_ech_end + 1
    i_xlsx_end = find(lambda s: s == "</script>", i_xlsx_start)
    assert L[i_xlsx_end] == '<script>window.GFK_LAYOUT="B";</script>'
    i_layout = i_xlsx_end + 1

    w("src/template/head.html", j(L, 1, i_style) + "\n")
    w("src/styles/main.css", j(L, i_style + 1, i_style_end - 1) + "\n")
    w("src/template/body.html", j(L, i_style_end, i_shell) + "\n")
    w("src/vendor/echarts.min.js", j(L, i_ech_start + 1, i_ech_end - 1))
    xl = j(L, i_xlsx_start, i_xlsx_end - 1)
    assert xl.startswith("<script>")
    w("src/vendor/xlsx.full.min.js", xl[len("<script>"):])
    w("src/template/layout.html", L[i_layout - 1] + "\n")

    # ---- 核心引擎模块 ----
    i = i_layout + 1
    order = []
    while not L[i - 1].startswith("<script>/* src/app.bundle.js */"):
        m = re.match(r"<script>/\* src/([\w.\-]+) \*/", L[i - 1])
        assert m, (i, L[i - 1])
        end = find(lambda s: s == "</script>", i)
        body = j(L, i, end - 1)
        w("src/core/" + m.group(1), body[len("<script>"):])
        order.append(m.group(1))
        i = end + 1
    i_bundle = i

    # ---- 应用层 ----
    assert L[i_bundle] .startswith("/* AnyD")
    i_first = find(lambda s: s.startswith("/* ===== BEGIN "), i_bundle)
    w("src/app/_prologue.js", j(L, i_bundle + 1, i_first - 1) + "\n")
    i = i_first
    app_order = []
    while L[i - 1].startswith("/* ===== BEGIN "):
        name = re.match(r"/\* ===== BEGIN (\S+) ===== \*/", L[i - 1]).group(1)
        end = find(lambda s: s == "/* ===== END %s ===== */" % name, i)
        w("src/app/" + name, j(L, i, end) + "\n")
        app_order.append(name)
        i = end + 1
    i_close = find(lambda s: s == "</script>", i)
    w("src/app/_epilogue.js", j(L, i, i_close - 1) + "\n")
    assert L[i_close] == "</body>" and L[i_close + 1] == "</html>" and i_close + 2 == len(L)

    print("version:", ver)
    print("core order:", order)
    print("app order:", app_order)


if __name__ == "__main__":
    main()
