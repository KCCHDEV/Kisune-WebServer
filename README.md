<h1 align="center"><img src="docs/images/kitsune-hero.jpg" alt="Kitsune · Full-stack framework for Go" width="100%"></h1>

<p align="center">
  <a href="https://github.com/KCCHDEV/Kisune-WebServer/actions/workflows/go.yml"><img alt="Go CI" src="https://github.com/KCCHDEV/Kisune-WebServer/actions/workflows/go.yml/badge.svg?branch=main"></a>
  <a href="go.mod"><img alt="Go 1.25+" src="https://img.shields.io/badge/Go-1.25%2B-007d9c?logo=go&amp;logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-e5532a"></a>
</p>

**Kitsune** เป็นเฟรมเวิร์ก Full-stack สำหรับ Go เขียนหน้าเว็บด้วย `.templ` วางไฟล์ตาม URL และเพิ่ม JSON API ด้วย `net/http` ในโปรเจกต์เดียว เลือกส่ง HTML ทันทีที่ข้อมูลส่วนแรกพร้อม หรือสร้างหน้าคงที่ล่วงหน้าได้

[เริ่มใช้งาน](#quick-start) · [การทำงาน](#request-flow) · [Showcase](#showcase) · [คู่มือ](#guides) · [แผนพัฒนา](ROADMAP.md)

## Quick start

ติดตั้ง [Go 1.25 ขึ้นไป](https://go.dev/dl/) และ Git แล้วรัน

```sh
git clone https://github.com/KCCHDEV/Kisune-WebServer.git
cd Kisune-WebServer
go run ./cmd/dev -port 5173
```

เปิด [Playground](http://127.0.0.1:5173/#playground) เลือก **Streaming SSR** แล้วกด **ดูการส่ง HTML** เพื่อดูหน้าเว็บระหว่างรอข้อมูล กด **Kitsune Dev** บนหน้าเดิมเพื่อดูไฟล์ต้นทางและคำขอล่าสุด

### ลองเพิ่มหน้าแรกของคุณ

สร้าง `src/pages/hello.templ` แล้วบันทึก Dev server จะลงทะเบียน [หน้า /hello](http://127.0.0.1:5173/hello) และโหลดเว็บใหม่ให้

```templ
package pages

templ Hello() {
    <h1>สวัสดีจาก Kitsune</h1>
    for _, name := range []string{"Go", "templ", "SQLite"} {
        <span>{ name }</span>
    }
}
```

| ไฟล์ | URL ตัวอย่าง | หน้าที่ |
| --- | --- | --- |
| [src/pages/index.templ](src/pages/index.templ) | `/` | หน้าแรก |
| [src/pages/docs/layout.templ](src/pages/docs/layout.templ) | `/docs` และหน้าลูก | ใช้ layout ร่วมกัน |
| [src/pages/examples/products/param_id.templ](src/pages/examples/products/param_id.templ) | `/examples/products/42` | อ่าน `id` จาก URL |
| [src/api/hello.go](src/api/hello.go) | `/api/hello?name=Go` | ลงทะเบียน JSON API ใน `api.Register` |

**เริ่มโปรเจกต์เปล่า** โดยรันจากรากของ repository แล้วเลือกโฟลเดอร์ปลายทางที่ยังไม่มีอยู่

```sh
go run ./cmd/create -preset blank -name "My Shop" -module example.com/shop ../my-shop
cd ../my-shop
go run ./cmd/dev
```

เปิด [localhost:3000](http://localhost:3000) หรือใช้ `-preset examples` ตอนสร้างโปรเจกต์เพื่อรวมชุดสาธิตด้วย ดู [คู่มือพัฒนา](docs/development.md) สำหรับการเปลี่ยนพอร์ตและวิธีทดสอบ

## Request flow

```mermaid
flowchart TD
    req(["Browser · HTTP"]) --> router["Kitsune · net/http"]
    router --> api["API handler"]
    router --> page["Page route"]
    router --> live["Realtime"]
    page --> saved{"HTML ready?"}
    saved -->|Yes| reuse["Prerender or cache"]
    saved -->|No| render["Optional Go loader<br/>templ + layouts"]
    reuse --> html(["HTML"])
    render --> html
    render --> stream(["Streaming SSR"])
    api --> json(["JSON"])
    live --> events(["SSE · WebSocket"])
    classDef primary fill:#492319,stroke:#ff815a,color:#fff3ed,stroke-width:2px
    classDef route fill:#17283e,stroke:#739fdf,color:#f1f6ff
    classDef output fill:#123e37,stroke:#47cba1,color:#effff8
    class router,saved primary
    class page,api,live,render,reuse route
    class html,stream,json,events output
```

ลองเทียบ `/examples/routing/42` กับ `/examples/routing/43` ทั้งคู่ใช้ไฟล์หน้าเดียวกัน แต่ [ตัวอย่างนี้](src/pages/example_routes.go) สร้าง HTML ของ ID 42 และ 64 ตอนเริ่มแอป ส่วน ID 43 จะเรนเดอร์เมื่อมีคำขอ

[ดูโค้ดจัดการคำขอ](core/file_routes.go) · [ดูขั้นตอนอัปเดตไฟล์](docs/development.md) · [ดูการอ่านแคช](docs/data.md)

## Showcase

[![Playground แสดงโค้ด route และผลคำขอหมวดเดียวกันจาก MISS เป็น HIT](docs/images/kitsune-cache.jpg)](src/pages/examples/products/catalog.route.json)

ภาพจากการเลือกหมวด **จอ** ใน Playground ครั้งแรก Kitsune อ่าน SQLite และสร้าง HTML ครั้งถัดไปได้หน้าจากแคช เวลาที่แสดงเป็นผลของคำขอในภาพ ลองเปลี่ยนหมวดเพื่อดูผลในเครื่องของคุณ

| ทดลองหลังเปิด dev server ที่พอร์ต 5173 | สิ่งที่ลองได้ |
| --- | --- |
| [Playground](http://127.0.0.1:5173/#playground) | เปลี่ยน ID, ดู Streaming SSR, เทียบแคช, ลอง prerender และเรียก JSON API |
| [ทัวร์การทำงาน](http://127.0.0.1:5173/tour) | ดูภาพเคลื่อนไหวประกอบคำขอที่ส่งเข้า Go |
| [กราฟราคา](http://127.0.0.1:5173/#realtime) | หยุดและเปิดสตรีมราคาจำลองจาก Server-Sent Events |
| [รายการงาน](http://127.0.0.1:5173/docs/todos) | เพิ่มและลบงานผ่าน Server Actions แล้วล้างแคชตามแท็ก |
| [แชต](http://127.0.0.1:5173/examples/websocket) | เปิดสองหน้าต่างเพื่อส่งข้อความผ่าน WebSocket |

## Guides

| คู่มือ | เนื้อหา |
| --- | --- |
| [พัฒนาและทดสอบ](docs/development.md) | สร้างโปรเจกต์, DevTools, CSS hot update, CI และ benchmark |
| [หน้าเว็บและเส้นทาง](docs/routing.md) | เลือกชื่อไฟล์, layout, metadata, รูปภาพ, streaming และ static export |
| [ข้อมูลและแคช](docs/data.md) | Loader, Server Actions, SQLite, แคชต่อการเรนเดอร์และข้ามคำขอ |
| [นำขึ้นใช้งาน](docs/deployment.md) | Build, ตัวแปรแวดล้อม, session, JWT, คิวงานและการย้ายฐานข้อมูล |
| [แผนพัฒนา](ROADMAP.md) | ข้อเสนอ DevTools profiler, typed routes, distributed cache และ deployment adapters |

รัน `go generate .` หลังแก้เทมเพลตก่อน build ด้วยตัวเอง ใช้ `go build .` สำหรับแอปที่มี API และฐานข้อมูล หรือ `go run . export site` เพื่อส่งออกเฉพาะหน้า prerender ไปยังโฟลเดอร์ใหม่ เมื่อรันแอป Go ไฟล์ SQLite จะอยู่แยกจาก executable

[MIT License](LICENSE) · Yurachi Studio
