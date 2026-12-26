# Build การตั้งค่า และฐานข้อมูล

[← Kitsune](../README.md) · [พัฒนา](development.md) · [หน้าเว็บ](routing.md) · [ข้อมูล](data.md) · [นำขึ้นใช้งาน](deployment.md)

## เริ่มใช้งาน

ใช้ Go 1.25 ขึ้นไป จากนั้นรันคำสั่งต่อไปนี้ที่โฟลเดอร์โปรเจกต์

```sh
go run .
```

เปิด [http://localhost:3000](http://localhost:3000) เซิร์ฟเวอร์จะสร้าง `data.sqlite` เมื่อเริ่มรัน

```sh
go generate .
go test ./...
go vet ./...
go build -o dist/kitsune .
```

บน Windows ใช้ `go build -o dist/kitsune.exe .` แล้วรัน `./dist/kitsune.exe` ตัว executable อ่านและสร้างฐานข้อมูลเทียบกับไดเรกทอรีที่ใช้รัน หรือจากพาธที่กำหนดใน `DB_FILE`

`go run .` รันแอปโดยตรง ส่วน `go run ./cmd/dev` เปิดเครื่องมือพัฒนา ดู [โหมดพัฒนา](development.md) หากต้องการไฟล์ HTML สำหรับ static host ให้ดู [การสร้างหน้าเว็บล่วงหน้า](routing.md) ก่อน

## ก่อนเปิดให้ผู้ใช้ภายนอก

- ตรวจหน้าและ API ที่เปิดให้เข้าถึงได้ โดยเฉพาะตัวอย่าง CRUD, benchmark และการจัดการ session ใช้ preset `blank` เป็นจุดเริ่มสำหรับโปรเจกต์ใหม่ แล้วตรวจสิทธิ์ของแต่ละ endpoint ให้ตรงกับแอป
- ตั้ง `NODE_ENV=production` ใช้ HTTPS และกำหนด `ADMIN_KEY` เฉพาะเมื่อต้องการเปิด API ผู้ดูแล เก็บค่าจริงไว้นอก Git
- ให้ `DB_FILE` ชี้ไปยังพื้นที่ที่เขียนได้และเก็บข้อมูลข้ามการ deploy ได้ สำรองฐานข้อมูลก่อนย้ายจากรุ่นเดิม
- ตรวจ `/healthz` และ `/readyz` หลังเริ่มแอป หากใช้ streaming ให้ทดสอบผ่าน proxy ที่ผู้ใช้เข้าถึงจริง

## เส้นทางในโปรเจกต์ตัวอย่าง

| เส้นทาง | การทำงาน |
| --- | --- |
| `/`, `/tour`, `/docs`, `/examples` | Showcase, ทัวร์การทำงาน, คู่มือ และตัวอย่าง |
| `/users` | จัดการข้อมูลผู้ใช้ตัวอย่าง |
| `/api/hello`, `/api/users`, `/api/me` | JSON API สำหรับทักทาย จัดการผู้ใช้ตัวอย่าง และทดสอบ session |
| `/openapi`, `/openapi/json` | เอกสาร API และ OpenAPI JSON |
| `/benchmark`, `/api/bench/*` | ทดสอบ HTTP และวัด handler ใน process |
| `/healthz`, `/readyz` | ตรวจ process และความพร้อมของ SQLite |
| `/api/admin/stats`, `/api/admin/system`, `/api/admin/jobs`, `/api/admin/cache`, `/api/admin/cache/revalidate` | อ่านข้อมูลเซิร์ฟเวอร์ คิวงาน และล้างแคชด้วย `X-API-Key` |

## การตั้งค่า

| ตัวแปร | ค่าเริ่มต้น | การทำงาน |
| --- | --- | --- |
| `HOST` | ว่าง | ที่อยู่รับการเชื่อมต่อ ตั้งเป็น `127.0.0.1` เพื่อจำกัดให้เข้าจากเครื่องเดียวกัน |
| `PORT` | `3000` | พอร์ต HTTP |
| `DB_FILE` | `data.sqlite` | พาธ SQLite |
| `DB_READERS` | `4` | จำนวนการเชื่อมต่ออ่านสำหรับ SQLite ที่ใช้ WAL ตั้งเป็น `0` เพื่อใช้การเชื่อมต่อเดียวสำหรับอ่านและเขียน |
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
| `RATE_LIMIT` | ปิด | จำกัดคำขอต่อ IP เช่น `120/60` = 120 ครั้งต่อ 60 วินาที ข้ามไฟล์ static, health และ `/api/bench/` |
| `TRUST_PROXY` | ปิด | ตั้งเป็น `1` เมื่ออยู่หลังพร็อกซี เพื่ออ่าน IP จาก `X-Forwarded-For` |
| `JOBS` | `1` | ตั้งเป็น `0` เพื่อไม่เริ่มคิวงานตอนเปิดเซิร์ฟเวอร์ |

ทุกคำตอบมี `X-Request-Id` ถ้าคำขอส่งค่านี้มาแล้ว ระบบใช้ค่าเดิมเมื่อยาวไม่เกิน 128 ตัวอักษร

`/users` และ `/api/users` เป็นเส้นทาง CRUD สำหรับข้อมูลตัวอย่าง `/api/me` อ่าน ตั้ง และล้าง session ได้ในทุกโปรเจกต์ รวมชุด `blank` ส่วนการเข้าสู่ระบบสาธิตอยู่ที่ `/examples/auth`

Loader อ่านผู้ใช้ปัจจุบันด้วย `core.Request(ctx)` แล้วเรียก `svc.Sessions.User(r)` ตั้งหรือล้าง session ด้วย `Login` และ `Logout` หน้าที่มีข้อมูลผู้ใช้ต้องไม่เปิดแคชร่วม และควรใส่ `"middleware":["login"]` ถ้าหน้านั้นห้ามคนที่ยังไม่เข้าสู่ระบบ

### Rate limit, JWT และคิวงาน

เปิด `RATE_LIMIT=120/60` เพื่อจำกัดคำขอต่อ IP ด้วยหน้าต่างเลื่อนโดยประมาณ คำขอที่เกินได้สถานะ 429 พร้อม `Retry-After`

ตัวอย่างลงทะเบียนงานเบื้องหลังใน `core.Project` ที่ `project.go`

```go
Jobs: func(q *core.JobQueue) {
    q.Define("send-email", func(payload json.RawMessage, job core.JobInfo) error {
        return nil
    }, core.DefineOptions{MaxAttempts: 5})
    _ = q.Cron("0 3 * * *", "nightly-cleanup", func(json.RawMessage, core.JobInfo) error {
        return nil
    }, core.DefineOptions{})
},
```

`Jobs` ได้ `*core.JobQueue` ตอนสร้างแอป เซิร์ฟเวอร์เริ่มดึงงานเอง เว้นแต่ตั้ง `JOBS=0` งานใช้ตาราง `jobs` ใน SQLite เดียวกับแอป หลาย process แชร์คิวได้ และ cron ใช้ unique key ต่อนาทีจึงไม่ทำงานซ้ำ

สร้างและตรวจ JWT แบบ HS256 ด้วย `core.SignJwt`, `core.VerifyJwt` และ `core.JwtGuard` อัลกอริทึมอื่นรวม `none` ถูกปฏิเสธ

## ฐานข้อมูลจากรุ่นก่อน

ตั้ง `DB_FILE` ให้ชี้ไปยัง SQLite เดิมเพื่ออ่านข้อมูลในตาราง `users` และ `products` โปรแกรม Go จะสร้างตารางสำหรับ session, todos และ jobs เพิ่มเมื่อเริ่มรัน Session เริ่มใหม่เมื่อสลับมาใช้ Go

สำหรับฐานข้อมูลบนดิสก์ Kitsune ใช้ WAL และแยก reader pool ออกจาก writer หนึ่งการเชื่อมต่อ ผู้อ่านจะเห็นข้อมูลที่ commit แล้ว ส่วน SQLite แบบ in-memory ใช้การเชื่อมต่อเดียวกันทั้งอ่านและเขียน

ดูคิวงานปัจจุบันที่ [core/jobs.go](../core/jobs.go) ส่วนชุดติดตั้งฟีเจอร์ `create/setup` และส่วนเสริม CMS, จัดการสมาชิก, คลังไฟล์, ฟอร์มติดต่อ, load balancer และตัวสร้างวิดีโอยังอยู่ในประวัติ Git ของรุ่นก่อน
