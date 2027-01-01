"""Resolve links to repository files in the rendered site."""
from pathlib import Path
import re

REPOSITORY = Path(__file__).resolve().parents[2]
DOCS = REPOSITORY / "docs"
COMMIT = "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
BLOB = "https://github.com/jaehoon6523/app-web-agent-bridge/blob/" + COMMIT + "/"
LINK = re.compile(r"\]\((\.\./[^\s)]+)\)")


def on_page_markdown(markdown, *, page, **_):
    directory = Path(page.file.abs_src_path).parent

    def change(match):
        name, marker, anchor = match.group(1).partition("#")
        target = (directory / name).resolve()
        if target.is_relative_to(DOCS) or not target.is_relative_to(REPOSITORY):
            return match.group(0)
        return "](" + BLOB + target.relative_to(REPOSITORY).as_posix() + marker + anchor + ")"

    return LINK.sub(change, markdown)
