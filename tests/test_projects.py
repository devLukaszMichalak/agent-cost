import re
from pathlib import Path

import pytest

from agent_cost import projects
from agent_cost.paths import HOME
from agent_cost.projects import NO_PROJECT, folder_from_uri, project_of


@pytest.fixture
def code(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A folder for test projects. pytest puts it in Temp, which otherwise counts as a chat."""
    monkeypatch.setattr(projects, "CHAT_FOLDERS", re.compile("(?!)"))  # matches nothing
    return tmp_path


def make_folder(path: Path) -> Path:
    path.mkdir(parents=True)
    return path


def test_a_folder_in_a_repository_belongs_to_the_repository(code: Path) -> None:
    make_folder(code / "app" / ".git")
    assert project_of(str(code / "app" / "src" / "ui")) == str(code / "app")


def test_a_worktree_belongs_to_its_main_repository(code: Path) -> None:
    worktree = make_folder(code / "worktrees" / "feature")
    main = code / "app"
    (worktree / ".git").write_text(f"gitdir: {main.as_posix()}/.git/worktrees/feature\n")
    assert project_of(str(worktree)) == str(main)


def test_a_submodule_is_a_project_of_its_own(code: Path) -> None:
    submodule = make_folder(code / "app" / "library")
    (submodule / ".git").write_text("gitdir: ../.git/modules/library\n")
    assert project_of(str(submodule)) == str(submodule)


def test_a_folder_without_a_repository_is_its_own_project(code: Path) -> None:
    assert project_of(str(code / "notes")) == str(code / "notes")


def test_the_drive_letter_is_always_written_the_same(code: Path) -> None:
    folder = str(code / "notes")
    assert project_of(folder[0].lower() + folder[1:]) == folder


@pytest.mark.parametrize(
    "folder",
    [
        r"C:\Users\me\.t3\scratch\2026-12-16-question",
        r"C:\Users\me\Documents\Codex\2026-12-07",
        r"c:\users\me\appdata\local\temp\x",
        str(HOME),
    ],
)
def test_chats_have_no_project(folder: str) -> None:
    assert project_of(folder) == NO_PROJECT


def test_reads_folders_written_as_an_address() -> None:
    assert folder_from_uri("file:///c%3A/code/my%20app") == r"c:\code\my app"
    assert folder_from_uri("https://example.com") is None
