import Logo from './Logo'
import { FOCUS_PROVINCE, LAMPHUN_DISTRICTS } from '../lib/thai'
import { pages, settings } from '../lib/cms'
import pkg from '../../package.json'

export default function Footer() {
  const s = settings.all()
  const info = pages.footer()
  return (
    <footer class="footer">
      <div class="container footer-inner" preload>
        <div class="footer-brand">
          <a href="/" class="brand">
            <Logo size={24} />
            <span class="brand-name" safe>
              {s.site_name}
            </span>
          </a>
          <p class="muted" safe>
            {s.seo_description}
          </p>
          {s.footer_note ? <p class="muted small" safe>{s.footer_note}</p> : ''}
          <div class="footer-contact small">
            {s.contact_phone ? <a href={`tel:${s.contact_phone.replace(/[^0-9+]/g, '')}`} hx-boost="false" safe>{`📞 ${s.contact_phone}`}</a> : ''}
            {s.contact_email ? <a href={`mailto:${s.contact_email}`} hx-boost="false" safe>{`✉ ${s.contact_email}`}</a> : ''}
            {s.contact_line ? <span safe>{`LINE: ${s.contact_line}`}</span> : ''}
            {/^https?:\/\//.test(s.facebook_url) ? <a href={s.facebook_url} target="_blank" rel="noopener" hx-boost="false">Facebook ↗</a> : ''}
            {s.address ? <span class="prewrap" safe>{s.address}</span> : ''}
          </div>
        </div>
        <div class="footer-col">
          <h4>ซื้อ / ขาย</h4>
          <a href="/land">ค้นหาที่ดินทั้งหมด</a>
          <a href="/post">ลงประกาศขายที่ดิน</a>
          <a href="/my">ประกาศของฉัน</a>
          <a href="/agents">นายหน้าที่ตรวจสอบแล้ว</a>
          <a href="/news">ข่าวสาร / บทความ</a>
        </div>
        <div class="footer-col">
          <h4>ทำเลในลำพูน</h4>
          {LAMPHUN_DISTRICTS.slice(0, 5).map((d) => (
            <a href={`/land?province=${encodeURIComponent(FOCUS_PROVINCE)}&district=${encodeURIComponent(d)}`} safe>
              {`ที่ดิน${d}`}
            </a>
          ))}
        </div>
        <div class="footer-col">
          <h4>ข้อมูล</h4>
          {info.map((p) => (
            <a href={`/p/${encodeURIComponent(p.slug)}`} safe>
              {p.title}
            </a>
          ))}
        </div>
      </div>
      <div class="container footer-bottom">
        <span>
          <span safe>{`สงวนลิขสิทธิ์ © ${new Date().getFullYear() + 543}`}</span> <strong safe>{s.copyright_owner}</strong> · Powered by{' '}
          <a href="https://github.com/KCCHDEV/Kisune-WebServer" target="_blank" rel="noopener" hx-boost="false">
            <strong safe>{`Kisune-WebServer v${pkg.version}`}</strong>
          </a>
        </span>
      </div>
    </footer>
  )
}
