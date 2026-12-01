#!/usr/bin/env bash
# 每日安全备份 SQLite WAL 数据库（不锁服务、不损坏 WAL），默认保留 14 天
# 配合 crontab 使用（每天凌晨 4 点备份）：
#   0 4 * * * /opt/unseen-blade-save/deploy/backup-sqlite.sh /opt/unseen-blade-save/data/unseen-blade-saves.db /opt/unseen-blade-save/backups
set -euo pipefail

DB_PATH="${1:-/opt/unseen-blade-save/data/unseen-blade-saves.db}"
BACKUP_DIR="${2:-/opt/unseen-blade-save/backups}"
KEEP_DAYS="${3:-14}"

mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_FILE="$BACKUP_DIR/unseen-blade-saves-$STAMP.db"

if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_PATH" ".backup '$OUT_FILE'"
else
  node -e "
    import { DatabaseSync } from 'node:sqlite';
    const db = new DatabaseSync(process.argv[1], { readOnly: true });
    db.exec(\"VACUUM INTO '\" + process.argv[2].replace(/'/g, \"''\") + \"'\");
    db.close();
  " "$DB_PATH" "$OUT_FILE"
fi

gzip -f "$OUT_FILE"
find "$BACKUP_DIR" -name 'unseen-blade-saves-*.db.gz' -mtime +"$KEEP_DAYS" -delete
echo "[backup] ok: ${OUT_FILE}.gz"
