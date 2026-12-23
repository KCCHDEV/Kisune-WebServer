# Kitsune

Kitsune เป็นเว็บเซิร์ฟเวอร์ Go สำหรับหน้า HTML, JSON API และตัวอย่าง WebSocket กับ Server-Sent Events ใช้ `net/http`, `html/template` และ SQLite หน้าเว็บ, JavaScript, CSS และฟอนต์ฝังอยู่ใน executable

## เริ่มใช้งาน

ใช้ Go 1.25 ขึ้นไป จากนั้นรันคำสั่งต่อไปนี้ที่โฟลเดอร์โปรเจกต์

```sh
go run .
```

เปิด [http://localhost:3000](http://localhost:3000) เซิร์ฟเวอร์จะสร้าง `data.sqlite` เมื่อเริ่มรัน

```sh
go test ./...
go vet ./...
go build -o dist/kitsune .
```

บน Windows ใช้ `go build -o dist/kitsune.exe .` แล้วรัน `./dist/kitsune.exe` ตัว executable อ่านและสร้างฐานข้อมูลเทียบกับไดเรกทอรีที่ใช้รัน หรือจากพาธที่กำหนดใน `DB_FILE`

## เส้นทาง

| เส้นทาง | การทำงาน |
| --- | --- |
| `/`, `/docs`, `/examples` | หน้าเว็บ คู่มือ และตัวอย่าง |
| `/users` | จัดการข้อมูลผู้ใช้ตัวอย่าง |
| `/api/hello`, `/api/users`, `/api/me` | JSON API สำหรับทักทาย จัดการผู้ใช้ตัวอย่าง และทดสอบ session |
| `/openapi`, `/openapi/json` | เอกสาร API และ OpenAPI JSON |
| `/benchmark`, `/api/bench/*` | ทดสอบ HTTP และวัด handler ใน process |
| `/healthz`, `/readyz` | ตรวจ process และความพร้อมของ SQLite |
| `/api/admin/stats`, `/api/admin/system`, `/api/admin/cache` | อ่านข้อมูลเซิร์ฟเวอร์และล้างแคชด้วย `X-API-Key` |

## การตั้งค่า

| ตัวแปร | ค่าเริ่มต้น | การทำงาน |
| --- | --- | --- |
| `HOST` | ว่าง | ที่อยู่รับการเชื่อมต่อ ตั้งเป็น `127.0.0.1` เพื่อจำกัดให้เข้าจากเครื่องเดียวกัน |
| `PORT` | `3000` | พอร์ต HTTP |
| `DB_FILE` | `data.sqlite` | พาธ SQLite |
| `NODE_ENV` | โหมดพัฒนา | ตั้งเป็น `production` เพื่อเปิด Secure cookies และปิดการเข้าสู่ระบบตัวอย่าง |
| `ADMIN_KEY` | `dev-secret` ในโหมดพัฒนา | ค่า `X-API-Key` สำหรับ API ผู้ดูแล โหมด production ต้องกำหนดค่านี้เพื่อเปิดใช้ API ผู้ดูแล |
| `SESSION_TTL` | `604800` | อายุ session เป็นวินาที |
| `MAX_BODY_MB` | `16` | ขนาดสูงสุดของ request body เป็น MiB |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | เวลารอคำขอค้างระหว่าง shutdown |
| `LOG` | `1` | ตั้งเป็น `0` เพื่อปิด request log |
| `SERVER_TIMING` | `1` | ตั้งเป็น `0` เพื่อปิด header `Server-Timing` |
| `METRICS` | ปิด | ตั้งเป็น `1` เพื่อเปิด `/metrics` |
| `CORS_ORIGINS` | ว่าง | Origin ที่อ่านคำตอบจาก `/api/*` ได้ คั่นด้วยจุลภาค |
| `CORS_CREDENTIALS` | ปิด | ตั้งเป็น `1` เพื่ออนุญาต credentials สำหรับ CORS แบบระบุ origin |
| `ALLOWED_ORIGINS` | ว่าง | Origin เพิ่มเติมที่ส่งคำขอเปลี่ยนข้อมูลได้ คั่นด้วยจุลภาค |

`/users` และ `/api/users` เป็นเส้นทาง CRUD สำหรับข้อมูลตัวอย่าง `/api/me` ใช้ทดลอง session โดยตั้งชื่อได้จากคำขอ ส่วนการเข้าสู่ระบบสาธิตอยู่ที่ `/examples/auth`

## ฐานข้อมูลจากรุ่นก่อน

ตั้ง `DB_FILE` ให้ชี้ไปยัง SQLite เดิมเพื่ออ่านข้อมูลในตาราง `users` และ `products` โปรแกรม Go จะสร้างตารางสำหรับ session และรายการ todos เพิ่มเมื่อเริ่มรัน Session เริ่มใหม่เมื่อสลับมาใช้ Go

ชุดติดตั้งฟีเจอร์ `create/setup` และส่วนเสริม CMS, จัดการสมาชิก, คลังไฟล์, ฟอร์มติดต่อ, ระบบคิวงาน, load balancer และตัวสร้างวิดีโออยู่ในประวัติ Git ของรุ่นก่อน
