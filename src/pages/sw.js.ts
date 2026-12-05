// GET /sw.js — service worker ต้องอยู่ที่ราก (scope "/") จึงเสิร์ฟจากที่นี่แทน /public
export const layout = false
const file = Bun.file('public/sw.js')
export default async () =>
  new Response(await file.text(), { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' } })
