import { formatLetterNumber } from './letter.js'
import { receiptQr } from './qr.js'

export const photoFrame = { width: 1008, height: 1020 }
const font = '"Songti SC", "Noto Serif CJK SC", SimSun, serif'

export function sentences(message) {
  return message.split(/(?:\n+|(?<=[。！？!?；;])|(?<=\.)(?=\s))/u)
    .map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

function fitLine(ctx, text, x, y, width, size) {
  ctx.font = `${size}px ${font}`
  const measured = ctx.measureText(text).width
  if (measured > width) ctx.font = `${size * width / measured}px ${font}`
  ctx.fillText(text, x, y)
}

function wrap(ctx, text, width) {
  const lines = ['']
  const parts = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(text), part => part.segment)
    : [...text]
  for (const char of parts) {
    if (lines.at(-1) && ctx.measureText(lines.at(-1) + char).width > width) lines.push(char)
    else lines[lines.length - 1] += char
  }
  return lines
}

function png(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(result => result ? resolve(result) : reject(new Error('图片暂时无法生成')), 'image/png')
  })
}

export async function createActivityPoster(url) {
  const cover = new Image()
  cover.src = '/cover.png'
  await cover.decode()

  const width = 1080
  const height = 1440
  const artworkHeight = 930
  const cropWidth = cover.naturalHeight * width / artworkHeight
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#112238'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(cover, (cover.naturalWidth - cropWidth) / 2, 0, cropWidth, cover.naturalHeight, 0, 0, width, artworkHeight)

  const fade = ctx.createLinearGradient(0, 650, 0, artworkHeight)
  fade.addColorStop(0, '#11223800')
  fade.addColorStop(1, '#112238')
  ctx.fillStyle = fade
  ctx.fillRect(0, 650, width, artworkHeight - 650)
  ctx.strokeStyle = '#d0ab6c'
  ctx.lineWidth = 2
  ctx.strokeRect(42, 42, width - 84, height - 84)

  ctx.fillStyle = '#efd19a'
  fitLine(ctx, '星星来信 · 圣诞邮局', 85, 115, 860, 37)
  ctx.fillStyle = '#fff3d9'
  fitLine(ctx, '把祝福挂在', 85, 1012, 600, 93)
  fitLine(ctx, '一颗星上', 85, 1124, 600, 93)
  ctx.fillStyle = '#d0dae0'
  fitLine(ctx, '选星写信 · 拆信点亮 · 树下留影', 85, 1215, 567, 34)
  fitLine(ctx, '写给这个冬天想念的人', 85, 1270, 567, 32)

  const qr = document.createElement('canvas')
  receiptQr(qr, url)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(qr, 720, 972, 260, 260)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#efd19a'
  fitLine(ctx, '扫码打开圣诞邮局', 850, 1289, 292, 30)
  return png(canvas)
}

function polaroidCanvas(stage) {
  const view = document.createElement('canvas')
  view.width = photoFrame.width
  view.height = photoFrame.height
  stage.picture(view.getContext('2d'), view.width, view.height)

  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fffdf7'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(view, 36, 32)
  return canvas
}

export async function createPhoto(stage, letter, quote) {
  const canvas = polaroidCanvas(stage)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#294639'
  fitLine(ctx, `致 ${letter.to}`, 56, 1114, 470, 36)
  ctx.textAlign = 'right'
  fitLine(ctx, `寄自 ${letter.from}`, 1024, 1114, 470, 36)
  const number = formatLetterNumber(letter.number)
  if (number) {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#765535'
    fitLine(ctx, number, 56, 1160, 225, 31)
  }
  ctx.textAlign = 'center'
  ctx.fillStyle = '#615f51'
  fitLine(ctx, letter.sentDay, 540, 1160, 440, 26)

  if (quote) {
    let lines = []
    let size = 30
    for (; size >= 10; size -= 1) {
      ctx.font = `${size}px ${font}`
      lines = wrap(ctx, quote, 944)
      if (lines.length * size * 1.27 <= 151) break
    }
    ctx.fillStyle = '#314036'
    ctx.textBaseline = 'top'
    for (const [i, line] of lines.entries()) ctx.fillText(line, 540, 1180 + i * size * 1.27)
  }

  const blob = await png(canvas)
  return new File([blob], '圣诞拍立得.png', { type: 'image/png' })
}

export async function createStoryPhoto(stage, title, url) {
  const canvas = polaroidCanvas(stage)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#765535'
  fitLine(ctx, '今年，有人记得你', 60, 1114, 665, 32)
  ctx.fillStyle = '#253f34'
  ctx.font = `49px ${font}`
  let lines = wrap(ctx, title, 665)
  if (lines.length > 2) {
    const middle = Math.ceil(lines.length / 2)
    lines = [lines.slice(0, middle).join(''), lines.slice(middle).join('')]
  }
  for (const [index, line] of lines.entries()) {
    fitLine(ctx, line, 60, 1178 + 58 * index, 665, 49)
  }
  ctx.fillStyle = '#615f51'
  fitLine(ctx, '扫码用同一道题写信', 60, 1310, 665, 29)

  const qr = document.createElement('canvas')
  receiptQr(qr, url)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(qr, 768, 1070, 260, 260)

  const blob = await png(canvas)
  return new File([blob], '今年有人记得你.png', { type: 'image/png' })
}
