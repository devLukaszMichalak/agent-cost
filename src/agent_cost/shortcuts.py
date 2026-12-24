"""Creates or updates the Agent Cost shortcuts on the Desktop and in the Start menu.

They run app.py with pythonw.exe (no console window) and carry the window's taskbar identity, so
a pinned icon and the running window are one button.
"""

import sys
from pathlib import Path
from typing import Any

import pythoncom
from win32com.propsys import propsys, pscon
from win32com.shell import shell, shellcon

from agent_cost.paths import APP_DIR, ICON
from agent_cost.window import APP_ID

NAME = "Agent Cost"


def main() -> None:
    for place in (shellcon.CSIDL_DESKTOPDIRECTORY, shellcon.CSIDL_PROGRAMS):
        folder = Path(shell.SHGetFolderPath(0, place, 0, 0))
        print("wrote", make_shortcut(folder))
    # ask Explorer to refresh cached icons
    shell.SHChangeNotify(shellcon.SHCNE_ASSOCCHANGED, shellcon.SHCNF_IDLIST, None, None)


def make_shortcut(folder: Path) -> Path:
    path = folder / f"{NAME}.lnk"
    link: Any = pythoncom.CoCreateInstance(
        shell.CLSID_ShellLink, None, pythoncom.CLSCTX_INPROC_SERVER, shell.IID_IShellLink
    )
    link.SetPath(str(Path(sys.executable).with_name("pythonw.exe")))
    link.SetArguments(f'"{APP_DIR / "app.py"}"')
    link.SetWorkingDirectory(str(APP_DIR))
    link.SetIconLocation(str(ICON), 0)
    link.SetDescription("Estimated API cost of your AI coding agents")
    identity = link.QueryInterface(propsys.IID_IPropertyStore)
    value = propsys.PROPVARIANTType(APP_ID, pythoncom.VT_LPWSTR)
    identity.SetValue(pscon.PKEY_AppUserModel_ID, value)
    identity.Commit()
    link.QueryInterface(pythoncom.IID_IPersistFile).Save(str(path), 0)
    return path


if __name__ == "__main__":
    main()
