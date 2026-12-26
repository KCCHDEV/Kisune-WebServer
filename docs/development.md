# พัฒนาและทดสอบในเครื่อง

[← Kitsune](../README.md) · [พัฒนา](development.md) · [หน้าเว็บ](routing.md) · [ข้อมูล](data.md) · [นำขึ้นใช้งาน](deployment.md)

ใช้ [Go 1.25 ขึ้นไป](https://go.dev/dl/) ตรวจด้วย `go version` ในเทอร์มินัลที่จะรันโปรเจกต์ บน Windows ถ้าเพิ่งติดตั้ง Go ให้เปิดเทอร์มินัลใหม่ก่อนเริ่ม

## สร้างโปรเจกต์ใหม่

จากไดเรกทอรี Kitsune ให้เลือกโฟลเดอร์ปลายทางใหม่ แล้วเริ่ม dev server จากโฟลเดอร์ที่สร้าง

```sh
go run ./cmd/create -name "My Shop" -module example.com/shop ../my-shop
cd ../my-shop
go run ./cmd/dev
```

ค่าเริ่มต้นคือ `-preset blank` ซึ่งมีหน้าเริ่มต้น, routing, แคช, Go dev server และ SQLite schema พร้อมใช้งาน ใช้ `-preset examples` เพื่อรวมหน้าตัวอย่าง, benchmark และข้อมูลสาธิตด้วย โปรแกรมสร้างโฟลเดอร์ใหม่เท่านั้นและคัดลอกไฟล์โค้ดกับ assets ที่โปรเจกต์ต้องใช้ ไฟล์ฐานข้อมูล, `.env` และประวัติ Git อยู่ในโฟลเดอร์ต้นทาง

ลงทะเบียน loader กับ server actions ผ่าน `core.Project.Modules` ใน `project.go` แล้วอ้างชื่อโมดูลจาก `route.json`
หน้าแรกของชุด `blank` เปิด prerender มาให้ หากต้องการผูก loader กับหน้าแรก ให้ใช้ `module` แทน `prerender` ใน `src/pages/route.json`

## โหมดพัฒนา

```sh
go run ./cmd/dev
```

เปิด [http://127.0.0.1:3000](http://127.0.0.1:3000) หรือกำหนดพอร์ตด้วย `go run ./cmd/dev -port 5173` ใช้ `-port 0` ให้ระบบเลือกพอร์ตว่าง แล้วเปิด URL ที่แสดงในเทอร์มินัล

- แก้ CSS ใน `public/` แล้วเบราว์เซอร์โหลด stylesheet ใหม่โดยเก็บค่าในฟอร์มและ JavaScript state ไว้ Dev server อ่าน CSS จากดิสก์โดยตรง
- แก้ Go, `.templ`, route config หรือ asset อื่นเพื่อ rebuild แล้วรีโหลดหน้า ระบบรวมไฟล์ที่บันทึกใกล้กัน และรัน templ generation เฉพาะเมื่อเทมเพลตหรือตัวกำหนดการ generate เปลี่ยน
- เมื่อ build ล้มเหลว หน้าปัจจุบันยังใช้ build ล่าสุดและแสดงข้อผิดพลาดในเบราว์เซอร์ เมื่อแก้แล้ว build สำเร็จ หน้าจะรีโหลดเอง
- กด `Kitsune Dev` บนหน้าที่กำลังแก้เพื่อดู route, ไฟล์ต้นทาง, layouts, loader และคำขอล่าสุดของหน้านั้น แผงจะตาม URL เมื่อคลิกลิงก์ ปุ่ม `Refresh page` โหลด URL เดิม และ `Rebuild` สั่งให้ dev server สร้างแอปรอบใหม่
- เปิด `/_kitsune/dev/` เพื่อดูเวลา build, ไฟล์ที่เปลี่ยน, รายการ file routes ที่ค้นหาได้, loader/actions และรูปแบบการเรนเดอร์ รวมถึง 60 คำขอล่าสุดผ่าน proxy พร้อมสถานะ HTTP และเวลาที่รอ response headers
- Dashboard และรายละเอียด build diagnostics เปิดบน loopback เท่านั้น หากทดสอบผ่าน LAN ด้วย `-host 0.0.0.0` เบราว์เซอร์ยังรับอัปเดต CSS และรีโหลดหน้าได้

CSS hot update ทำงานกับ stylesheet ใน `public/` ที่หน้าลิงก์ไว้ การแก้ JavaScript ใช้การรีโหลดหน้า

### เมื่อบันทึกไฟล์

```mermaid
flowchart TD
    save["Save watched file"] --> kind{"CSS in public/?"}
    kind -->|Yes| css["Replace stylesheet"]
    kind -->|No| build["Generate if needed<br/>Build Go app"]
    build --> ok{"Build ready?"}
    ok -->|Yes| reload["Switch app and reload"]
    ok -->|No| error["Show error · Keep last working app"]
    classDef good fill:#123e37,stroke:#47cba1,color:#effff8
    classDef warm fill:#492319,stroke:#fc7956,color:#fff2e7
    class css,reload good
    class error warm
```

ถ้า build แรกยังไม่สำเร็จ ให้แก้ข้อผิดพลาดที่แสดงก่อน เมื่อมี build ที่ใช้งานได้แล้ว dev server จะสลับไปยังตัวใหม่หลังจากรันสำเร็จ ดูโค้ดใน [cmd/dev](../cmd/dev)

## ตรวจการเปลี่ยนแปลง

```sh
go mod verify
go generate .
go test ./...
go vet ./...
go build .
```

ตรวจ diff ของ `*_templ.go` และ `src/pages/routes_gen.go` หลัง generate แล้ว commit พร้อมต้นฉบับที่เปลี่ยน ดูขั้นตอนทั้งหมดใน [Go CI](../.github/workflows/go.yml)

## วัดประสิทธิภาพหน้าเว็บ

```sh
go test ./core -run '^$' -bench BenchmarkPublicResponses -benchmem
```

Benchmark นี้วัด HTTP handler ใน process หลังอุ่นแคชแล้ว ครอบคลุม CSS และหน้า HTML ทั้งแบบบีบอัดและแบบส่งเดิม เซิร์ฟเวอร์สร้างข้อมูล gzip หรือ Brotli ครั้งแรกตาม encoding ที่ถูกขอ และนำมาใช้ซ้ำจนกว่าเนื้อหาจะหมดอายุ ไฟล์ CSS และ JavaScript ที่อ้างด้วยเวอร์ชันตามเนื้อหาใช้ browser cache ระยะยาวได้

ใช้ `go test ./core -run '^$' -bench BenchmarkSQLite -benchmem` เพื่อเปรียบเทียบการอ่าน SQLite แบบคิวร่วมกับการแยก reader pool ทั้งตอนอ่านพร้อมกันและตอนมีธุรกรรมเขียนค้างอยู่

ใช้ `go test ./core -run '^$' -bench BenchmarkImageVariant -benchmem` เพื่อวัดเวลา resize/encode เทียบกับการส่งภาพจากแคช และ `BenchmarkTemplateAssets` เพื่อวัดการเรียก URL ของไฟล์ที่ document ใช้
