"""Works out which project a session belongs to from the folder it ran in."""

import os
import re
import urllib.parse
from pathlib import Path

from agent_cost.paths import HOME

NO_PROJECT = ""

# Folders the agents' apps create for chats that don't belong to a project.
CHAT_FOLDERS = re.compile(
    r"\\(\.t3\\scratch|Documents\\Codex|scratch-workspaces|AppData\\Local\\Temp)(\\|$)", re.I
)
WORKTREE = re.compile(r"gitdir: (.+?)[\\/]\.git[\\/]worktrees[\\/]")


def project_of(folder: str) -> str:
    """The Git repository a folder is in, or the folder itself. Chats give NO_PROJECT."""
    folder = os.path.normpath(folder)
    folder = folder[:1].upper() + folder[1:]  # "c:\\" and "C:\\" are the same drive
    if CHAT_FOLDERS.search(folder) or _same(folder, HOME):
        return NO_PROJECT
    path = Path(folder)
    for at in (path, *path.parents):
        if at == at.parent or _same(at, HOME):  # reached the drive or the home folder
            break
        git = at / ".git"
        if git.is_dir():
            return str(at)
        if git.is_file():
            return _main_repository(git) or str(at)
    return folder


def folder_from_uri(uri: str) -> str | None:
    r"""file:///c%3A/Users/me/app -> c:\Users\me\app"""
    path = urllib.parse.unquote(uri)
    return os.path.normpath(path.removeprefix("file:///")) if path.startswith("file:///") else None


def _main_repository(git_file: Path) -> str | None:
    """A worktree's main repository. None for a submodule, which is a project of its own."""
    try:
        match = WORKTREE.match(git_file.read_text(encoding="utf8"))
    except OSError:
        return None
    return os.path.normpath(match[1]) if match else None


def _same(a: str | Path, b: str | Path) -> bool:
    return os.path.normcase(a) == os.path.normcase(b)
