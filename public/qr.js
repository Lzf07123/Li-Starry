// QR Model 2, version 10-L. The fixed version fits an absolute receipt URL.
const size = 57
const dataLength = 274
const eccLength = 18

function multiply(a, b) {
  let product = 0
  while (b) {
    if (b & 1) product ^= a
    a = (a << 1) ^ ((a >>> 7) * 0x11d)
    b >>>= 1
  }
  return product
}

const generator = (() => {
  let polynomial = [1]
  let root = 1
  for (let i = 0; i < eccLength; i++) {
    const next = new Uint8Array(polynomial.length + 1)
    for (const [j, coefficient] of polynomial.entries()) {
      next[j] ^= coefficient
      next[j + 1] ^= multiply(coefficient, root)
    }
    polynomial = next
    root = multiply(root, 2)
  }
  return polynomial
})()

function errorCorrection(bytes) {
  const expanded = new Uint8Array(bytes.length + eccLength)
  expanded.set(bytes)
  for (let i = 0; i < bytes.length; i++) {
    const lead = expanded[i]
    for (let j = 1; j <= eccLength; j++) expanded[i + j] ^= multiply(lead, generator[j])
  }
  return expanded.slice(bytes.length)
}

function codewords(text) {
  const source = new TextEncoder().encode(text)
  if (source.length > 271) throw new Error('链接太长，无法生成二维码')
  let bits = ''
  const append = (value, width) => { bits += value.toString(2).padStart(width, '0') }
  append(4, 4)
  append(source.length, 16)
  for (const byte of source) append(byte, 8)
  bits += '0000'
  const data = []
  for (let j = 0; j < bits.length; j += 8) data.push(parseInt(bits.slice(j, j + 8), 2))
  for (let i = 0; data.length < dataLength; i++) data.push(i % 2 ? 0x11 : 0xec)
  const blocks = [data.slice(0, 68), data.slice(68, 136), data.slice(136, 205), data.slice(205)]
  const correction = blocks.map(errorCorrection)
  const result = []
  for (let i = 0; i < 69; i++) for (const block of blocks) if (i < block.length) result.push(block[i])
  for (let i = 0; i < eccLength; i++) for (const block of correction) result.push(block[i])
  return result
}

function buildMatrix(bytes) {
  const cells = Array.from({ length: size }, () => new Int8Array(size).fill(-1))
  const set = (x, y, color) => { cells[y][x] = Number(color) }
  const bit = (value, i) => (value >>> i) & 1

  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0)
    set(i, 6, i % 2 === 0)
  }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const px = x + dx
      const py = y + dy
      if (px >= 0 && py >= 0 && px < size && py < size) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy))
        set(px, py, ring !== 2 && ring !== 4)
      }
    }
  }
  const centers = [6, 28, 50]
  for (const x of centers) for (const y of centers) {
    if ((x === 6 && y !== 28) || (x === 50 && y === 6)) continue
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
    }
  }

  // BCH-protected version 10 information and format bits for L, mask 0.
  const version = 0x0a4d3
  for (let i = 0; i < 18; i++) {
    const a = size - 11 + (i % 3)
    const b = Math.floor(i / 3)
    set(a, b, bit(version, i))
    set(b, a, bit(version, i))
  }
  const format = 0x77c4
  for (let i = 0; i <= 5; i++) set(8, i, bit(format, i))
  set(8, 7, bit(format, 6))
  set(8, 8, bit(format, 7))
  set(7, 8, bit(format, 8))
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(format, i))
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(format, i))
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(format, i))
  set(8, size - 8, 1)

  let placed = 0
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5
    const upward = ((right + 1) & 2) === 0
    for (let i = 0; i < size; i++) {
      const y = upward ? size - 1 - i : i
      for (const x of [right, right - 1]) {
        if (cells[y][x] !== -1) continue
        const value = bit(bytes[placed >>> 3] || 0, 7 - placed % 8)
        set(x, y, value ^ Number((x + y) % 2 === 0))
        placed += 1
      }
    }
  }
  return cells
}

export function receiptQr(canvas, url) {
  const matrix = buildMatrix(codewords(url))
  const pixel = 5
  canvas.width = canvas.height = (size + 8) * pixel
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#101813'
  for (const [y, row] of matrix.entries()) for (const [x, value] of row.entries()) {
    if (value === 1) ctx.fillRect((x + 4) * pixel, (y + 4) * pixel, pixel, pixel)
  }
}
