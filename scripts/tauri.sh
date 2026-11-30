#!/usr/bin/env bash
# Git Bash puts Git's own DLLs ahead of MSYS2's, which breaks gcc/windres for
# the windows-gnu Rust toolchain. Put MSYS2 first, then run the Tauri CLI.
export PATH="/c/msys64/mingw64/bin:$PATH"
exec npx tauri "$@"
