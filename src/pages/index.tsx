// GET / — หน้าแชท (ใช้คนเดียว ไม่มี login) · /c/:id ใช้หน้าเดียวกัน (src/pages/c/[id].tsx)
// UI ทั้งหมดอยู่ใน public/chat.js — เซิร์ฟเวอร์ส่งแค่โครงหน้า
import { asset, build } from '../lib/asset'

export const layout = false

// ไอคอนจาก sprite เดียว (public/icons.svg) — ฝั่ง browser ใช้ ic() ใน chat.js
const I = ({ n }: { n: string }) => (
  <svg class="i" aria-hidden="true">
    <use href={`/public/icons.svg#${n}`} />
  </svg>
)

export default () => (
  <>
    {'<!doctype html>'}
    <html lang="th">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content" />
        <title>Chat</title>
        <meta name="theme-color" content="#212121" />
        <meta name="build" content={build()} />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <link rel="manifest" href="/public/manifest.webmanifest" />
        <link rel="icon" href="/public/icon-192.png" />
        <link rel="apple-touch-icon" href="/public/icon-192.png" />
        <link rel="stylesheet" href={asset('/public/katex/katex.min.css')} />
        <link rel="stylesheet" href={asset('/public/chat.css')} />
        <script>{"document.documentElement.dataset.theme=localStorage.theme||'system'"}</script>
      </head>
      <body>
        <aside id="side">
          <div class="side-top">
            <button id="new" class="btn-new" title="แชทใหม่ (Ctrl+Shift+O)"><span class="logo"><I n="sparkles" /></span>แชทใหม่<I n="new" /></button>
            <button id="close-side" class="icon only-mobile" aria-label="ปิดเมนู"><I n="x" /></button>
          </div>
          <label class="search"><I n="search" /><input id="search" type="search" placeholder="ค้นหาแชท" aria-label="ค้นหาแชท" /><kbd>⌘K</kbd></label>
          <div class="side-tabs" role="tablist"><button role="tab" data-view="chats" aria-selected="true"><I n="message" />แชท</button><button role="tab" data-view="routines" aria-selected="false"><I n="clock" />รูทีน<span id="routine-n" class="cnt" hidden></span></button></div>
          <nav id="list" aria-label="ประวัติแชท"></nav>
          <div class="side-bottom">
            <button id="open-tasks" class="link"><I n="clock" />งานตามเวลา</button>
            <button id="show-archived" class="link"><I n="archive" />แชทที่เก็บถาวร</button>
            <button id="open-settings" class="link"><I n="settings" />การตั้งค่า</button>
          </div>
        </aside>
        <div id="scrim"></div>
        <main>
          <header>
            <button id="menu" class="icon" aria-label="เมนู"><I n="menu" /></button>
            <div class="mp">
              <button id="model-btn" type="button" aria-haspopup="listbox" aria-expanded="false"><span id="model-dot" class="mdot"></span><span id="model-name">โมเดล</span><I n="down" /></button>
              <div id="model-pop" class="mpop" hidden>
                <div class="mp-tabs" role="tablist"><i class="mp-ind"></i><button type="button" data-mt="combo" role="tab"><I n="layers" />Combo อัตโนมัติ</button><button type="button" data-mt="model" role="tab"><I n="cpu" />เลือกโมเดลเอง</button></div>
                <label class="mp-search"><I n="search" /><input id="model-q" type="search" placeholder="ค้นหา…" autocomplete="off" aria-label="ค้นหาโมเดล" /></label>
                <div id="model-list" role="listbox"></div>
                <p class="mp-foot"><I n="zap" />ถ้าโมเดลติดขีดจำกัด ระบบจะสลับไปตัวอื่นให้อัตโนมัติ</p>
              </div>
            </div>
            <button id="space-chip" class="space-chip" hidden></button>
            <span class="grow"></span>
            <button id="temp" class="chip" title="แชทชั่วคราว: ไม่บันทึกประวัติ" aria-pressed="false"><I n="ghost" /><span class="lbl">ชั่วคราว</span></button>
            <button id="share" class="icon" title="แชร์ลิงก์ (อ่านอย่างเดียว)" aria-label="แชร์แชท"><I n="share" /></button>
            <button id="ctx-btn" class="icon" title="แผงข้อมูลแชท: Context, ไฟล์, กิจกรรม" aria-label="แผงข้อมูลแชท" aria-pressed="false"><I n="panel" /></button>
          </header>
          <div id="scroller">
            <div id="msgs" aria-live="polite"></div>
            <div id="empty">
              <div class="hero-logo"><I n="sparkles" /></div>
              <h1>มีอะไรให้ช่วยไหม?</h1>
              <div id="suggest"></div>
              <div id="space-home" hidden></div>
            </div>
          </div>
          <button id="to-bottom" class="icon" aria-label="เลื่อนลงล่างสุด" hidden><I n="down" /></button>
          <form id="form">
            <div class="box">
              <div id="files"></div>
              <textarea id="input" rows={1} placeholder="ถามอะไรก็ได้" aria-label="ข้อความ"></textarea>
              <div class="bar">
                <div class="plus-wrap">
                  <button id="plus" type="button" class="icon" aria-label="เพิ่มไฟล์และเครื่องมือ" aria-haspopup="menu" aria-expanded="false"><I n="plus" /></button>
                  <div id="plus-menu" class="plus-menu" role="menu" hidden>
                    <label class="mi" role="menuitem"><I n="clip" /><span>เพิ่มรูปและไฟล์<small>PDF, Word, PowerPoint, รูป, โค้ด</small></span><input id="file" type="file" multiple hidden /></label>
                    <label class="mi only-touch" role="menuitem"><I n="image" /><span>ถ่ายรูป</span><input id="cam" type="file" accept="image/*" capture="environment" hidden /></label>
                    <hr />
                    <button id="imgmode" type="button" class="mi" role="menuitemcheckbox" aria-pressed="false"><I n="sparkles" /><span>สร้างรูปภาพ<small>วาดรูปจากคำอธิบาย</small></span></button>
                    <button id="research" type="button" class="mi" role="menuitemcheckbox" aria-pressed="false"><I n="layers" /><span>Deep research<small>ค้นหลายแหล่ง เขียนรายงานพร้อมอ้างอิง</small></span></button>
                    <button id="think" type="button" class="mi" role="menuitemcheckbox" aria-pressed="false"><I n="brain" /><span>คิดนานขึ้น<small>ละเอียดขึ้น แต่ตอบช้าลง</small></span></button>
                    <button id="tools" type="button" class="mi" role="menuitemcheckbox" aria-pressed="true"><I n="globe" /><span>ค้นเว็บและรันโค้ด<small>ให้ AI ใช้เครื่องมือได้เอง</small></span></button>
                  </div>
                </div>
                <div id="modes"></div>
                <span class="grow"></span>
                <button id="send" type="submit" class="send" aria-label="ส่ง"><I n="up" /></button>
              </div>
            </div>
            <p class="note">AI อาจตอบผิดได้ ควรตรวจสอบข้อมูลสำคัญ</p>
          </form>
        </main>
        <aside id="canvas" hidden aria-label="Canvas">
          <div class="cv-h">
            <input id="cv-title" aria-label="ชื่อเอกสาร" />
            <button id="cv-undo" class="icon" title="ย้อนการแก้ล่าสุด" aria-label="ย้อนกลับ"><I n="undo" /></button>
            <button id="cv-preview-btn" class="icon" title="ดูผล HTML" aria-label="ดูผล" aria-pressed="false"><I n="eye" /></button>
            <button id="cv-copy" class="icon" title="คัดลอก" aria-label="คัดลอก"><I n="copy" /></button>
            <button id="cv-dl" class="icon" title="ดาวน์โหลด" aria-label="ดาวน์โหลด"><I n="download" /></button>
            <button id="cv-close" class="icon" title="ปิด" aria-label="ปิด Canvas"><I n="x" /></button>
          </div>
          <textarea id="cv-text" spellcheck={false} aria-label="เนื้อหา Canvas"></textarea>
          <iframe id="cv-frame" sandbox="allow-scripts allow-modals allow-forms" title="ตัวอย่าง HTML" hidden></iframe>
          <form id="cv-form" class="box">
            <input id="cv-ask" placeholder="สั่งให้ AI แก้เอกสารนี้ เช่น “ทำให้สั้นลง” “เพิ่ม error handling”" aria-label="คำสั่งแก้เอกสาร" />
            <button class="send" aria-label="ให้ AI แก้"><I n="up" /></button>
          </form>
        </aside>

        <aside id="ctx" hidden aria-label="ข้อมูลแชท">
          <div class="ctx-h">
            <span class="ctx-title"><I n="activity" />ภาพรวมแชท<i id="live" class="live" hidden>LIVE</i></span>
            <button id="ctx-close" class="icon" aria-label="ปิดแผง"><I n="x" /></button>
          </div>
          <div class="ctx-body">
            <section class="card">
              <div class="card-h"><I n="layers" />Context Window<span id="ctx-src" class="badge">ประมาณ</span></div>
              <div class="gauge">
                <svg viewBox="0 0 120 120" class="ring" aria-hidden="true">
                  <circle class="track" cx="60" cy="60" r="52" />
                  <circle id="ring-fill" class="fill" cx="60" cy="60" r="52" />
                </svg>
                <div class="gauge-c"><b id="ctx-pct">0%</b><span id="ctx-used">0</span><small id="ctx-max">จาก 0</small></div>
              </div>
              <div id="ctx-stack" class="stack"></div>
              <ul id="ctx-legend" class="legend"></ul>
            </section>
            <section class="card">
              <div class="card-h"><I n="zap" />การตอบล่าสุด</div>
              <div id="ctx-stats" class="stats"></div>
            </section>
            <section class="card">
              <div class="card-h"><I n="cpu" />ประสิทธิภาพโมเดล<span class="badge">24 ชม.</span></div>
              <ul id="ctx-models" class="mlist"></ul>
            </section>
            <section class="card">
              <div class="card-h"><I n="file" />ไฟล์ในแชท<span id="ctx-fcount" class="badge">0</span></div>
              <ul id="ctx-files" class="flist"></ul>
            </section>
            <section class="card">
              <div class="card-h"><I n="activity" />กิจกรรม</div>
              <ol id="ctx-log" class="timeline"></ol>
            </section>
          </div>
        </aside>

        <dialog id="space-dlg">
          <form method="dialog" id="space-form">
            <div class="dlg-h">
              <span id="space-avatar" class="avatar big"></span>
              <h2 id="space-dlg-title">โปรเจกต์ใหม่</h2>
            </div>
            <label>ชื่อ<input name="name" required maxlength={80} autocomplete="off" /></label>
            <label>คำอธิบายสั้นๆ<input name="description" maxlength={300} autocomplete="off" /></label>
            <label><span id="space-ins-label">คำสั่ง</span>
              <textarea name="instructions" rows={6} maxlength={20000}></textarea>
            </label>
            <label class="gpt-only">คำถามเริ่มต้น (บรรทัดละข้อ สูงสุด 6)<textarea name="starters" rows={3}></textarea></label>
            <div class="field">
              <span>ไฟล์ความรู้ <small class="muted">AI อ่านไฟล์เหล่านี้ทุกครั้งที่ตอบ</small></span>
              <div id="space-files" class="kfiles"></div>
              <label class="file-btn kadd">เพิ่มไฟล์ (PDF, Word, PowerPoint, ข้อความ/โค้ด)<input type="file" id="space-file" multiple hidden /></label>
            </div>
            <div class="field">
              <span>สี</span>
              <div id="space-colors" class="swatches"></div>
            </div>
            <div class="row-end">
              <button type="button" id="space-delete" class="danger push-left">ลบ</button>
              <button value="cancel" formnovalidate>ยกเลิก</button>
              <button value="save" class="primary">บันทึก</button>
            </div>
          </form>
        </dialog>

        <dialog id="tasks-dlg">
          <h2>งานตามเวลา</h2>
          <p class="muted small">ให้ AI ทำงานให้ตามเวลา เช่น สรุปข่าวทุกเช้า · ผลลัพธ์อยู่ในแชทของแต่ละงาน (เซิร์ฟเวอร์ต้องเปิดอยู่ตอนถึงเวลา)</p>
          <ul id="task-list" class="tlist"></ul>
          <form id="task-form" method="dialog">
            <fieldset>
              <legend id="task-legend">เพิ่มงานใหม่</legend>
              <label>ชื่องาน<input name="ttitle" required maxlength={80} autocomplete="off" placeholder="เช่น สรุปข่าวเทคโนโลยี" /></label>
              <label>ให้ AI ทำอะไร<textarea name="prompt" rows={3} required maxlength={4000} placeholder="เช่น สรุปข่าวเทคโนโลยีสำคัญของวันนี้ 5 ข่าว พร้อมลิงก์"></textarea></label>
              <div class="trow">
                <label>รอบ<select name="every"><option value="daily">ทุกวัน</option><option value="weekdays">วันจันทร์–ศุกร์</option><option value="weekly">ทุกสัปดาห์</option><option value="hourly">ทุกชั่วโมง</option></select></label>
                <label id="task-dow">วัน<select name="dow"><option value="1">จันทร์</option><option value="2">อังคาร</option><option value="3">พุธ</option><option value="4">พฤหัสบดี</option><option value="5">ศุกร์</option><option value="6">เสาร์</option><option value="0">อาทิตย์</option></select></label>
                <label>เวลา<input name="time" type="time" value="08:00" required /></label>
              </div>
              <label class="check"><input name="web" type="checkbox" checked /> ค้นเว็บก่อนตอบ (ได้ข้อมูลล่าสุด)</label>
            </fieldset>
            <div class="row-end">
              <button type="button" id="task-reset" class="push-left" hidden>ยกเลิกการแก้</button>
              <button value="close" formnovalidate>ปิด</button>
              <button value="save" class="primary" id="task-save">เพิ่มงาน</button>
            </div>
          </form>
        </dialog>

        <dialog id="settings">
          <form method="dialog" id="settings-form">
            <div class="set-head"><h2>การตั้งค่า</h2><button value="cancel" formnovalidate class="icon" aria-label="ปิด"><I n="x" /></button></div>
            <div class="set-wrap">
              <nav class="tabs" role="tablist">
                <button type="button" data-tab="general" class="on"><I n="settings" /><span>ทั่วไป</span></button>
                <button type="button" data-tab="look"><I n="eye" /><span>การแสดงผล</span></button>
                <button type="button" data-tab="personal"><I n="sparkles" /><span>ปรับแต่ง AI</span></button>
                <button type="button" data-tab="data"><I n="archive" /><span>ข้อมูล</span></button>
              </nav>
              <div class="panes">
                <section data-pane="general">
                  <label class="row">โมเดลเริ่มต้น<select name="model" class="models"></select></label>
                  <label class="row">โมเดลตั้งชื่อแชท<select name="titleModel" class="models"><option value="">ใช้โมเดลเดียวกับแชท</option></select></label>
                  <label class="row">โมเดลสร้างรูป<select name="imageModel" class="models"><option value="">— ไม่ใช้ —</option></select></label>
                  <label class="row col">ความสร้างสรรค์ (temperature) <output id="temp-out"></output>
                    <input name="temperature" type="range" min="0" max="2" step="0.1" />
                    <small class="muted">ต่ำ = ตอบตรง คงที่ · สูง = สร้างสรรค์ หลากหลาย</small>
                  </label>
                </section>
                <section data-pane="look" hidden>
                  <div class="row">ธีม
                    <div class="seg" id="theme-seg" role="radiogroup">
                      <label><input type="radio" name="theme" value="system" /><span>ตามระบบ</span></label>
                      <label><input type="radio" name="theme" value="light" /><span>สว่าง</span></label>
                      <label><input type="radio" name="theme" value="dark" /><span>มืด</span></label>
                    </div>
                  </div>
                  <label class="row toggle"><span>เอฟเฟกต์พิมพ์ทีละตัว<small>คำตอบค่อย ๆ ไหลออกมาแบบพิมพ์ดีด</small></span><input type="checkbox" id="pref-typing" /><i></i></label>
                  <label class="row toggle"><span>แอนิเมชัน<small>ปิดเพื่อให้ลื่นขึ้นบนเครื่องช้า หรือถ้าไม่ชอบการเคลื่อนไหว</small></span><input type="checkbox" id="pref-motion" /><i></i></label>
                  <div class="preview-typing" aria-hidden="true"><span class="dot"></span><p id="typing-demo"></p></div>
                </section>
                <section data-pane="personal" hidden>
                  <label class="col">AI ควรรู้อะไรเกี่ยวกับคุณ?<textarea name="aboutMe" rows={4} placeholder="เช่น ชื่อเล่น อาชีพ สิ่งที่สนใจ"></textarea></label>
                  <label class="col">อยากให้ตอบแบบไหน?<textarea name="howToRespond" rows={4} placeholder="เช่น สั้น ๆ ตรงประเด็น ใช้ภาษากันเอง"></textarea></label>
                  <label class="col">ความจำ <small class="muted">สิ่งที่ให้จำข้ามทุกแชท — บอกในแชทว่า "จำไว้ว่า…" ก็ได้</small><textarea name="memory" rows={5}></textarea></label>
                </section>
                <section data-pane="data" hidden>
                  <button type="button" id="export-all"><I n="download" />ส่งออกข้อมูลทั้งหมด (JSON)</button>
                  <label class="file-btn"><I n="upload" />นำเข้าข้อมูล (JSON)<input type="file" id="import-all" accept="application/json" hidden /></label>
                  <button type="button" id="archive-all"><I n="archive" />เก็บถาวรทุกแชท</button>
                  <button type="button" id="unshare-all"><I n="share" />ยกเลิกลิงก์แชร์ทั้งหมด</button>
                  <button type="button" id="delete-all" class="danger"><I n="trash" />ลบแชททั้งหมด</button>
                </section>
              </div>
            </div>
            <div class="row-end">
              <button value="cancel" formnovalidate>ยกเลิก</button>
              <button value="save" class="primary">บันทึก</button>
            </div>
          </form>
        </dialog>
        <div id="toast" role="status"></div>
        <script src={asset('/public/katex/katex.min.js')} defer></script>
        <script src={asset('/public/chart.js')} defer></script>
        <script src={asset('/public/md.js')} defer></script>
        <script src={asset('/public/tools.js')} defer></script>
        <script src={asset('/public/files.js')} defer></script>
        <script src={asset('/public/chat.js')} defer></script>
      </body>
    </html>
  </>
)
