export const limits = { to: 20, from: 20, message: 500, star: 12 }
export const labels = { to: '收信昵称', from: '寄信落款', message: '祝福正文' }
export const count = value => [...value].length
export const formatLetterNumber = number => Number.isSafeInteger(number) && number > 0 ? `No.${number}` : ''

export function normalize(value, field) {
  if (typeof value !== 'string') return ''
  value = value.replace(/\r\n?/g, '\n').trim()
  return field === 'message' ? value : value.replace(/\s+/g, ' ')
}

export function validateLetter(input, withStar = true) {
  const value = {}
  const errors = {}
  for (const field of Object.keys(labels)) {
    const content = normalize(input?.[field], field)
    value[field] = content
    if (!content) errors[field] = `请填写${labels[field]}`
    else if (count(content) > limits[field]) errors[field] = `${labels[field]}最多 ${limits[field]} 个字符`
    else if (/[\u0000-\u0008\u000b-\u001f\u007f\p{Surrogate}]/u.test(content)) errors[field] = `${labels[field]}含有不可用字符`
  }
  if (withStar) {
    value.star = input?.star
    if (!Number.isInteger(value.star) || value.star < 0 || value.star >= limits.star) {
      errors.star = '请选择一个星位'
    }
  }
  return { value, errors }
}
