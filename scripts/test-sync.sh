#!/bin/bash
# WebDAV 同步功能综合测试
# 覆盖：创建/更新/删除笔记、分类操作、全量同步、云端下载等

BASE="http://localhost:3001"
PASS=0
FAIL=0
TOTAL=0

# ========== 工具函数 ==========

json_get() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }

assert_eq() {
  TOTAL=$((TOTAL+1))
  local desc="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then
    echo "  ✅ $desc"
    PASS=$((PASS+1))
  else
    echo "  ❌ $desc (期望: $expected, 实际: $actual)"
    FAIL=$((FAIL+1))
  fi
}

assert_contains() {
  TOTAL=$((TOTAL+1))
  local desc="$1" needle="$2" haystack="$3"
  if echo "$haystack" | grep -q "$needle"; then
    echo "  ✅ $desc"
    PASS=$((PASS+1))
  else
    echo "  ❌ $desc (未包含: $needle)"
    FAIL=$((FAIL+1))
  fi
}

assert_gt() {
  TOTAL=$((TOTAL+1))
  local desc="$1" val="$2" threshold="$3"
  if [ "$val" -gt "$threshold" ] 2>/dev/null; then
    echo "  ✅ $desc"
    PASS=$((PASS+1))
  else
    echo "  ❌ $desc ($val 不大于 $threshold)"
    FAIL=$((FAIL+1))
  fi
}

api_post() { curl -s -X POST "$BASE$1" -H 'Content-Type: application/json' -d "$2"; }
api_put()  { curl -s -X PUT  "$BASE$1" -H 'Content-Type: application/json' -d "$2"; }
api_get()  { curl -s "$BASE$1"; }
api_del()  { curl -s -X DELETE "$BASE$1"; }

sync_now() { api_post "/api/sync" "{}"; }

# 等待自动触发同步完成（sync-trigger 是异步的）
wait_sync() { sleep 2; }

echo "========================================"
echo "  WebDAV 同步综合测试"
echo "========================================"
echo ""

# ========== 1. 基础连接测试 ==========
echo "【1】基础连接与状态"

RES=$(api_get "/api/sync")
assert_eq "GET /api/sync 返回 configured=true" "True" "$(echo "$RES" | json_get "['configured']")"

RES=$(sync_now)
assert_eq "POST /api/sync 成功" "True" "$(echo "$RES" | json_get "['success']")"
assert_eq "空库同步 errors 为空" "0" "$(echo "$RES" | json_get " .get('results',{}).get('errors',[]).__len__()")"

echo ""

# ========== 2. 创建笔记 → 自动上传 ==========
echo "【2】创建笔记 → 自动上传到云端"

RES=$(api_post "/api/notes" '{"title":"测试笔记A","content":"笔记A的内容，用于同步测试"}')
NOTE_A_ID=$(echo "$RES" | json_get "['id']")
assert_contains "创建笔记A成功" "测试笔记A" "$RES"

wait_sync
RES=$(sync_now)
UPLOADED=$(echo "$RES" | json_get "['results']['uploaded']")
SKIPPED=$(echo "$RES" | json_get "['results']['skipped']")
# 笔记已通过 sync-trigger 自动上传，全量同步应该 skip
assert_eq "笔记A已被自动上传(全量同步skip)" "1" "$SKIPPED"

echo ""

# ========== 3. 更新笔记 → 自动同步上传 ==========
echo "【3】更新笔记内容 → 自动同步"

api_put "/api/notes/$NOTE_A_ID" '{"content":"笔记A更新后的内容，第二版"}' > /dev/null
wait_sync
RES=$(sync_now)
SKIPPED=$(echo "$RES" | json_get "['results']['skipped']")
assert_eq "更新后自动同步(全量同步skip)" "1" "$SKIPPED"

echo ""

# ========== 4. 创建多篇笔记 → 批量同步 ==========
echo "【4】创建多篇笔记 → 批量同步验证"

RES=$(api_post "/api/notes" '{"title":"测试笔记B","content":"笔记B内容"}')
NOTE_B_ID=$(echo "$RES" | json_get "['id']")

RES=$(api_post "/api/notes" '{"title":"测试笔记C","content":"笔记C内容，包含特殊字符：<>&\"引号"}')
NOTE_C_ID=$(echo "$RES" | json_get "['id']")

wait_sync
RES=$(sync_now)
SKIPPED=$(echo "$RES" | json_get "['results']['skipped']")
ERRORS=$(echo "$RES" | json_get " .get('results',{}).get('errors',[]).__len__()")
assert_eq "3篇笔记全部同步(skip=3)" "3" "$SKIPPED"
assert_eq "批量同步无错误" "0" "$ERRORS"

echo ""

# ========== 5. 分类操作 → 笔记路径变更 ==========
echo "【5】分类操作 → 笔记归类后路径变更"

RES=$(api_post "/api/categories" '{"name":"测试分类","icon":"📂"}')
CAT_ID=$(echo "$RES" | json_get "['id']")
assert_contains "创建分类成功" "测试分类" "$RES"

