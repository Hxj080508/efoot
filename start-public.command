#!/bin/bash
# 双击运行：启动本地服务 + 公网地址
# 保持窗口开着，公网网址才有效；关掉窗口网址失效。

cd "$(dirname "$0")" || exit 1
PORT=5178

# 防止电脑休眠导致断线（脚本结束时自动释放）
caffeinate -i -w $$ &

# 清理上一次的本地服务，避免端口被占用
pkill -f "http.server $PORT" 2>/dev/null
sleep 0.5

python3 -m http.server "$PORT" --bind 0.0.0.0 > /tmp/efoot-http.log 2>&1 &
HTTP_PID=$!
sleep 1

if ! kill -0 "$HTTP_PID" 2>/dev/null; then
  echo "本地服务启动失败，请查看 /tmp/efoot-http.log"
  exit 1
fi

echo "本地地址：http://127.0.0.1:$PORT"
echo "正在建立公网地址，请稍候（通常 3~10 秒）…"
echo

ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
    -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes \
    -R 80:localhost:"$PORT" nokey@localhost.run > /tmp/efoot-tunnel.log 2>&1 &
SSH_PID=$!

cleanup() {
  kill "$SSH_PID" 2>/dev/null
  kill "$HTTP_PID" 2>/dev/null
  echo
  echo "已停止本地服务与公网地址。"
}
trap cleanup EXIT INT TERM

URL=""
for _ in $(seq 1 30); do
  URL=$(grep -oE "https://[a-z0-9]+\.app\.lhr\.life" /tmp/efoot-tunnel.log | head -1)
  [ -n "$URL" ] && break
  sleep 1
done

if [ -n "$URL" ]; then
  printf "%s" "$URL" > /tmp/efoot-public-url.txt
  echo "=================================================="
  echo "  手机/电脑公网地址： $URL"
  echo "=================================================="
  echo "  保持本窗口开启；关掉窗口或电脑休眠，网址即失效。"
  echo "  每次重新打开本脚本，网址都会变。"
  echo
  open "$URL"
else
  echo "公网地址建立失败，请检查网络后重试。"
  tail -5 /tmp/efoot-tunnel.log
fi

wait "$SSH_PID"
