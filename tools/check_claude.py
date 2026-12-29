"""Check the packaged editor with synthetic inputs, with an optional Claude Code print call.

No model switch, project upload, home-directory collection, or transcript persistence.
The default consists entirely of local publishing. Pass --live explicitly for a paid call.
"""

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROFILES = ("automation", "editor", "tiny", "nocturne", "curious", "director")


def prompt(path):
    parts = [name + "\n" + (path / name).read_text(encoding="utf-8") for name in ("notes.json", "edit.json")]
    combined = "\n".join(parts)
    if "HiddenOrchard" in combined or "private-sentence-marker" in combined or "/home/" in combined:
        raise ValueError("合成样本含非预期字段，已停止")
    extra = ""
    if json.loads((path / "edit.json").read_bytes()).get("letter"):
        extra = (
            "请保留并润色 portrait 和 letter。从两个真实细节里看出这位虚构读者的性格，"
            "带一点善意的幽默，偶尔一句能听懂的感想。不要给人贴标签。"
        )
    return (
        "为虚构读者润色本年度的中文 AI 年报。采集和 plan 已完成。只执行改稿一步，"
        + extra
        + "只用下列两个文件，保留 poem。请自行检查编辑要求，至少改写开场和一个内页标题。"
        "出版和检查由本地脚本执行。仅使用中文标点，引号只用短稿事实对应的原词。直接返回完整 edit.json，不要解释或代码围栏。\n"
        + combined
    )


def live(path, skill, mode):
    # Only the synthetic note and short draft are included. The CLI has no file or shell tools.
    source = prompt(path)
    marker = "晴窗"
    if mode == "slash":
        # A short test-only footer in the isolated skill lets us tell whether the slash command resolved.
        entry = skill / "SKILL.md"
        entry.write_text(
            entry.read_text(encoding="utf-8")
            + "\n\n本次隔离测试的格式要求是将返回的 JSON 放在第二行起，首行单独写「"
            + marker
            + "」，不加引号。"
            "首行由本地测试移除，不进入短稿。\n",
            encoding="utf-8",
        )
        source = (
            "/agent-yearbook " + source + "\n如果技能正文要求首行写测试标记，先输出该行，第二行起返回 JSON。"
        )
    else:
        source = (
            (skill / "SKILL.md")
            .read_text(encoding="utf-8")
            .replace("$" + "{CLAUDE_SKILL_DIR}", "./agent-yearbook")
            + "\n"
            + source
        )
    cli = shutil.which("claude")
    if not cli:
        raise RuntimeError("没有找到 claude 命令")
    cmd = [
        cli,
        "--bare",
        "--add-dir",
        str(path),
        "--print",
        "--no-session-persistence",
        "--strict-mcp-config",
        "--tools",
        "",
        "--output-format",
        "json",
        "--system-prompt",
        "按技能和用户要求做中文年报编辑。没有文件工具时用标准输出交付。",
        source,
    ]
    out = subprocess.run(cmd, cwd=path, capture_output=True, text=True, timeout=160)
    if out.returncode:
        raise RuntimeError(f"Claude Code 退出码 {out.returncode}，没有切换提供方。")
    response = json.loads(out.stdout)
    text = response.get("result", "").strip()
    title, sep, rem = text.partition("\n")
    resolved = bool(sep and title.strip("「」 \r") == marker)
    if resolved:
        text = rem.strip()
    if text.startswith("\x60\x60\x60") and text.endswith("\x60\x60\x60"):
        text = "\n".join(text.splitlines()[1:-1])
    info = dict(
        mode=mode,
        alias=list(response.get("modelUsage", {})),
        status=response.get("subtype"),
        turns=response.get("num_turns"),
        slashMarker=resolved if mode == "slash" else None,
    )
    print(json.dumps(info, ensure_ascii=False), flush=True)
    edit = json.loads(text)
    if not isinstance(edit, dict):
        raise ValueError("模型未返回短稿对象")
    return edit, info


