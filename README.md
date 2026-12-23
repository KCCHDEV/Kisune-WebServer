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

## สร้างโปรเจกต์ใหม่

จากไดเรกทอรี Kitsune ให้เลือกโฟลเดอร์ปลายทางใหม่ แล้วเริ่ม dev server จากโฟลเดอร์ที่สร้าง

```sh
go run ./cmd/create -name "My Shop" -module example.com/shop ../my-shop
cd ../my-shop
go run ./cmd/dev
```

ค่าเริ่มต้นคือ `-preset blank` ซึ่งมีหน้าเริ่มต้น, routing, แคช, Go dev server และ SQLite schema พร้อมใช้งาน ใช้ `-preset examples` เพื่อรวมหน้าตัวอย่าง, benchmark และข้อมูลสาธิตด้วย โปรแกรมสร้างโฟลเดอร์ใหม่เท่านั้นและคัดลอกไฟล์โค้ดกับ assets ที่โปรเจกต์ต้องใช้ ไฟล์ฐานข้อมูล, `.env` และประวัติ Git อยู่ในโฟลเดอร์ต้นทาง

ลงทะเบียน loader กับ server actions ของโปรเจกต์ใน `projectModules` ที่ `project.go` แล้วอ้างชื่อโมดูลจาก `route.json`

## โหมดพัฒนา

```sh
go run ./cmd/dev
```

