#!/bin/bash
# Christmas Bingo を起動する（ダブルクリックで実行）。ネット不要。終了はこのウィンドウを閉じるか Ctrl+C。
cd "$(dirname "$0")" || exit 1
PORT=8765
if ! lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  python3 -m http.server $PORT --bind 127.0.0.1 >/dev/null 2>&1 &
  SERVER_PID=$!
  trap 'kill $SERVER_PID 2>/dev/null' EXIT INT TERM
  sleep 1
fi
open "http://127.0.0.1:$PORT/index.html"
echo "Christmas Bingo: http://127.0.0.1:$PORT/index.html  （終了：このウィンドウを閉じる）"
[ -n "$SERVER_PID" ] && wait $SERVER_PID
