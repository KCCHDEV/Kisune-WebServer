// GET /docs/boom — throw ใน handler เพื่อดู _error.tsx
export default function Boom(): string {
  throw new Error('ระเบิดเพื่อทดสอบ _error.tsx')
}