เปิด [http://127.0.0.1:3000](http://127.0.0.1:3000) คำสั่งนี้เฝ้าดูไฟล์ Go, templates และ static assets เมื่อ build สำเร็จจะสลับไปใช้เซิร์ฟเวอร์ใหม่และรีโหลดแท็บที่เปิดอยู่ ถ้า build ผิดพลาด เซิร์ฟเวอร์จะใช้ build ที่สำเร็จล่าสุดและแสดงข้อผิดพลาดในเทอร์มินัล

## วัดประสิทธิภาพหน้าเว็บ

```sh
go test -run '^$' -bench BenchmarkPublicResponses -benchmem
```

Benchmark นี้วัด HTTP handler ใน process หลังอุ่นแคชแล้ว ครอบคลุม CSS และหน้า HTML ทั้งแบบบีบอัดและแบบส่งเดิม เซิร์ฟเวอร์สร้างข้อมูล gzip หรือ Brotli ครั้งแรกตาม encoding ที่ถูกขอ และนำมาใช้ซ้ำจนกว่าเนื้อหาจะหมดอายุ ไฟล์ CSS และ JavaScript ที่อ้างด้วยเวอร์ชันตามเนื้อหาใช้ browser cache ระยะยาวได้

ใช้ `go test -run '^$' -bench BenchmarkSQLite -benchmem` เพื่อเปรียบเทียบการอ่าน SQLite แบบคิวร่วมกับการแยก reader pool ทั้งตอนอ่านพร้อมกันและตอนมีธุรกรรมเขียนค้างอยู่

## เส้นทาง

วาง `page.html` ใน `templates/routes` เพื่อสร้างหน้า GET อัตโนมัติ ตัวอย่างเช่น `templates/routes/products/[id]/page.html` จะตรงกับ `/products/42` และอ่านค่า `42` ได้ด้วย `{{.Params.id}}`

- `[...path]` จับเส้นทางส่วนที่เหลือ และ `(group)` จัดกลุ่มไฟล์โดยไม่มีชื่อโฟลเดอร์อยู่ใน URL
- `layout.html` ครอบหน้าภายในโฟลเดอร์และโฟลเดอร์ลูก วาง `{{.Content}}` ตรงตำแหน่งที่ต้องการแสดงเนื้อหา
- ใช้ `{{define "title"}}…{{end}}` และ `{{define "description"}}…{{end}}` ตั้ง metadata
- หน้าไฟล์แบบคงที่ที่ไม่มีโมดูลใช้ response cache หนึ่งนาที ส่วนหน้าแบบพารามิเตอร์และหน้าที่มีโมดูลจะเรนเดอร์ตามคำขอ เว้นแต่จะกำหนดแคชไว้ใน `route.json`

### โหลดข้อมูลและบันทึกข้อมูลจากหน้า

เพิ่มโมดูลใน `pageModules()` แล้วระบุชื่อในไฟล์ `route.json` ข้าง `page.html` ตัวอย่างที่ใช้งานจริงอยู่ที่ `/docs/todos` และ `/examples/products/1`

```json
{
  "module": "todos",
  "cache": { "revalidate": 30, "stale": 60, "tags": ["todos"] }
}
```

- โมดูลรับ context กับ path parameters ผ่าน `pageRequest` และส่งผลลัพธ์มาให้เทมเพลตผ่าน `.Data` คืน `errPageNotFound` เพื่อแสดง HTTP 404
- โมดูลลงทะเบียนฟอร์ม POST ผ่าน `actions` ของ `pageModule` ได้ จากเทมเพลตอ้างพาธด้วย `{{.Actions.add}}` ตัวอย่าง todos ล้างแคชหลังบันทึกสำเร็จ
- ใช้ `revalidate` กำหนดอายุแคชเป็นวินาที หลังหมดอายุ Kitsune ยังส่งหน้าจากแคชได้ในช่วง `stale` และสร้างหน้าใหม่เบื้องหลังหนึ่งครั้งต่อพาธ ตั้ง `revalidate` เป็น `0` เพื่อเรนเดอร์ทุกคำขอ
- หน้าแคชต้องใช้ข้อมูลสาธารณะที่ไม่ขึ้นกับผู้เข้าชม loader อ่าน query parameters ได้เฉพาะหน้าที่เรนเดอร์ทุกคำขอ ส่วน cache key แยกตามพาธ
- ใช้ `app.cache.revalidatePath("/docs/todos")` หรือ `app.cache.revalidateTag("todos")` หลังแก้ข้อมูล ผู้ดูแลเรียก `POST /api/admin/cache/revalidate` ด้วย `X-API-Key` และ JSON `{"path":"/docs/todos"}` หรือ `{"tag":"todos"}` ได้

คำตอบจากหน้าไฟล์ที่กำหนดแคชผ่าน `route.json` มี `ETag` และขอให้เบราว์เซอร์ตรวจสอบกับเซิร์ฟเวอร์ก่อนใช้ซ้ำ ตรวจสถานะทาง `X-Cache` ได้จากค่า `MISS`, `HIT` และ `STALE` แต่ละ process เก็บแคชได้ 256 พาธ โดยเก็บ HTML ที่มีขนาดไม่เกิน 512 KiB ต่อพาธ

| เส้นทาง | การทำงาน |
| --- | --- |
| `/`, `/docs`, `/examples` | หน้าเว็บ คู่มือ และตัวอย่าง |
| `/users` | จัดการข้อมูลผู้ใช้ตัวอย่าง |
| `/api/hello`, `/api/users`, `/api/me` | JSON API สำหรับทักทาย จัดการผู้ใช้ตัวอย่าง และทดสอบ session |
| `/openapi`, `/openapi/json` | เอกสาร API และ OpenAPI JSON |
| `/benchmark`, `/api/bench/*` | ทดสอบ HTTP และวัด handler ใน process |
| `/healthz`, `/readyz` | ตรวจ process และความพร้อมของ SQLite |
| `/api/admin/stats`, `/api/admin/system`, `/api/admin/cache`, `/api/admin/cache/revalidate` | อ่านข้อมูลเซิร์ฟเวอร์และล้างแคชด้วย `X-API-Key` |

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

`/users` และ `/api/users` เป็นเส้นทาง CRUD สำหรับข้อมูลตัวอย่าง `/api/me` ใช้ทดลอง session โดยตั้งชื่อได้จากคำขอ ส่วนการเข้าสู่ระบบสาธิตอยู่ที่ `/examples/auth`

## ฐานข้อมูลจากรุ่นก่อน

ตั้ง `DB_FILE` ให้ชี้ไปยัง SQLite เดิมเพื่ออ่านข้อมูลในตาราง `users` และ `products` โปรแกรม Go จะสร้างตารางสำหรับ session และรายการ todos เพิ่มเมื่อเริ่มรัน Session เริ่มใหม่เมื่อสลับมาใช้ Go

สำหรับฐานข้อมูลบนดิสก์ Kitsune ใช้ WAL และแยก reader pool ออกจาก writer หนึ่งการเชื่อมต่อ ผู้อ่านจะเห็นข้อมูลที่ commit แล้ว ส่วน SQLite แบบ in-memory ใช้การเชื่อมต่อเดียวกันทั้งอ่านและเขียน

ชุดติดตั้งฟีเจอร์ `create/setup` และส่วนเสริม CMS, จัดการสมาชิก, คลังไฟล์, ฟอร์มติดต่อ, ระบบคิวงาน, load balancer และตัวสร้างวิดีโออยู่ในประวัติ Git ของรุ่นก่อน