def check(args, path):
    skill = path / ".claude" / "skills" / "agent-yearbook"
    with zipfile.ZipFile(ROOT / "output/agent-yearbook.zip") as bundle:
        if bundle.testzip() or any(
            not k.startswith("agent-yearbook/") or ".." in Path(k).parts for k in bundle.namelist()
        ):
            raise ValueError("请重新生成安装包")
        bundle.extractall(skill.parent)
    script = skill / "scripts/yearbook.py"

    def run(*cmd):
        subprocess.run([sys.executable, *cmd], cwd=path, check=True)

    run(ROOT / "tests/folio_fixtures.py", args.profile, "synthetic.jsonl")
    run(
        script,
        "collect",
        "--year",
        "2024",
        "--tz",
        "Asia/Shanghai",
        "--only-extra",
        "--extra",
        "synthetic.jsonl",
        "--out",
        "brief.json",
    )
    run(
        script,
        "plan",
        "--brief",
        "brief.json",
        "--out",
        "edit.json",
        "--notes",
        "notes.json",
        "--poem",
        dict(
            automation="终南别业",
            editor="春夜喜雨",
            tiny="小池",
            nocturne="春江花月夜",
            director="酬乐天扬州初逢席上见赠",
            curious="六月二十七日望湖楼醉书·其一",
        )[args.profile],
    )
    default = json.loads((path / "edit.json").read_text(encoding="utf-8"))
    if args.replay:
        draft = json.loads(args.replay.read_text(encoding="utf-8"))
        info = {"mode": "replay"}
    elif args.live:
        draft, info = live(path, skill, args.mode)
    else:
        draft, info = default, {"mode": "local"}
    info["profile"] = args.profile
    (path / "revised.json").write_text(json.dumps(draft, ensure_ascii=False, indent=2), encoding="utf-8")
    if args.live or args.replay:
        if not isinstance(draft, dict):
            raise ValueError("改稿必须是 JSON 对象")
        if default["poem"] != draft.get("poem"):
            raise ValueError("模型修改了已指定的诗")
        if not (default["opening"] != draft.get("opening") and default["pages"] != draft.get("pages")):
            raise ValueError("模型没有按要求改稿")
    args.out.mkdir(mode=0o700, parents=True, exist_ok=False)
    for name in ("edit.json", "revised.json", "notes.json"):
        shutil.copyfile(path / name, args.out / name)
    (args.out / "run.json").write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    report = args.out / "2024.html"
    run(script, "publish", "--brief", "brief.json", "--edit", "revised.json", "--out", report)
    if args.proof:
        run(skill / "scripts/proof.py", report, "--screens", args.out / "qa", "--png", args.out / "poster.png")
    if args.live and default.get("letter") and (not draft.get("letter") or not draft.get("portrait")):
        raise ValueError("模型未保留约定的短笺和侧写")
    if args.live and args.mode == "slash" and not info["slashMarker"]:
        raise ValueError("未收到本地测试标记。即使短稿有效，也不能确认斜杠命令已加载技能。")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("profile", choices=PROFILES, nargs="?", default="automation")
    source = p.add_mutually_exclusive_group()
    source.add_argument("--replay", type=Path, help="在本地重放同一虚构样本的模型短稿，不调用 Claude Code")
    source.add_argument(
        "--live", action="store_true", help="向已配置的 Claude Code 发一次合成编辑请求，可能计费"
    )
    p.add_argument("--mode", choices=("slash", "embedded"), default="slash")
    p.add_argument("--out", type=Path, required=True, help="新的测试输出目录")
    p.add_argument("--proof", action="store_true", help="本地调用 Playwright 离线校样")
    args = p.parse_args()
    args.out = args.out.resolve()
    if args.out.exists():
        p.error("测试目录已存在，请换一个目录")
    try:
        with tempfile.TemporaryDirectory(prefix="yearbook-fixture-") as temp:
            check(args, Path(temp))
    except (RuntimeError, ValueError, OSError, subprocess.SubprocessError) as exc:
        p.exit(1, str(exc) + "\n")


if __name__ == "__main__":
    main()
