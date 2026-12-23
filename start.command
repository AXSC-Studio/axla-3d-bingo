#!/bin/bash
# Christmas Bingo を起動する（ダブルクリックで実行）。ネット不要。終了はこのウィンドウを閉じるか Ctrl+C。
cd "$(dirname "$0")" || exit 1
PORT=8765
if ! lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  # Cache-Control: no-store を付ける。ブラウザが古いファイルと新しいファイルを混ぜて読むと、起動できなくなるため
  python3 -c 'import sys, http.server as h
class NoCache(h.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()
h.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), NoCache).serve_forever()' $PORT >/dev/null 2>&1 &
  SERVER_PID=$!
  trap 'kill $SERVER_PID 2>/dev/null' EXIT INT TERM
  sleep 1
fi
open "http://127.0.0.1:$PORT/index.html"
echo "Christmas Bingo: http://127.0.0.1:$PORT/index.html  （終了：このウィンドウを閉じる）"
[ -n "$SERVER_PID" ] && wait $SERVER_PID
