"""Capture an Electron message box and dismiss it with Escape on an isolated Xvfb display."""
import ctypes as c
import re
import subprocess
import sys
import time

import gi

gi.require_version('Gdk', '3.0')
from gi.repository import Gdk

parent, path, width, height = sys.argv[1:]
root = Gdk.get_default_root_window()
for _ in range(80):
    tree = subprocess.check_output(['xwininfo', '-root', '-tree'], text=True)
    for line in tree.splitlines():
        match = re.match(r'\s*(0x[0-9a-f]+).*?\s(\d+)x(\d+)\S+\s+([+-]\d+)([+-]\d+)', line)
        if not match:
            continue
        xid, w, h, x, y = (int(value, 0) for value in match.groups())
        if xid == int(parent) or w < 180 or h < 80:
            continue
        props = subprocess.run(['xprop', '-id', hex(xid), 'WM_TRANSIENT_FOR', '_NET_WM_WINDOW_TYPE'],
                               capture_output=True, text=True).stdout
        if hex(int(parent)) not in props and '_NET_WM_WINDOW_TYPE_DIALOG' not in props:
            continue
        info = subprocess.check_output(['xwininfo', '-id', hex(xid)], text=True)
        if 'IsViewable' not in info:
            continue
        time.sleep(.45)
        cw, ch = max(int(width), x+w), max(int(height), y+h)
        assert x >= 0 and y >= 0 and cw <= root.get_width() and ch <= root.get_height(), (x, y, w, h)
        Gdk.pixbuf_get_from_window(root, 0, 0, cw, ch).savev(path, 'png', [], [])
        lib = c.CDLL('libX11.so.6')
        test = c.CDLL('libXtst.so.6')
        lib.XOpenDisplay.restype = c.c_void_p
        display = c.c_void_p(lib.XOpenDisplay(None))
        lib.XSetInputFocus(display, c.c_ulong(xid), 2, 0)
        key = lib.XKeysymToKeycode(display, 0xff1b)
        for pressed in (1, 0):
            test.XTestFakeKeyEvent(display, key, pressed, 0)
        lib.XSync(display, 0)
        print(x, y, w, h)
        sys.exit(0)
    time.sleep(.1)
raise RuntimeError('No visible native dialog\n' + tree)
