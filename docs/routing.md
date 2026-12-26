# หน้าเว็บ เส้นทาง และการเรนเดอร์

[← Kitsune](../README.md) · [พัฒนา](development.md) · [หน้าเว็บ](routing.md) · [ข้อมูล](data.md) · [นำขึ้นใช้งาน](deployment.md)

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

เพิ่ม endpoint Go ใน `src/api` โดยลงทะเบียนกับ `http.ServeMux` ใน `api.Register` ดู [ตัวอย่าง GET /api/hello](../src/api/hello.go)

### Metadata รายหน้า

ในชุดตัวอย่าง ให้แก้ [ExamplePages](../src/pages/example_routes.go) เพื่อเก็บ metadata ของหน้าอื่นไว้ด้วย ในโปรเจกต์ที่สร้างเอง ให้ปรับรายการจาก `pages.GeneratedPages()` ใน `project.go` แล้วส่ง `registry` ให้ `core.Project.Pages` ตัวอย่างนี้สมมติว่ามีหน้า `src/pages/docs/guides.templ`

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

สำหรับโปรเจกต์ที่มีรายการพาธจากข้อมูล ให้ใส่ `GenerateStaticParams` ใน `core.TemplPage` และตั้ง `"prerender": true` ใน route config ฟังก์ชันรับ context และคืนชุดค่าพารามิเตอร์ที่ต้องการเรนเดอร์ ใช้ได้กับ startup และ static export โดยไม่ต้องคัดลอกรายการไปไว้ใน JSON ดูตัวอย่าง Go ที่ [การลงทะเบียน example routes](../src/pages/example_routes.go)

- เลือกรายการจาก `staticParams` ใน JSON หรือ `GenerateStaticParams` ใน Go อย่างใดอย่างหนึ่ง
- พาธที่อยู่นอกชุดยังเรนเดอร์ตามคำขอได้ ตั้ง `"staticOnly": true` สำหรับ route แบบพารามิเตอร์ที่ต้องตอบ 404 กับพาธนอกชุด
- ฟังก์ชันทำงานหนึ่งครั้งต่อ route ในแต่ละรอบ startup หรือ export หากอ่านข้อมูลไม่สำเร็จ ให้คืน error เพื่อหยุดรอบนั้น

เผยแพร่หน้าที่เลือกไว้เป็นไฟล์โดยรันคำสั่งนี้จากโฟลเดอร์โปรเจกต์

```sh
go run . export site
```

คำสั่งสร้างโฟลเดอร์ใหม่พร้อม HTML, `404.html`, assets ใน `public` และไฟล์ภาพตามขนาดที่เทมเพลตอ้างถึง วางโฟลเดอร์นี้ที่รากของ static host ซึ่งเสิร์ฟ `index.html` ของแต่ละไดเรกทอรีได้ คำสั่ง export ทำงานได้โดยไม่เปิด SQLite และสร้างหน้ารวมลิงก์เมื่อไม่มีหน้า `/` ที่เลือกไว้

หน้า prerender รองรับได้สูงสุด 256 พาธ ใช้สำหรับเนื้อหาที่คงที่ในแต่ละรุ่นของแอป ส่วน loader, server actions, API และนโยบายแคชแบบ revalidation ใช้งานผ่านเซิร์ฟเวอร์ Go ตามเดิม

อ่านต่อเรื่อง [loader, server actions และแคช](data.md) หรือ [การตั้งค่าเมื่อรันเซิร์ฟเวอร์](deployment.md)
