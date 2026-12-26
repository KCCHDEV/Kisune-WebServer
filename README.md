# Kitsune

[ฟีเจอร์ที่วางแผนไว้](ROADMAP.md) · [ลองใช้เฟรมเวิร์กในเครื่อง](http://127.0.0.1:3000/#playground)

Kitsune เป็นเฟรมเวิร์ก Full-stack บน Go สำหรับสร้างหน้าเว็บและ JSON API ด้วย `net/http`, `templ` และ SQLite รองรับ WebSocket และ Server-Sent Events หน้าเว็บ, JavaScript, CSS และฟอนต์ฝังอยู่ใน executable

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

## วัดประสิทธิภาพหน้าเว็บ

```sh
go test ./core -run '^$' -bench BenchmarkPublicResponses -benchmem
```

Benchmark นี้วัด HTTP handler ใน process หลังอุ่นแคชแล้ว ครอบคลุม CSS และหน้า HTML ทั้งแบบบีบอัดและแบบส่งเดิม เซิร์ฟเวอร์สร้างข้อมูล gzip หรือ Brotli ครั้งแรกตาม encoding ที่ถูกขอ และนำมาใช้ซ้ำจนกว่าเนื้อหาจะหมดอายุ ไฟล์ CSS และ JavaScript ที่อ้างด้วยเวอร์ชันตามเนื้อหาใช้ browser cache ระยะยาวได้

ใช้ `go test ./core -run '^$' -bench BenchmarkSQLite -benchmem` เพื่อเปรียบเทียบการอ่าน SQLite แบบคิวร่วมกับการแยก reader pool ทั้งตอนอ่านพร้อมกันและตอนมีธุรกรรมเขียนค้างอยู่

### ภาพตามขนาดหน้าจอ

วางภาพ JPEG, PNG หรือ WebP ใน `public/` แล้วเรียก `ui.Image` ในหน้าและ layout แบบ `.templ` คอมโพเนนต์เติมขนาดจริงและ `srcset` ให้เบราว์เซอร์เลือกภาพตามพื้นที่แสดงผล

```templ
import "github.com/KCCHDEV/Kisune-WebServer/core/ui"

templ Shop() {
    @ui.Image(ui.ImageOptions{
        Src: "images/shop.jpg",
        Alt: "หน้าร้าน",
        Sizes: "(max-width: 640px) 100vw, 640px",
        Widths: []int{320, 640, 960, 1280},
    })
}
```

`Src` เป็นพาธจาก `public/` หากสร้างโปรเจกต์ด้วย `cmd/create` ให้ใช้ import จาก Go module ของโปรเจกต์นั้น ภาพโหลดเมื่อเข้าใกล้ viewport โดยค่าเริ่มต้น ภาพหลักที่ต้องโหลดทันทีตั้ง `Priority: true` ได้ ส่วน `go run . export` สร้างไฟล์ภาพตามขนาดที่อ้างถึงและใช้ URL ของไฟล์ในผลลัพธ์

- ความกว้างที่รองรับคือ 320, 480, 640, 768, 960, 1280, 1600 และ 1920 พิกเซล หากภาพต้นฉบับเล็กกว่า Kitsune จะใช้ขนาดจริง
- เรียก `/_kitsune/image/images/shop.jpg?w=640` ได้โดยตรง และระบุ `f=jpeg` หรือ `f=png` เมื่อต้องการกำหนดฟอร์แมตผลลัพธ์ JPEG ใช้พื้นหลังขาวสำหรับภาพโปร่งใส ส่วน PNG คงความโปร่งใสไว้
- แคชใน process เก็บได้ 48 ภาพที่แปลงแล้ว ภาพละไม่เกิน 2 MiB คำขอแรกสร้างภาพย่อ คำขอถัดไปใช้ไฟล์เดิมกับ `ETag` และ URL ที่มีเวอร์ชันใช้ browser cache ระยะยาว เมื่อคิวเต็มจะส่งไปยังไฟล์ต้นฉบับชั่วคราว
- ใช้ภาพนิ่งจาก assets ของโปรเจกต์ที่มีขนาดไฟล์ไม่เกิน 12 MiB และความละเอียดไม่เกิน 20 ล้านพิกเซล ปรับทิศทางภาพให้ถูกต้องก่อนเพิ่มไฟล์ หากต้นฉบับอาศัย EXIF orientation

ใช้ `go test ./core -run '^$' -bench BenchmarkImageVariant -benchmem` เพื่อวัดเวลา resize/encode เทียบกับการส่งภาพจากแคช และ `BenchmarkTemplateAssets` เพื่อวัดการเรียก URL ของไฟล์ที่ document ใช้

## โครงสร้างและ routing ตามชื่อไฟล์

เริ่มจาก `src/pages` สำหรับหน้าเว็บและ `src/components` สำหรับ UI ที่ใช้ซ้ำ ไฟล์ Go ที่ templ สร้างจะลงท้ายด้วย `_templ.go` ให้แก้ที่ต้นฉบับ `.templ` แล้วรัน `go generate .` เมื่อต้องการอัปเดตไฟล์ที่สร้างไว้ก่อน build

```text
main.go                 เปิดเซิร์ฟเวอร์หรือ static export
project.go              ผูกหน้าเว็บ, API, loaders, jobs และ middleware เข้ากับ runtime
core/config.go          อ่านค่าจาก environment
core/http.go            header, CORS, request id, ข้อผิดพลาด
core/server.go          วงจรแอป, health, metrics, admin key
core/session.go         session cookie และตาราง go_sessions
core/users.go           CRUD ผู้ใช้ตัวอย่าง
core/examples.go        loader/action ของหน้าตัวอย่าง
core/ratelimit.go       จำกัดคำขอต่อ IP
core/jwt.go             JWT HS256
core/jobs.go            คิวงาน SQLite และ cron
core/                   routing, document.templ, caching, SQLite และระบบอื่น
src/api/                JSON API ของโปรเจกต์
src/pages/              หน้า .templ และ route.json
src/components/         UI ที่ใช้ซ้ำ
templates/routing.json  กฎ headers, redirects และ rewrites
public/                 CSS, JavaScript, ฟอนต์ และรูปภาพ
```

| ไฟล์ในโปรเจกต์ | URL |
| --- | --- |
| `src/pages/index.templ` | `/` |
| `src/pages/about.templ` | `/about` |
| `src/pages/shop/page.templ` | `/shop` |
| `src/pages/users/param_id.templ` | `/users/{id}` |
| `src/pages/docs/catchall_slug.templ` | `/docs/{slug...}` |

ใช้ `index.templ` หรือ `page.templ` สำหรับ URL ของโฟลเดอร์ ไฟล์ชื่ออื่นใช้ชื่อไฟล์เป็น URL ระบุ options ใน `route.json` สำหรับหน้าโฟลเดอร์ หรือเพิ่มไฟล์อย่าง `about.route.json` และ `param_id.route.json` ข้างหน้าแต่ละไฟล์

### ลงทะเบียนหน้าและ layout อัตโนมัติ

วางไฟล์ `.templ` ใต้ `src/pages` แล้วเพิ่ม templ component ที่ขึ้นต้นด้วยตัวพิมพ์ใหญ่หนึ่งตัวต่อไฟล์ เช่น

```templ
package pages

templ About() {
    <h1>เกี่ยวกับเรา</h1>
}
```

บันทึกเป็น `src/pages/about.templ` เพื่อเปิด `/about` ได้เลย เซิร์ฟเวอร์ dev สร้างทะเบียนใหม่เมื่อเพิ่ม แก้ หรือลบไฟล์ สำหรับ standalone build ให้รัน `go generate .` ก่อน `go build .` ทะเบียนอยู่ที่ `src/pages/routes_gen.go` และโปรเจกต์ที่สร้างใหม่เรียก `pages.GeneratedPages()` กับ `pages.GeneratedLayouts()` ให้แล้ว

- หน้าและ `loading.templ`, `error.templ`, `not-found.templ` รับได้ทั้งแบบไม่มี argument หรือรับ `routeview.View` จาก `internal/routeview` ของ Go module โปรเจกต์
- `layout.templ` รับ `templ.Component` หรือ `(routeview.View, templ.Component)` แล้วเรียก `@content` ตรงตำแหน่งแสดงหน้าลูก
- ใช้ชื่อ Go package และโฟลเดอร์ที่ Go import ได้ เก็บ component ที่ต้องใช้ร่วมกันใน `src/components` หรือใช้ชื่อฟังก์ชันขึ้นต้นด้วยตัวพิมพ์เล็กสำหรับ helper ในไฟล์เดียวกัน
- ปรับ metadata หรือ static params ผ่านค่าที่คืนจาก `GeneratedPages()` หากต้องใช้ทะเบียนที่เขียนเอง ให้ใส่ `// kitsune:manual` ก่อนบรรทัด `package` แล้วลงทะเบียนไฟล์ผ่าน `Project.Pages` หรือ `Project.Layouts` ตามเดิม
- เมื่อ URL ซ้ำหรือทับกันแบบกำกวม ตัวสร้างจะแจ้ง path ของไฟล์ต้นทางทั้งสอง รวมถึง route จาก HTML เดิม

ใช้ฟังก์ชัน Go, `if` และ `for` ใน `.templ` เพื่อสร้าง UI บนเซิร์ฟเวอร์ ส่งข้อมูลจาก loader ผ่าน `view.Data` เข้า component และเขียน JavaScript ใน `script` block เพื่อทำงานในเบราว์เซอร์ เปิด `/templ` เพื่อดูตัวอย่างตัวนับจาก `src/pages/templ.templ` กับ `src/components/counter.templ` ใช้ `Title` และ `Description` ใน `core.TemplPage` สำหรับ metadata

เพิ่ม endpoint Go ใน `src/api` โดยลงทะเบียนกับ `http.ServeMux` ใน `api.Register`

### Metadata รายหน้า

ใน `project.go` ปรับรายการที่ได้จาก `pages.GeneratedPages()` แล้วส่ง `registry` ให้ `core.Project.Pages` ตัวอย่างนี้ใช้หน้า `src/pages/docs/guides.templ`

```go
registry := pages.GeneratedPages()
guide := registry["docs/guides.templ"]
guide.Title = "คู่มือ"
guide.Description = "คู่มือการพัฒนาเว็บด้วย Kitsune"
guide.Metadata = core.Metadata{
    Canonical: "/docs/guides",
    Robots: "index, follow",
    OpenGraph: &core.OpenGraph{
        Title: "คู่มือ Kitsune",
        Image: "/public/cover.png",
        ImageAlt: "ปกคู่มือ Kitsune",
    },
}
registry["docs/guides.templ"] = guide
```

ตั้ง `SiteURL` ใน `core.Project` เป็น origin เช่น `https://www.example.com` เพื่อให้ canonical, `og:url` และ `og:image` ที่ขึ้นต้นด้วย `/` ได้ URL เต็มทั้งตอนรันและ export หากเว้นไว้ ระบบจะคง path เดิมไว้ ใช้ URL เต็มแบบ HTTP หรือ HTTPS ได้โดยตรง

เมื่อกำหนด `OpenGraph` ระบบใช้ชื่อและคำอธิบายของหน้าเป็นค่าเริ่มต้น ใช้ canonical เป็น `og:url` และใช้ `website` เป็น `og:type` ตั้ง `SiteName` ได้ด้วย หากต้องใช้ข้อมูลจาก loader หรือ params ให้กำหนด `MetadataFor func(core.PageView) core.Metadata` ค่าที่ส่งกลับจะทับ canonical และ robots เฉพาะช่องที่มีข้อความ ส่วน `OpenGraph` ที่ไม่ใช่ nil จะแทนที่ทั้งชุด

SSR แบบรอข้อมูลและ static export ใส่ค่าครบใน `<head>` ส่วน streaming ส่ง `Metadata` ตั้งแต่ชุดแรก แล้วใช้ JavaScript อัปเดตค่าจาก `MetadataFor` เมื่อข้อมูลพร้อม ถ้าต้องการให้บอตที่ไม่รัน JavaScript เห็นค่าสุดท้าย ให้ตั้งค่าไว้ใน `Metadata` หรือปิด streaming สำหรับหน้านั้น

### โหลดหน้าล่วงหน้าจากลิงก์

ในหน้า `.templ` ใส่ `preload="viewport"` ที่ลิงก์เพื่อเริ่มโหลดเมื่อมองเห็น ใช้ `preload="mouseover"` เพื่อโหลดตอนชี้ หรือ `preload` เพื่อโหลดตอนกดเมาส์ลง

```templ
<a href="/docs" preload="viewport">เอกสาร</a>
```

Kit ใช้ผลโหลดล่วงหน้ากับหน้า HTML ที่ประกาศ `Cache-Control: public` และยังอยู่ในช่วง `max-age` เท่านั้น โดยจำกัดงานล่วงหน้าไว้สองคำขอพร้อมกัน และเก็บหน้าละไม่เกิน 512 KiB เป็นเวลาไม่เกินห้าวินาที เมื่อมีการนำทางใหม่ Kit ยกเลิกคำขอนำทางก่อนหน้าที่ยังรออยู่

### Layout, loading และ error views

- วาง `layout.templ` ในโฟลเดอร์หน้า ระบบจะส่ง `PageView` และ `templ.Component` ซึ่งเป็นเนื้อหาของหน้าหรือ layout ชั้นถัดไป ใช้ `@content` เพื่อแสดงเนื้อหาตรงตำแหน่งที่ต้องการ
- วาง `loading.templ`, `not-found.templ` และ `error.templ` ในโฟลเดอร์หน้า Kitsune ใช้เทมเพลตที่ใกล้หน้าที่สุดและครอบด้วย layout ของโฟลเดอร์นั้น
- `TitleFor` ใช้ตั้งชื่อหน้าจากข้อมูลใน loader เช่น ชื่อสินค้า ส่วน error view รับสถานะ HTTP ผ่าน `PageView.Status`
- Kitsune ยังอ่านเทมเพลต HTML จากโปรเจกต์เดิมและพาธ `templates/routes` ได้

หน้าไฟล์ที่ไม่มี loader และ path parameters ใช้ response cache หนึ่งนาที ส่วนหน้าแบบพารามิเตอร์และหน้าที่มีโมดูลเรนเดอร์ตามคำขอ เว้นแต่ตั้งแคชไว้ในไฟล์ route config

### Headers, redirects, rewrites และ middleware

เพิ่ม `templates/routing.json` เพื่อกำหนดกฎของเซิร์ฟเวอร์ Go

```json
{
  "headers": [{"source": "/docs/*", "headers": {"X-Section": "docs"}}],
  "redirects": [{"source": "/old-docs", "destination": "/docs", "permanent": true}],
  "rewrites": [{"source": "/guide", "destination": "/docs/guides"}]
}
```

- Headers จับพาธต้นทางแบบตรงตัว หรือใช้ `/*` เพื่อรวมพาธนั้นกับพาธลูก
- Redirect ใช้ 307 หรือ 308 เมื่อกำหนด `permanent` ส่วน rewrite เสิร์ฟจากเส้นทางปลายทางโดยคง URL เดิมในเบราว์เซอร์ ทั้งสองแบบใช้พาธภายในแบบตรงตัวและรักษา query ของคำขอ
- ลงทะเบียน Go wrappers ใน `core.Project.Middleware` ใน `project.go` แล้วอ้างชื่อใน `route.json` เช่น `{"middleware":["requireAccount"]}` ระบบเรียกตามลำดับที่ระบุ ทั้งตอนเปิดหน้าและส่ง server action หน้าแบบนี้เรนเดอร์ทุกคำขอและใช้ `Cache-Control: no-store`
- ชื่อ `login` มีในตัว: ถ้ายังไม่มี session `sid` จะตอบ 401 ทั้งหน้าและ action ใช้คู่กับ `{"middleware":["login"]}` ได้โดยไม่ต้องลงทะเบียนเอง

### โหลดข้อมูลและบันทึกข้อมูลจากหน้า

เพิ่มโมดูลผ่าน `core.Project.Modules` แล้วระบุชื่อในไฟล์ `route.json` ของหน้า ตัวอย่างที่ใช้งานจริงอยู่ที่ `/docs/todos` และ `/examples/products/1`

```json
{
  "module": "todos",
  "cache": { "revalidate": 30, "stale": 60, "tags": ["todos"] }
}
```

- โมดูลรับ context กับ path parameters ผ่าน `core.PageRequest` และส่งผลลัพธ์มาให้เทมเพลตผ่าน `PageView.Data` คืน `core.ErrPageNotFound` เพื่อแสดง HTTP 404
- โมดูลลงทะเบียนฟอร์ม POST ผ่าน `Actions` ของ `core.PageModule` ได้ ส่งพาธจาก `PageView.Actions["add"]` ให้ component ตัวอย่าง todos ล้างแคชหลังบันทึกสำเร็จ
- ใช้ `revalidate` กำหนดอายุแคชเป็นวินาที หลังหมดอายุ Kitsune ยังส่งหน้าจากแคชได้ในช่วง `stale` และสร้างหน้าใหม่เบื้องหลังหนึ่งครั้งต่อพาธ ตั้ง `revalidate` เป็น `0` เพื่อเรนเดอร์ทุกคำขอ
- ค่าเริ่มต้น แคชแยกตามพาธและไม่ส่ง query ให้ loader หากหน้าโหลดข้อมูลสาธารณะตามตัวกรอง ให้ระบุคีย์ใน `cache.query` เช่น `"query": ["category"]` ตัวอย่างอยู่ที่ `/examples/products/catalog?category=SSD`
- ตั้ง `cache.query` ได้สูงสุด 8 คีย์เมื่อ `revalidate` เป็นค่าบวก ทั้ง loader และหน้าเว็บได้รับเฉพาะ query ที่ระบุ พารามิเตอร์อื่น เช่น `utm_source` ใช้แคชเดิม การสลับลำดับชื่อพารามิเตอร์ใช้แคชเดิม และค่าซ้ำรักษาลำดับเพื่อให้ `Query.Get` อ่านค่าแรกได้ตามปกติ
- แคชหน้าเว็บใช้กับข้อมูลสาธารณะ การล้างแคชตามพาธจะล้างทุก query variant ของพาธนั้น ส่วนการล้างตาม tag ใช้กับทุก variant ที่มี tag ตรงกัน
- ใช้ `Services.RevalidatePath("/docs/todos")` หรือ `Services.RevalidateTag("todos")` หลังแก้ข้อมูล ผู้ดูแลเรียก `POST /api/admin/cache/revalidate` ด้วย `X-API-Key` และ JSON `{"path":"/docs/todos"}` หรือ `{"tag":"todos"}` ได้

คำตอบจากหน้าไฟล์ที่กำหนดแคชผ่าน `route.json` มี `ETag` และขอให้เบราว์เซอร์ตรวจสอบกับเซิร์ฟเวอร์ก่อนใช้ซ้ำ ตรวจสถานะทาง `X-Cache` ได้จากค่า `MISS`, `HIT` และ `STALE` แต่ละ process เก็บแคชได้ 256 พาธ โดยเก็บ HTML ที่มีขนาดไม่เกิน 512 KiB ต่อพาธ

### อ่านข้อมูลซ้ำในรอบเรนเดอร์เดียว

ถ้า loader และ component ต้องอ่านข้อมูลเดียวกัน ให้เรียก helper เดียวกันด้วย `ctx` จาก `PageModule.Load` หรือการเรนเดอร์ component ของหน้านั้น เช่น

```go
func productName(ctx context.Context, db *sql.DB, id int) (string, error) {
    key := fmt.Sprintf("product:name:%d", id)
    return core.LoadOnce(ctx, key, func(ctx context.Context) (string, error) {
        var name string
        err := db.QueryRowContext(ctx, "SELECT name FROM products WHERE id = ?", id).Scan(&name)
        return name, err
    })
}
```

- เมื่อคีย์และชนิดผลลัพธ์ตรงกัน ผู้เรียกพร้อมกันจะรอการอ่านครั้งเดียว ผลสำเร็จใช้ซ้ำได้จนจบรอบเรนเดอร์ รวมถึงการเรนเดอร์เนื้อหาหลักแบบ streaming หากอ่านล้มเหลว ครั้งต่อไปลองใหม่ได้
- ใส่ทุกค่าที่มีผลต่อข้อมูลในคีย์ เช่น ID ภาษา และสิทธิ์ผู้ใช้ ใช้ผลลัพธ์แบบอ่านอย่างเดียว ห้ามเรียกคีย์เดิมซ้อนใน callback ของตัวเอง
- ใช้กับงานอ่านซ้ำเท่านั้น งานที่อ่านครั้งเดียวให้เรียกตรงเพื่อลด overhead เมื่อไม่มี context ของหน้าที่มี loader ระบบจะเรียก callback โดยตรง ทุกครั้งที่สร้าง HTML ใหม่จะเริ่มรอบใหม่ ส่วนการเก็บ HTML ข้ามคำขอยังเป็นไปตาม `cache` ของ route

วัดเวลาและจำนวน SQL ด้วย `go test ./core -run '^$' -bench BenchmarkLoaderReads -benchtime=20000x -cpu=8 -count=3`

### แคชข้อมูลข้ามคำขอ

ใช้ `core.LoadCached` กับข้อมูลสาธารณะที่ใช้ซ้ำหลายคำขอ เช่น จำนวนสินค้า ส่ง `core.Services` ที่ได้รับจาก `Project.Modules` ให้ helper นี้

```go
func productCount(ctx context.Context, svc core.Services) (int, error) {
    policy := core.DataPolicy{TTL: 30 * time.Second, Tags: []string{"products"}}
    return core.LoadCached(ctx, svc.DataCache, "products:count", policy,
        func(ctx context.Context) (int, error) {
            var n int
            err := svc.Reader.QueryRowContext(ctx, "SELECT count(*) FROM products").Scan(&n)
            return n, err
        })
}
```

- แคชอยู่ในหน่วยความจำของแต่ละแอป สูงสุด 256 รายการแบบ LRU จำกัดจำนวนรายการอย่างเดียว จึงควรเก็บผลลัพธ์ขนาดเล็ก รีสตาร์ตแล้วข้อมูลหาย และแต่ละ process ต้องล้างแคชของตัวเอง
- กำหนดคีย์ให้ครอบคลุมทุกตัวกรองที่เปลี่ยนผลลัพธ์ ใช้คีย์ ชนิดข้อมูล TTL และรายการแท็กเดียวกันเพื่ออ่านค่าร่วมกัน ห้ามแคชข้อมูลส่วนตัวหรือ session ค่าที่ได้ใช้ร่วมกันโดยตรง ให้คัดลอกก่อนแก้ไข slice, map หรือ pointer
- อายุเริ่มเมื่ออ่านสำเร็จ เมื่อหมดอายุคำขอถัดไปจะอ่านใหม่ ตั้ง TTL เป็น 0 เพื่อข้ามแคช คำขอที่มาพร้อมกันรอผลเดียวกันโดยใช้ context ของผู้เริ่มอ่าน หากอ่านล้มเหลวหรือถูกยกเลิกจะไม่เก็บผล ห้ามเรียกคีย์เดิมซ้อนใน callback
- หลังเขียนสำเร็จ เรียก `svc.RevalidateTag("products")` หรือส่ง `{"tag":"products"}` ไปที่ `POST /api/admin/cache/revalidate` เพื่อล้างทั้งข้อมูลและ HTML ที่ติดแท็กนี้ หากหน้าแคช HTML ด้วย ให้กำหนดแท็กเดียวกันใน `route.json` เพราะ HTML มีอายุของตัวเอง การล้างตาม path มีผลเฉพาะ HTML ส่วน `DELETE /api/admin/cache` ล้างทั้งสองชั้น
- ลองเปิด `/examples/stream` สองครั้งภายใน 30 วินาที แล้วดู `data` ใน `GET /api/cache` ซึ่งแสดงจำนวนรายการที่เก็บอยู่ รวมถึงจำนวนครั้งที่พบข้อมูล อ่านใหม่ รอผล และนำรายการออกเมื่อเต็ม ตัวอย่างยังคงหน่วงเวลา 350 ms เพื่อสาธิต streaming

### Streaming SSR

ให้หน้าแสดง layout และสถานะกำลังโหลดระหว่างรอข้อมูลโดยตั้ง `"stream": true` ใน `route.json` ของหน้าแบบไฟล์ที่ใช้ loader

```json
{"module": "streamDemo", "stream": true}
```

- วาง `loading.templ` ไว้ข้างหน้า หรือในโฟลเดอร์แม่ loading view ใช้ layout ของโฟลเดอร์ที่ประกาศและอ่าน `PageView.Params` กับ `PageView.Query` ได้ระหว่างรอ loader
- เมื่อ loader เสร็จเร็ว Kitsune ส่งหน้าเต็มตามปกติ หากยังไม่เสร็จหลังประมาณ 40 ms จะส่ง HTML ส่วนแรกออกไปก่อน จากนั้นจึงส่งเนื้อหาจริงแทน loading
- ใช้ `hx-boost="false"` กับลิงก์ที่ต้องการให้เบราว์เซอร์เปิดหน้าแบบ streaming คำขอ HEAD และการนำทางแบบ Kit ที่ใช้ `HX-Request` จะได้รับหน้าเต็มตามเดิม
- หาก loader ล้มเหลวหลังเริ่มส่งหน้า Kitsune แสดง error boundary ใน HTML ส่วนท้ายและส่งสถานะสุดท้ายใน trailer `X-Kitsune-Stream-Status` ข้อผิดพลาดก่อนเริ่มส่งหน้ายังคงใช้ HTTP 404/500 ตามปกติ
- ส่งต่อ context ที่ loader ได้รับไปยังฐานข้อมูลหรือบริการที่เรียก เพื่อยกเลิกงานได้เมื่อผู้ใช้ปิดการเชื่อมต่อ การเรนเดอร์แบบ streaming มีเวลารอ 15 วินาที หน้าแบบนี้เรนเดอร์ตามคำขอและใช้โหมดนี้ร่วมกับ `cache` หรือ `prerender` ไม่ได้

ดูตัวอย่างที่ `/examples/stream`

### สร้าง HTML ล่วงหน้าและเผยแพร่เป็นเว็บสแตติก

เพิ่ม `{"prerender": true}` ใน `route.json` สำหรับหน้าที่ใช้ข้อมูลจากเทมเพลตอย่างเดียว เซิร์ฟเวอร์จะเรนเดอร์ HTML ตอนเริ่มรันและส่งกลับได้ตั้งแต่คำขอแรก โดยมี header `X-Cache: PRERENDERED` และ `ETag` สำหรับตรวจว่าเนื้อหาเปลี่ยนหรือยัง

สำหรับหน้าแบบพารามิเตอร์ ระบุค่าที่ต้องการสร้างล่วงหน้าผ่าน `staticParams` ตัวอย่างนี้สร้างหน้า `/examples/routing/42` ล่วงหน้า รหัสอื่นยังใช้ route เดิมและเรนเดอร์ตามคำขอเมื่อรันเซิร์ฟเวอร์ Go

```json
{
  "prerender": true,
  "staticParams": [{"id": "42"}]
}
```

สำหรับโปรเจกต์ที่มีรายการพาธจากข้อมูล ให้ใส่ `GenerateStaticParams` ใน `core.TemplPage` และตั้ง `"prerender": true` ใน route config ฟังก์ชันรับ context และคืนชุดค่าพารามิเตอร์ที่ต้องการเรนเดอร์ ใช้ได้กับ startup และ static export โดยไม่ต้องคัดลอกรายการไปไว้ใน JSON ดูตัวอย่าง Go ที่ [การลงทะเบียน example routes](src/pages/example_routes.go)

- เลือกรายการจาก `staticParams` ใน JSON หรือ `GenerateStaticParams` ใน Go อย่างใดอย่างหนึ่ง
- พาธที่อยู่นอกชุดยังเรนเดอร์ตามคำขอได้ ตั้ง `"staticOnly": true` สำหรับ route แบบพารามิเตอร์ที่ต้องตอบ 404 กับพาธนอกชุด
- ฟังก์ชันทำงานหนึ่งครั้งต่อ route ในแต่ละรอบ startup หรือ export หากอ่านข้อมูลไม่สำเร็จ ให้คืน error เพื่อหยุดรอบนั้น

เผยแพร่หน้าที่เลือกไว้เป็นไฟล์โดยรันคำสั่งนี้จากโฟลเดอร์โปรเจกต์

```sh
go run . export site
```

คำสั่งสร้างโฟลเดอร์ใหม่พร้อม HTML, `404.html`, assets ใน `public` และไฟล์ภาพตามขนาดที่เทมเพลตอ้างถึง วางโฟลเดอร์นี้ที่รากของ static host ซึ่งเสิร์ฟ `index.html` ของแต่ละไดเรกทอรีได้ คำสั่ง export ทำงานได้โดยไม่เปิด SQLite และสร้างหน้ารวมลิงก์เมื่อไม่มีหน้า `/` ที่เลือกไว้

หน้า prerender รองรับได้สูงสุด 256 พาธ ใช้สำหรับเนื้อหาที่คงที่ในแต่ละรุ่นของแอป ส่วน loader, server actions, API และนโยบายแคชแบบ revalidation ใช้งานผ่านเซิร์ฟเวอร์ Go ตามเดิม

| เส้นทาง | การทำงาน |
| --- | --- |
| `/`, `/docs`, `/examples` | หน้าเว็บ คู่มือ และตัวอย่าง |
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

ลงทะเบียนงานเบื้องหลังจาก `project.go`:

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

คิวงานกลับมาแล้วใน `core/jobs.go` ส่วนชุดติดตั้งฟีเจอร์ `create/setup` และส่วนเสริม CMS, จัดการสมาชิก, คลังไฟล์, ฟอร์มติดต่อ, load balancer และตัวสร้างวิดีโอยังอยู่ในประวัติ Git ของรุ่นก่อน
