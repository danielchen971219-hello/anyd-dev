#!/usr/bin/env python3
"""把技能自带的工作台 HTML 复制成一个可下载文件，输出文件路径（不读出内容，不进对话）。
用法：python scripts/get_app.py [--out 目录或文件路径]
之后用平台的「从沙箱下载文件」把输出的 file 下载到用户工作空间。"""
import argparse,json,pathlib,shutil
NAME='AnyD工作台_v4.19.0.html'
here=pathlib.Path(__file__).resolve().parent
a=argparse.ArgumentParser();a.add_argument('--out',default='');args=a.parse_args()
out=pathlib.Path(args.out).expanduser() if args.out else pathlib.Path.cwd()/NAME
if out.is_dir() or (args.out and not out.suffix):out=out/NAME
out.parent.mkdir(parents=True,exist_ok=True)
shutil.copyfile(here/'anyd_app.html',out)
print(json.dumps({'ok':True,'file':str(out.resolve()),'name':NAME,'sizeMB':round(out.stat().st_size/1e6,2),'next':'用「从沙箱下载文件」把 file 下载到用户工作空间，文件名 '+NAME},ensure_ascii=False))
