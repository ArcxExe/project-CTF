@echo off
setlocal
title CTF - Telegram local bot
cd /d "%~dp0"
node local.mjs
if errorlevel 1 pause
