# โหลดข้อมูล บันทึกฟอร์ม และจัดการแคช

[← Kitsune](../README.md) · [พัฒนา](development.md) · [หน้าเว็บ](routing.md) · [ข้อมูล](data.md) · [นำขึ้นใช้งาน](deployment.md)

## เมื่อผู้ใช้เลือกหมวดสินค้า

ใน [หน้าแค็ตตาล็อก](../src/pages/examples/products/catalog.templ) การตั้งค่า [catalog.route.json](../src/pages/examples/products/catalog.route.json) ใช้ `category` แยกแคช HTML ตามหมวดสินค้า แผนภาพนี้แสดงการเปิดหมวดเดิมสองครั้งติดกันเมื่อเริ่มจากแคชว่าง

```mermaid
sequenceDiagram
    participant B as Browser
    participant H as HTML cache
    participant L as Catalog loader
    participant D as SQLite
    B->>H: GET /examples/products/catalog?category=SSD
    H->>L: No cached page
    L->>D: Query products
    D-->>L: Rows
    L-->>H: Render with templ
    H-->>B: HTML · MISS
    B->>H: Repeat GET
    H-->>B: HTML · HIT
```

| ขอบเขต | เครื่องมือ | เมื่อควรใช้ |
| --- | --- | --- |
| ผลอ่านระหว่างเรนเดอร์ครั้งเดียว | `core.LoadOnce` | loader หลายส่วนต้องใช้ผลอ่านเดียวกัน |
| ข้อมูลข้ามคำขอใน process | `core.LoadCached` | หน้าเว็บหลายหน้าใช้ข้อมูลสาธารณะชุดเดียวกัน |
| HTML ทั้งหน้า | `cache` ใน route config | ผู้ใช้ทุกคนที่ขอพาธและตัวกรองเดียวกันเห็นหน้าเดียวกัน |

[โค้ด loader และ actions](../core/examples.go) · [ตัวอย่างฟอร์ม](../src/pages/docs/todos.templ)

## โหลดข้อมูลและบันทึกข้อมูลจากหน้า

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

## อ่านข้อมูลซ้ำในรอบเรนเดอร์เดียว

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

## แคชข้อมูลข้ามคำขอ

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
