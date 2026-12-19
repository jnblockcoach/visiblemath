#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

PORT=9999
URL="http://localhost:${PORT}"

if command -v python3 >/dev/null 2>&1; then
  PYTHON=python3
elif command -v python >/dev/null 2>&1; then
  PYTHON=python
else
  echo "错误：未找到 Python，请先安装 Python 3。" >&2
  exit 1
fi

# 端口已占用时给出明确提示
if (exec 3<>"/dev/tcp/127.0.0.1/${PORT}") 2>/dev/null; then
  exec 3>&-
  echo "端口 ${PORT} 已被占用，请关闭占用该端口的程序后重试。" >&2
  exit 1
fi

echo "VisibleMath 正在启动..."
echo "主界面：${URL}/"
echo "2D 绘图器：${URL}/2d/"
echo "3D 绘图器：${URL}/3d/"
echo "平面几何绘图板：${URL}/geometry/"
echo "统计与概率：${URL}/stats/"
echo "立体几何绘图板：${URL}/solid/"
echo "按 Ctrl+C 停止服务器。"
echo

exec "${PYTHON}" -c '
import http.server
import sys

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()
' "${PORT}"
