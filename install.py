"""Creates (or updates) the Agent Cost shortcuts on the Desktop and in the Start menu.

The shortcuts run app.py with pythonw.exe (no console window), use assets/agent-cost.ico and
carry the same AppUserModelID as the window, so a pinned taskbar icon and the running window
are one button. Requires pywin32. Run: python install.py
"""
import os
import sys

import pythoncom
from win32com.propsys import propsys, pscon
from win32com.shell import shell, shellcon

from app import APP_ID, HERE, ICON

NAME = "Agent Cost"


def make_shortcut(folder):
    path = os.path.join(folder, NAME + ".lnk")
    link = pythoncom.CoCreateInstance(shell.CLSID_ShellLink, None, pythoncom.CLSCTX_INPROC_SERVER,
                                      shell.IID_IShellLink)
    link.SetPath(os.path.join(os.path.dirname(sys.executable), "pythonw.exe"))
    link.SetArguments(f'"{os.path.join(HERE, "app.py")}"')
    link.SetWorkingDirectory(HERE)
    link.SetIconLocation(ICON, 0)
    link.SetDescription("Estimated API cost of your AI coding agents")
    store = link.QueryInterface(propsys.IID_IPropertyStore)
    store.SetValue(pscon.PKEY_AppUserModel_ID, propsys.PROPVARIANTType(APP_ID, pythoncom.VT_LPWSTR))
    store.Commit()
    link.QueryInterface(pythoncom.IID_IPersistFile).Save(path, 0)
    return path


def main():
    for csidl in (shellcon.CSIDL_DESKTOPDIRECTORY, shellcon.CSIDL_PROGRAMS):
        print("wrote", make_shortcut(shell.SHGetFolderPath(0, csidl, None, 0)))
    # ask Explorer to refresh cached icons
    shell.SHChangeNotify(shellcon.SHCNE_ASSOCCHANGED, shellcon.SHCNF_IDLIST, None, None)


if __name__ == "__main__":
    main()
