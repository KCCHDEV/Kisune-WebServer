#!/usr/bin/env bash
# ส่งโค้ดขึ้นเซิร์ฟเวอร์แล้วสั่ง docker compose build + รัน
#   SERVER=user@host bash scripts/deploy.sh
# ssh จะถามรหัสผ่านเอง (แนะนำให้ใช้ SSH key แทน: ssh-copy-id user@host)
set -euo pipefail
: "${SERVER:?ตั้ง SERVER=user@host ก่อน เช่น SERVER=aithub@100.65.175.99}"
DIR="${REMOTE_DIR:-~/land-site}"

ssh "$SERVER" "mkdir -p $DIR"
# ส่งเฉพาะซอร์ส (ไม่ส่ง node_modules, ฐานข้อมูล, .env, รูปอัปโหลด)
tar --exclude=node_modules --exclude=dist --exclude=.git --exclude='*.sqlite*' --exclude=.env --exclude=uploads --exclude='.test-uploads*' -czf - . \
  | ssh "$SERVER" "tar -xzf - -C $DIR"

ssh "$SERVER" "cd $DIR && [ -f .env ] || { echo 'ยังไม่มี .env — คัดลอกจาก .env.production.example แล้วแก้ค่าก่อน'; exit 1; } && docker compose up -d --build && docker compose ps"
