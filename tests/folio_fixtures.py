"""Synthetic logs for local packaging, reader and model-transfer checks."""

import json
from datetime import datetime, timedelta, timezone


def records(profile="editor"):
    start = datetime(2024, 2, 26, 8, 7, tzinfo=timezone(timedelta(hours=8)))
    rows = []

    def emit(day, hour, minute, sid, text, status="completed", agent="Claude Code"):
        when = start.replace(hour=hour, minute=minute) + timedelta(days=day)
        rows.append(
            dict(
                agent=agent,
                session=sid,
                timestamp=when.isoformat(),
                text=text,
                role="user",
                status=status,
                project="/home/fiction/HiddenOrchard",
            )
        )

    if profile == "tiny":
        emit(0, 11, 21, "t1", "整理目录")
    elif profile == "editor":
        for d in range(17):
            emit(d, 8, 10, f"art-{d}", "帮我整理翻译和排版。保留 private-sentence-marker。")
            emit(d, 9, 30, f"art-{d}", "排版需要检查字体和导出。")
            if d % 3:
                emit(d, 11, 20, f"art-{d}", "还有一份校样，请看一下。")
            if d % 2:
                emit(d, 18, 4, f"memo-{d}", "看看文档更新", agent="Codex")
        emit(10, 12, 6, "gallery", "顺便，做个旅行路线的便签。")
        for i in range(6):
            emit(10, 12 + i, 19, "gallery", "帮我补一段说明。")
    elif profile == "automation":
        for d in range(8):
            emit(d, 14, 2, f"debug-{d}", "排查测试和回归的分支问题", agent="Codex")
            emit(d, 15, 5, f"debug-{d}", "下一步", agent="Codex")
            emit(d, 16, 41, f"debug-{d}", "现在验证一下", agent="Codex")
        for j in range(5):
            emit(
                8,
                2 + j,
                14,
                "auto",
                "<heartbeat>scheduled</heartbeat>",
                "failed" if j < 3 else "completed",
                "Codex",
            )
        emit(3, 5, 0, "echo", "再看看", "interrupted")
        emit(3, 5, 2, "echo", "再看看")
        emit(3, 5, 7, "echo", "本地测试")
    elif profile == "curious":
        for d in range(8):
            sid = "sketch-" + str(d)
            emit(d, 8, 7, sid, "为什么这张图会挤在一起？", agent="Codex")
            emit(d, 8, 35, sid, "OK！", agent="Codex")
            emit(
                d,
                8,
                42,
                sid,
                "不对，图表的字体还没换" if d in (1, 3) else "如果再加一行说明呢？",
                agent="Codex",
            )
            emit(d, 14, 0, sid, "试试这段数据", agent="Codex")
        emit(9, 12, 0, "new-job", "给桌宠画个像素待机动作")
        emit(9, 13, 0, "new-job", "继续", "interrupted")
        emit(9, 13, 7, "new-job", "继续")
        emit(9, 13, 20, "new-job", "哦对了，再看看这份年度报告")
        emit(9, 13, 32, "new-job", "放大一点")
    elif profile == "director":
        for d in range(11):
            emit(d, 9, 5, f"edit-{d}", "帮我整理这份文档和示例。")
            emit(d, 9, 7, f"edit-{d}", "我的意思是，先放小标题，再排版。")
            emit(d, 13, 8, f"edit-{d}", "只留下目录，后面再填。", agent="Codex")
        emit(3, 11, 10, "marginalia", "我有一个想法，做一页食谱。")
        emit(3, 11, 23, "marginalia", "看看配图可以再大些吗？")
    elif profile == "nocturne":
        for d in range(6):
            emit(2 * d, 23, 12, "query", "对比前后两次的演示稿与排版", agent="Codex")
            emit(2 * d, 23, 35, "query", "再看看", agent="Codex")
            emit(2 * d, 23, 39, "query", "再看看", agent="Codex")
        emit(13, 1, 20, "other", "顺便，看一下配乐和字幕。")
        emit(14, 11, 21, "other", "之前的字幕排得怎么样")
    else:
        raise ValueError(profile)
    return sorted(rows, key=lambda x: x["timestamp"])


def write(path, profile):
    path.write_text(
        "".join(json.dumps(x, ensure_ascii=False) + "\n" for x in records(profile)), encoding="utf-8"
    )


if __name__ == "__main__":
    import sys
    from pathlib import Path

    write(Path(sys.argv[2]), sys.argv[1])
