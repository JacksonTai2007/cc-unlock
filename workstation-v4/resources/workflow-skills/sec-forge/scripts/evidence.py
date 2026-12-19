#!/usr/bin/env python3
"""Read-only, dependency-free tool discovery and bounded evidence views."""
import argparse
import json
import shutil
import sys
from pathlib import Path


TOOLS = {
    "python": ("python", "python3"),
    "radare2": ("r2", "radare2"),
    "rabin2": ("rabin2",),
    "jadx": ("jadx",),
    "apktool": ("apktool",),
    "java": ("java",),
    "ghidra": ("analyzeHeadless",),
}


def positive(value):
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError("must be positive")
    return number


def nonnegative(value):
    number = int(value)
    if number < 0:
        raise argparse.ArgumentTypeError("must be non-negative")
    return number


def discover(names):
    # PATH discovery is not a version check, MCP handshake or sample execution.
    return {"status": "completed", "probe": "PATH_ONLY", "tools": [
        {"name": name, "path": next((p for cmd in TOOLS[name]
          if (p := shutil.which(cmd))), None)} for name in names
    ], "executed": False, "mcpConnected": "NOT_CHECKED"}


def view(items, offset, limit, item_chars, contains=None):
    rows = []
    count = 0
    for index, item in enumerate(items):
        text = item if isinstance(item, str) else json.dumps(item, ensure_ascii=False)
        if contains is not None and contains.casefold() not in text.casefold():
            continue
        if offset <= count < offset + limit:
            rows.append({"index": index, "text": text[:item_chars],
                         "truncated": len(text) > item_chars, "characters": len(text)})
        count += 1
    end = offset + len(rows)
    return {"totalMatched": count, "offset": offset, "returned": len(rows),
            "nextOffset": end if end < count else None, "items": rows}


def page(file, fmt, key, encoding, **options):
    source = file.resolve(strict=True)
    with source.open("r", encoding=encoding, errors="strict") as handle:
        if fmt == "json":
            data = json.load(handle)
            if key is not None:
                if not isinstance(data, dict) or key not in data:
                    raise ValueError("JSON top-level key not found: " + key)
                data = data[key]
            if not isinstance(data, list):
                raise ValueError("JSON evidence must be an array; use --key for a top-level array")
            result = view(data, **options)
        else:
            if key is not None:
                raise ValueError("--key requires --format json")
            # Iterate instead of loading a full disassembly/log into memory.
            result = view((line.rstrip("\r\n") for line in handle), **options)
    return {"status": "completed", "source": str(source), "format": fmt,
            "indexBase": 0, "encoding": encoding, **result}


def search(root, query, **options):
    root = root.resolve(strict=True)
    if not root.is_dir():
        raise ValueError("search root must be a directory")
    def matches():
        for file in sorted(root.rglob("*.md")):
            if file.is_symlink() or not file.resolve().is_relative_to(root):
                continue
            with file.open("r", encoding="utf-8-sig", errors="strict") as handle:
                for line_number, line in enumerate(handle, 1):
                    if query.casefold() in line.casefold():
                        yield {"file": str(file.relative_to(root)), "line": line_number,
                               "text": line.rstrip("\r\n")}
    return {"status": "completed", "root": str(root), "query": query,
            **view(matches(), **options)}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    status = sub.add_parser("status", help="Locate selected tools without launching them")
    status.add_argument("names", nargs="*", choices=tuple(TOOLS))
    page_parser = sub.add_parser("page", help="Page existing text or JSON array evidence")
    page_parser.add_argument("file", type=Path)
    page_parser.add_argument("--format", choices=("text", "json"), default="text")
    page_parser.add_argument("--key")
    page_parser.add_argument("--encoding", default="utf-8-sig")
    page_parser.add_argument("--contains", help="Literal, case-insensitive filter (not regex)")
    search_parser = sub.add_parser("search", help="Search selected local Markdown references")
    search_parser.add_argument("query")
    search_parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    for target in (page_parser, search_parser):
        target.add_argument("--offset", type=nonnegative, default=0)
        target.add_argument("--limit", type=positive, default=20)
        target.add_argument("--item-chars", type=positive, default=800)
    args = parser.parse_args(argv)
    try:
        if args.action == "status":
            result = discover(args.names or list(TOOLS))
        else:
            if args.limit > 200 or args.item_chars > 8000 or args.limit * args.item_chars > 24000:
                raise ValueError("view budget exceeded: limit <= 200, item-chars <= 8000, product <= 24000")
            options = {"offset": args.offset, "limit": args.limit, "item_chars": args.item_chars}
            result = (page(args.file, args.format, args.key, args.encoding,
                           contains=args.contains, **options) if args.action == "page"
                      else search(args.root, args.query, **options))
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except (OSError, ValueError, LookupError) as error:
        print(json.dumps({"status": "error", "action": args.action,
                          "error": str(error)}, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    raise SystemExit(main())