# 将笔记A移到分类下
api_put "/api/notes/$NOTE_A_ID" "{\"categoryId\":\"$CAT_ID\"}" > /dev/null
wait_sync
RES=$(sync_now)
ERRORS=$(echo "$RES" | json_get " .get('results',{}).get('errors',[]).__len__()")
assert_eq "笔记归类后同步无错误" "0" "$ERRORS"

echo ""

# ========== 6. 笔记改名 → 云端旧文件删除+新文件创建 ==========
echo "【6】笔记改名 → 云端文件重命名"

api_put "/api/notes/$NOTE_A_ID" '{"title":"测试笔记A-改名"}' > /dev/null
wait_sync
RES=$(sync_now)
ERRORS=$(echo "$RES" | json_get " .get('results',{}).get('errors',[]).__len__()")
assert_eq "改名后同步无错误" "0" "$ERRORS"

# 验证能通过 GET 拿到新标题
RES=$(api_get "/api/notes/$NOTE_A_ID")
assert_contains "笔记标题已更新" "测试笔记A-改名" "$RES"

echo ""

# ========== 7. 分类重命名 → 云端目录变更 ==========
echo "【7】分类重命名 → 云端目录迁移"

api_put "/api/categories/$CAT_ID" '{"name":"测试分类-改名"}' > /dev/null
wait_sync
RES=$(sync_now)
ERRORS=$(echo "$RES" | json_get " .get('results',{}).get('errors',[]).__len__()")
assert_eq "分类改名后同步无错误" "0" "$ERRORS"

echo ""

# ========== 8. 删除笔记 → 云端同步删除 ==========
echo "【8】删除笔记 → 云端文件删除"

api_del "/api/notes/$NOTE_B_ID" > /dev/null
wait_sync
RES=$(sync_now)
SKIPPED=$(echo "$RES" | json_get "['results']['skipped']")
# 删除后剩 2 篇笔记
assert_eq "删除后剩余笔记同步(skip=2)" "2" "$SKIPPED"

echo ""

# ========== 9. 删除分类 → 云端目录清理 ==========
echo "【9】删除分类 → 笔记移到根目录"

api_del "/api/categories/$CAT_ID" > /dev/null
wait_sync
RES=$(sync_now)
ERRORS=$(echo "$RES" | json_get " .get('results',{}).get('errors',[]).__len__()")
assert_eq "删除分类后同步无错误" "0" "$ERRORS"

echo ""

# ========== 10. 全量同步幂等性 ==========
echo "【10】全量同步幂等性（连续两次结果一致）"

RES1=$(sync_now)
SKIP1=$(echo "$RES1" | json_get "['results']['skipped']")
UP1=$(echo "$RES1" | json_get "['results']['uploaded']")
DOWN1=$(echo "$RES1" | json_get "['results']['downloaded']")

RES2=$(sync_now)
SKIP2=$(echo "$RES2" | json_get "['results']['skipped']")
UP2=$(echo "$RES2" | json_get "['results']['uploaded']")
DOWN2=$(echo "$RES2" | json_get "['results']['downloaded']")

assert_eq "两次同步skip一致" "$SKIP1" "$SKIP2"
assert_eq "第二次无上传" "0" "$UP2"
assert_eq "第二次无下载" "0" "$DOWN2"

echo ""

# ========== 11. 特殊内容：Markdown + 中文 + frontmatter 特殊字符 ==========
echo "【11】特殊内容笔记同步"

RES=$(api_post "/api/notes" '{"title":"标题含: 冒号","content":"# 标题\n\n```js\nconst x = 1;\n```\n\n> 引用\n\n---\n分隔线"}')
NOTE_D_ID=$(echo "$RES" | json_get "['id']")
assert_contains "创建含冒号标题笔记" "冒号" "$RES"

wait_sync
RES=$(sync_now)
ERRORS=$(echo "$RES" | json_get " .get('results',{}).get('errors',[]).__len__()")
assert_eq "特殊内容同步无错误" "0" "$ERRORS"

echo ""

# ========== 12. 空内容笔记 ==========
echo "【12】空内容笔记同步"

RES=$(api_post "/api/notes" '{"title":"空内容笔记","content":""}')
NOTE_E_ID=$(echo "$RES" | json_get "['id']")
wait_sync
RES=$(sync_now)
ERRORS=$(echo "$RES" | json_get " .get('results',{}).get('errors',[]).__len__()")
assert_eq "空内容笔记同步无错误" "0" "$ERRORS"

echo ""

# ========== 13. 并发同步不死锁 ==========
echo "【13】并发同步请求（验证锁机制）"

sync_now > /dev/null &
PID1=$!
sync_now > /dev/null &
PID2=$!
sync_now > /dev/null &
PID3=$!
wait $PID1 $PID2 $PID3
RES=$(sync_now)
assert_eq "并发后同步仍正常" "True" "$(echo "$RES" | json_get "['success']")"

echo ""

# ========== 清理测试数据 ==========
echo "【清理】删除所有测试数据"

for ID in $NOTE_A_ID $NOTE_C_ID $NOTE_D_ID $NOTE_E_ID; do
  api_del "/api/notes/$ID" > /dev/null 2>&1
done
wait_sync

echo ""
echo "========================================"
echo "  测试结果: $PASS/$TOTAL 通过, $FAIL 失败"
echo "========================================"

[ "$FAIL" -eq 0 ] && exit 0 || exit 1
