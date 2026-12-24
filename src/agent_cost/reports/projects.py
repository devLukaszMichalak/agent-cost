"""Cost per project."""

import os
import sqlite3
from collections import defaultdict
from collections.abc import Iterable
from pathlib import Path

from agent_cost.projects import NO_PROJECT
from agent_cost.reports.groups import Group
from agent_cost.reports.types import Project, ProjectSession
from agent_cost.usage import SessionKey


class ProjectNames:
    """Which project each session belongs to."""

    def __init__(self, folders: dict[SessionKey, str]) -> None:
        self._folders = folders
        self._roots = _outermost({folder for folder in folders.values() if folder})

    @classmethod
    def load(cls, db: sqlite3.Connection) -> "ProjectNames":
        rows = db.execute("SELECT provider, session, project FROM sessions")
        return cls({(provider, session): project for provider, session, project in rows})

    def folder(self, session: SessionKey) -> str | None:
        """The session's project folder, NO_PROJECT for a chat, None if it is not known.

        A folder inside another project belongs to that project: its own .git may be gone.
        """
        folder = self._folders.get(session)
        if not folder:
            return folder
        return next((root for root in self._roots if _inside(folder, root)), folder)


def project_label(folder: str | None) -> str:
    if folder is None:
        return "Unknown folder"
    if folder == NO_PROJECT:
        return "Chats without a project"
    return Path(folder).name or folder


def cost_by_project(groups: Iterable[Group], names: ProjectNames) -> list[Project]:
    """Projects and their sessions, most expensive first."""
    sessions: dict[SessionKey, ProjectSession] = {}
    for group in groups:
        entry = sessions.setdefault(
            (group.provider, group.session),
            {"provider": group.provider, "cost": 0.0, "day": group.day},
        )
        entry["cost"] += group.dollars
        entry["day"] = min(entry["day"], group.day)

    by_folder: defaultdict[str | None, list[ProjectSession]] = defaultdict(list)
    for key, session in sessions.items():
        if session["cost"] > 0:
            by_folder[names.folder(key)].append(session)
    return sorted(
        (_project(folder, found) for folder, found in by_folder.items()),
        key=lambda project: -project["cost"],
    )


def _project(folder: str | None, sessions: list[ProjectSession]) -> Project:
    providers: defaultdict[str, float] = defaultdict(float)
    for session in sessions:
        providers[session["provider"]] += session["cost"]
    return {
        "name": project_label(folder),
        "path": folder or "",
        "cost": sum(providers.values()),
        "sessions": sorted(sessions, key=lambda session: -session["cost"]),
        "providers": dict(providers),
    }


def _outermost(folders: Iterable[str]) -> list[str]:
    roots: list[str] = []
    for folder in sorted(folders, key=lambda path: (len(path), path)):
        if not any(_inside(folder, root) for root in roots):
            roots.append(folder)
    return roots


def _inside(folder: str, root: str) -> bool:
    return (os.path.normcase(folder) + os.sep).startswith(os.path.normcase(root) + os.sep)
