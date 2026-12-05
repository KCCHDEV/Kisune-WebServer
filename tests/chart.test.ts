// กราฟในคำตอบ: ตัวแยกนิพจน์ปลอดภัย (ไม่ใช้ eval) + render SVG ทุกชนิด + spec ผิด/ยังมาไม่ครบไม่ทำให้พัง
import { describe, expect, it } from 'bun:test'

const g = globalThis as any
g.window = g
// @ts-expect-error ไฟล์ JS ฝั่ง browser ไม่มี type
await import('../public/chart.js')
const { renderChart, compileExpr } = g

describe('chart', () => {
  it('คำนวณนิพจน์คณิตถูก รวมการคูณแบบไม่มีเครื่องหมาย', () => {
    expect(compileExpr('x^2 + 2x + 1')(3)).toBe(16)
    expect(compileExpr('2sin(pi/2)')(0)).toBeCloseTo(2)
    expect(compileExpr('-x^2')(3)).toBe(-9)
    expect(compileExpr('sqrt(x)*ln(e)')(9)).toBe(3)
    expect(compileExpr('x**3')(2)).toBe(8)
  })
  it('ปฏิเสธโค้ดที่ไม่ใช่คณิต', () => {
    for (const bad of ['alert(1)', 'constructor', 'x;fetch(1)', 'x)(', '"a"', 'sin x']) expect(() => compileExpr(bad)).toThrow()
  })
  it('render ทุกชนิดเป็น SVG และ escape ข้อความ', () => {
    const out = [
      renderChart({ type: 'line', title: '<b>ยอดขาย</b>', x: ['ม.ค.', 'ก.พ.'], series: [{ name: 'A', data: [1, 3] }, { name: 'B', data: [2, 1] }] }),
      renderChart({ type: 'bar', x: ['a', 'b', 'c'], series: [{ name: 'x', data: [3, -1, 2] }] }),
      renderChart({ type: 'pie', x: ['แมว', 'หมา'], series: [{ data: [3, 1] }] }),
      renderChart({ type: 'scatter', x: [1, 2, 3], series: [{ data: [2, 4, 1] }] }),
      renderChart({ type: 'function', fns: [{ expr: 'tan(x)' }, { expr: '1/x' }], domain: [-5, 5] }),
      renderChart('{"type":"area","series":[{"data":[1,2,3]}]}'),
    ]
    for (const s of out) { expect(s).toStartWith('<figure class="chart"'); expect(s).toContain('<svg') }
    expect(out[0]).toContain('&lt;b&gt;ยอดขาย&lt;/b&gt;')
    expect(out[0]).not.toContain('<b>ยอดขาย')
    expect(out[2]).toContain('75.0%')
    expect(out.join('')).not.toContain('NaN')
  })
  it('JSON ไม่ครบ / ไม่มีข้อมูล / นิพจน์อันตราย → null (ให้ md.js แสดงเป็นโค้ด)', () => {
    expect(renderChart('{"type":"line","series":[{"data":[1,')).toBeNull()
    expect(renderChart({ type: 'line', series: [] })).toBeNull()
    expect(renderChart({ type: 'function', fns: [{ expr: 'fetch(x)' }] })).toBeNull()
  })
})
